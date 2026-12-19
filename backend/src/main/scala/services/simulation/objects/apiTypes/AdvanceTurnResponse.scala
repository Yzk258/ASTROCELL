package services.simulation.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.galaxy.objects.TurnEvent
import services.galaxy.objects.apiTypes.VisibleWorldResponse

final case class AdvanceTurnResponse(
  world: VisibleWorldResponse,
  turnEvents: List[TurnEvent]
)

object AdvanceTurnResponse:
  given Encoder[AdvanceTurnResponse] = deriveEncoder[AdvanceTurnResponse]
  given Decoder[AdvanceTurnResponse] = deriveDecoder[AdvanceTurnResponse]
