package services.galaxy.objects

import io.circe.{Decoder, Encoder, KeyDecoder, KeyEncoder}

enum ActionType:
  case RestAndDevelop, DeclareWar, TransferInternal, ProposeAlliance,
    TransferExternal, Colonize, BuildMilitary, RestoreEco, CulturalOutreach

object ActionType:
  def toString(v: ActionType): String = v match
    case RestAndDevelop   => "rest_and_develop"
    case DeclareWar       => "declare_war"
    case TransferInternal => "transfer_internal"
    case ProposeAlliance  => "propose_alliance"
    case TransferExternal => "transfer_external"
    case Colonize         => "colonize"
    case BuildMilitary    => "build_military"
    case RestoreEco       => "restore_eco"
    case CulturalOutreach => "cultural_outreach"

  def fromString(raw: String): Either[String, ActionType] = raw.trim.toLowerCase match
    case "rest_and_develop"  => Right(RestAndDevelop)
    case "declare_war"       => Right(DeclareWar)
    case "transfer_internal" => Right(TransferInternal)
    case "propose_alliance"  => Right(ProposeAlliance)
    case "transfer_external" => Right(TransferExternal)
    case "colonize"          => Right(Colonize)
    case "build_military"    => Right(BuildMilitary)
    case "restore_eco"       => Right(RestoreEco)
    case "cultural_outreach" => Right(CulturalOutreach)
    case other               => Left(s"Unsupported ActionType: $other")

  given Encoder[ActionType] = Encoder.encodeString.contramap(toString)
  given Decoder[ActionType] = Decoder.decodeString.emap(fromString)
  given KeyEncoder[ActionType] = KeyEncoder.encodeKeyString.contramap(toString)
  given KeyDecoder[ActionType] = KeyDecoder.instance(s => fromString(s).toOption)
