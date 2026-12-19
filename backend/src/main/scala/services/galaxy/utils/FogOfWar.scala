package services.galaxy.utils

import services.galaxy.objects.{FogSystemStub, Planet, WorldSnapshot}
import services.galaxy.objects.apiTypes.VisibleWorldResponse

object FogOfWar:

  /**
   * Computes visible planet IDs as the union of visibility sets of all player-owned planets:
   *   V_player = union_{p in P_player} V(p)
   * - Same-system rule: every planet in the same StarSystem as any player planet is visible.
   * - Cross-system rule: planets/systems connected via inter-system hyperlane (when techTier >= 2)
   *   or within playerCiv.visionRadius of any player planet are revealed.
   * Fog-of-war is the complement F_player = U \ V_player.
   */
  def computeVisiblePlanetIds(world: WorldSnapshot): Set[Int] =
    val playerCivOpt = world.civilizations.find(_.id == world.playerCivId)
    val playerPlanets = world.planets.filter(_.ownerCivId.contains(world.playerCivId))
    if world.ending.isDefined then world.planets.map(_.id).toSet
    else if playerPlanets.isEmpty || playerCivOpt.isEmpty then Set.empty
    else
      val playerCiv = playerCivOpt.get
      val ownedSystemIds = playerPlanets.map(_.systemId).toSet
      val planetById = world.planets.map(p => p.id -> p).toMap

      // 1. All planets in systems where player owns at least one planet
      val sameSystemVisible = world.planets.filter(p => ownedSystemIds.contains(p.systemId)).map(_.id).toSet

      // 2. Cross-system visibility by visionRadius or inter-system topology when techTier >= 2
      val radiusVisible = world.planets.collect {
        case candidate
            if playerPlanets.exists(p => math.hypot(p.x - candidate.x, p.y - candidate.y) <= playerCiv.visionRadius) =>
          candidate.id
      }.toSet

      val topologySystems: Set[Int] =
        if playerCiv.techTier >= 2 then
          world.edges.collect {
            case e if e.isInterSystem && sameSystemVisible.contains(e.fromPlanetId) =>
              planetById.get(e.toPlanetId).map(_.systemId)
            case e if e.isInterSystem && sameSystemVisible.contains(e.toPlanetId) =>
              planetById.get(e.fromPlanetId).map(_.systemId)
          }.flatten.toSet
        else Set.empty

      val topologyVisible = world.planets.filter(p => topologySystems.contains(p.systemId)).map(_.id).toSet

      // If any planet of a foreign system is seen within visionRadius, reveal that system's planets
      val partiallySeenSystems =
        world.planets.filter(p => radiusVisible.contains(p.id)).map(_.systemId).toSet
      val revealedSystemPlanets =
        world.planets.filter(p => partiallySeenSystems.contains(p.systemId)).map(_.id).toSet

      sameSystemVisible ++ radiusVisible ++ topologyVisible ++ revealedSystemPlanets

  def filterForPlayer(world: WorldSnapshot): VisibleWorldResponse =
    val visiblePlanetIds = computeVisiblePlanetIds(world)
    val visiblePlanets: List[Planet] = world.planets.filter(p => visiblePlanetIds.contains(p.id))
    val visibleSystemIds = visiblePlanets.map(_.systemId).toSet

    val visibleSystems = world.systems.filter(s => visibleSystemIds.contains(s.id))
    val foggedSystems = world.systems
      .filterNot(s => visibleSystemIds.contains(s.id))
      .map(s => FogSystemStub(s.id, s.x, s.y, s.morphology))

    val visibleEdges = world.edges.filter(e =>
      visiblePlanetIds.contains(e.fromPlanetId) || visiblePlanetIds.contains(e.toPlanetId)
    )

    val visibleCivIds =
      visiblePlanets.flatMap(_.ownerCivId).toSet + world.playerCivId
    val visibleCivs = world.civilizations.filter(c => visibleCivIds.contains(c.id))

    val visibleTasks = world.tasks.filter(t =>
      visiblePlanetIds.contains(t.fromPlanetId) || visiblePlanetIds.contains(t.toPlanetId)
    )
    val visibleWars = world.wars.filter(w =>
      visiblePlanetIds.contains(w.attackerPlanetId) || visiblePlanetIds.contains(w.defenderPlanetId)
    )
    val incomingRequests = world.pendingRequests.filter(_.toCivId == world.playerCivId)
    val visibleRelations = world.relations.filter(r =>
      r.civA == world.playerCivId || r.civB == world.playerCivId
    )

    VisibleWorldResponse(
      saveId = world.saveId,
      saveName = world.saveName,
      universeSize = world.universeSize,
      worldWidth = world.worldWidth,
      worldHeight = world.worldHeight,
      tick = world.tick,
      maxTicks = world.maxTicks,
      isolationThreshold = world.isolationThreshold,
      playerCivId = world.playerCivId,
      visibleSystems = visibleSystems,
      foggedSystems = foggedSystems,
      visiblePlanets = visiblePlanets,
      visibleEdges = visibleEdges,
      visibleCivilizations = visibleCivs,
      visibleTasks = visibleTasks,
      visibleWars = visibleWars,
      incomingRequests = incomingRequests,
      outgoingRequests = world.pendingRequests.filter(r =>
        r.fromCivId == world.playerCivId &&
          visiblePlanetIds.contains(r.fromPlanetId) && visiblePlanetIds.contains(r.toPlanetId)
      ),
      relations = visibleRelations,
      recentEvents = world.recentEvents.filter(e =>
        e.sourcePlanetId.forall(visiblePlanetIds.contains) && e.targetPlanetId.forall(visiblePlanetIds.contains)),
      ending = world.ending,
      isolationWarning = world.isolationWarning,
      totalPlanetCount = world.planets.size,
      revealedPlanetCount = visiblePlanets.size
    )
