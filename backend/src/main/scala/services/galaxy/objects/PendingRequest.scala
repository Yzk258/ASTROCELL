package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class PendingRequest(
  id: String,
  fromCivId: Int,
  toCivId: Int,
  fromPlanetId: Int,
  toPlanetId: Int,
  kind: String,
  mineralAmount: Double,
  militaryAmount: Double,
  createdTick: Int
)

object PendingRequest:
  given Encoder[PendingRequest] = deriveEncoder[PendingRequest]
  given Decoder[PendingRequest] = deriveDecoder[PendingRequest]
