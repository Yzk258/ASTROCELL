package services.galaxy.objects

import io.circe.{Decoder, Encoder}

final case class SaveId(value: String)

object SaveId:
  given Encoder[SaveId] = Encoder.encodeString.contramap(_.value)
  given Decoder[SaveId] = Decoder.decodeString.map(SaveId.apply)
