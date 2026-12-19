package services.chronicle.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.chronicle.{ChronicleConfig,TokenHubKeys}
import services.chronicle.tables.ChronicleTable
import services.chronicle.objects.ChronicleBook
import system.api.APIWithTokenMessage

final case class ListChroniclesAPIMessage(userId: UserId, saveId: SaveId) extends APIWithTokenMessage[ChronicleBook]:
  override def plan(connection: Connection): IO[ChronicleBook] =
    IO.blocking(ChronicleTable.book(connection,userId.value,saveId.value,ChronicleConfig.current,TokenHubKeys.live.keyFor(userId.value).nonEmpty))

object ListChroniclesAPIMessage:
  given Decoder[ListChroniclesAPIMessage] = deriveDecoder
