package services.chronicle.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.chronicle.ChronicleConfig
import services.chronicle.tables.ChronicleTable
import services.chronicle.utils.Illustrations
import system.api.APIWithTokenMessage

final case class GetChronicleImageAPIMessage(userId: UserId, saveId: SaveId, entryId: String) extends APIWithTokenMessage[String]:
  override def plan(connection: Connection): IO[String] =
    IO.blocking(ChronicleTable.imagePath(connection,userId.value,saveId.value,entryId))
      .flatMap(name => Illustrations(ChronicleConfig.current.storage).read(saveId.value,name))

object GetChronicleImageAPIMessage:
  given Decoder[GetChronicleImageAPIMessage] = deriveDecoder
