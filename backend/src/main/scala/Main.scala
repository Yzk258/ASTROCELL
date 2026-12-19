import cats.effect.{IO, IOApp, Resource}
import com.comcast.ip4s.{Port, host, port}
import org.http4s.ember.server.EmberServerBuilder
import org.http4s.server.Server
import org.http4s.server.middleware.Logger
import org.typelevel.log4cats.slf4j.Slf4jLogger
import routes.ApiRouter
import services.account.tables.AccountTableInitializer
import services.chronicle.utils.GenerationWorker
import services.galaxy.tables.SaveTableInitializer
import system.DatabaseSession

object Main extends IOApp.Simple:

  private val logger = Slf4jLogger.getLogger[IO]
  private val httpPort: Port =
    sys.env
      .get("HTTP_PORT")
      .orElse(sys.env.get("PORT"))
      .flatMap(_.toIntOption)
      .flatMap(Port.fromInt)
      .getOrElse(port"8088")

  private val httpApp =
    Logger.httpApp(logHeaders = false, logBody = false)(ApiRouter.httpApp)

  private val serverResource: Resource[IO, Server] =
    for
      _ <- DatabaseSession.initialize
      _ <- Resource.eval(
        DatabaseSession.withTransactionConnection { conn =>
          for
            _ <- AccountTableInitializer.initialize(conn)
            _ <- SaveTableInitializer.initialize(conn)
          yield ()
        }
      )
      _ <- Resource.make(GenerationWorker.live.run.start)(_.cancel)
      server <- EmberServerBuilder
        .default[IO]
        .withHost(host"0.0.0.0")
        .withPort(httpPort)
        .withHttpApp(httpApp)
        .build
    yield server

  override def run: IO[Unit] =
    logger.info(s"Starting Stellar CA prototype backend on http://0.0.0.0:${httpPort.value}") *>
      serverResource.useForever
