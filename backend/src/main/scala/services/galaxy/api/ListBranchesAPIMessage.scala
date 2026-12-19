package services.galaxy.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.galaxy.objects.apiTypes.BranchInfo
import services.galaxy.tables.BranchTable
import system.api.APIWithTokenMessage

final case class ListBranchesAPIMessage(userId: UserId, saveId: SaveId)
    extends APIWithTokenMessage[List[BranchInfo]]:
  override def plan(connection: Connection): IO[List[BranchInfo]] =
    BranchTable.list(connection,userId,saveId)

object ListBranchesAPIMessage:
  given Decoder[ListBranchesAPIMessage] = deriveDecoder[ListBranchesAPIMessage]
