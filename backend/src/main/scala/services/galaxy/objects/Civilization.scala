package services.galaxy.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}

final case class Civilization(
  id: Int,
  name: String,
  color: String,
  tendency: CivTendency,
  homePlanetId: Int,
  isAlive: Boolean,
  hasEverContacted: Boolean,
  actionLogits: Map[ActionType, Double],
  techTier: Int,
  visionRadius: Double,
  influenceRadius: Double,
  growthRate: Double,
  totalEnergy: Double,
  culturePower: Double,
  ownedPlanets: List[Int],
  destroyedByCivId: Option[Int],
  wasBetrayedByAlly: Boolean
)

object Civilization:
  given Encoder[Civilization] = deriveEncoder[Civilization]
  given Decoder[Civilization] = deriveDecoder[Civilization]
