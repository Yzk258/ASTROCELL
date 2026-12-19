package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class HyperlaneEdge(
  id: Int,
  fromPlanetId: Int,
  toPlanetId: Int,
  isInterSystem: Boolean,
  weight: Double
)

object HyperlaneEdge:
  given Encoder[HyperlaneEdge] = deriveEncoder[HyperlaneEdge]
  given Decoder[HyperlaneEdge] = deriveDecoder[HyperlaneEdge]
