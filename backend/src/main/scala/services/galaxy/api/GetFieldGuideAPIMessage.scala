package services.galaxy.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.galaxy.objects.apiTypes.FieldGuide
import services.galaxy.tables.HistoryTable
import system.api.APIWithTokenMessage

final case class GetFieldGuideAPIMessage(userId: UserId, saveId: SaveId, tick: Int)
    extends APIWithTokenMessage[FieldGuide]:
  override def plan(connection: Connection): IO[FieldGuide] =
    HistoryTable.guide(connection, userId, saveId, tick)

object GetFieldGuideAPIMessage:
  given Decoder[GetFieldGuideAPIMessage] = deriveDecoder[GetFieldGuideAPIMessage]
