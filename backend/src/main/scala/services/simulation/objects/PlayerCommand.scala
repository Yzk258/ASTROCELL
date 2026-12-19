package services.simulation.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.galaxy.objects.ActionType

final case class PlayerCommand(
  planetId: Int,
  action: ActionType,
  targetPlanetId: Option[Int] = None,
  mineralAmount: Option[Double] = None,
  militaryAmount: Option[Double] = None
)

object PlayerCommand:
  given Encoder[PlayerCommand] = deriveEncoder[PlayerCommand]
  given Decoder[PlayerCommand] = deriveDecoder[PlayerCommand]
