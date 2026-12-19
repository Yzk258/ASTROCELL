package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class TurnEvent(
  tick: Int,
  kind: String,
  sourcePlanetId: Option[Int],
  targetPlanetId: Option[Int],
  summary: String,
  milestone: Option[String] = None
)

object TurnEvent:
  given Encoder[TurnEvent] = deriveEncoder[TurnEvent]
  given Decoder[TurnEvent] = deriveDecoder[TurnEvent]
