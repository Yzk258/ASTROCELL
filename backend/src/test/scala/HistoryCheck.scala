import cats.effect.{IO, IOApp, Resource}
import cats.syntax.all.*
import io.circe.syntax.*
import java.sql.DriverManager
import java.nio.file.{Files, Path}
import services.account.objects.UserId
import services.galaxy.api.*
import services.galaxy.objects.*
import services.galaxy.tables.*
import services.simulation.api.*
import services.chronicle.ChronicleConfig
import services.chronicle.api.ListChroniclesAPIMessage
import services.chronicle.utils.GenerationWorker
import services.simulation.objects.PlayerCommand

/** Run with Test / runMain HistoryCheck. The database lives only for this test. */
object HistoryCheck extends IOApp.Simple:
  private def checkGuide(conn: java.sql.Connection, user: UserId, id: SaveId, frames: List[apiTypes.VisibleWorldResponse]): IO[Unit] =
    for
      _ <- GetFieldGuideAPIMessage(UserId("other"),id,0).plan(conn).attempt.map(r => assert(r.isLeft))
      _ <- GetFieldGuideAPIMessage(user,id,21).plan(conn).attempt.map(r => assert(r.isLeft))
      first <- GetFieldGuideAPIMessage(user,id,0).plan(conn)
      guide <- GetFieldGuideAPIMessage(user,id,20).plan(conn)
      _ <- IO {
        assert(first.planets.map(_.data) == frames.head.visiblePlanets)
        assert(guide.planets.map(_.data.id) == frames.flatMap(_.visiblePlanets.map(_.id)).distinct)
        assert(guide.systems.map(_.data.id) == frames.flatMap(_.visibleSystems.map(_.id)).distinct)
        assert(guide.civilizations.map(_.data.id) == frames.flatMap(_.visibleCivilizations.map(_.id)).distinct)
        guide.planets.foreach { p =>
          val seen = frames.flatMap(f => f.visiblePlanets.find(_.id == p.data.id).map(f.tick -> _))
          assert((p.firstTick, p.lastTick, p.data) == (seen.head._1, seen.last._1, seen.last._2))
        }
        val lost = apiTypes.FieldGuide.collect(Iterator(frames.head, frames.last.copy(visiblePlanets=Nil,visibleSystems=Nil,visibleCivilizations=Nil)))
        assert(lost.planets == first.planets && lost.civilizations == first.civilizations && lost.systems == first.systems)
      }
    yield ()

  def run: IO[Unit] = Resource.fromAutoCloseable(IO.blocking(
    DriverManager.getConnection("jdbc:h2:mem:chronicle;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE")
  )).use { conn =>
    val config = ChronicleConfig(mode="MOCK")
    val worker = GenerationWorker(config,_ => None,[A] => (f: java.sql.Connection => IO[A]) => f(conn))
    val user = UserId("historian")
    val other = UserId("other")
    for
      _ <- SaveTableInitializer.initialize(conn)
      _ <- IO(conn.setAutoCommit(false))
      first <- CreateSaveAPIMessage(user, "启明纪元 · 星史演示", Some("large"), Some(47), worldSeed=Some(32L)).plan(conn)
      id = first.saveId
      index = ListHistoryAPIMessage(user,id).plan(conn)
      _ <- IO(conn.commit())
      _ <- index.map(rows => assert(rows.map(_.tick) == List(0)))
      _ <- ListHistoryAPIMessage(other,id).plan(conn).attempt.map(r => assert(r.isLeft))
      _ <- GetHistoryFrameAPIMessage(other,id,0).plan(conn).attempt.map(r => assert(r.isLeft))
      _ <- ToggleAutoManageAPIMessage(user,id,0,true).plan(conn)
      _ <- GetHistoryFrameAPIMessage(user,id,0).plan(conn).map(v => assert(v.visiblePlanets.find(_.id==0).get.isAutoManaged))
      _ <- IO(conn.rollback())
      _ <- GetHistoryFrameAPIMessage(user,id,0).plan(conn).map(v => assert(v == first))
      _ <- (0 until 20).toList.traverse_ { tick =>
        val command = tick match
          case 0 => PlayerCommand(0, ActionType.Colonize, Some(1))
          case 3 => PlayerCommand(0, ActionType.TransferInternal, Some(1))
          case 5 => PlayerCommand(0, ActionType.Colonize, Some(3))
          case 8 => PlayerCommand(0, ActionType.BuildMilitary)
          case 11 => PlayerCommand(0, ActionType.RestoreEco)
          case 13 => PlayerCommand(0, ActionType.Colonize, Some(5))
          case _ => PlayerCommand(0, ActionType.RestAndDevelop)
        AdvanceTurnAPIMessage(user,id,tick,List(command),Nil).plan(conn).flatMap { result =>
          val view = result.world
          val seen = view.visiblePlanets.map(_.id).toSet
          val events = result.turnEvents.filter(e => e.sourcePlanetId.forall(seen) && e.targetPlanetId.forall(seen))
          GetHistoryFrameAPIMessage(user,id,tick+1).plan(conn).map(frame => assert(frame == view.copy(recentEvents=events)))
        }
      }
      _ <- IO(conn.commit())
      rows <- index
      _ <- IO(assert(rows.map(_.tick) == (0 to 20).toList))
      frames <- rows.traverse(r => GetHistoryFrameAPIMessage(user,id,r.tick).plan(conn))
      _ <- checkGuide(conn,user,id,frames)
      _ <- IO(assert(frames.head == first && rows.zip(frames).forall((r,f) => r.events == f.recentEvents)))
      book = ListChroniclesAPIMessage(user,id).plan(conn)
      _ <- book.map(b => assert(b.entries.exists(_.tick==15) && b.entries.forall(_.status=="generating")))
      _ <- ListChroniclesAPIMessage(other,id).plan(conn).attempt.map(r => assert(r.isLeft))
      _ <- worker.once.iterateWhile(identity)
      finished <- book
      _ <- IO(assert(finished.entries.forall(_.status=="ready") && finished.textUsed==0 && finished.imageUsed==0))
      _ <- IO(println(finished.entries.map(e=>(e.tick,e.reasons))))
      _ <- IO(sys.env.get("CHRONICLE_DEMO_PATH").foreach(p => Files.writeString(Path.of(p),finished.asJson.noSpaces)))
      _ <- IO(sys.env.get("HISTORY_DEMO_PATH").foreach(p => Files.writeString(Path.of(p), frames.asJson.noSpaces)))
      _ <- AdvanceTurnAPIMessage(user,id,1,Nil,Nil).plan(conn).attempt.map(r => assert(r.isLeft))
      latest <- SaveTable.findSnapshot(conn,user,id).map(_.get)
      many = List.tabulate(35)(n => TurnEvent(21,"develop",Some(0),None,n.toString))
      _ <- SaveTable.updateSave(conn,user,latest.copy(tick=21,isolationWarning=true),many)
      _ <- TriggerIsolationEndingAPIMessage(user,id).plan(conn)
      _ <- book.map(b => assert(b.entries.head.reasons==List("ending")))
      _ <- index.map(rows => assert(rows.size==22 && rows.last.events.length==36 && rows.last.events.last.kind=="ending"))
      _ <- IO(conn.rollback())
      _ <- index.map(rows => assert(rows.size==21))
      _ <- book.map(b => assert(!b.entries.exists(_.tick==21)))
      _ <- IO(scala.util.Using.resource(conn.createStatement())(_.executeUpdate("DELETE FROM stellar_history")))
      _ <- GetVisibleWorldAPIMessage(user,id).plan(conn)
      _ <- index.map(rows => assert(rows.size==1 && rows.head.tick==20 && rows.head.partial))
      _ <- SaveTable.deleteSave(conn,user,id)
      _ <- IO(scala.util.Using.resource(conn.createStatement())(stmt =>
        scala.util.Using.resource(stmt.executeQuery("SELECT COUNT(*) FROM stellar_history"))(rs => assert(rs.next() && rs.getInt(1)==0))))
      _ <- IO.println("HistoryCheck OK: 21 frames, isolation, rollback, legacy, cascade")
    yield ()
  }
