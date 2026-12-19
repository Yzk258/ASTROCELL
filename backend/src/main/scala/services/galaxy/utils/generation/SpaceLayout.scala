package services.galaxy.utils.generation

import scala.util.Random

private[galaxy] final case class Point(x: Double,y: Double):
  def distance(p: Point): Double = math.hypot(x-p.x,y-p.y)
  def offset(dx: Double,dy: Double): Point = Point(x+dx,y+dy)

private[galaxy] final case class SpaceLayout(width: Double,height: Double,centers: Vector[Point])

private[galaxy] object SpaceLayout:
  /** Grow clusters around well-separated nuclei. Reserve enough space for both
    * map contours. If a custom exclusion blocks placement, retry the entire
    * layout on safe lattice sites instead of mixing unchecked fallback points.
    */
  def place(count: Int,maxPlanets: Int,rng: Random,features: List[SpaceFeature]): SpaceLayout =
    val clearance = Constellations.radius(maxPlanets)+48
    val gap = 2*clearance
    val pitch = gap*1.075
    val rowStep = pitch*math.sqrt(3)/2
    val cols = math.max(4,math.ceil(math.sqrt(count*1.72*1.35)).toInt)
    val rows = math.max(3,math.ceil(count*1.72/cols).toInt)
    val margin = clearance+pitch*0.22
    val width = 2*margin + pitch*(cols-0.5)
    val height = 2*margin + rowStep*(rows-1)
    def allowed(p: Point) = features.forall(_.allows(p.x,p.y,clearance))
    val cells = (for
      row <- 0 until rows
      col <- 0 until cols
      p = Point(margin+(col+0.5*(row%2))*pitch,margin+row*rowStep)
      if allowed(p)
    yield p).toVector
    require(cells.size>=count,"预留区域过大，没有足够的星系位置。")
    val origin = Point(width*0.34,height*0.5)
    val home = if allowed(origin) then origin else cells.minBy(_.distance(origin))
    def uniform() = Point(margin+rng.nextDouble()*(width-2*margin),margin+rng.nextDouble()*(height-2*margin))
    val peaks = scala.collection.mutable.ArrayBuffer(home)
    for _ <- 1 until math.max(1,math.round(count/9.0).toInt) do
      def near(p: Point) = peaks.iterator.map(_.distance(p)).min
      val options = Vector.fill(48)(uniform()).filter(allowed)
      if options.nonEmpty then
        val next = options.find(p => near(p)>3.1*gap).getOrElse(options.maxBy(near))
        if near(next)>=gap then peaks += next

    val centers = scala.collection.mutable.ArrayBuffer.from(peaks)
    def sample(): Point =
      val core = peaks(rng.nextInt(peaks.size))
      val angle = rng.nextDouble()*2*math.Pi
      val distance = gap*(1+math.abs(rng.nextGaussian())*0.78)
      core.offset(math.cos(angle)*distance,math.sin(angle)*distance)
    def fits(p: Point): Boolean =
      p.x>=clearance && p.x<=width-clearance && p.y>=clearance && p.y<=height-clearance &&
        allowed(p) && centers.forall(_.distance(p)>=gap)

    while centers.size<count do
      val candidate = Iterator.fill(140)(sample()).find(fits).orElse(Iterator.fill(512)(uniform()).find(fits))
      candidate match
        case Some(p) => centers += p
        case None =>
          val start = cells.minBy(_.distance(origin))
          val ranked = cells.filterNot(_==start).map { p =>
            val d = peaks.iterator.map(_.distance(p)).min
            (p,d+rng.nextDouble()*gap)
          }.sortBy(_._2)
          return SpaceLayout(width,height,start +: ranked.take(count-1).map(_._1))
    SpaceLayout(width,height,centers.toVector)
