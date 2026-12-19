package services.account.tables

import cats.effect.IO

import java.sql.Connection

object AccountTableInitializer:

  private val createAccountsSql =
    """CREATE TABLE IF NOT EXISTS stellar_accounts (
      |  id VARCHAR(64) PRIMARY KEY,
      |  username VARCHAR(64) NOT NULL UNIQUE,
      |  password_hash VARCHAR(128) NOT NULL,
      |  created_at BIGINT NOT NULL
      |)""".stripMargin

  private val createSessionsSql =
    """CREATE TABLE IF NOT EXISTS stellar_sessions (
      |  token VARCHAR(128) PRIMARY KEY,
      |  user_id VARCHAR(64) NOT NULL,
      |  created_at BIGINT NOT NULL
      |)""".stripMargin

  def initialize(connection: Connection): IO[Unit] =
    IO.blocking {
      val stmt = connection.createStatement()
      try
        stmt.execute(createAccountsSql)
        stmt.execute(createSessionsSql)
      finally stmt.close()
    }
