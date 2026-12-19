package services.account.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import services.account.objects.apiTypes.AuthResponse
import services.account.tables.AccountTable
import services.account.utils.AccountUtils
import system.HttpError
import system.api.APIMessage

import java.sql.Connection

final case class LoginAccountAPIMessage(
  username: String,
  password: String
) extends APIMessage[AuthResponse]:
  override def plan(connection: Connection): IO[AuthResponse] =
    val cleanUser = username.trim
    val hash = AccountUtils.hashPassword(password)
    AccountTable.findByUsername(connection, cleanUser).flatMap {
      case Some((profile, storedHash)) if storedHash == hash =>
        val token = AccountUtils.nextToken()
        AccountTable.createSession(connection, token, profile.id).as(AuthResponse(token, profile))
      case _ =>
        IO.raiseError(HttpError.Unauthorized("用户名或密码错误。"))
    }

object LoginAccountAPIMessage:
  given Decoder[LoginAccountAPIMessage] = deriveDecoder[LoginAccountAPIMessage]
