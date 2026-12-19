package services.galaxy.objects

import io.circe.{Decoder, Encoder}

enum RelationType:
  case Uncontacted, Contacted, Allied, War, Subjugated

object RelationType:
  def toString(v: RelationType): String = v match
    case Uncontacted => "uncontacted"
    case Contacted   => "contacted"
    case Allied      => "allied"
    case War         => "war"
    case Subjugated  => "subjugated"

  def fromString(raw: String): Either[String, RelationType] = raw.trim.toLowerCase match
    case "uncontacted" => Right(Uncontacted)
    case "contacted"   => Right(Contacted)
    case "allied"      => Right(Allied)
    case "war"         => Right(War)
    case "subjugated"  => Right(Subjugated)
    case other         => Left(s"Unsupported RelationType: $other")

  given Encoder[RelationType] = Encoder.encodeString.contramap(toString)
  given Decoder[RelationType] = Decoder.decodeString.emap(fromString)
