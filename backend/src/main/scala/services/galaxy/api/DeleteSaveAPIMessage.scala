package services.galaxy.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.galaxy.objects.apiTypes.DeleteSaveResponse
import services.galaxy.tables.SaveTable
import system.api.APIWithTokenMessage

import java.sql.Connection

final case class DeleteSaveAPIMessage(
  userId: UserId,
  saveId: SaveId
) extends APIWithTokenMessage[DeleteSaveResponse]:
  override def plan(connection: Connection): IO[DeleteSaveResponse] =
    SaveTable.deleteSave(connection, userId, saveId).flatTap { deleted =>
      if deleted then IO.blocking(services.chronicle.tables.ChronicleTable.cleanupLater(connection,saveId.value))
      else IO.unit
    }.map(DeleteSaveResponse(_, saveId))

object DeleteSaveAPIMessage:
  given Decoder[DeleteSaveAPIMessage] = deriveDecoder[DeleteSaveAPIMessage]
