package services.chronicle.utils

import cats.effect.IO
import io.circe.Json
import io.circe.syntax.*
import java.sql.Connection
import java.util.UUID
import services.account.objects.UserId
import services.chronicle.ChronicleConfig
import services.chronicle.objects.Chronicle
import services.chronicle.tables.ChronicleTable
import services.galaxy.objects.{EndingType, TurnEvent}
import services.galaxy.objects.apiTypes.VisibleWorldResponse
import services.galaxy.tables.HistoryTable

object ChronicleEngine:
  private val titles = Map(
    "first_contact" -> "静默中的第一束回音", "alliance" -> "星海盟约",
    "betrayal" -> "破裂的盟誓", "war_declared" -> "航道上的战火",
    "crisis" -> "母星告急", "era" -> "星图上的十五回合", "ending" -> "最后一页星图"
  )
  private val endings = Map("dominion" -> "统治", "chaos" -> "混沌", "as_before" -> "一切如初",
    "grand_unity" -> "文明大团结", "utopian_illusion" -> "乌托邦式幻想", "poetry" -> "诗歌")

  def triggers(view: VisibleWorldResponse): List[String] =
    if view.ending.nonEmpty then List("ending")
    else
      val marks = view.recentEvents.flatMap(_.milestone).toSet
      List("betrayal","crisis","first_contact","alliance","war_declared").filter(marks.contains) ++
        Option.when(view.tick > 0 && view.tick % 15 == 0)("era")

  // Called after history has been written, inside the same transaction. No network IO.
  def schedule(conn: Connection, user: UserId, view: VisibleWorldResponse): IO[Unit] =
    val reasons = triggers(view)
    if reasons.isEmpty then IO.unit
    else
      val save = view.saveId.value
      val tick = view.tick
      val slot = if reasons.contains("ending") then "ending" else "turn"
      for
        marks <- IO.blocking(ChronicleTable.previousMarks(conn,save))
        selected = reasons.filterNot(r => r == "alliance" && marks.contains(r))
        _ <- if selected.isEmpty then IO.unit else
          HistoryTable.list(conn,user,view.saveId).flatMap { history =>
            val start = if slot == "ending" then 0 else if selected.contains("era") then tick-14 else tick
            val rows = history.filter(r => r.tick >= start && r.tick <= tick)
            val current = rows.last
            val player = view.visibleCivilizations.find(_.id == view.playerCivId).map(_.name).getOrElse("我方文明")
            val events = rows.flatMap(_.events)
            def priority(e: TurnEvent) =
              if e.kind == "ending" then 0
              else if e.tick == tick && e.milestone.nonEmpty then 1
              else if e.milestone.nonEmpty || Set("contact","war","ruins","diplomacy")(e.kind) then 2
              else if Set("colonize","transfer")(e.kind) then 3
              else 4
            val important = events.sortBy(priority).take(16).sortBy(_.tick)
            val facts = important.map(e => s"T${e.tick}　${e.summary}")
            val war = events.find(_.milestone.contains("war_declared"))
            val battlefield = war.flatMap(_.targetPlanetId).flatMap(id => view.visiblePlanets.find(_.id==id))
            val title = view.ending.map(e => "终章 · "+endings(EndingType.toString(e))).getOrElse {
              if selected.head == "war_declared" then battlefield.map(_.name+"上空的战火").getOrElse(titles(selected.head))
              else titles(selected.head)
            }
            val interval = if rows.head.tick == tick then s"第 ${tick} 回合" else s"第 ${rows.head.tick} 至 ${tick} 回合"
            val lead = selected.head match
              case "first_contact" => s"$interval，${player}的观测记录里，第一次出现了其他文明的名字。"
              case "war_declared" | "betrayal" => s"$interval，战报送抵${player}。"
              case "ending" => s"$interval，${player}的编年史写到了最后一页。"
              case "era" => s"$interval，${player}的领星数最多达到 ${rows.map(_.territory).max} 颗。这段时期共留下 ${events.size} 条可见记录。"
              case _ => s"$interval，${player}记下了这一天。"
            val relevant = events.filter(e => priority(e)<=2 && e.kind!="ending")
            val keyEvents = (if relevant.nonEmpty then relevant else events.filterNot(_.kind=="ending"))
              .sortBy(priority).take(7).groupBy(_.tick).toList.sortBy(_._1)
            val material = keyEvents.map { case (t,items) =>
              val when = if rows.size>1 then s"第 $t 回合，" else ""
              when+items.map(_.summary.replace("首次星际接触：","").replace("！","。")).mkString
            }.mkString("\n")
            val summary = s"截至第 $tick 回合，${player}拥有 ${current.territory} 颗星球，星图上可见 ${current.systems} 个星系。"
            val text = List(lead,material,summary).filter(_.nonEmpty).mkString("\n")
            val entry = Chronicle(UUID.randomUUID().toString,tick,rows.head.tick,selected,facts,
              "generating",title,text,selected.head,false,false,"",0)
            val source = Json.obj(
              "from" -> entry.startTick.asJson, "to" -> tick.asJson, "civilization" -> player.asJson,
              "reason" -> selected.asJson, "events" -> important.asJson,
              "territory" -> current.territory.asJson, "visibleSystems" -> current.systems.asJson,
              "peakTerritory" -> rows.map(_.territory).max.asJson,
              "ending" -> view.ending.asJson, "partial" -> rows.exists(_.partial).asJson)
            IO.blocking(ChronicleTable.enqueue(conn,save,slot,entry,source.noSpaces,
              ChronicleTable.settings(conn,save,ChronicleConfig.current).mode))
          }
      yield ()
