package services.galaxy.objects

import io.circe.{Decoder, Encoder}

enum PlanetState:
  case Void, Barren, Primitive, ActiveCiv, Ruins

object PlanetState:
  def toString(v: PlanetState): String = v match
    case Void      => "void"
    case Barren    => "barren"
    case Primitive => "primitive"
    case ActiveCiv => "active_civ"
    case Ruins     => "ruins"

  def fromString(raw: String): Either[String, PlanetState] = raw.trim.toLowerCase match
    case "void"       => Right(Void)
    case "barren"     => Right(Barren)
    case "primitive"  => Right(Primitive)
    case "active_civ" => Right(ActiveCiv)
    case "ruins"      => Right(Ruins)
    case other        => Left(s"Unsupported PlanetState: $other")

  given Encoder[PlanetState] = Encoder.encodeString.contramap(toString)
  given Decoder[PlanetState] = Decoder.decodeString.emap(fromString)
