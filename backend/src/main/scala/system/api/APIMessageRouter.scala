package system.api

import cats.effect.IO
import io.circe.Json
import io.circe.syntax.*
import org.http4s.{HttpRoutes, InvalidMessageBodyFailure, Response, Status}
import org.http4s.circe.CirceEntityCodec.*
import org.http4s.circe.CirceEntityEncoder.*
import org.http4s.dsl.io.*
import system.{DatabaseSession, HttpError}
import system.objects.ErrorResponse

import java.sql.Connection

object APIMessageRouter:

  def routes(
    apiMessages: List[RegisteredAPIMessage],
    resolveUserToken: (String, Connection) => IO[Json]
  ): HttpRoutes[IO] =
    val byName = apiMessages.map(m => m.apiName.trim.toLowerCase -> m).toMap
    HttpRoutes.of[IO] {
      case req @ POST -> Root / "api" / apiName =>
        handleErrors {
          for
            apiMsg <- IO.fromOption(byName.get(apiName.trim.toLowerCase))(
              HttpError.NotFound(s"不支持的 API：$apiName")
            )
            payload <- req.as[Json]
            respJson <- DatabaseSession.withTransactionConnection { conn =>
              for
                prepared <- preparePayload(apiMsg, payload, conn, resolveUserToken)
                res <- apiMsg.planJson(prepared, conn)
              yield res
            }
            httpResp <- Ok(respJson)
          yield httpResp
        }
    }

  private def preparePayload(
    apiMsg: RegisteredAPIMessage,
    payload: Json,
    conn: Connection,
    resolveUserToken: (String, Connection) => IO[Json]
  ): IO[Json] =
    if apiMsg.requiresUserToken then
      for
        token <- payload.hcursor.get[String]("userToken") match
          case Right(v) if v.trim.nonEmpty => IO.pure(v.trim)
          case _ => IO.raiseError(HttpError.Unauthorized("请先登录。"))
        userIdJson <- resolveUserToken(token, conn)
        obj <- IO.fromOption(payload.asObject)(HttpError.BadRequest("请求体需要是 JSON 对象。"))
      yield Json.fromJsonObject(obj.remove("userToken").add("userId", userIdJson))
    else IO.pure(payload)

  private def handleErrors(action: IO[Response[IO]]): IO[Response[IO]] =
    action.handleErrorWith {
      case err: InvalidMessageBodyFailure => BadRequest(ErrorResponse(err.getMessage).asJson)
      case err: HttpError.BadRequest      => BadRequest(ErrorResponse(err.message).asJson)
      case err: HttpError.Unauthorized    => IO.pure(Response[IO](Status.Unauthorized).withEntity(ErrorResponse(err.message).asJson))
      case err: HttpError.Forbidden       => Forbidden(ErrorResponse(err.message).asJson)
      case err: HttpError.Conflict        => Conflict(ErrorResponse(err.message).asJson)
      case err: HttpError.NotFound        => NotFound(ErrorResponse(err.message).asJson)
      case err                            => InternalServerError(ErrorResponse(err.getMessage).asJson)
    }
