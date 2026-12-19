package services.chronicle.utils

import cats.effect.IO
import cats.syntax.all.*
import java.sql.Connection
import scala.concurrent.duration.*
import services.chronicle.{ChronicleConfig,TokenHubKeys}
import services.chronicle.objects.{Chronicle, GenerationJob}
import services.chronicle.providers.{IllustrationProvider, ModelFailure, NarrativeProvider, TokenHub}
import services.chronicle.tables.ChronicleTable as Table
import Table.Reservation
import system.DatabaseSession

/** The worker never holds a JDBC connection while waiting on an external model. */
final class GenerationWorker(
  config: ChronicleConfig,
  providers: String => Option[(NarrativeProvider,IllustrationProvider)],
  transaction: [A] => (Connection => IO[A]) => IO[A]
):
  private val files = Illustrations(config.storage)
  private def db[A](f: Connection => A): IO[A] = transaction[A](c => IO.blocking(f(c)))

  private def reason(t: Throwable) = t match
    case ModelFailure(msg) => msg
    case _:java.util.concurrent.TimeoutException => "生成超时"
    case _:java.net.http.HttpTimeoutException => "连接超时"
    case _ => "生成服务暂时不可用"

  private def fallback(j: GenerationJob,e: Chronicle,msg: String,prompt: String=""): IO[Unit] =
    db(c => Table.store(c,j,e.copy(status="fallback",notice=msg),prompt)).void

  private def image(j: GenerationJob,e: Chronicle,prompt: String): IO[Unit] =
    if j.mode!="FULL" then db(c => Table.store(c,j,e.copy(status="ready"),prompt)).void
    else IO.blocking(providers(j.owner)).flatMap {
      case None => fallback(j,e,"未配置模型密钥，保留正文和本地星景。",prompt)
      case Some((_,illustration)) => draw(j,e,prompt,illustration)
    }

  private def draw(j: GenerationJob,e: Chronicle,prompt: String,illustration: IllustrationProvider): IO[Unit] =
    db(c => Table.reserve(c,j,"image",config)).flatMap {
      case Reservation.Local => db(c => Table.store(c,j,e.copy(status="ready"),prompt)).void
      case Reservation.Exhausted => fallback(j,e,"已达到插图限额，使用本地星景。",prompt)
      case Reservation.Granted(p) =>
        illustration.draw(prompt,p).timeout(p.imageTimeout.seconds).flatMap(files.store(j,_)).attempt.flatMap {
          case Left(err) => fallback(j,e,reason(err)+"，保留正文和本地星景。",prompt)
          case Right(path) =>
            db(c => Table.store(c,j,e.copy(status="ready",illustrated=true),prompt,path)).flatMap { saved =>
              if saved then IO.unit else files.discard(j.save,path)
            }
        }
    }

  private def generate(j: GenerationJob): IO[Unit] =
    val e = j.entry
    if config.mode=="MOCK" || j.mode=="MOCK" then
      db(c => Table.store(c,j,e.copy(status="ready",notice="本地编年史，不消耗模型额度。"),j.imagePrompt)).void
    else if e.aiText then image(j,e,j.imagePrompt)
    else IO.blocking(providers(j.owner)).flatMap {
      case None => fallback(j,e,"未配置可用的模型密钥，使用本地内容。",j.imagePrompt)
      case Some((narrative,_)) => write(j,e,narrative)
    }

  private def write(j: GenerationJob,e: Chronicle,narrative: NarrativeProvider): IO[Unit] =
    db(c => Table.reserve(c,j,"text",config)).flatMap {
      case Reservation.Local => db(c => Table.store(c,j,e.copy(status="ready",notice="本局已关闭 API，使用本地内容。"))).void
      case Reservation.Exhausted => fallback(j,e,"已达到叙事限额，使用本地内容。")
      case Reservation.Granted(p) =>
        narrative.write(j.prompt,e.reasons==List("era"),p).timeout(p.textTimeout.seconds).attempt.flatMap {
          case Left(err) => fallback(j,e,reason(err)+"，使用本地内容。")
          case Right((draft,tokens)) =>
            val written = e.copy(status="text_ready",aiText=true,title=draft.era_title,
              text=draft.chronicle_text,mood=draft.mood,notice="")
            db { c =>
              Table.noteTokens(c,j,tokens)
              Table.store(c,j,written,draft.image_prompt,done=false)
            }.flatMap(ok => if ok then image(j,written,draft.image_prompt) else IO.unit)
        }
    }

  def once: IO[Boolean] =
    db(Table.claim).flatMap {
      case None => IO.pure(false)
      case Some(job) => generate(job).as(true)
    }

  def cleanDeleted: IO[Unit] =
    db(Table.pendingCleanup).flatMap(_.traverse_(save =>
      files.clean(save) *> db(c => Table.cleaned(c,save))))

  def run: IO[Unit] =
    (once.flatMap(worked => if worked then IO.unit else cleanDeleted *> IO.sleep(1500.millis)))
      .handleErrorWith(_ => IO.println("星史任务暂时不可用，稍后继续。") *> IO.sleep(5.seconds)).foreverM

object GenerationWorker:
  def live: GenerationWorker =
    val config = ChronicleConfig.current
    GenerationWorker(config,user => TokenHubKeys.live.keyFor(user).map { key =>
      val provider = TokenHub(key)
      (provider,provider)
    },
      [A] => (f: Connection => IO[A]) => DatabaseSession.withTransactionConnection(f))
