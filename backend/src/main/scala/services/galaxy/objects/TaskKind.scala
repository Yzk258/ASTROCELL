package services.galaxy.objects

import io.circe.{Decoder, Encoder}

enum TaskKind:
  case TransferInternal, TransferExternal, Colonize

object TaskKind:
  def toString(v: TaskKind): String = v match
    case TransferInternal => "transfer_internal"
    case TransferExternal => "transfer_external"
    case Colonize         => "colonize"

  def fromString(raw: String): Either[String, TaskKind] = raw.trim.toLowerCase match
    case "transfer_internal" => Right(TransferInternal)
    case "transfer_external" => Right(TransferExternal)
    case "colonize"          => Right(Colonize)
    case other               => Left(s"Unsupported TaskKind: $other")

  given Encoder[TaskKind] = Encoder.encodeString.contramap(toString)
  given Decoder[TaskKind] = Decoder.decodeString.emap(fromString)
