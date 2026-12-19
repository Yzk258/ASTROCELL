package services.galaxy.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.galaxy.objects.SaveId

final case class DeleteSaveResponse(deleted: Boolean, saveId: SaveId)

object DeleteSaveResponse:
  given Encoder[DeleteSaveResponse] = deriveEncoder[DeleteSaveResponse]
  given Decoder[DeleteSaveResponse] = deriveDecoder[DeleteSaveResponse]
