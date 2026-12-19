package services.chronicle.objects

import io.circe.Encoder
import io.circe.generic.semiauto.deriveEncoder

final case class ChronicleBook(
  entries: List[Chronicle], mode: String, configured: Boolean,
  textUsed: Int, textLimit: Int, imageUsed: Int, imageLimit: Int,
  dailyImages: Int, dailyLimit: Int, tokens: Long, periodicImage: Boolean
)
object ChronicleBook:
  given Encoder[ChronicleBook] = deriveEncoder
