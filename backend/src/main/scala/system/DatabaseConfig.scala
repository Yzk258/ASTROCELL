package system

final case class DatabaseConfig(
  mode: String,
  host: String,
  port: Int,
  databaseName: String,
  user: String,
  password: String,
  maxPoolSize: Int,
  connectionTimeoutMs: Long
):
  def postgresUrl: String =
    s"jdbc:postgresql://$host:$port/$databaseName"

  def h2Url: String =
    "jdbc:h2:file:./data/stellar_ca;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH"

object DatabaseConfig:
  def default: DatabaseConfig =
    DatabaseConfig(
      mode = sys.env.getOrElse("DB_MODE", "auto").trim.toLowerCase,
      host = sys.env.getOrElse("DB_HOST", "127.0.0.1"),
      port = sys.env.get("DB_PORT").flatMap(_.toIntOption).getOrElse(5432),
      databaseName = sys.env.getOrElse("DB_NAME", "stellar_ca"),
      user = sys.env.getOrElse("DB_USER", "db"),
      password = sys.env.getOrElse("DB_PASSWORD", "root"),
      maxPoolSize = sys.env.get("DB_MAX_POOL_SIZE").flatMap(_.toIntOption).getOrElse(8),
      connectionTimeoutMs = sys.env.get("DB_CONNECTION_TIMEOUT_MS").flatMap(_.toLongOption).getOrElse(3000L)
    )
