package services.simulation.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import services.account.objects.UserId
import services.chronicle.utils.ChronicleEngine
import services.galaxy.objects.SaveId
import services.galaxy.tables.{BranchTable,SaveTable}
import services.galaxy.utils.FogOfWar
import services.simulation.objects.{DiplomacyReply, PlayerCommand}
import services.simulation.objects.apiTypes.AdvanceTurnResponse
import services.simulation.utils.SimulationEngine
import system.HttpError
import system.api.APIWithTokenMessage

import java.sql.Connection

final case class AdvanceTurnAPIMessage(
  userId: UserId,
  saveId: SaveId,
  expectedTick: Int,
  commands: List[PlayerCommand],
  diplomacyReplies: List[DiplomacyReply]
) extends APIWithTokenMessage[AdvanceTurnResponse]:
  override def plan(connection: Connection): IO[AdvanceTurnResponse] =
    SaveTable.findSnapshot(connection, userId, saveId).flatMap {
      case None =>
        IO.raiseError(HttpError.NotFound("未找到指定存档。"))
      case Some(world) if world.ending.isDefined =>
        IO.raiseError(HttpError.Conflict("该局已达成结局，无法继续推进回合。"))
      case Some(world) if world.tick != expectedTick =>
        IO.raiseError(HttpError.Conflict(s"回合号冲突（期望 $expectedTick，实际 ${world.tick}），请刷新后重试。"))
      case Some(world) =>
        val (nextWorld, turnEvents) = SimulationEngine.advance(world, commands, diplomacyReplies)
        val view = FogOfWar.filterForPlayer(nextWorld.copy(recentEvents = turnEvents))
        BranchTable.archive(connection, world) *>
          SaveTable.updateSave(connection, userId, nextWorld, turnEvents) *>
          ChronicleEngine.schedule(connection, userId, view).as(
            AdvanceTurnResponse(FogOfWar.filterForPlayer(nextWorld), view.recentEvents))
    }

object AdvanceTurnAPIMessage:
  given Decoder[AdvanceTurnAPIMessage] = deriveDecoder[AdvanceTurnAPIMessage]
