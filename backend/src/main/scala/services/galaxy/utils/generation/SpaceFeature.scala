package services.galaxy.utils.generation

import services.galaxy.objects.{Planet, StarSystem}

/** Optional generation passes, using world coordinates and stable planet IDs. */
trait SpaceFeature:
  def allows(x: Double,y: Double,clearance: Double): Boolean = true
  def hazard(x: Double,y: Double,base: Double): Double = base
  def links(systems: Vector[StarSystem],planets: Vector[Planet]): List[(Int,Int)] = Nil
