package services.chronicle.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.chronicle.ChronicleConfig
import services.chronicle.tables.ChronicleTable
import services.chronicle.objects.{ChronicleSettings,ChronicleSettingsView}
import system.api.APIWithTokenMessage

final case class UpdateChronicleSettingsAPIMessage(userId: UserId, saveId: SaveId, settings: ChronicleSettings,
    encryptedKey: Option[String]=None, clearKey: Option[Boolean]=None)
    extends APIWithTokenMessage[ChronicleSettingsView]:
  override def plan(connection: Connection): IO[ChronicleSettingsView] =
    IO.blocking(ChronicleTable.settingsView(connection,userId.value,saveId.value,ChronicleConfig.current,Some(settings),
      encryptedKey,clearKey.getOrElse(false)))

object UpdateChronicleSettingsAPIMessage:
  given Decoder[UpdateChronicleSettingsAPIMessage] = deriveDecoder
