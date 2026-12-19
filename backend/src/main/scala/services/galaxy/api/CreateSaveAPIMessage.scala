package services.galaxy.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.galaxy.objects.apiTypes.VisibleWorldResponse
import services.galaxy.tables.SaveTable
import services.galaxy.utils.{FogOfWar, UniverseGenerator}
import system.api.APIWithTokenMessage

import java.sql.Connection
import java.util.UUID

final case class CreateSaveAPIMessage(
  userId: UserId,
  saveName: String,
  universeSize: Option[String] = None,
  systemCount: Option[Int] = None,
  planetsPerSystemMin: Option[Int] = None,
  planetsPerSystemMax: Option[Int] = None,
  worldSeed: Option[Long] = None
) extends APIWithTokenMessage[VisibleWorldResponse]:
  override def plan(connection: Connection): IO[VisibleWorldResponse] =
    val cleanName = if saveName.trim.isEmpty then "未命名星域存档" else saveName.trim
    val sizeKey = universeSize.map(_.trim.toLowerCase).filter(Set("small", "medium", "large").contains).getOrElse("small")
    val saveId = SaveId(UUID.randomUUID().toString)
    val seed = worldSeed.getOrElse(System.currentTimeMillis())
    val snapshot = UniverseGenerator.createInitialWorld(
      saveId = saveId,
      saveName = cleanName,
      seed = seed,
      universeSize = sizeKey,
      systemCountOverride = systemCount,
      minPlanetsOverride = planetsPerSystemMin,
      maxPlanetsOverride = planetsPerSystemMax
    )
    SaveTable.insertSave(connection, userId, snapshot).as(FogOfWar.filterForPlayer(snapshot))

object CreateSaveAPIMessage:
  given Decoder[CreateSaveAPIMessage] = deriveDecoder[CreateSaveAPIMessage]
