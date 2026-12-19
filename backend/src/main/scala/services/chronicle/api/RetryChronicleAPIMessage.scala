package services.chronicle.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.account.objects.UserId
import services.galaxy.objects.SaveId
import services.chronicle.{ChronicleConfig,TokenHubKeys}
import services.chronicle.tables.ChronicleTable
import system.HttpError
import system.api.APIWithTokenMessage

final case class RetryChronicleAPIMessage(userId: UserId, saveId: SaveId, entryId: String) extends APIWithTokenMessage[Boolean]:
  override def plan(connection: Connection): IO[Boolean] =
    IO.blocking {
      if TokenHubKeys.live.keyFor(userId.value).isEmpty then throw HttpError.Conflict("请先在游戏设置中配置模型密钥。")
      ChronicleTable.retry(connection,userId.value,saveId.value,entryId,ChronicleConfig.current)
    }

object RetryChronicleAPIMessage:
  given Decoder[RetryChronicleAPIMessage] = deriveDecoder
