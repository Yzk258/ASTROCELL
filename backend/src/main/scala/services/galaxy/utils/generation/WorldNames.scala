package services.galaxy.utils.generation

import scala.util.Random
import services.galaxy.objects.{GalaxyMorphology,Planet,PlanetState}

private[galaxy] object WorldNames:
  private val systemPrefixes = Vector(
    "启明", "天秤", "赤曜", "隐者", "天枢", "玉衡", "开阳", "摇光", "织女", "河鼓",
    "北落", "参宿", "心宿", "角宿", "轩辕", "太微", "紫微", "南河", "弧矢", "老人",
    "大角", "贯索", "天狼", "五车", "毕宿", "昴宿", "娄宿", "危宿", "室宿", "壁宿",
    "井宿", "柳宿", "星宿", "张宿", "翼宿", "轸宿", "亢宿", "氐宿", "房宿", "尾宿",
    "箕宿", "斗宿", "牛宿", "女宿", "虚宿", "奎宿", "胃宿", "觜宿", "鬼宿", "南船",
    "天璇", "天玑", "天权", "北辰", "重华", "流火", "长庚", "玄枵", "辰极", "天关",
    "天市", "少微", "招摇", "天柱", "天渊", "天江", "羽林", "列肆", "天船", "天苑",
    "天田", "天仓", "天垒", "天街", "天园", "南门", "东井", "北斗", "东壁", "天纪",
    "太一", "神宫", "玉井", "天驷", "屏障", "九坎", "离宫", "云汉", "玄武", "太白",
    "天桴", "右旗", "灵台", "曲江", "天狼弓", "天钥", "天廪", "天棓", "御女", "少宰"
  )

  def prefixes(rng: Random): Vector[String] = "启明" +: rng.shuffle(systemPrefixes.tail)

  def system(index: Int,prefix: String,shape: GalaxyMorphology): String =
    if index==0 then "启明星系"
    else prefix + (shape match
      case GalaxyMorphology.Spiral => "旋臂"
      case GalaxyMorphology.Ring => "星环"
      case GalaxyMorphology.Elliptical => "星团")

  // Alternatives preserve the same initial trait. Numbering is a last resort.
  private def suffixes(p: Planet): List[String] =
    if p.isHomeworld then List("母星")
    else if p.state==PlanetState.Ruins then
      if p.mineral>=72 then List("残矿星","旧矿遗迹","废矿星")
      else if p.environment<20 then List("灰烬遗迹","焦土星","死寂星")
      else List("遗迹星","旧都星","断壁星","废墟星")
    else if p.state==PlanetState.ActiveCiv then List("哨星")
    else if p.state==PlanetState.Primitive then
      if p.environment>=86 then List("绿洲星","青原星","翡翠星","春晖星","苍翠星")
      else if p.development<50 then List("初萌星","曙光星","新芽星")
      else List("原生星","繁生星","沃野星","生息星")
    else if p.mineral>=95 then List("宝藏星","金山星","丰藏星")
    else if p.mineral>=85 then List("富矿星","矿脉星","矿岭星","金石星")
    else if p.environment<27 then
      if p.mineral>=76 then List("铁砾星","矿荒星") else List("砾星","荒砂星","碎岩星")
    else if p.mineral>=70 then List("矿星","矿山星","矿谷星","矿带星")
    else if p.environment>=48 then List("平原星","高原星","旷野星")
    else List("岩星","砂岩星","石峰星","荒原星")

  def assign(prefix: String,planets: Vector[Planet]): Vector[Planet] =
    val seen = scala.collection.mutable.Set.empty[String]
    planets.map { p =>
      val choices = suffixes(p)
      val suffix = choices.find(seen.add).getOrElse {
        Iterator.from(2).map(n => choices.head+"·"+n).find(seen.add).get
      }
      p.copy(name=prefix+suffix)
    }
