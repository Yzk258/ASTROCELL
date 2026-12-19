package services.galaxy.tables

import cats.effect.IO
import io.circe.Decoder
import io.circe.parser.decode
import io.circe.syntax.*
import java.sql.Connection
import scala.util.Using
import services.account.objects.UserId
import services.galaxy.objects.{SaveId, TurnEvent, WorldSnapshot}
import services.galaxy.objects.apiTypes.{FieldGuide, HistoryEntry, VisibleWorldResponse}
import services.galaxy.utils.FogOfWar
import system.HttpError

object HistoryTable:
  val createSql =
    """CREATE TABLE IF NOT EXISTS stellar_history (
      | save_id VARCHAR(64) NOT NULL REFERENCES stellar_saves(save_id) ON DELETE CASCADE,
      | tick INT NOT NULL, partial_log BOOLEAN NOT NULL,
      | events_json TEXT NOT NULL, index_json TEXT NOT NULL, view_json TEXT NOT NULL,
      | PRIMARY KEY (save_id, tick)
      |)""".stripMargin

  private def read[A: Decoder](json: String): A =
    decode[A](json).fold(e => throw HttpError.BadRequest(s"星史记录损坏：${e.getMessage}"), identity)

  // The caller owns the save row lock. A legacy save starts with its surviving
  // current-tick events. Earlier turns cannot be reconstructed from that log.
  def ensure(conn: Connection, world: WorldSnapshot): IO[Unit] =
    IO.blocking {
      Using.resource(conn.prepareStatement("SELECT 1 FROM stellar_history WHERE save_id=? AND tick=?")) { ps =>
        ps.setString(1, world.saveId.value)
        ps.setInt(2, world.tick)
        Using.resource(ps.executeQuery())(_.next())
      }
    }.flatMap(exists => if exists then IO.unit else
      record(conn, world, world.recentEvents.filter(_.tick == world.tick), world.tick > 0))

  def record(conn: Connection, world: WorldSnapshot, events: List[TurnEvent], partial: Boolean = false): IO[Unit] =
    IO.blocking {
      val id = world.saveId.value
      // Auto-management and early victory change the current tick in place.
      val existing = Using.resource(conn.prepareStatement(
        "SELECT events_json, partial_log FROM stellar_history WHERE save_id=? AND tick=?")) { ps =>
        ps.setString(1, id)
        ps.setInt(2, world.tick)
        Using.resource(ps.executeQuery()) { rs =>
          Option.when(rs.next())((read[List[TurnEvent]](rs.getString(1)), rs.getBoolean(2)))
        }
      }
      val all = existing.map(_._1).getOrElse(Nil) ++ events
      val incomplete = existing.map(_._2).getOrElse(partial)
      val view = FogOfWar.filterForPlayer(world)
      val visible = view.visiblePlanets.iterator.map(_.id).toSet
      // Keep the complete settlement log server-side. Both UI queries see only
      // events whose endpoints were known at this turn, even after the ending.
      val safe = view.copy(recentEvents = all.filter(e =>
        e.sourcePlanetId.forall(visible.contains) && e.targetPlanetId.forall(visible.contains)))
      val sql = if existing.isDefined then
        "UPDATE stellar_history SET partial_log=?, events_json=?, index_json=?, view_json=? WHERE save_id=? AND tick=?"
      else
        "INSERT INTO stellar_history (partial_log,events_json,index_json,view_json,save_id,tick) VALUES (?,?,?,?,?,?)"
      Using.resource(conn.prepareStatement(sql)) { ps =>
        ps.setBoolean(1, incomplete)
        ps.setString(2, all.asJson.noSpaces)
        ps.setString(3, HistoryEntry.from(safe, incomplete).asJson.noSpaces)
        ps.setString(4, safe.asJson.noSpaces)
        ps.setString(5, id)
        ps.setInt(6, world.tick)
        ps.executeUpdate()
      }
    }.void

  private def history[A](conn: Connection, user: UserId, id: SaveId, column: String,
                         first: Int, last: Int)(consume: (String,Iterator[String]) => A): IO[A] =
    IO.blocking {
      val (name,segments) = BranchTable.lineage(conn,user,id)
      val where = segments.map(_ => "(save_id=? AND tick>=? AND tick<?)").mkString(" OR ")
      val sql = s"SELECT $column FROM stellar_history WHERE tick BETWEEN ? AND ? AND ($where) ORDER BY tick"
      Using.resource(conn.prepareStatement(sql)) { ps =>
        ps.setInt(1, first)
        ps.setInt(2, last)
        segments.zipWithIndex.foreach { case ((source,from,until),i) =>
          ps.setString(3+i*3,source)
          ps.setInt(4+i*3,from)
          ps.setInt(5+i*3,until)
        }
        ps.setFetchSize(8)
        Using.resource(ps.executeQuery()) { rs =>
          consume(name,Iterator.continually(rs.next()).takeWhile(identity).map(_ => rs.getString(1)))
        }
      }
    }

  def list(conn: Connection, user: UserId, id: SaveId): IO[List[HistoryEntry]] =
    history(conn,user,id,"index_json",0,Int.MaxValue) { (_,rows) =>
      val entries = rows.map(read[HistoryEntry]).toList
      if entries.isEmpty then throw HttpError.NotFound("未找到该存档的星史。")
      entries
    }

  def guide(conn: Connection, user: UserId, id: SaveId, tick: Int): IO[FieldGuide] =
    history(conn,user,id,"view_json",0,tick) { (_,rows) =>
      val result = FieldGuide.collect(rows.map(read[VisibleWorldResponse]))
      if result.tick != tick || tick < 0 then throw HttpError.NotFound("未找到该回合的记录。")
      result
    }

  def frame(conn: Connection, user: UserId, id: SaveId, tick: Int): IO[VisibleWorldResponse] =
    history(conn,user,id,"view_json",tick,tick) { (name,rows) =>
      if !rows.hasNext then throw HttpError.NotFound("未找到该回合的星图。")
      read[VisibleWorldResponse](rows.next()).copy(saveId=id,saveName=name)
    }
