package services.account.tables

import cats.effect.IO
import services.account.objects.{UserId, UserProfile}

import java.sql.Connection

object AccountTable:

  private val insertAccountSql =
    "INSERT INTO stellar_accounts (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)"
  private val findByUsernameSql =
    "SELECT id, username, password_hash FROM stellar_accounts WHERE username = ?"
  private val insertSessionSql =
    "INSERT INTO stellar_sessions (token, user_id, created_at) VALUES (?, ?, ?)"
  private val findUserIdByTokenSql =
    "SELECT user_id FROM stellar_sessions WHERE token = ?"

  def insertAccount(connection: Connection, id: UserId, username: String, passwordHash: String): IO[Unit] =
    IO.blocking {
      val ps = connection.prepareStatement(insertAccountSql)
      try
        ps.setString(1, id.value)
        ps.setString(2, username)
        ps.setString(3, passwordHash)
        ps.setLong(4, System.currentTimeMillis())
        ps.executeUpdate()
      finally ps.close()
    }.void

  def findByUsername(connection: Connection, username: String): IO[Option[(UserProfile, String)]] =
    IO.blocking {
      val ps = connection.prepareStatement(findByUsernameSql)
      try
        ps.setString(1, username)
        val rs = ps.executeQuery()
        try
          if rs.next() then
            Some((UserProfile(UserId(rs.getString("id")), rs.getString("username")), rs.getString("password_hash")))
          else None
        finally rs.close()
      finally ps.close()
    }

  def createSession(connection: Connection, token: String, userId: UserId): IO[Unit] =
    IO.blocking {
      val ps = connection.prepareStatement(insertSessionSql)
      try
        ps.setString(1, token)
        ps.setString(2, userId.value)
        ps.setLong(3, System.currentTimeMillis())
        ps.executeUpdate()
      finally ps.close()
    }.void

  def findUserIdByToken(connection: Connection, token: String): IO[Option[UserId]] =
    IO.blocking {
      val ps = connection.prepareStatement(findUserIdByTokenSql)
      try
        ps.setString(1, token)
        val rs = ps.executeQuery()
        try
          if rs.next() then Some(UserId(rs.getString("user_id")))
          else None
        finally rs.close()
      finally ps.close()
    }
