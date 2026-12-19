package services.galaxy.objects

import io.circe.{Decoder, Encoder}

enum EndingType:
  case Dominion, Chaos, AsBefore, GrandUnity, UtopianIllusion, Poetry

object EndingType:
  def toString(v: EndingType): String = v match
    case Dominion        => "dominion"
    case Chaos           => "chaos"
    case AsBefore        => "as_before"
    case GrandUnity      => "grand_unity"
    case UtopianIllusion => "utopian_illusion"
    case Poetry          => "poetry"

  def fromString(raw: String): Either[String, EndingType] = raw.trim.toLowerCase match
    case "dominion"         => Right(Dominion)
    case "chaos"            => Right(Chaos)
    case "as_before"        => Right(AsBefore)
    case "grand_unity"      => Right(GrandUnity)
    case "utopian_illusion" => Right(UtopianIllusion)
    case "poetry"           => Right(Poetry)
    case other              => Left(s"Unsupported EndingType: $other")

  given Encoder[EndingType] = Encoder.encodeString.contramap(toString)
  given Decoder[EndingType] = Decoder.decodeString.emap(fromString)
