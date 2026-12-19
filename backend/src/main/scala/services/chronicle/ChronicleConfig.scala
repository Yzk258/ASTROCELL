package services.chronicle

import java.nio.file.Path

final case class ChronicleConfig(
  mode: String = "FULL",
  textLimit: Int = 20,
  imageLimit: Int = 4,
  dailyImages: Int = 10,
  dailyTexts: Int = 60,
  periodicImage: Boolean = false,
  textModel: String = "deepseek-v4.1-flash",
  imageModel: String = "hy-world2-panorama",
  storage: Path = Path.of("storage", "chronicles")
)

object ChronicleConfig:
  private def env(name: String) = sys.env.get(name).map(_.trim).filter(_.nonEmpty)
  private def limit(name: String, default: Int) =
    env(name).fold(default)(v => v.toIntOption.filter(_ >= 0).getOrElse(0))
  val current = ChronicleConfig(
    mode = env("CHRONICLE_MODE").fold("FULL")(v => if Set("TEXT_ONLY","FULL")(v.toUpperCase) then v.toUpperCase else "MOCK"),
    textLimit = limit("CHRONICLE_TEXT_LIMIT",20),
    imageLimit = limit("CHRONICLE_IMAGE_LIMIT",4),
    dailyImages = limit("CHRONICLE_DAILY_IMAGES",10),
    dailyTexts = limit("CHRONICLE_DAILY_TEXTS",60),
    periodicImage = env("CHRONICLE_ERA_IMAGES").contains("1"),
    textModel = env("CHRONICLE_TEXT_MODEL").getOrElse("deepseek-v4.1-flash"),
    imageModel = env("CHRONICLE_IMAGE_MODEL").getOrElse("hy-world2-panorama")
  )
