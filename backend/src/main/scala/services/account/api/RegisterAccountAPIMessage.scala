package services.account.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import services.account.objects.{UserId, UserProfile}
import services.account.objects.apiTypes.AuthResponse
import services.account.tables.AccountTable
import services.account.utils.AccountUtils
import system.HttpError
import system.api.APIMessage

import java.sql.Connection
import java.util.UUID

final case class RegisterAccountAPIMessage(
  username: String,
  password: String
) extends APIMessage[AuthResponse]:
  override def plan(connection: Connection): IO[AuthResponse] =
    val cleanUser = username.trim
    if cleanUser.length < 2 || password.length < 3 then
      IO.raiseError(HttpError.BadRequest("用户名至少 2 位，密码至少 3 位。"))
    else
      AccountTable.findByUsername(connection, cleanUser).flatMap {
        case Some(_) => IO.raiseError(HttpError.Conflict("该用户名已被注册。"))
        case None =>
          val userId = UserId(UUID.randomUUID().toString)
          val token = AccountUtils.nextToken()
          val hash = AccountUtils.hashPassword(password)
          for
            _ <- AccountTable.insertAccount(connection, userId, cleanUser, hash)
            _ <- AccountTable.createSession(connection, token, userId)
          yield AuthResponse(token, UserProfile(userId, cleanUser))
      }

object RegisterAccountAPIMessage:
  given Decoder[RegisterAccountAPIMessage] = deriveDecoder[RegisterAccountAPIMessage]
