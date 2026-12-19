package system

import cats.effect.{IO, Resource}
import com.zaxxer.hikari.{HikariConfig, HikariDataSource}
import org.typelevel.log4cats.slf4j.Slf4jLogger

import java.sql.Connection
import java.util.concurrent.atomic.AtomicReference

object DatabaseSession:

  private val logger = Slf4jLogger.getLogger[IO]
  private val config = DatabaseConfig.default
  private val dataSourceRef = AtomicReference[Option[HikariDataSource]](None)
  private val activeModeRef = AtomicReference[String]("uninitialized")

  def activeMode: String = activeModeRef.get()

  def initialize: Resource[IO, Unit] =
    for
      dataSource <- Resource.make(createDataSource)(closeDataSource)
      _ <- Resource.make(register(dataSource))(_ => clearRegistration)
    yield ()

  private def buildPostgresPool: IO[HikariDataSource] =
    IO.blocking {
      Class.forName("org.postgresql.Driver")
      val hc = HikariConfig()
      hc.setJdbcUrl(config.postgresUrl)
      hc.setUsername(config.user)
      hc.setPassword(config.password)
      hc.setMaximumPoolSize(config.maxPoolSize)
      hc.setConnectionTimeout(config.connectionTimeoutMs)
      hc.setPoolName("stellar-ca-pg-pool")
      new HikariDataSource(hc)
    }

  private def buildH2Pool: IO[HikariDataSource] =
    IO.blocking {
      Class.forName("org.h2.Driver")
      val hc = HikariConfig()
      hc.setJdbcUrl(config.h2Url)
      hc.setUsername("sa")
      hc.setPassword("")
      hc.setMaximumPoolSize(config.maxPoolSize)
      hc.setPoolName("stellar-ca-h2-pool")
      new HikariDataSource(hc)
    }

  private def createDataSource: IO[HikariDataSource] =
    config.mode match
      case "postgres" =>
        buildPostgresPool.flatTap(_ =>
          IO(activeModeRef.set("postgresql")) *> logger.info(s"Connected to PostgreSQL: ${config.postgresUrl}")
        )
      case "h2" =>
        buildH2Pool.flatTap(_ =>
          IO(activeModeRef.set("h2-postgresql-compat")) *> logger.info(s"Connected to embedded H2 (PostgreSQL mode): ${config.h2Url}")
        )
      case _ =>
        buildPostgresPool
          .flatTap(_ => IO(activeModeRef.set("postgresql")) *> logger.info(s"Connected to PostgreSQL: ${config.postgresUrl}"))
          .handleErrorWith(err =>
            logger.warn(s"PostgreSQL unavailable (${err.getMessage}); falling back to embedded H2 in PostgreSQL mode") *>
              buildH2Pool.flatTap(_ => IO(activeModeRef.set("h2-postgresql-compat")))
          )

  private def closeDataSource(ds: HikariDataSource): IO[Unit] =
    IO.blocking(ds.close()).handleErrorWith(_ => IO.unit)

  private def register(ds: HikariDataSource): IO[Unit] =
    IO(dataSourceRef.set(Some(ds)))

  private def clearRegistration: IO[Unit] =
    IO(dataSourceRef.set(None))

  private def dataSourceOrFail: IO[HikariDataSource] =
    IO.fromOption(dataSourceRef.get())(new IllegalStateException("DatabaseSession is not initialized"))

  private def pooledConnectionResource: Resource[IO, Connection] =
    Resource.make(dataSourceOrFail.flatMap(ds => IO.blocking(ds.getConnection)))(conn =>
      IO.blocking(conn.close()).handleErrorWith(_ => IO.unit)
    )

  def withTransactionConnection[A](operation: Connection => IO[A]): IO[A] =
    pooledConnectionResource.use { conn =>
      for
        _ <- IO.blocking(conn.setAutoCommit(false))
        result <- operation(conn).attempt
        _ <- result match
          case Right(_) => IO.blocking(conn.commit())
          case Left(_)  => IO.blocking(conn.rollback()).handleErrorWith(_ => IO.unit)
        value <- IO.fromEither(result)
      yield value
    }
