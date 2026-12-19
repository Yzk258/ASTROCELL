package services.galaxy.utils.generation

import services.galaxy.objects.{ActionType,Civilization,CivTendency}
import scala.util.Random

private[galaxy] object CivilizationSeeds:
  private val civPresets: Vector[(String, String, CivTendency)] = Vector(
    ("天秤商联", "#d49b3a", CivTendency.Diplomatic),
    ("赤曜军团", "#c94c4c", CivTendency.Expansionist),
    ("静默学社", "#5798c4", CivTendency.Isolationist),
    ("翡翠环盟", "#6ba368", CivTendency.Diplomatic),
    ("铁棘霸权", "#d97757", CivTendency.Expansionist),
    ("玄穹观察者", "#8e7cc3", CivTendency.Isolationist),
    ("银帆行会", "#c2a35d", CivTendency.Diplomatic),
    ("焚星议会", "#b85468", CivTendency.Expansionist),
    ("霜寂修会", "#639fb8", CivTendency.Isolationist),
    ("琥珀同盟", "#c98b49", CivTendency.Diplomatic),
    ("裂隙先锋", "#a65e7e", CivTendency.Expansionist),
    ("微光圣殿", "#7cb39b", CivTendency.Isolationist)
  )

  private def defaultLogits(tendency: CivTendency): Map[ActionType, Double] = tendency match
    case CivTendency.Player =>
      Map(
        ActionType.RestAndDevelop -> 2.4,
        ActionType.BuildMilitary -> 1.4,
        ActionType.RestoreEco -> 1.5,
        ActionType.Colonize -> 1.6,
        ActionType.ProposeAlliance -> 1.2,
        ActionType.TransferInternal -> 1.0,
        ActionType.TransferExternal -> 0.8,
        ActionType.CulturalOutreach -> 1.0,
        ActionType.DeclareWar -> 0.5
      )
    case CivTendency.Expansionist =>
      Map(
        ActionType.RestAndDevelop -> 1.3,
        ActionType.BuildMilitary -> 2.6,
        ActionType.RestoreEco -> 0.8,
        ActionType.Colonize -> 2.0,
        ActionType.ProposeAlliance -> 0.3,
        ActionType.TransferInternal -> 1.1,
        ActionType.TransferExternal -> 0.2,
        ActionType.CulturalOutreach -> 0.4,
        ActionType.DeclareWar -> 2.4
      )
    case CivTendency.Diplomatic =>
      Map(
        ActionType.RestAndDevelop -> 2.1,
        ActionType.BuildMilitary -> 0.9,
        ActionType.RestoreEco -> 1.6,
        ActionType.Colonize -> 1.3,
        ActionType.ProposeAlliance -> 2.5,
        ActionType.TransferInternal -> 1.1,
        ActionType.TransferExternal -> 2.0,
        ActionType.CulturalOutreach -> 2.2,
        ActionType.DeclareWar -> 0.2
      )
    case CivTendency.Isolationist =>
      Map(
        ActionType.RestAndDevelop -> 2.6,
        ActionType.BuildMilitary -> 1.1,
        ActionType.RestoreEco -> 2.3,
        ActionType.Colonize -> 0.6,
        ActionType.ProposeAlliance -> 0.5,
        ActionType.TransferInternal -> 1.0,
        ActionType.TransferExternal -> 0.3,
        ActionType.CulturalOutreach -> 0.4,
        ActionType.DeclareWar -> 0.15
      )

  def count(systems: Int,planets: Int): Int =
    // Preserve small-map density, then grow more slowly to leave frontier systems.
    val target = math.round(3.0 + systems/5.0 + planets/120.0).toInt
    target.min(systems/2).max(2).min(systems-1)

  def owners(systems: Int,planets: Int,rng: Random): Map[Int,Int] =
    val picks = rng.shuffle((1 until systems).toList).take(count(systems,planets)).sorted
    (0 +: picks).zipWithIndex.toMap

  private def preset(id: Int,prefix: String): (String,String,CivTendency) =
    if id==0 then ("启明共同体","#df6b35",CivTendency.Player)
    else if id<=civPresets.size then civPresets(id-1)
    else
      val role = civPresets((id-1)%civPresets.size)._3
      val title = role match
        case CivTendency.Diplomatic => "同盟"
        case CivTendency.Expansionist => "征团"
        case _ => "学会"
      val hue = ((id*0.61803398875)%1.0).toFloat
      val rgb = java.awt.Color.HSBtoRGB(hue,0.59f,0.91f) & 0xffffff
      (prefix+title,f"#$rgb%06x",role)

  def spawn(id: Int,prefix: String,home: Int,spacing: Double): Civilization =
    val (name,color,tendency) = preset(id,prefix)
    val player = id==0
    Civilization(
      id=id,name=name,color=color,tendency=tendency,homePlanetId=home,
      isAlive=true,hasEverContacted=false,actionLogits=defaultLogits(tendency),
      techTier=if player then 1 else 2,
      visionRadius=spacing*(if player then 0.95 else 1.05),
      influenceRadius=spacing*(if player then 1.15 else 1.2),
      growthRate=1.0,totalEnergy=if player then 55.0 else 75.0,
      culturePower=if player then 26.0 else if tendency==CivTendency.Diplomatic then 40.0 else 28.0,
      ownedPlanets=List(home),destroyedByCivId=None,wasBetrayedByAlly=false
    )
