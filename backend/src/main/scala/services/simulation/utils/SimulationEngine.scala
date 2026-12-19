package services.simulation.utils

import services.galaxy.objects.{
  ActionType,
  CivTendency,
  Civilization,
  DiplomacyRelation,
  EndingType,
  OngoingTask,
  PendingRequest,
  Planet,
  PlanetState,
  RelationType,
  StarSystem,
  TaskKind,
  TurnEvent,
  WarSession,
  WorldSnapshot
}
import services.galaxy.utils.FogOfWar
import services.simulation.objects.{DiplomacyReply, PlayerCommand}

import java.util.UUID
import scala.collection.mutable
import scala.util.Random

object SimulationEngine:

  private def clamp(v: Double, lo: Double = 0.0, hi: Double = 100.0): Double =
    math.round(math.max(lo, math.min(hi, v)) * 10.0) / 10.0

  private def relationKey(a: Int, b: Int): (Int, Int) =
    if a < b then (a, b) else (b, a)

  /**
   * Executes one deterministic tick of the Stellar Cellular Automaton:
   * 1. Settle maturing OngoingTasks (transfers & colonization with concurrent conflict arbitration)
   * 2. Resolve previous tick's PendingRequests (player replies + AI probability sampling)
   * 3. Execute active planet commands (player manual + player auto-managed + AI logits sampling)
   * 4. Tick ongoing WarSessions (attrition, probabilistic resolution, occupation & betrayal tracking)
   * 5. Evolve Primitive/Ruins planets, refresh StarSystem & Civilization aggregates, contact detection
   * 6. Evaluate the 6-Ending Decision Tree + Tick 30 isolation warning
   */
  private[simulation] def advance(
    world: WorldSnapshot,
    playerCommands: List[PlayerCommand],
    diplomacyReplies: List[DiplomacyReply]
  ): (WorldSnapshot, List[TurnEvent]) =
    // Build once per turn. Dense worlds have thousands of lanes and many AI target queries.
    val lanes = world.edges.iterator.map(e => relationKey(e.fromPlanetId,e.toPlanetId) -> e.weight).toMap
    def travelTicks(from: Planet,to: Planet): Int =
      val dist = lanes.getOrElse(relationKey(from.id,to.id),math.hypot(from.x-to.x,from.y-to.y))
      val speed = 60.0 + from.techLevel * 1.4
      math.max(1,math.min(6,math.ceil(dist/speed).toInt))

    val nextTick = world.tick + 1
    val rng = new Random(world.worldSeed ^ (nextTick.toLong * 6364136223846793005L))
    val events = mutable.ListBuffer.empty[TurnEvent]

    val planetMap = mutable.Map.from(world.planets.map(p => p.id -> p))
    val civMap = mutable.Map.from(world.civilizations.map(c => c.id -> c))
    val relMap = mutable.Map.from(world.relations.map(r => relationKey(r.civA, r.civB) -> r))
    val wars = mutable.ListBuffer.from(world.wars)
    val nextTasks = mutable.ListBuffer.empty[OngoingTask]
    val nextRequests = mutable.ListBuffer.empty[PendingRequest]

    def getRel(a: Int, b: Int): DiplomacyRelation =
      val k = relationKey(a, b)
      relMap.getOrElseUpdate(k, DiplomacyRelation(k._1, k._2, RelationType.Uncontacted, 0.0))

    def setRel(r: DiplomacyRelation): Unit =
      relMap.update(relationKey(r.civA, r.civB), r)

    // ---------------------------------------------------------
    // 1. Settle OngoingTasks (decrement remainingTicks; resolve at 0)
    // ---------------------------------------------------------
    val maturingColonize = mutable.Map.empty[Int, mutable.ListBuffer[OngoingTask]]
    for task <- world.tasks do
      val rem = task.remainingTicks - 1
      if rem > 0 then nextTasks += task.copy(remainingTicks = rem)
      else
        task.kind match
          case TaskKind.Colonize =>
            maturingColonize.getOrElseUpdate(task.toPlanetId, mutable.ListBuffer.empty) += task
          case TaskKind.TransferInternal | TaskKind.TransferExternal =>
            val fromP = planetMap(task.fromPlanetId)
            val toP = planetMap(task.toPlanetId)
            val validTarget =
              toP.state == PlanetState.ActiveCiv && (
                (task.kind == TaskKind.TransferInternal && toP.ownerCivId.contains(task.initiatorCivId)) ||
                  (task.kind == TaskKind.TransferExternal && toP.ownerCivId.isDefined)
              )
            if validTarget then
              planetMap.update(
                toP.id,
                toP.copy(
                  mineral = clamp(toP.mineral + task.mineralPayload),
                  militaryPower = clamp(toP.militaryPower + task.militaryPayload)
                )
              )
              if task.kind == TaskKind.TransferExternal then
                toP.ownerCivId.foreach { targetCiv =>
                  val r = getRel(task.initiatorCivId, targetCiv)
                  setRel(r.copy(favorability = clamp(r.favorability + 8.0, -100.0, 100.0)))
                }
              events += TurnEvent(
                nextTick,
                "transfer",
                Some(fromP.id),
                Some(toP.id),
                s"${fromP.name} 运往 ${toP.name} 的物资已送达（矿产 +${task.mineralPayload.toInt}，军力 +${task.militaryPayload.toInt}）。"
              )
            else
              // Interrupted: return 70% to source
              planetMap.update(
                fromP.id,
                fromP.copy(
                  mineral = clamp(fromP.mineral + task.mineralPayload * 0.7),
                  militaryPower = clamp(fromP.militaryPower + task.militaryPayload * 0.7)
                )
              )
              events += TurnEvent(
                nextTick,
                "transfer",
                Some(fromP.id),
                Some(toP.id),
                s"目标 ${toP.name} 易主或毁灭，运送中断，70% 物资折损退回 ${fromP.name}。"
              )

    // Arbitrate concurrent colonization on the same target planet
    for (targetId, contenders) <- maturingColonize do
      val target = planetMap(targetId)
      if target.ownerCivId.isEmpty && target.state != PlanetState.ActiveCiv then
        val winner = contenders.maxBy(t => t.militaryPayload + planetMap(t.fromPlanetId).techLevel * 0.5)
        val civ = civMap(winner.initiatorCivId)
        planetMap.update(
          targetId,
          target.copy(
            state = PlanetState.ActiveCiv,
            ownerCivId = Some(civ.id),
            isAutoManaged = civ.id != world.playerCivId,
            environment = clamp(math.max(target.environment, 45.0)),
            wealth = 24.0,
            techLevel = clamp(planetMap(winner.fromPlanetId).techLevel * 0.65),
            development = 100.0,
            stability = 65.0,
            militaryPower = clamp(math.max(12.0, winner.militaryPayload))
          )
        )
        events += TurnEvent(
          nextTick,
          "colonize",
          Some(winner.fromPlanetId),
          Some(targetId),
          s"${civ.name} 成功拓荒殖民 ${target.name}，建立新殖民地。"
        )
        // Refund 50% to losing contenders
        contenders.filterNot(_.id == winner.id).foreach { loser =>
          val src = planetMap(loser.fromPlanetId)
          planetMap.update(src.id, src.copy(wealth = clamp(src.wealth + 10.0)))
        }

    // ---------------------------------------------------------
    // 2. Resolve previous tick's PendingRequests (1-tick delayed diplomacy)
    // ---------------------------------------------------------
    val replyById = diplomacyReplies.map(r => r.requestId -> r.accept).toMap
    for req <- world.pendingRequests do
      val toCiv = civMap(req.toCivId)
      val fromCiv = civMap(req.fromCivId)
      if toCiv.isAlive && fromCiv.isAlive then
        val rel = getRel(req.fromCivId, req.toCivId)
        val accepted: Boolean =
          if req.toCivId == world.playerCivId then replyById.getOrElse(req.id, false)
          else
            val baseProb = toCiv.tendency match
              case CivTendency.Diplomatic   => 0.72
              case CivTendency.Isolationist => 0.35
              case CivTendency.Expansionist => 0.22
              case CivTendency.Player       => 0.50
            val favBonus = rel.favorability / 200.0
            rng.nextDouble() < math.max(0.05, math.min(0.95, baseProb + favBonus))

        if accepted then
          if req.kind == "alliance" then
            setRel(rel.copy(relation = RelationType.Allied, favorability = clamp(rel.favorability + 20.0, -100.0, 100.0)))
            events += TurnEvent(
              nextTick,
              "diplomacy",
              Some(req.fromPlanetId),
              Some(req.toPlanetId),
              s"${toCiv.name} 接受了 ${fromCiv.name} 的建交照会，双方文明正式建交！",
              Option.when(req.fromCivId == world.playerCivId || req.toCivId == world.playerCivId)("alliance")
            )
          else
            val fromP = planetMap(req.fromPlanetId)
            val toP = planetMap(req.toPlanetId)
            val minSend = math.min(req.mineralAmount, fromP.mineral)
            val milSend = math.min(req.militaryAmount, fromP.militaryPower)
            planetMap.update(
              fromP.id,
              fromP.copy(mineral = clamp(fromP.mineral - minSend), militaryPower = clamp(fromP.militaryPower - milSend))
            )
            nextTasks += OngoingTask(
              id = UUID.randomUUID().toString,
              kind = TaskKind.TransferExternal,
              fromPlanetId = fromP.id,
              toPlanetId = toP.id,
              initiatorCivId = fromCiv.id,
              remainingTicks = travelTicks(fromP, toP),
              mineralPayload = minSend,
              militaryPayload = milSend
            )
            events += TurnEvent(
              nextTick,
              "transfer",
              Some(fromP.id),
              Some(toP.id),
              s"${toCiv.name} 同意与 ${fromCiv.name} 互通物资，运输舰队已启航。"
            )
        else
          events += TurnEvent(
            nextTick,
            "diplomacy",
            Some(req.fromPlanetId),
            Some(req.toPlanetId),
            s"${toCiv.name} 婉拒了 ${fromCiv.name} 的${if req.kind == "alliance" then "建交" else "物资互助"}请求。"
          )

    // ---------------------------------------------------------
    // 3. Execute Active Planet Actions (Manual + Auto-Managed + AI)
    // ---------------------------------------------------------
    val cmdByPlanet = playerCommands.map(c => c.planetId -> c).toMap
    val activePlanetIdsInWar = wars.flatMap(w => List(w.attackerPlanetId, w.defenderPlanetId)).toSet

    def reachableTargets(from: Planet, civ: Civilization): List[Planet] =
      planetMap.values.filter { target =>
        if target.id == from.id || target.state == PlanetState.Void then false
        else if target.systemId == from.systemId then true
        else
          civ.techTier >= 2 && (
            lanes.contains(relationKey(from.id,target.id)) ||
              math.hypot(from.x - target.x, from.y - target.y) <= civ.influenceRadius
          )
      }.toList

    def sampleAutoCommand(p: Planet, civ: Civilization): PlayerCommand =
      val inWar = activePlanetIdsInWar.contains(p.id)
      val targets = reachableTargets(p, civ)
      val foreignTargets = targets.filter(t => t.ownerCivId.exists(_ != civ.id) && t.state == PlanetState.ActiveCiv)
      val unownedTargets = targets.filter(t => t.ownerCivId.isEmpty && (t.state == PlanetState.Barren || t.state == PlanetState.Primitive))
      val ownTargets = targets.filter(t => t.ownerCivId.contains(civ.id))

      // Contextual weights combining civ.actionLogits with local planet needs
      val weighted = mutable.ListBuffer.empty[(PlayerCommand, Double)]
      weighted += (PlayerCommand(p.id, ActionType.RestAndDevelop) -> civ.actionLogits.getOrElse(ActionType.RestAndDevelop, 1.5))
      if p.environment < 55 && p.wealth >= 10 then
        weighted += (PlayerCommand(p.id, ActionType.RestoreEco) -> (civ.actionLogits.getOrElse(ActionType.RestoreEco, 1.2) * (if p.environment < 35 then 2.4 else 1.2)))
      if p.wealth >= 12 && p.environment >= 20 then
        weighted += (PlayerCommand(p.id, ActionType.BuildMilitary) -> (civ.actionLogits.getOrElse(ActionType.BuildMilitary, 1.0) * (if inWar then 2.2 else 1.0)))
      if !inWar && unownedTargets.nonEmpty && p.wealth >= 22 && p.environment >= 25 then
        val best = unownedTargets.maxBy(_.mineral)
        weighted += (PlayerCommand(p.id, ActionType.Colonize, Some(best.id)) -> civ.actionLogits.getOrElse(ActionType.Colonize, 1.0))
      if !inWar && foreignTargets.nonEmpty then
        val target = foreignTargets(rng.nextInt(foreignTargets.size))
        val targetCivId = target.ownerCivId.get
        val rel = getRel(civ.id, targetCivId)
        if rel.relation == RelationType.Contacted then
          weighted += (PlayerCommand(p.id, ActionType.ProposeAlliance, Some(target.id)) -> civ.actionLogits.getOrElse(ActionType.ProposeAlliance, 0.8))
        if rel.relation == RelationType.Allied && p.mineral >= 25 then
          weighted += (PlayerCommand(p.id, ActionType.TransferExternal, Some(target.id), Some(10.0), Some(0.0)) -> civ.actionLogits.getOrElse(ActionType.TransferExternal, 0.7))
        if p.wealth >= 10 && rel.relation != RelationType.War && rel.relation != RelationType.Subjugated then
          weighted += (PlayerCommand(p.id, ActionType.CulturalOutreach, Some(target.id)) -> civ.actionLogits.getOrElse(ActionType.CulturalOutreach, 0.8))
        if p.militaryPower >= 30 && rel.relation != RelationType.Subjugated then
          val warWeight = civ.actionLogits.getOrElse(ActionType.DeclareWar, 0.3) * (if rel.relation == RelationType.Allied then 0.15 else 1.0)
          weighted += (PlayerCommand(p.id, ActionType.DeclareWar, Some(target.id)) -> warWeight)
      if !inWar && ownTargets.nonEmpty && p.mineral >= 40 then
        val needy = ownTargets.minBy(_.mineral)
        if needy.mineral + 15 < p.mineral then
          weighted += (PlayerCommand(p.id, ActionType.TransferInternal, Some(needy.id), Some(12.0), Some(4.0)) -> civ.actionLogits.getOrElse(ActionType.TransferInternal, 0.8))

      val totalW = weighted.map(_._2).sum
      var pick = rng.nextDouble() * totalW
      weighted.find { case (_, w) =>
        pick -= w
        pick <= 0
      }.map(_._1).getOrElse(PlayerCommand(p.id, ActionType.RestAndDevelop))

    // Snapshot of active planets before action mutation (read-old, write-new)
    val snapshotPlanets = planetMap.values.filter(_.state == PlanetState.ActiveCiv).toList.sortBy(_.id)
    for oldP <- snapshotPlanets do
      oldP.ownerCivId.flatMap(civMap.get).filter(_.isAlive).foreach { civ =>
        val cmd =
          if civ.id == world.playerCivId && !oldP.isAutoManaged then
            cmdByPlanet.getOrElse(oldP.id, PlayerCommand(oldP.id, ActionType.RestAndDevelop))
          else sampleAutoCommand(oldP, civ)

        val curP = planetMap(oldP.id)
        val inWar = activePlanetIdsInWar.contains(curP.id)

        cmd.action match
          case ActionType.RestAndDevelop =>
            planetMap.update(
              curP.id,
              curP.copy(
                wealth = clamp(curP.wealth + 8.0 + curP.mineral * 0.06),
                techLevel = clamp(curP.techLevel + 3.2),
                environment = clamp(curP.environment - 2.2),
                mineral = clamp(curP.mineral - 1.2)
              )
            )
            if civ.id == world.playerCivId then
              events += TurnEvent(nextTick, "develop", Some(curP.id), None, s"${curP.name} 静养民生：财力与科技稳步提升。")

          case ActionType.BuildMilitary =>
            if curP.wealth >= 10 && curP.environment >= 8 then
              val gain = 6.0 + curP.techLevel * 0.14
              planetMap.update(
                curP.id,
                curP.copy(
                  wealth = clamp(curP.wealth - 10.0),
                  environment = clamp(curP.environment - 4.0),
                  mineral = clamp(curP.mineral - 3.0),
                  militaryPower = clamp(curP.militaryPower + gain)
                )
              )
              val updatedLogits = civ.actionLogits.updated(ActionType.DeclareWar, civ.actionLogits.getOrElse(ActionType.DeclareWar, 0.5) + 0.05)
              civMap.update(civ.id, civ.copy(actionLogits = updatedLogits))
              if civ.id == world.playerCivId then
                events += TurnEvent(nextTick, "military", Some(curP.id), None, s"${curP.name} 整军备战：驻守战力 +${gain.toInt}。")

          case ActionType.RestoreEco =>
            if curP.wealth >= 8 then
              val gain = 7.0 + curP.techLevel * 0.12
              planetMap.update(
                curP.id,
                curP.copy(
                  wealth = clamp(curP.wealth - 8.0),
                  environment = clamp(curP.environment + gain),
                  stability = clamp(curP.stability + 3.0)
                )
              )
              val updatedLogits = civ.actionLogits.updated(ActionType.RestoreEco, civ.actionLogits.getOrElse(ActionType.RestoreEco, 1.0) + 0.05)
              civMap.update(civ.id, civ.copy(actionLogits = updatedLogits))
              if civ.id == world.playerCivId then
                events += TurnEvent(nextTick, "eco", Some(curP.id), None, s"${curP.name} 生态修复：环境 +${gain.toInt}，稳定度回升。")

          case ActionType.Colonize if !inWar =>
            cmd.targetPlanetId.flatMap(planetMap.get).foreach { target =>
              val canColonizeRuins = target.state == PlanetState.Ruins && civ.techTier >= 3 && curP.wealth >= 30
              val canColonizeNormal = (target.state == PlanetState.Barren || target.state == PlanetState.Primitive) && curP.wealth >= 20
              if target.ownerCivId.isEmpty && (canColonizeNormal || canColonizeRuins) then
                val costW = if target.state == PlanetState.Ruins then 30.0 else 20.0
                planetMap.update(
                  curP.id,
                  curP.copy(wealth = clamp(curP.wealth - costW), environment = clamp(curP.environment - 4.0))
                )
                val dur = travelTicks(curP, target)
                nextTasks += OngoingTask(
                  id = UUID.randomUUID().toString,
                  kind = TaskKind.Colonize,
                  fromPlanetId = curP.id,
                  toPlanetId = target.id,
                  initiatorCivId = civ.id,
                  remainingTicks = dur,
                  mineralPayload = 0.0,
                  militaryPayload = math.min(12.0, curP.militaryPower * 0.3)
                )
                events += TurnEvent(nextTick, "colonize", Some(curP.id), Some(target.id), s"${curP.name} 向 ${target.name} 派出拓荒舰队（预计 $dur 回合到达）。")
            }

          case ActionType.TransferInternal if !inWar =>
            cmd.targetPlanetId.flatMap(planetMap.get).foreach { target =>
              if target.ownerCivId.contains(civ.id) && target.id != curP.id then
                val minSend = math.min(cmd.mineralAmount.getOrElse(10.0), curP.mineral)
                val milSend = math.min(cmd.militaryAmount.getOrElse(5.0), curP.militaryPower)
                if minSend > 0 || milSend > 0 then
                  planetMap.update(
                    curP.id,
                    curP.copy(mineral = clamp(curP.mineral - minSend), militaryPower = clamp(curP.militaryPower - milSend))
                  )
                  val dur = travelTicks(curP, target)
                  nextTasks += OngoingTask(
                    id = UUID.randomUUID().toString,
                    kind = TaskKind.TransferInternal,
                    fromPlanetId = curP.id,
                    toPlanetId = target.id,
                    initiatorCivId = civ.id,
                    remainingTicks = dur,
                    mineralPayload = minSend,
                    militaryPayload = milSend
                  )
                  events += TurnEvent(nextTick, "transfer", Some(curP.id), Some(target.id), s"${curP.name} 向同盟星 ${target.name} 调拨物资（预计 $dur 回合送达）。")
            }

          case ActionType.ProposeAlliance =>
            cmd.targetPlanetId.flatMap(planetMap.get).flatMap(_.ownerCivId).foreach { targetCivId =>
              if targetCivId != civ.id then
                val rel = getRel(civ.id, targetCivId)
                if rel.relation != RelationType.Allied && rel.relation != RelationType.War then
                  nextRequests += PendingRequest(
                    id = UUID.randomUUID().toString,
                    fromCivId = civ.id,
                    toCivId = targetCivId,
                    fromPlanetId = curP.id,
                    toPlanetId = cmd.targetPlanetId.get,
                    kind = "alliance",
                    mineralAmount = 0.0,
                    militaryAmount = 0.0,
                    createdTick = nextTick
                  )
                  events += TurnEvent(nextTick, "diplomacy", Some(curP.id), cmd.targetPlanetId, s"${civ.name} 向 ${civMap(targetCivId).name} 发出建交照会（下回合答复）。")
            }

          case ActionType.TransferExternal if !inWar =>
            cmd.targetPlanetId.flatMap(planetMap.get).foreach { target =>
              target.ownerCivId.filter(_ != civ.id).foreach { targetCivId =>
                nextRequests += PendingRequest(
                  id = UUID.randomUUID().toString,
                  fromCivId = civ.id,
                  toCivId = targetCivId,
                  fromPlanetId = curP.id,
                  toPlanetId = target.id,
                  kind = "transfer_external",
                  mineralAmount = math.min(cmd.mineralAmount.getOrElse(10.0), curP.mineral),
                  militaryAmount = math.min(cmd.militaryAmount.getOrElse(0.0), curP.militaryPower),
                  createdTick = nextTick
                )
                events += TurnEvent(nextTick, "transfer", Some(curP.id), Some(target.id), s"${civ.name} 向 ${civMap(targetCivId).name} 提出物资互助请求（下回合答复）。")
              }
            }

          case ActionType.DeclareWar =>
            cmd.targetPlanetId.flatMap(planetMap.get).foreach { target =>
              target.ownerCivId.filter(_ != civ.id).foreach { targetCivId =>
                val alreadyFighting = wars.exists(w =>
                  (w.attackerPlanetId == curP.id && w.defenderPlanetId == target.id) ||
                    (w.attackerPlanetId == target.id && w.defenderPlanetId == curP.id)
                )
                if !alreadyFighting then
                  val rel = getRel(civ.id, targetCivId)
                  val wasAllied = rel.relation == RelationType.Allied
                  setRel(rel.copy(relation = RelationType.War, favorability = clamp(rel.favorability - (if wasAllied then 60.0 else 30.0), -100.0, 100.0)))
                  wars += WarSession(
                    id = UUID.randomUUID().toString,
                    attackerPlanetId = curP.id,
                    defenderPlanetId = target.id,
                    attackerCivId = civ.id,
                    defenderCivId = targetCivId,
                    startedTick = nextTick,
                    wasAlliedBefore = wasAllied
                  )
                  val tag = if wasAllied then "【盟友背刺】" else ""
                  events += TurnEvent(nextTick, "war", Some(curP.id), Some(target.id), s"$tag${civ.name}(${curP.name}) 向 ${civMap(targetCivId).name}(${target.name}) 发动战争！",
                    Some(if wasAllied then "betrayal" else "war_declared"))
              }
            }

          case ActionType.CulturalOutreach =>
            cmd.targetPlanetId.flatMap(planetMap.get).foreach { target =>
              target.ownerCivId.filter(_ != civ.id).foreach { targetCivId =>
                if curP.wealth >= 8 then
                  planetMap.update(curP.id, curP.copy(wealth = clamp(curP.wealth - 8.0)))
                  val targetCiv = civMap(targetCivId)
                  val rel = getRel(civ.id, targetCivId)
                  val newFav = clamp(rel.favorability + 10.0 + civ.culturePower * 0.1, -100.0, 100.0)
                  val canSubjugate =
                    rel.relation != RelationType.War &&
                      civ.culturePower >= targetCiv.culturePower * 1.45 &&
                      newFav >= 45.0 &&
                      rng.nextDouble() < 0.38
                  if canSubjugate then
                    setRel(rel.copy(relation = RelationType.Subjugated, favorability = newFav))
                    events += TurnEvent(nextTick, "diplomacy", Some(curP.id), Some(target.id), s"${targetCiv.name} 折服于 ${civ.name} 的文化领导力，宣布和平臣服！")
                  else
                    setRel(rel.copy(favorability = newFav))
                    if civ.id == world.playerCivId then
                      events += TurnEvent(nextTick, "diplomacy", Some(curP.id), Some(target.id), s"${curP.name} 向 ${target.name} 开展文化辐射，双方好感度提升至 ${newFav.toInt}。")
              }
            }

          case _ => ()
      }

    // ---------------------------------------------------------
    // 4. Resolve Ongoing WarSessions (attrition + probabilistic end)
    // ---------------------------------------------------------
    val survivingWars = mutable.ListBuffer.empty[WarSession]
    for war <- wars do
      val att = planetMap(war.attackerPlanetId)
      val dfd = planetMap(war.defenderPlanetId)
      if att.state != PlanetState.ActiveCiv || dfd.state != PlanetState.ActiveCiv || att.ownerCivId == dfd.ownerCivId then
        () // war automatically ends if planet ruined or already same owner
      else
        val attPower = att.militaryPower * (1.0 + att.techLevel * 0.01)
        val dfdPower = dfd.militaryPower * (1.0 + dfd.techLevel * 0.01)
        val attLoss = math.max(3.0, dfdPower * 0.16)
        val dfdLoss = math.max(3.0, attPower * 0.16)

        val nextAtt = att.copy(
          militaryPower = clamp(att.militaryPower - attLoss),
          environment = clamp(att.environment - 3.5),
          wealth = clamp(att.wealth - 6.0),
          stability = clamp(att.stability - 4.0)
        )
        val nextDfd = dfd.copy(
          militaryPower = clamp(dfd.militaryPower - dfdLoss),
          environment = clamp(dfd.environment - 4.5),
          wealth = clamp(dfd.wealth - 6.0),
          stability = clamp(dfd.stability - 5.5)
        )
        planetMap.update(att.id, nextAtt)
        planetMap.update(dfd.id, nextDfd)

        val gap = math.abs(attPower - dfdPower) / math.max(10.0, attPower + dfdPower)
        val endProb = math.min(0.85, 0.28 + gap * 0.65)
        if nextAtt.militaryPower <= 1 || nextDfd.militaryPower <= 1 || rng.nextDouble() < endProb then
          val attackerWins =
            if nextDfd.militaryPower <= 1 then true
            else if nextAtt.militaryPower <= 1 then false
            else rng.nextDouble() < (attPower / math.max(1.0, attPower + dfdPower))

          if attackerWins then
            val conquered = nextDfd.copy(
              ownerCivId = Some(war.attackerCivId),
              isAutoManaged = war.attackerCivId != world.playerCivId,
              stability = clamp(math.max(25.0, nextDfd.stability))
            )
            planetMap.update(dfd.id, conquered)
            if dfd.isHomeworld then
              val lostCiv = civMap(war.defenderCivId)
              civMap.update(
                lostCiv.id,
                lostCiv.copy(
                  isAlive = false,
                  destroyedByCivId = Some(war.attackerCivId),
                  wasBetrayedByAlly = war.wasAlliedBefore
                )
              )
            events += TurnEvent(nextTick, "war", Some(att.id), Some(dfd.id), s"战事落幕：${civMap(war.attackerCivId).name} 攻占了 ${dfd.name}！")
          else
            val conquered = nextAtt.copy(
              ownerCivId = Some(war.defenderCivId),
              isAutoManaged = war.defenderCivId != world.playerCivId,
              stability = clamp(math.max(25.0, nextAtt.stability))
            )
            planetMap.update(att.id, conquered)
            if att.isHomeworld then
              val lostCiv = civMap(war.attackerCivId)
              civMap.update(
                lostCiv.id,
                lostCiv.copy(
                  isAlive = false,
                  destroyedByCivId = Some(war.defenderCivId),
                  wasBetrayedByAlly = war.wasAlliedBefore
                )
              )
            events += TurnEvent(nextTick, "war", Some(dfd.id), Some(att.id), s"防卫反击成功：${civMap(war.defenderCivId).name} 夺取了 ${att.name}！")
        else
          survivingWars += war

    // ---------------------------------------------------------
    // 5. Evolve Primitive/Ruins & Refresh Civ/System Aggregates + Contact Detection
    // ---------------------------------------------------------
    val sysHazardById = world.systems.map(s => s.id -> s.systemHazard).toMap
    for p <- planetMap.values.toList do
      p.state match
        case PlanetState.Primitive if p.ownerCivId.isEmpty =>
          val hazard = sysHazardById.getOrElse(p.systemId, 0.05)
          val nextDev = clamp(p.development + math.max(0.4, 1.4 - hazard * 4.0))
          planetMap.update(p.id, p.copy(development = nextDev))
        case PlanetState.ActiveCiv =>
          val envPenalty = if p.environment < 20 then 6.0 else 0.0
          val nextStab = clamp(p.stability - envPenalty)
          if nextStab <= 0.0 then
            planetMap.update(p.id, p.copy(state = PlanetState.Ruins, ownerCivId = None, stability = 0.0, militaryPower = 0.0))
            if p.isHomeworld then
              p.ownerCivId.flatMap(civMap.get).foreach { c =>
                civMap.update(c.id, c.copy(isAlive = false, destroyedByCivId = None, wasBetrayedByAlly = false))
              }
            events += TurnEvent(nextTick, "ruins", Some(p.id), None, s"${p.name} 稳定度归零，文明崩溃化为废墟。")
          else if envPenalty > 0 then
            planetMap.update(p.id, p.copy(stability = nextStab))
        case _ => ()

    // Recompute Civilization aggregates
    for (cid, civ) <- civMap.toList do
      val owned = planetMap.values.filter(_.ownerCivId.contains(cid)).toList
      val home = planetMap(civ.homePlanetId)
      val alive = civ.isAlive && home.state == PlanetState.ActiveCiv && home.ownerCivId.contains(cid)
      val maxTech = owned.map(_.techLevel).maxOption.getOrElse(0.0)
      val nextTier = if maxTech >= 72 then 3 else if maxTech >= 38 then 2 else 1
      val nextVision = 210.0 + (nextTier - 1) * 145.0 + maxTech * 1.1
      val nextInfluence = 240.0 + (nextTier - 1) * 155.0 + maxTech * 1.2
      val totalWealth = math.round(owned.map(_.wealth).sum * 10.0) / 10.0
      val nextCulture = clamp(civ.culturePower + owned.size * 0.8 + (if nextTier >= 2 then 0.6 else 0.0), 0.0, 200.0)
      civMap.update(
        cid,
        civ.copy(
          isAlive = alive,
          techTier = nextTier,
          visionRadius = math.round(nextVision),
          influenceRadius = math.round(nextInfluence),
          totalEnergy = totalWealth,
          culturePower = nextCulture,
          ownedPlanets = owned.map(_.id).sorted
        )
      )

    // Recompute StarSystem macro caches
    val updatedSystems = world.systems.map { sys =>
      val ps = sys.planetIds.flatMap(planetMap.get)
      val owners = ps.flatMap(_.ownerCivId).distinct
      sys.copy(
        dominantCivId = if owners.size == 1 then owners.headOption else None,
        isContested = owners.size > 1
      )
    }

    // Contact detection via FogOfWar union for player + proximity for AI
    val tempWorld = world.copy(
      tick = nextTick,
      systems = updatedSystems,
      planets = planetMap.values.toList.sortBy(_.id),
      civilizations = civMap.values.toList.sortBy(_.id)
    )
    val playerVisible = FogOfWar.computeVisiblePlanetIds(tempWorld)
    val seenForeignCivs =
      tempWorld.planets.filter(p => playerVisible.contains(p.id)).flatMap(_.ownerCivId).filter(_ != world.playerCivId).distinct

    for foreignId <- seenForeignCivs do
      val r = getRel(world.playerCivId, foreignId)
      if r.relation == RelationType.Uncontacted then
        setRel(r.copy(relation = RelationType.Contacted))
        val pc = civMap(world.playerCivId)
        val fc = civMap(foreignId)
        civMap.update(pc.id, pc.copy(hasEverContacted = true))
        civMap.update(fc.id, fc.copy(hasEverContacted = true))
        // First contact can happen at a colony while the foreign capital is still in fog.
        val observed = tempWorld.planets.find(p => p.ownerCivId.contains(foreignId) && playerVisible.contains(p.id))
        events += TurnEvent(nextTick, "contact", Some(pc.homePlanetId), observed.map(_.id),
          s"首次星际接触：观测网发现外星文明「${fc.name}」！", Option.when(!pc.hasEverContacted)("first_contact"))

    // ---------------------------------------------------------
    // 6. Evaluate the 6-Ending Decision Tree
    // ---------------------------------------------------------
    val playerCiv = civMap(world.playerCivId)
    val home = planetMap(playerCiv.homePlanetId)
    val oldHome = world.planets.find(_.id == home.id)
    val underAttack = events.exists(e => e.kind == "war" && e.milestone.isDefined && e.targetPlanetId.contains(home.id))
    val unstable = oldHome.exists(_.stability >= 25) && home.stability < 25
    if playerCiv.isAlive && (underAttack || unstable) then
      val cause = if underAttack then "遭到进攻" else "稳定度跌破 25"
      events += TurnEvent(nextTick, "crisis", Some(home.id), None, s"母星危机：${home.name}${cause}。", Some("crisis"))
    val finalCivs = civMap.values.toList.sortBy(_.id)
    val finalPlanets = planetMap.values.toList.sortBy(_.id)
    val finalRels = relMap.values.toList

    val otherAliveCivs = finalCivs.filter(c => c.id != world.playerCivId && c.isAlive)
    val subjugatedIds = finalRels.collect {
      case r if (r.civA == world.playerCivId || r.civB == world.playerCivId) && r.relation == RelationType.Subjugated =>
        if r.civA == world.playerCivId then r.civB else r.civA
    }.toSet
    val alliedIds = finalRels.collect {
      case r if (r.civA == world.playerCivId || r.civB == world.playerCivId) && r.relation == RelationType.Allied =>
        if r.civA == world.playerCivId then r.civB else r.civA
    }.toSet

    val allActivePlanetsRuled =
      finalPlanets
        .filter(_.state == PlanetState.ActiveCiv)
        .forall(p => p.ownerCivId.exists(cid => cid == world.playerCivId || subjugatedIds.contains(cid)))

    val independentAliveAliens = otherAliveCivs.filterNot(c => subjugatedIds.contains(c.id))
    val allIndependentAllied =
      independentAliveAliens.nonEmpty && independentAliveAliens.forall(c => alliedIds.contains(c.id))

    val isolationWarning = !playerCiv.hasEverContacted && nextTick >= world.isolationThreshold && nextTick < world.maxTicks

    val ending: Option[EndingType] =
      if !playerCiv.hasEverContacted then
        if nextTick >= world.maxTicks then Some(EndingType.AsBefore) else None
      else if !playerCiv.isAlive then
        if playerCiv.wasBetrayedByAlly then Some(EndingType.UtopianIllusion) else Some(EndingType.Chaos)
      else if allActivePlanetsRuled then
        Some(EndingType.Dominion)
      else if allIndependentAllied then
        Some(EndingType.GrandUnity)
      else if nextTick >= world.maxTicks then
        Some(EndingType.Poetry)
      else None

    ending.foreach { e =>
      events += TurnEvent(nextTick, "ending", Some(playerCiv.homePlanetId), None, s"达成终局：${EndingType.toString(e)}")
    }

    val nextEvents = (events.toList ++ world.recentEvents).take(24)
    val nextWorld = world.copy(
      tick = nextTick,
      systems = updatedSystems,
      planets = finalPlanets,
      civilizations = finalCivs,
      tasks = nextTasks.toList,
      wars = survivingWars.toList,
      pendingRequests = nextRequests.toList,
      relations = finalRels,
      recentEvents = nextEvents,
      ending = ending,
      isolationWarning = isolationWarning
    )
    (nextWorld, events.toList)
