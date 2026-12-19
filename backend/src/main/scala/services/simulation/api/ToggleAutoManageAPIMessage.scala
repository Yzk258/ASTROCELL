package services.simulation.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.galaxy.objects.apiTypes.VisibleWorldResponse
import services.galaxy.tables.SaveTable
import services.galaxy.utils.FogOfWar
import system.HttpError
import system.api.APIWithTokenMessage

import java.sql.Connection

final case class ToggleAutoManageAPIMessage(
  userId: UserId,
  saveId: SaveId,
  planetId: Int,
  enabled: Boolean
) extends APIWithTokenMessage[VisibleWorldResponse]:
  override def plan(connection: Connection): IO[VisibleWorldResponse] =
    SaveTable.findSnapshot(connection, userId, saveId).flatMap {
      case None =>
        IO.raiseError(HttpError.NotFound("未找到指定存档。"))
      case Some(world) if world.ending.isDefined =>
        IO.raiseError(HttpError.Conflict("终局时间线为只读。"))
      case Some(world) =>
        world.planets.find(_.id == planetId) match
          case Some(p) if p.ownerCivId.contains(world.playerCivId) =>
            val updatedPlanets = world.planets.map(x => if x.id == planetId then x.copy(isAutoManaged = enabled) else x)
            val nextWorld = world.copy(planets = updatedPlanets)
            SaveTable.updateSave(connection, userId, nextWorld).as(FogOfWar.filterForPlayer(nextWorld))
          case _ =>
            IO.raiseError(HttpError.Forbidden("只能切换本方统治星球的自动托管状态。"))
    }

object ToggleAutoManageAPIMessage:
  given Decoder[ToggleAutoManageAPIMessage] = deriveDecoder[ToggleAutoManageAPIMessage]
