package services.chronicle.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.chronicle.TokenHubKeys
import system.api.APIWithTokenMessage

final case class GetTokenHubPublicKeyAPIMessage(userId: UserId) extends APIWithTokenMessage[Map[String,String]]:
  override def plan(connection: Connection): IO[Map[String,String]] =
    IO.blocking(TokenHubKeys.live.publicInfo(userId.value))

object GetTokenHubPublicKeyAPIMessage:
  given Decoder[GetTokenHubPublicKeyAPIMessage] = deriveDecoder
