package services.galaxy

import io.circe.syntax.*
import io.circe.parser.decode
import java.nio.file.{Files,Path}
import scala.collection.mutable
import services.galaxy.objects.*
import services.galaxy.utils.{FogOfWar,UniverseGenerator}
import services.galaxy.utils.generation.*

/** Deterministic offline regression suite. No account, database or model credentials needed. */
object GenerationCheck:
  private def generate(seed: Long,n: Int,min: Int,max: Int,features: List[SpaceFeature]=Nil) =
    UniverseGenerator.createInitialWorld(SaveId("sample"),"星图样本",seed,"large",Some(n),Some(min),Some(max),features)

  private def connected(ids: List[Int],edges: List[HyperlaneEdge]): Boolean =
    val graph = edges.flatMap(e => List(e.fromPlanetId->e.toPlanetId,e.toPlanetId->e.fromPlanetId)).groupMap(_._1)(_._2)
    val seen = mutable.Set(ids.head)
    val todo = mutable.Queue(ids.head)
    while todo.nonEmpty do
      for next <- graph.getOrElse(todo.dequeue(),Nil) if seen.add(next) do todo.enqueue(next)
    seen.size==ids.size

  private def check(w: WorldSnapshot,n: Int,min: Int,max: Int): Unit =
    val ps = w.planets.toVector
    val ss = w.systems.toVector
    assert(ss.size==n && ss.map(_.id)==ss.indices)
    assert(ps.map(_.id)==ps.indices && ss.flatMap(_.planetIds)==ps.indices)
    assert(ss.map(_.morphology).toSet==GalaxyMorphology.values.toSet)
    assert(ps.map(_.name).distinct.size==ps.size && ss.map(_.name).distinct.size==n)
    assert(ps.head.name=="启明母星" && ps.head.mineral==68 && ps.head.environment==78)
    val internal = w.edges.filterNot(_.isInterSystem).groupBy(e => ps(e.fromPlanetId).systemId)
    for s <- ss do
      val ids = s.planetIds
      assert(ids.size>=min && ids.size<=max && ids.forall(i => ps(i).systemId==s.id))
      assert(connected(ids,internal(s.id)))
      assert(s.systemHazard>=0 && s.systemHazard<=1)
      val radii = ids.map(i => math.hypot(ps(i).x-s.x,ps(i).y-s.y))
      assert(radii.max<=Constellations.radius(max))
      s.morphology match
        case GalaxyMorphology.Ring =>
          assert(radii.min>0.70*radii.max)
          val physical = internal(s.id).map(e => Set(e.fromPlanetId,e.toPlanetId)).toSet
          assert(ids.zip(ids.tail :+ ids.head).forall((i,j) => physical(Set(i,j))))
        case GalaxyMorphology.Spiral =>
          assert(radii.head<4)
          assert(internal(s.id).exists(e => e.fromPlanetId==ids.head && e.toPlanetId==ids(1)))
        case GalaxyMorphology.Elliptical =>
          assert(radii.take(2).forall(_<0.5*Constellations.radius(max)))
          assert(internal(s.id).exists(e => e.fromPlanetId==ids.head && e.toPlanetId==ids(1)))
      for a <- ids; b <- ids if a<b do
        assert(math.hypot(ps(a).x-ps(b).x,ps(a).y-ps(b).y)>=26)
      for t <- ss if s.id<t.id do
        assert(math.hypot(s.x-t.x,s.y-t.y)>=2*(Constellations.radius(max)+48))
    for p <- ps do
      assert(p.x>=48 && p.y>=48 && p.x<=w.worldWidth-48 && p.y<=w.worldHeight-48)
      assert(List(p.mineral,p.environment,p.techLevel,p.development,p.stability).forall(v => v>=0 && v<=100))
      if p.name.contains("富矿星") then assert(p.mineral>=85)
      if p.name.contains("绿洲星") then assert(p.state==PlanetState.Primitive && p.environment>=86)
      if p.name.contains("遗迹") || p.name.contains("残矿") then assert(p.state==PlanetState.Ruins)
      if p.name.contains("宝藏星") then assert(p.mineral>=95)
      if p.name.contains("初萌星") then assert(p.state==PlanetState.Primitive && p.development<50)
    assert(w.edges.map(_.id)==w.edges.indices)
    assert(w.edges.map(e => (e.fromPlanetId,e.toPlanetId)).distinct.size==w.edges.size)
    w.edges.foreach { e =>
      val a = ps(e.fromPlanetId)
      val b = ps(e.toPlanetId)
      assert(a.id<b.id && (a.systemId!=b.systemId)==e.isInterSystem)
      assert(e.weight==math.round(math.hypot(a.x-b.x,a.y-b.y)*10)/10.0)
    }
    assert(connected(ps.indices.toList,w.edges))
    val civs = w.civilizations
    assert(civs.size==1+CivilizationSeeds.count(n,ps.size))
    assert(civs.map(_.name).distinct.size==civs.size && civs.map(_.color).distinct.size==civs.size)
    assert(civs.map(c => ps(c.homePlanetId).systemId).distinct.size==civs.size)
    assert(civs.forall(c => ps(c.homePlanetId).isHomeworld && ps(c.homePlanetId).ownerCivId.contains(c.id)))
    assert(w.relations.size==civs.size*(civs.size-1)/2)
    val view = FogOfWar.filterForPlayer(w)
    assert(view.visibleSystems.size+view.foggedSystems.size==n)
    assert(view.visiblePlanets.count(_.systemId==0)==ss.head.planetIds.size)

  private def checkFeatures(): Unit =
    val original = generate(17,20,8,8)
    val blocked = original.systems.last
    val special = new SpaceFeature:
      override def allows(x: Double,y: Double,r: Double) = math.hypot(x-blocked.x,y-blocked.y)>r+30
      override def hazard(x: Double,y: Double,base: Double) = 0.25
      override def links(s: Vector[StarSystem],p: Vector[Planet]) =
        val far = s.tail.maxBy(t => math.hypot(t.x-s.head.x,t.y-s.head.y)).planetIds.head
        List((0,far),(far,0))
    val w = generate(17,20,8,8,List(special))
    check(w,20,8,8)
    assert(w.systems.forall(_.systemHazard==0.25))
    assert(w.planets.forall(p => math.hypot(p.x-blocked.x,p.y-blocked.y)>30))
    val far = special.links(w.systems.toVector,w.planets.toVector).head._2
    assert(w.edges.count(e => e.fromPlanetId==0 && e.toPlanetId==far)==1)
    assert(original.civilizations.map(_.homePlanetId)==w.civilizations.map(_.homePlanetId))

  // Compare like-for-like barren worlds to avoid mistaking the state mix for spatial correlation.
  private def checkFields(w: WorldSnapshot): Unit =
    val ps = w.planets.filter(_.state==PlanetState.Barren).toVector
    val pairs = for i <- ps.indices; j <- 0 until i yield
      val a = ps(i)
      val b = ps(j)
      (math.hypot(a.x-b.x,a.y-b.y),math.abs(a.mineral-b.mineral),math.abs(a.environment-b.environment))
    val close = pairs.filter(_._1<150)
    val far = pairs.filter(_._1>1000)
    def difference(v: ((Double,Double,Double)) => Double) =
      (close.map(v).sum/close.size,far.map(v).sum/far.size)
    val ore = difference(_._2)
    val climate = difference(_._3)
    assert(ore._1 < ore._2 && climate._1 < climate._2)
    println(f"Barren worlds, near / far mean absolute difference: ore ${ore._1}%.1f / ${ore._2}%.1f, climate ${climate._1}%.1f / ${climate._2}%.1f")

  def main(args: Array[String]): Unit =
    var checked = 0
    for planets <- 3 to 12; seed <- 0 until 12 do
      check(generate(seed,9,planets,planets),9,planets,planets)
      checked += 1
    for seed <- 1 to 48 do
      val n = 3+seed*17%98
      check(generate(seed,n,3,12),n,3,12)
      checked += 1
    val biggest = generate(Long.MaxValue,100,12,12)
    check(biggest,100,12,12)
    assert(biggest.planets.size==1200 && biggest.civilizations.size>13)
    val sample = generate(32,47,7,10)
    check(sample,47,7,10)
    assert(sample==generate(32,47,7,10))
    assert(sample.systems!=generate(33,47,7,10).systems)
    assert(decode[WorldSnapshot](sample.asJson.noSpaces)==Right(sample))
    checkFeatures()
    checkFields(sample)
    args.headOption.foreach(file => Files.writeString(Path.of(file),sample.asJson.noSpaces))
    println(s"GenerationCheck OK: $checked parameter combinations + max, replay, serialization, features")
    println(s"seed 32: ${sample.systems.size} systems, ${sample.planets.size} planets, ${sample.civilizations.size} civilizations, ${sample.edges.size} lanes")
