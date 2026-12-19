package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

/** Shrouded system silhouette returned for systems inside the fog-of-war complement F_player */
final case class FogSystemStub(
  id: Int,
  x: Double,
  y: Double,
  morphology: GalaxyMorphology
)

object FogSystemStub:
  given Encoder[FogSystemStub] = deriveEncoder[FogSystemStub]
  given Decoder[FogSystemStub] = deriveDecoder[FogSystemStub]
