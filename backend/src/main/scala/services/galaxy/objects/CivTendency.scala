package services.galaxy.objects

import io.circe.{Decoder, Encoder}

enum CivTendency:
  case Player, Expansionist, Diplomatic, Isolationist

object CivTendency:
  def toString(v: CivTendency): String = v match
    case Player       => "player"
    case Expansionist => "expansionist"
    case Diplomatic   => "diplomatic"
    case Isolationist => "isolationist"

  def fromString(raw: String): Either[String, CivTendency] = raw.trim.toLowerCase match
    case "player"       => Right(Player)
    case "expansionist" => Right(Expansionist)
    case "diplomatic"   => Right(Diplomatic)
    case "isolationist" => Right(Isolationist)
    case other          => Left(s"Unsupported CivTendency: $other")

  given Encoder[CivTendency] = Encoder.encodeString.contramap(toString)
  given Decoder[CivTendency] = Decoder.decodeString.emap(fromString)
