package services.simulation.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import services.account.objects.UserId
import services.chronicle.utils.ChronicleEngine
import services.galaxy.objects.{EndingType, SaveId, TurnEvent}
import services.galaxy.objects.apiTypes.VisibleWorldResponse
import services.galaxy.tables.SaveTable
import services.galaxy.utils.FogOfWar
import system.HttpError
import system.api.APIWithTokenMessage

import java.sql.Connection

final case class TriggerIsolationEndingAPIMessage(
  userId: UserId,
  saveId: SaveId
) extends APIWithTokenMessage[VisibleWorldResponse]:
  override def plan(connection: Connection): IO[VisibleWorldResponse] =
    SaveTable.findSnapshot(connection, userId, saveId).flatMap {
      case None =>
        IO.raiseError(HttpError.NotFound("未找到指定存档。"))
      case Some(world) if !world.isolationWarning || world.ending.isDefined =>
        IO.raiseError(HttpError.Conflict("当前不满足提前结算孤岛结局的条件。"))
      case Some(world) =>
        val ev = TurnEvent(world.tick, "ending", Some(0), None, "玩家接受孤岛预警，提前结算「一切如初结局」。")
        val nextWorld = world.copy(
          ending = Some(EndingType.AsBefore),
          isolationWarning = false,
          recentEvents = (ev :: world.recentEvents).take(24)
        )
        val view = FogOfWar.filterForPlayer(nextWorld)
        SaveTable.updateSave(connection, userId, nextWorld, List(ev)) *>
          ChronicleEngine.schedule(connection, userId, view.copy(recentEvents=List(ev))).as(view)
    }

object TriggerIsolationEndingAPIMessage:
  given Decoder[TriggerIsolationEndingAPIMessage] = deriveDecoder[TriggerIsolationEndingAPIMessage]
