package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class Planet(
  id: Int,
  name: String,
  x: Double,
  y: Double,
  systemId: Int,
  state: PlanetState,
  ownerCivId: Option[Int],
  isHomeworld: Boolean,
  isAutoManaged: Boolean,
  mineral: Double,
  environment: Double,
  wealth: Double,
  techLevel: Double,
  development: Double,
  stability: Double,
  militaryPower: Double
)

object Planet:
  given Encoder[Planet] = deriveEncoder[Planet]
  given Decoder[Planet] = deriveDecoder[Planet]
