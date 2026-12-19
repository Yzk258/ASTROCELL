package services.chronicle.objects

import io.circe.Encoder
import io.circe.generic.semiauto.deriveEncoder

final case class ChronicleSettingsView(
  settings: ChronicleSettings, defaults: ChronicleSettings,
  modes: List[String], textModels: List[String], imageModels: List[String],
  configured: Boolean, keySource: String, textUsed: Int, imageUsed: Int, dailyTextsLeft: Int, dailyImagesLeft: Int
)
object ChronicleSettingsView:
  given Encoder[ChronicleSettingsView] = deriveEncoder
