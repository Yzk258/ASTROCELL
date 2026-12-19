package services.galaxy.tables

import cats.effect.IO
import io.circe.parser.decode
import io.circe.syntax.*
import services.account.objects.UserId
import services.galaxy.objects.{EndingType, SaveId, SaveSummary, TurnEvent, WorldSnapshot}
import system.HttpError

import java.sql.Connection
import scala.util.Using

object SaveTable:

  private val upsertSaveSql =
    """INSERT INTO stellar_saves (save_id, user_id, save_name, tick, ending, snapshot_json, updated_at)
      |VALUES (?, ?, ?, ?, ?, ?, ?)""".stripMargin

  private val updateSaveSql =
    """UPDATE stellar_saves
      |SET tick = ?, ending = ?, snapshot_json = ?, updated_at = ?
      |WHERE save_id = ? AND user_id = ?""".stripMargin

  private val findByIdSql =
    "SELECT snapshot_json FROM stellar_saves WHERE save_id = ? AND user_id = ? FOR UPDATE"

  private val listByUserSql =
    "SELECT save_id, save_name, tick, ending, updated_at FROM stellar_saves WHERE user_id = ? ORDER BY updated_at DESC"

  private val deleteByIdSql =
    "DELETE FROM stellar_saves WHERE save_id = ? AND user_id = ?"

  def insertSave(connection: Connection, userId: UserId, snapshot: WorldSnapshot,
                 forkEvents: Option[List[TurnEvent]] = None, partial: Boolean = false): IO[Unit] =
    IO.blocking {
      val ps = connection.prepareStatement(upsertSaveSql)
      try
        ps.setString(1, snapshot.saveId.value)
        ps.setString(2, userId.value)
        ps.setString(3, snapshot.saveName)
        ps.setInt(4, snapshot.tick)
        ps.setString(5, snapshot.ending.map(EndingType.toString).orNull)
        ps.setString(6, snapshot.asJson.noSpaces)
        ps.setLong(7, System.currentTimeMillis())
        ps.executeUpdate()
      finally ps.close()
    }.void *> HistoryTable.record(connection, snapshot, forkEvents.getOrElse(snapshot.recentEvents), partial)

  def updateSave(connection: Connection, userId: UserId, snapshot: WorldSnapshot, events: List[TurnEvent] = Nil): IO[Unit] =
    IO.blocking {
      val ps = connection.prepareStatement(updateSaveSql)
      try
        ps.setInt(1, snapshot.tick)
        ps.setString(2, snapshot.ending.map(EndingType.toString).orNull)
        ps.setString(3, snapshot.asJson.noSpaces)
        ps.setLong(4, System.currentTimeMillis())
        ps.setString(5, snapshot.saveId.value)
        ps.setString(6, userId.value)
        ps.executeUpdate()
      finally ps.close()
    }.void *> HistoryTable.record(connection, snapshot, events)

  def findSnapshot(connection: Connection, userId: UserId, saveId: SaveId): IO[Option[WorldSnapshot]] =
    IO.blocking {
      val ps = connection.prepareStatement(findByIdSql)
      try
        ps.setString(1, saveId.value)
        ps.setString(2, userId.value)
        val rs = ps.executeQuery()
        try
          if rs.next() then Some(rs.getString("snapshot_json"))
          else None
        finally rs.close()
      finally ps.close()
    }.flatMap {
      case None => IO.pure(None)
      case Some(raw) =>
        IO.fromEither(decode[WorldSnapshot](raw).left.map(err => HttpError.BadRequest(s"存档数据损坏：${err.getMessage}")))
          .flatTap(snapshot => HistoryTable.ensure(connection, snapshot))
          .map(Some(_))
    }

  def listSaves(connection: Connection, userId: UserId): IO[List[SaveSummary]] =
    IO.blocking {
      val ps = connection.prepareStatement(listByUserSql)
      try
        ps.setString(1, userId.value)
        val rs = ps.executeQuery()
        val buf = scala.collection.mutable.ListBuffer.empty[SaveSummary]
        try
          while rs.next() do
            val endingRaw = Option(rs.getString("ending"))
            val ending = endingRaw.flatMap(e => EndingType.fromString(e).toOption)
            buf += SaveSummary(
              saveId = SaveId(rs.getString("save_id")),
              saveName = rs.getString("save_name"),
              tick = rs.getInt("tick"),
              ending = ending,
              updatedAt = rs.getLong("updated_at")
            )
          buf.toList
        finally rs.close()
      finally ps.close()
    }

  def deleteSave(connection: Connection, userId: UserId, saveId: SaveId): IO[Boolean] =
    IO.blocking {
      Using.resource(connection.prepareStatement(
        "SELECT save_id FROM stellar_saves WHERE save_id=? AND user_id=? FOR UPDATE")) { lock =>
        lock.setString(1,saveId.value)
        lock.setString(2,userId.value)
        if Using.resource(lock.executeQuery())(_.next()) then
          Using.resource(connection.prepareStatement("SELECT 1 FROM stellar_branches WHERE parent_id=?")) { children =>
            children.setString(1,saveId.value)
            if Using.resource(children.executeQuery())(_.next()) then
              throw HttpError.Conflict("这条时间线仍有子分支，请先删除其子分支。")
          }
      }
      val ps = connection.prepareStatement(deleteByIdSql)
      try
        ps.setString(1, saveId.value)
        ps.setString(2, userId.value)
        ps.executeUpdate() > 0
      finally ps.close()
    }
