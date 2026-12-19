package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class WorldSnapshot(
  saveId: SaveId,
  saveName: String,
  worldSeed: Long,
  universeSize: String,
  worldWidth: Double,
  worldHeight: Double,
  tick: Int,
  maxTicks: Int,
  isolationThreshold: Int,
  playerCivId: Int,
  systems: List[StarSystem],
  planets: List[Planet],
  edges: List[HyperlaneEdge],
  civilizations: List[Civilization],
  tasks: List[OngoingTask],
  wars: List[WarSession],
  pendingRequests: List[PendingRequest],
  relations: List[DiplomacyRelation],
  recentEvents: List[TurnEvent],
  ending: Option[EndingType],
  isolationWarning: Boolean
)

object WorldSnapshot:
  given Encoder[WorldSnapshot] = deriveEncoder[WorldSnapshot]
  given Decoder[WorldSnapshot] = deriveDecoder[WorldSnapshot]
