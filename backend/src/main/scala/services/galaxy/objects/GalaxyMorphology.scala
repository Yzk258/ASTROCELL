package services.galaxy.objects

import io.circe.{Decoder, Encoder}

enum GalaxyMorphology:
  case Spiral, Ring, Elliptical

object GalaxyMorphology:
  def toString(v: GalaxyMorphology): String = v match
    case Spiral     => "spiral"
    case Ring       => "ring"
    case Elliptical => "elliptical"

  def fromString(raw: String): Either[String, GalaxyMorphology] = raw.trim.toLowerCase match
    case "spiral"     => Right(Spiral)
    case "ring"       => Right(Ring)
    case "elliptical" => Right(Elliptical)
    case other        => Left(s"Unsupported GalaxyMorphology: $other")

  given Encoder[GalaxyMorphology] = Encoder.encodeString.contramap(toString)
  given Decoder[GalaxyMorphology] = Decoder.decodeString.emap(fromString)
