package services.galaxy.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.galaxy.objects.apiTypes.VisibleWorldResponse
import services.galaxy.tables.SaveTable
import services.galaxy.utils.FogOfWar
import system.HttpError
import system.api.APIWithTokenMessage

import java.sql.Connection

final case class GetVisibleWorldAPIMessage(
  userId: UserId,
  saveId: SaveId
) extends APIWithTokenMessage[VisibleWorldResponse]:
  override def plan(connection: Connection): IO[VisibleWorldResponse] =
    SaveTable.findSnapshot(connection, userId, saveId).flatMap {
      case Some(world) => IO.pure(FogOfWar.filterForPlayer(world))
      case None        => IO.raiseError(HttpError.NotFound("未找到指定存档。"))
    }

object GetVisibleWorldAPIMessage:
  given Decoder[GetVisibleWorldAPIMessage] = deriveDecoder[GetVisibleWorldAPIMessage]
