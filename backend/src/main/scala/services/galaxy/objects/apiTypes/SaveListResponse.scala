package services.galaxy.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.galaxy.objects.SaveSummary

final case class SaveListResponse(saves: List[SaveSummary])

object SaveListResponse:
  given Encoder[SaveListResponse] = deriveEncoder[SaveListResponse]
  given Decoder[SaveListResponse] = deriveDecoder[SaveListResponse]
