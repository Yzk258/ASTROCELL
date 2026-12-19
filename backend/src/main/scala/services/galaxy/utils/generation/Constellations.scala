package services.galaxy.utils.generation

import scala.util.Random
import services.galaxy.objects.GalaxyMorphology
import services.galaxy.objects.GalaxyMorphology.*

/** Links use local indices until the final graph is assembled. Index zero is the
  * potential birthplace, which need not be at the geometric center. */
private[galaxy] final case class Constellation(points: Vector[Point],links: Vector[(Int,Int)])

private[galaxy] object Constellations:
  def radius(n: Int): Double = math.min(90.0,48.0+4.0*n)
  private val tau = math.Pi*2
  private def polar(a: Double,r: Double) = Point(r*math.cos(a),r*math.sin(a))

  private def spiral(n: Int,r: Double): Constellation =
    // Alternate arms; increase angular spacing near the core to avoid collisions.
    val points = Point(0,0) +: Vector.tabulate(n-1) { i =>
      val arm = i%2
      val length = (n-arm)/2
      val t = if length==1 then 0.46 else (i/2).toDouble/(length-1)
      val bend = math.min(3.06,0.7+length*0.56)
      polar(arm*math.Pi + 0.35*arm + bend*math.pow(t,0.75),34+(r-34)*t)
    }
    val chains = (1 until n).map(i => (math.max(0,i-2),i))
    val spokes = (3 until math.min(n,5)).map(i => (0,i))
    Constellation(points,(chains ++ spokes).toVector)

  private def ring(n: Int,r: Double): Constellation =
    val points = Vector.tabulate(n)(i => polar(i*tau/n,r*0.95))
    val cycle = Vector.tabulate(n)(i => (i,(i+1)%n))
    Constellation(points,if n>=7 then cycle :+ (0,n/2) else cycle)

  private def elliptical(n: Int,r: Double): Constellation =
    // Two foci with local spokes, plus a sparse perimeter joining the two halves.
    val foci = Vector(Point(-r*0.36,0),Point(r*0.36,0))
    val rim = Vector.tabulate(n-2) { i =>
      val a = tau*i/(n-2) + (if n<=4 then math.Pi/2 else 0.0)
      Point(r*math.cos(a),r*0.59*math.sin(a))
    }
    val spokes = rim.indices.map(i => (if rim(i).x<0 then 0 else 1,i+2))
    val arcs = rim.indices.flatMap { i =>
      val j = (i+1)%rim.size
      Option.when(rim.size>=3 && rim(i).distance(rim(j))<r*0.98)((i+2,j+2))
    }
    Constellation(foci ++ rim,Vector((0,1)) ++ spokes ++ arcs)

  def build(kind: GalaxyMorphology,n: Int,center: Point,rng: Random): Constellation =
    val r = radius(n)-4
    val shape = kind match
      case Spiral => spiral(n,r)
      case Ring => ring(n,r)
      case Elliptical => elliptical(n,r)
    val a = rng.nextDouble()*tau
    val hand = if rng.nextBoolean() then 1 else -1
    def project(p: Point) = center.offset(
      p.x*math.cos(a)-hand*p.y*math.sin(a),p.x*math.sin(a)+hand*p.y*math.cos(a))
    def sample(jitter: Double) = shape.points.map(p =>
      project(p.offset((rng.nextDouble()-0.5)*jitter,(rng.nextDouble()-0.5)*jitter)))
    def valid(ps: Vector[Point]) = ps.indices.forall(i =>
      (0 until i).forall(j => ps(i).distance(ps(j))>=26))
    val points = Iterator.fill(12)(sample(5.0)).find(valid).getOrElse(shape.points.map(project))
    require(valid(points),s"星球间距不足：$kind / $n")
    shape.copy(points=points)
