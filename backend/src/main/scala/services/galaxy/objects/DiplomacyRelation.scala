package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class DiplomacyRelation(
  civA: Int,
  civB: Int,
  relation: RelationType,
  favorability: Double
)

object DiplomacyRelation:
  given Encoder[DiplomacyRelation] = deriveEncoder[DiplomacyRelation]
  given Decoder[DiplomacyRelation] = deriveDecoder[DiplomacyRelation]
