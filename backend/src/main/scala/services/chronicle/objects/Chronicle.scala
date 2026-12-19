package services.chronicle.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class Chronicle(
  id: String, tick: Int, startTick: Int, reasons: List[String], facts: List[String],
  status: String, title: String, text: String, mood: String,
  aiText: Boolean, illustrated: Boolean, notice: String, attempts: Int
)
object Chronicle:
  given Encoder[Chronicle] = deriveEncoder
  given Decoder[Chronicle] = deriveDecoder
