package services.galaxy.tables

import cats.effect.IO
import io.circe.parser.decode
import io.circe.syntax.*
import java.io.{ByteArrayInputStream, ByteArrayOutputStream}
import java.nio.charset.StandardCharsets.UTF_8
import java.sql.Connection
import java.util.UUID
import java.util.zip.{GZIPInputStream,GZIPOutputStream}
import scala.util.Using
import services.account.objects.UserId
import services.galaxy.objects.{EndingType,SaveId,TurnEvent,WorldSnapshot}
import services.galaxy.objects.apiTypes.{BranchInfo,VisibleWorldResponse}
import services.galaxy.utils.FogOfWar
import system.HttpError

object BranchTable:
  def initialize(conn: Connection): Unit = Using.resource(conn.createStatement()) { stmt =>
    stmt.execute("""CREATE TABLE IF NOT EXISTS stellar_branches (
      save_id VARCHAR(64) PRIMARY KEY REFERENCES stellar_saves(save_id) ON DELETE CASCADE,
      parent_id VARCHAR(64) NOT NULL REFERENCES stellar_saves(save_id),
      root_id VARCHAR(64) NOT NULL, fork_tick INT NOT NULL, created_at BIGINT NOT NULL)""")
    stmt.execute("CREATE INDEX IF NOT EXISTS stellar_branch_root ON stellar_branches(root_id)")
    stmt.execute("CREATE INDEX IF NOT EXISTS stellar_branch_parent ON stellar_branches(parent_id)")
    stmt.execute("ALTER TABLE stellar_history ADD COLUMN IF NOT EXISTS world_gz BYTEA")
    ()
  }

  // The live tip is already in stellar_saves. Freeze it once, just before it is replaced.
  // These server-only bytes must never be used as the player-visible history response.
  def archive(c: Connection, world: WorldSnapshot): IO[Unit] = IO.blocking {
    val bytes = new ByteArrayOutputStream()
    Using.resource(new GZIPOutputStream(bytes))(_.write(world.asJson.noSpaces.getBytes(UTF_8)))
    Using.resource(c.prepareStatement("UPDATE stellar_history SET world_gz=? WHERE save_id=? AND tick=?")) { ps =>
      ps.setBytes(1,bytes.toByteArray)
      ps.setString(2,world.saveId.value)
      ps.setInt(3,world.tick)
      if ps.executeUpdate()!=1 then throw HttpError.Conflict("星史记录缺失，未推进回合。")
    }
  }

  private def root(c: Connection, id: SaveId): String =
    Using.resource(c.prepareStatement("SELECT root_id FROM stellar_branches WHERE save_id=?")) { ps =>
      ps.setString(1,id.value)
      Using.resource(ps.executeQuery())(rs => if rs.next() then rs.getString(1) else id.value)
    }

  def list(c: Connection, user: UserId, id: SaveId): IO[List[BranchInfo]] = IO.blocking {
    val family = root(c,id)
    val sql = """SELECT s.save_id,s.save_name,s.tick,s.ending,b.parent_id,b.fork_tick,
      (SELECT MIN(h.tick) FROM stellar_history h WHERE h.save_id=s.save_id AND h.world_gz IS NOT NULL) AS earliest
      FROM stellar_saves s LEFT JOIN stellar_branches b ON s.save_id=b.save_id
      WHERE s.user_id=? AND (s.save_id=? OR b.root_id=?)
      ORDER BY COALESCE(b.created_at,0),s.save_id"""
    Using.resource(c.prepareStatement(sql)) { ps =>
      ps.setString(1,user.value)
      ps.setString(2,family)
      ps.setString(3,family)
      Using.resource(ps.executeQuery()) { rs =>
        val result = List.newBuilder[BranchInfo]
        while rs.next() do
          val tick = rs.getInt("tick")
          val earliest = rs.getInt("earliest")
          val first = if rs.wasNull() then tick else earliest
          result += BranchInfo(SaveId(rs.getString("save_id")),rs.getString("save_name"),
            Option(rs.getString("parent_id")).map(SaveId.apply),rs.getInt("fork_tick"),tick,
            Option(rs.getString("ending")).flatMap(EndingType.fromString(_).toOption),first)
        val rows = result.result()
        if !rows.exists(_.saveId == id) then throw HttpError.NotFound("未找到该时间线。")
        rows
      }
    }
  }

  // A branch owns the fork tick itself. Earlier turns are immutable and shared with
  // its ancestors. Forking repeatedly at one tick must not duplicate that tick.
  def lineage(c: Connection, user: UserId, id: SaveId): (String,List[(String,Int,Int)]) =
    val sql = """SELECT s.save_name,b.parent_id,b.fork_tick FROM stellar_saves s
      LEFT JOIN stellar_branches b ON b.save_id=s.save_id WHERE s.user_id=? AND s.save_id=?"""
    Using.resource(c.prepareStatement(sql)) { ps =>
      ps.setString(1,user.value)
      var next = Option(id.value)
      var until = Int.MaxValue
      var name = ""
      var segments = List.empty[(String,Int,Int)]
      while next.nonEmpty && until > 0 do
        val key = next.get
        ps.setString(2,key)
        Using.resource(ps.executeQuery()) { rs =>
          if !rs.next() then throw HttpError.NotFound("未找到该时间线。")
          if key==id.value then name = rs.getString(1)
          val from = rs.getInt(3)
          if from < until then segments = (key,from,until) :: segments
          until = from
          next = Option(rs.getString(2))
        }
      (name,segments)
    }

  private def restore(c: Connection, current: WorldSnapshot, tick: Int): (WorldSnapshot,List[TurnEvent],Boolean) =
    val sql = "SELECT world_gz,events_json,partial_log FROM stellar_history WHERE save_id=? AND tick=?"
    Using.resource(c.prepareStatement(sql)) { ps =>
      ps.setString(1,current.saveId.value)
      ps.setInt(2,tick)
      Using.resource(ps.executeQuery()) { rs =>
        if tick < 0 || tick > current.tick || !rs.next() then throw HttpError.BadRequest("请选择这条时间线上的回合。")
        val world = if tick == current.tick then current else
          val bytes = Option(rs.getBytes(1)).getOrElse(throw HttpError.Conflict("旧回合仅能回看，缺少完整世界数据。"))
          val raw = Using.resource(new GZIPInputStream(new ByteArrayInputStream(bytes)))(in => new String(in.readAllBytes(),UTF_8))
          decode[WorldSnapshot](raw).fold(_ => throw HttpError.Conflict("分支快照损坏。"),identity)
        if world.saveId != current.saveId || world.tick != tick || world.ending.nonEmpty then
          throw HttpError.Conflict("无法从该节点创建分支，请选择结局前的回合。")
        val events = decode[List[TurnEvent]](rs.getString(2)).fold(_ => throw HttpError.Conflict("星史事件损坏。"),identity)
        (world,events,rs.getBoolean(3))
      }
    }

  def fork(c: Connection, user: UserId, parent: SaveId, tick: Int, name: String): IO[VisibleWorldResponse] =
    SaveTable.findSnapshot(c,user,parent).flatMap {
      case None => IO.raiseError(HttpError.NotFound("未找到来源时间线。"))
      case Some(current) =>
        for
          state <- IO.blocking {
            if name.trim.isEmpty || name.trim.length > 48 || name.exists(_.isControl) then
              throw HttpError.BadRequest("分支名称需为 1 至 48 个字符。")
            restore(c,current,tick)
          }
          child = state._1.copy(saveId=SaveId(UUID.randomUUID().toString),saveName=name.trim)
          _ <- SaveTable.insertSave(c,user,child,Some(state._2),state._3)
          _ <- IO.blocking {
            val family = root(c,parent)
            Using.resource(c.prepareStatement(
              "INSERT INTO stellar_branches(save_id,parent_id,root_id,fork_tick,created_at) VALUES(?,?,?,?,?)")) { ps =>
              ps.setString(1,child.saveId.value)
              ps.setString(2,parent.value)
              ps.setString(3,family)
              ps.setInt(4,tick)
              ps.setLong(5,System.currentTimeMillis())
              ps.executeUpdate()
            }
            Using.resource(c.prepareStatement("""INSERT INTO stellar_chronicle_settings(save_id,payload)
              SELECT ?,payload FROM stellar_chronicle_settings WHERE save_id=?""")) { ps =>
              ps.setString(1,child.saveId.value)
              ps.setString(2,parent.value)
              ps.executeUpdate()
            }
          }
        yield FogOfWar.filterForPlayer(child)
    }
