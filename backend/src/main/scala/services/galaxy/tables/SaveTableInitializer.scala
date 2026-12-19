package services.galaxy.tables

import cats.effect.IO

import java.sql.Connection

object SaveTableInitializer:

  private val createSavesSql =
    """CREATE TABLE IF NOT EXISTS stellar_saves (
      |  save_id VARCHAR(64) PRIMARY KEY,
      |  user_id VARCHAR(64) NOT NULL,
      |  save_name VARCHAR(128) NOT NULL,
      |  tick INT NOT NULL,
      |  ending VARCHAR(32),
      |  snapshot_json TEXT NOT NULL,
      |  updated_at BIGINT NOT NULL
      |)""".stripMargin

  def initialize(connection: Connection): IO[Unit] =
    IO.blocking {
      val stmt = connection.createStatement()
      try
        stmt.execute(createSavesSql)
        stmt.execute(HistoryTable.createSql)
        BranchTable.initialize(connection)
        services.chronicle.tables.ChronicleTable.initialize(connection)
      finally stmt.close()
    }
