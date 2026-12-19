package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class SaveSummary(
  saveId: SaveId,
  saveName: String,
  tick: Int,
  ending: Option[EndingType],
  updatedAt: Long
)

object SaveSummary:
  given Encoder[SaveSummary] = deriveEncoder[SaveSummary]
  given Decoder[SaveSummary] = deriveDecoder[SaveSummary]
