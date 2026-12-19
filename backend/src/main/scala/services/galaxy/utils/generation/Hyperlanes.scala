package services.galaxy.utils.generation

import services.galaxy.objects.{HyperlaneEdge,Planet,StarSystem}
import scala.collection.mutable

private[galaxy] object Hyperlanes:
  /** Prim with one best incoming edge per unvisited system. Ties break by system ID. */
  private def backbone(centers: Vector[Point]): Vector[(Int,Int)] =
    val remaining = mutable.BitSet.fromSpecific(centers.indices.drop(1))
    val nearest = Array.fill(centers.size)(0)
    def distance(i: Int) = centers(i).distance(centers(nearest(i)))
    val tree = Vector.newBuilder[(Int,Int)]
    while remaining.nonEmpty do
      val v = remaining.minBy(i => (distance(i),i))
      tree += ((nearest(v),v))
      remaining -= v
      remaining.foreach { i =>
        if centers(i).distance(centers(v)) < distance(i) then nearest(i) = v
      }
    tree.result()

  def build(layout: SpaceLayout,shapes: Vector[Constellation],systems: Vector[StarSystem],
            planets: Vector[Planet],spacing: Double,features: List[SpaceFeature]): List[HyperlaneEdge] =
    val pairs = mutable.LinkedHashSet.empty[(Int,Int)]
    def connect(a: Int,b: Int): Unit =
      require(a!=b && planets.indices.contains(a) && planets.indices.contains(b),"无效航线端点")
      pairs += ((a.min(b),a.max(b)))

    for (system,shape) <- systems.zip(shapes) do
      val local = system.planetIds.toVector
      shape.links.foreach((i,j) => connect(local(i),local(j)))

    val centers = layout.centers
    val bridges = mutable.LinkedHashSet.from(backbone(centers).map((i,j) => (i.min(j),i.max(j))))
    for i <- centers.indices do
      def distance(j: Int) = centers(i).distance(centers(j))
      for j <- centers.indices.filter(_!=i).sortBy(j => (distance(j),j)).take(2) if distance(j)<=spacing*1.45 do
        bridges += ((i.min(j),i.max(j)))
    def length(a: Int,b: Int): Double =
      math.hypot(planets(a).x-planets(b).x,planets(a).y-planets(b).y)
    for (i,j) <- bridges do
      val options = for a <- systems(i).planetIds; b <- systems(j).planetIds yield (a,b)
      val (a,b) = options.minBy((a,b) => length(a,b))
      connect(a,b)

    features.foreach(_.links(systems,planets).foreach((a,b) => connect(a,b)))
    pairs.iterator.zipWithIndex.map { case ((a,b),id) =>
      HyperlaneEdge(id,a,b,planets(a).systemId!=planets(b).systemId,math.round(length(a,b)*10)/10.0)
    }.toList
