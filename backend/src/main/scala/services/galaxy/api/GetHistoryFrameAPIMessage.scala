package services.galaxy.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.galaxy.objects.apiTypes.VisibleWorldResponse
import services.galaxy.tables.HistoryTable
import system.api.APIWithTokenMessage

final case class GetHistoryFrameAPIMessage(userId: UserId, saveId: SaveId, tick: Int)
    extends APIWithTokenMessage[VisibleWorldResponse]:
  override def plan(connection: Connection): IO[VisibleWorldResponse] =
    HistoryTable.frame(connection, userId, saveId, tick)

object GetHistoryFrameAPIMessage:
  given Decoder[GetHistoryFrameAPIMessage] = deriveDecoder[GetHistoryFrameAPIMessage]
