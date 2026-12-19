package services.galaxy.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.galaxy.objects.apiTypes.VisibleWorldResponse
import services.galaxy.tables.BranchTable
import system.api.APIWithTokenMessage

final case class ForkBranchAPIMessage(userId: UserId, saveId: SaveId, tick: Int, name: String)
    extends APIWithTokenMessage[VisibleWorldResponse]:
  override def plan(connection: Connection): IO[VisibleWorldResponse] =
    BranchTable.fork(connection,userId,saveId,tick,name)

object ForkBranchAPIMessage:
  given Decoder[ForkBranchAPIMessage] = deriveDecoder[ForkBranchAPIMessage]
