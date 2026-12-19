package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class StarSystem(
  id: Int,
  name: String,
  x: Double,
  y: Double,
  morphology: GalaxyMorphology,
  planetIds: List[Int],
  dominantCivId: Option[Int],
  isContested: Boolean,
  systemHazard: Double
)

object StarSystem:
  given Encoder[StarSystem] = deriveEncoder[StarSystem]
  given Decoder[StarSystem] = deriveDecoder[StarSystem]
