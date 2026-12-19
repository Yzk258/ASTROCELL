package services.galaxy.objects.apiTypes

import io.circe.Encoder
import io.circe.generic.semiauto.deriveEncoder
import scala.collection.mutable
import services.galaxy.objects.{Civilization, DiplomacyRelation, Planet, StarSystem}

final case class Observation[A](firstTick: Int, lastTick: Int, data: A)
object Observation:
  given [A: Encoder]: Encoder[Observation[A]] = deriveEncoder[Observation[A]]

final case class FieldGuide(
  startTick: Int, tick: Int,
  civilizations: List[Observation[Civilization]],
  systems: List[Observation[StarSystem]],
  planets: List[Observation[Planet]],
  relations: List[DiplomacyRelation]
)

object FieldGuide:
  given Encoder[FieldGuide] = deriveEncoder[FieldGuide]

  // Consume player views in chronological order, retaining only the last sighting per object.
  def collect(frames: Iterator[VisibleWorldResponse]): FieldGuide =
    val civilizations = mutable.LinkedHashMap.empty[Int, Observation[Civilization]]
    val systems = mutable.LinkedHashMap.empty[Int, Observation[StarSystem]]
    val planets = mutable.LinkedHashMap.empty[Int, Observation[Planet]]
    val relations = mutable.Map.empty[Int, DiplomacyRelation]
    var start = -1
    var tick = -1
    def observe[A](index: mutable.Map[Int, Observation[A]], id: Int, data: A): Unit =
      index(id) = Observation(index.get(id).fold(tick)(_.firstTick), tick, data)
    for frame <- frames do
      tick = frame.tick
      if start < 0 then start = tick
      val visible = frame.visiblePlanets.iterator.map(_.id).toSet
      frame.visiblePlanets.foreach(p => observe(planets, p.id, p))
      frame.visibleSystems.foreach(s => observe(systems, s.id, s))
      for civ <- frame.visibleCivilizations do
        observe(civilizations, civ.id, civ.copy(
          ownedPlanets = civ.ownedPlanets.filter(visible),
          homePlanetId = if planets.contains(civ.homePlanetId) then civ.homePlanetId else -1,
          destroyedByCivId = None, actionLogits = Map.empty))
        relations.remove(civ.id)
        frame.relations.find(r => (r.civA == frame.playerCivId && r.civB == civ.id) ||
          (r.civB == frame.playerCivId && r.civA == civ.id)).foreach(r => relations(civ.id) = r)
    FieldGuide(start, tick, civilizations.values.toList, systems.values.toList, planets.values.toList, relations.values.toList)
