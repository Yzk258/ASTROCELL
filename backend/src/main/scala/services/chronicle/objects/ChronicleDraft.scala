package services.chronicle.objects

import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder

final case class ChronicleDraft(era_title: String, chronicle_text: String, image_prompt: String, mood: String)
object ChronicleDraft:
  given Decoder[ChronicleDraft] = deriveDecoder
