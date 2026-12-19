package services.galaxy.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.galaxy.objects.{
  Civilization,
  DiplomacyRelation,
  EndingType,
  FogSystemStub,
  HyperlaneEdge,
  OngoingTask,
  PendingRequest,
  Planet,
  SaveId,
  StarSystem,
  TurnEvent,
  WarSession
}

final case class VisibleWorldResponse(
  saveId: SaveId,
  saveName: String,
  universeSize: String,
  worldWidth: Double,
  worldHeight: Double,
  tick: Int,
  maxTicks: Int,
  isolationThreshold: Int,
  playerCivId: Int,
  visibleSystems: List[StarSystem],
  foggedSystems: List[FogSystemStub],
  visiblePlanets: List[Planet],
  visibleEdges: List[HyperlaneEdge],
  visibleCivilizations: List[Civilization],
  visibleTasks: List[OngoingTask],
  visibleWars: List[WarSession],
  incomingRequests: List[PendingRequest],
  outgoingRequests: List[PendingRequest],
  relations: List[DiplomacyRelation],
  recentEvents: List[TurnEvent],
  ending: Option[EndingType],
  isolationWarning: Boolean,
  totalPlanetCount: Int,
  revealedPlanetCount: Int
)

object VisibleWorldResponse:
  given Encoder[VisibleWorldResponse] = deriveEncoder[VisibleWorldResponse]
  given Decoder[VisibleWorldResponse] = deriveDecoder[VisibleWorldResponse]
