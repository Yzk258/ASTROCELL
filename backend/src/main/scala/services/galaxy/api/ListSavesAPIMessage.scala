package services.galaxy.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import services.account.objects.UserId
import services.galaxy.objects.apiTypes.SaveListResponse
import services.galaxy.tables.SaveTable
import system.api.APIWithTokenMessage

import java.sql.Connection

final case class ListSavesAPIMessage(
  userId: UserId
) extends APIWithTokenMessage[SaveListResponse]:
  override def plan(connection: Connection): IO[SaveListResponse] =
    SaveTable.listSaves(connection, userId).map(SaveListResponse.apply)

object ListSavesAPIMessage:
  given Decoder[ListSavesAPIMessage] = deriveDecoder[ListSavesAPIMessage]
