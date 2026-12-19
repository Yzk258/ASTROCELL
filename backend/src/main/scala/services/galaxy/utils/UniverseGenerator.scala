package services.galaxy.utils

import services.galaxy.objects.*
import services.galaxy.utils.generation.*
import scala.util.Random

object UniverseGenerator:

  /**
   * Exponential sampling for Large universes [20, 100]:
   * Dense near 20~42 systems to keep maps readable, with a long tail up to 100.
   */
  private def sampleSystemCount(sizeKey: String, rng: Random): Int = sizeKey match
    case "small"  => 5 + rng.nextInt(6) // 5..10
    case "medium" => 10 + rng.nextInt(11) // 10..20
    case "large" =>
      val u = math.max(1e-6, 1.0 - rng.nextDouble())
      val expOffset = (-18.0 * math.log(u)).toInt
      math.max(20, math.min(100, 20 + expOffset))
    case _ => 6

  private def planetRangeForSize(sizeKey: String): (Int, Int) = sizeKey match
    case "small"  => (3, 5)
    case "medium" => (5, 7)
    case "large"  => (7, 10)
    case _        => (3, 5)

  private[galaxy] def createInitialWorld(
    saveId: SaveId,
    saveName: String,
    seed: Long,
    universeSize: String = "small",
    systemCountOverride: Option[Int] = None,
    minPlanetsOverride: Option[Int] = None,
    maxPlanetsOverride: Option[Int] = None,
    features: List[SpaceFeature] = Nil
  ): WorldSnapshot =
    val seeds = Seeds(seed)
    val (defMinP, defMaxP) = planetRangeForSize(universeSize)
    val minP = math.max(3, math.min(12, minPlanetsOverride.getOrElse(defMinP)))
    val maxP = math.max(minP, math.min(12, maxPlanetsOverride.getOrElse(defMaxP)))

    val systemCount = systemCountOverride match
      case Some(v) => math.max(3, math.min(100, v))
      case None    => sampleSystemCount(universeSize, seeds("size"))

    val spacing = if maxP >= 7 then 270.0 else if maxP >= 5 then 245.0 else 225.0
    val counts = Vector.tabulate(systemCount)(i => minP+seeds("count",i).nextInt(maxP-minP+1))
    val layout = SpaceLayout.place(systemCount,maxP,seeds("layout"),features)
    val terrain = ResourceField(layout,seeds,features)
    val prefixes = WorldNames.prefixes(seeds("names"))
    val owners = CivilizationSeeds.owners(systemCount,counts.sum,seeds("birthplaces"))
    val shuffle = seeds("morphologies")
    val kinds = Vector.fill((systemCount+2)/3)(shuffle.shuffle(GalaxyMorphology.values.toVector)).flatten
    val shapes = Vector.tabulate(systemCount) { i =>
      Constellations.build(kinds(i),counts(i),layout.centers(i),seeds("shape",i))
    }

    val offsets = counts.scanLeft(0)(_+_)
    val systems = Vector.tabulate(systemCount) { i =>
      val center = layout.centers(i)
      StarSystem(id=i,name=WorldNames.system(i,prefixes(i),kinds(i)),x=center.x,y=center.y,
        morphology=kinds(i),planetIds=(offsets(i) until offsets(i+1)).toList,
        dominantCivId=owners.get(i),isContested=false,systemHazard=terrain.hazard(center))
    }
    val founders = systems.flatMap { s =>
      owners.get(s.id).map(id => CivilizationSeeds.spawn(id,prefixes(s.id),offsets(s.id),spacing))
    }
    val planets = systems.flatMap { s =>
      val civ = owners.get(s.id).map(founders(_))
      val expansionist = civ.exists(_.tendency==CivTendency.Expansionist)
      val outpost = civ.exists(_.id!=0) && seeds("outpost",s.id).nextDouble()<0.6
      val local = shapes(s.id).points.zipWithIndex.map { (p,k) =>
        val id = offsets(s.id)+k
        val owner = if k==0 || (k==1 && outpost) then civ.map(_.id) else None
        terrain.populate(id,s.id,p,owner,k==0 && owner.isDefined,expansionist,s.systemHazard,seeds("resources",id))
      }
      WorldNames.assign(prefixes(s.id),local)
    }
    val edges = Hyperlanes.build(layout,shapes,systems,planets,spacing,features)
    val holdings = planets.filter(_.ownerCivId.nonEmpty).groupMap(_.ownerCivId.get)(_.id)
    val finalCivs = founders.toList.map(c => c.copy(ownedPlanets=holdings(c.id).toList))
    val relations = for
      i <- finalCivs.indices.toList
      j <- (i + 1) until finalCivs.size
    yield DiplomacyRelation(finalCivs(i).id, finalCivs(j).id, RelationType.Uncontacted, 0.0)

    val sizeLabel = universeSize match
      case "small"  => "小型"
      case "medium" => "中型"
      case "large"  => "大型(指数分布)"
      case _        => universeSize

    WorldSnapshot(
      saveId = saveId,
      saveName = saveName,
      worldSeed = seed,
      universeSize = universeSize,
      worldWidth = layout.width,
      worldHeight = layout.height,
      tick = 0,
      maxTicks = 150,
      isolationThreshold = 30,
      playerCivId = 0,
      systems = systems.toList,
      planets = planets.toList,
      edges = edges,
      civilizations = finalCivs,
      tasks = Nil,
      wars = Nil,
      pendingRequests = Nil,
      relations = relations,
      recentEvents = List(
        TurnEvent(
          0,
          "system",
          Some(0),
          None,
          s"已生成${sizeLabel}宇宙（${systemCount} 个星系，共 ${planets.size} 颗星球，${finalCivs.size} 个文明）。"
        )
      ),
      ending = None,
      isolationWarning = false
    )
