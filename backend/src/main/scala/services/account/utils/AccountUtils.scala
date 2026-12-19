package services.account.utils

import cats.effect.IO
import io.circe.Json
import io.circe.syntax.*
import services.account.tables.AccountTable
import system.HttpError

import java.security.MessageDigest
import java.sql.Connection
import java.util.UUID

object AccountUtils:

  private[account] def hashPassword(raw: String): String =
    val digest = MessageDigest.getInstance("SHA-256").digest(raw.getBytes("UTF-8"))
    digest.map("%02x".format(_)).mkString

  private[account] def nextToken(): String =
    UUID.randomUUID().toString.replace("-", "") + UUID.randomUUID().toString.replace("-", "")

  def resolveUserToken(token: String, connection: Connection): IO[Json] =
    AccountTable.findUserIdByToken(connection, token).flatMap {
      case Some(userId) => IO.pure(userId.asJson)
      case None         => IO.raiseError(HttpError.Unauthorized("登录令牌无效或已过期，请重新登录。"))
    }
