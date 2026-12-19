package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class WarSession(
  id: String,
  attackerPlanetId: Int,
  defenderPlanetId: Int,
  attackerCivId: Int,
  defenderCivId: Int,
  startedTick: Int,
  wasAlliedBefore: Boolean
)

object WarSession:
  given Encoder[WarSession] = deriveEncoder[WarSession]
  given Decoder[WarSession] = deriveDecoder[WarSession]
