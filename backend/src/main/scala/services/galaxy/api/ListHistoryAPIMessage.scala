package services.galaxy.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.galaxy.objects.apiTypes.HistoryEntry
import services.galaxy.tables.HistoryTable
import system.api.APIWithTokenMessage

final case class ListHistoryAPIMessage(userId: UserId, saveId: SaveId)
    extends APIWithTokenMessage[List[HistoryEntry]]:
  override def plan(connection: Connection): IO[List[HistoryEntry]] =
    HistoryTable.list(connection, userId, saveId)

object ListHistoryAPIMessage:
  given Decoder[ListHistoryAPIMessage] = deriveDecoder[ListHistoryAPIMessage]
