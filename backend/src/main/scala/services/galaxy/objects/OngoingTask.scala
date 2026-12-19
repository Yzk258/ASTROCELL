package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class OngoingTask(
  id: String,
  kind: TaskKind,
  fromPlanetId: Int,
  toPlanetId: Int,
  initiatorCivId: Int,
  remainingTicks: Int,
  mineralPayload: Double,
  militaryPayload: Double
)

object OngoingTask:
  given Encoder[OngoingTask] = deriveEncoder[OngoingTask]
  given Decoder[OngoingTask] = deriveDecoder[OngoingTask]
