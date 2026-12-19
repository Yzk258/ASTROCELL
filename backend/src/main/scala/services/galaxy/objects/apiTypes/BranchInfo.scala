package services.galaxy.objects.apiTypes

import io.circe.Encoder
import io.circe.generic.semiauto.deriveEncoder
import services.galaxy.objects.{EndingType, SaveId}

final case class BranchInfo(
  saveId: SaveId, saveName: String, parentId: Option[SaveId], forkTick: Int,
  tick: Int, ending: Option[EndingType], firstRestorable: Int
)

object BranchInfo:
  given Encoder[BranchInfo] = deriveEncoder[BranchInfo]
