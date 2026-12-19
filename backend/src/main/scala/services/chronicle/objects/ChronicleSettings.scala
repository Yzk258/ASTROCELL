package services.chronicle.objects

import io.circe.{Decoder,Encoder}
import io.circe.generic.semiauto.{deriveDecoder,deriveEncoder}
import services.chronicle.ChronicleConfig
import system.HttpError

final case class ChronicleSettings(
  mode: String, textModel: String, imageModel: String,
  textLimit: Int, imageLimit: Int, textTimeout: Int, imageTimeout: Int, periodicImage: Boolean
)

object ChronicleSettings:
  given Decoder[ChronicleSettings] = deriveDecoder
  given Encoder[ChronicleSettings] = deriveEncoder

  def defaults(base: ChronicleConfig): ChronicleSettings =
    ChronicleSettings(base.mode,base.textModel,base.imageModel,base.textLimit,base.imageLimit,45,130,base.periodicImage)

  def modes(base: ChronicleConfig): List[String] = base.mode match
    case "FULL" => List("FULL","TEXT_ONLY","MOCK")
    case "TEXT_ONLY" => List("TEXT_ONLY","MOCK")
    case _ => List("MOCK")

  def texts(base: ChronicleConfig): List[String] =
    List(base.textModel,"deepseek-v4.1-flash","deepseek-v4.1-flash-economy").distinct
  def images(base: ChronicleConfig): List[String] =
    List(base.imageModel,"hy-world2-panorama","wand-vega-image-lite").distinct

  // Apply lower server ceilings even when loading a preference saved before a restart.
  def bounded(p: ChronicleSettings,base: ChronicleConfig): ChronicleSettings =
    p.copy(
      mode = if modes(base).contains(p.mode) then p.mode else if p.mode=="FULL" then base.mode else "MOCK",
      textModel = if texts(base).contains(p.textModel) then p.textModel else base.textModel,
      imageModel = if images(base).contains(p.imageModel) then p.imageModel else base.imageModel,
      textLimit = p.textLimit.max(0).min(base.textLimit), imageLimit = p.imageLimit.max(0).min(base.imageLimit),
      textTimeout = p.textTimeout.max(1).min(90), imageTimeout = p.imageTimeout.max(1).min(180)
    )

  def validate(p: ChronicleSettings,base: ChronicleConfig): Unit =
    if bounded(p,base)!=p then throw HttpError.BadRequest("模式、模型、调用次数或超时时间超出允许范围。")
