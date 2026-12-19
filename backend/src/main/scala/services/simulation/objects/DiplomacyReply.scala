package services.simulation.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class DiplomacyReply(
  requestId: String,
  accept: Boolean
)

object DiplomacyReply:
  given Encoder[DiplomacyReply] = deriveEncoder[DiplomacyReply]
  given Decoder[DiplomacyReply] = deriveDecoder[DiplomacyReply]
