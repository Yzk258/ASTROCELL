package services.galaxy.utils.generation

import scala.util.Random
import services.galaxy.objects.{Planet,PlanetState}

/** Smooth seeded value noise. Nearby worlds share broad geology and climate,
  * while planet type, smaller-scale variations and local rolls retain diversity. */
private[galaxy] final class ResourceField(layout: SpaceLayout,seeds: Seeds,features: List[SpaceFeature]):
  private class Noise(scale: Double,rng: Random):
    private val grid = Array.fill((layout.width/scale).toInt+2,(layout.height/scale).toInt+2)(rng.nextDouble()*2-1)
    private def mix(a: Double,b: Double,t: Double) = a+(b-a)*t*t*(3-2*t)
    def apply(p: Point): Double =
      val x = p.x/scale
      val y = p.y/scale
      val i = x.toInt
      val j = y.toInt
      mix(mix(grid(i)(j),grid(i+1)(j),x-i),mix(grid(i)(j+1),grid(i+1)(j+1),x-i),y-j)

  private val ore = Noise(648,seeds("ore"))
  private val water = Noise(540,seeds("water"))
  private val radiation = Noise(420,seeds("radiation"))
  private val strata = Noise(165,seeds("strata"))
  private def bounded(x: Double) = math.round(x.max(0).min(100)).toDouble

  def hazard(center: Point): Double =
    val base = 0.10+0.06*radiation(center)
    val adjusted = features.foldLeft(base)((v,f) => f.hazard(center.x,center.y,v))
    math.round(adjusted.max(0).min(1)*1000)/1000.0

  def populate(id: Int,system: Int,p: Point,owner: Option[Int],home: Boolean,
               expansionist: Boolean,hazard: Double,rng: Random): Planet =
    val geology = 24*ore(p)+7*strata(p)
    val climate = 22*water(p)-85*(hazard-0.10)
    val base = Planet(id,"",p.x,p.y,system,PlanetState.ActiveCiv,owner,home,owner.exists(_!=0),
      68,78,55,28,100,82,34)
    if owner.contains(0) then base
    else if home then
      base.copy(mineral=bounded(72+geology*0.4+rng.nextInt(9)),
        environment=bounded((if expansionist then 48 else 76)+climate*0.4),
        wealth=60,techLevel=34+rng.nextInt(12),stability=80,militaryPower=if expansionist then 48 else 30)
    else if owner.isDefined then
      base.copy(mineral=bounded(65+geology*0.65+rng.nextInt(13)),environment=bounded(66+climate*0.7),
        wealth=48,techLevel=30,stability=74,militaryPower=26+rng.nextInt(14))
    else
      val roll = rng.nextDouble()
      val life = 0.32+0.14*water(p)-0.06*radiation(p)
      val ruins = 0.20+0.09*radiation(p)
      val mineral = geology+rng.nextInt(19)-9
      val environment = climate+rng.nextInt(17)-8
      val empty = base.copy(wealth=0,techLevel=0,development=0,stability=0,militaryPower=0)
      if roll<ruins then
        empty.copy(state=PlanetState.Ruins,mineral=bounded(55+mineral),environment=bounded(24+environment))
      else if roll<ruins+life then
        empty.copy(state=PlanetState.Primitive,mineral=bounded(64+mineral),environment=bounded(81+environment),
          wealth=10,techLevel=6,development=35+rng.nextInt(40),stability=70,militaryPower=6)
      else
        empty.copy(state=PlanetState.Barren,mineral=bounded(79+mineral),environment=bounded(38+environment),stability=50)
