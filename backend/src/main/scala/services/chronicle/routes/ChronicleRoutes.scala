package services.chronicle.routes

import services.chronicle.api.*
import services.chronicle.objects.{ChronicleBook,ChronicleSettingsView}
import system.api.RegisteredAPIMessage

object ChronicleRoutes:
  val apiMessages: List[RegisteredAPIMessage] = List(
    RegisteredAPIMessage.apiWithToken[GetTokenHubPublicKeyAPIMessage, Map[String,String]],
    RegisteredAPIMessage.apiWithToken[GetChronicleSettingsAPIMessage, ChronicleSettingsView],
    RegisteredAPIMessage.apiWithToken[UpdateChronicleSettingsAPIMessage, ChronicleSettingsView],
    RegisteredAPIMessage.apiWithToken[ListChroniclesAPIMessage, ChronicleBook],
    RegisteredAPIMessage.apiWithToken[GetChronicleImageAPIMessage, String],
    RegisteredAPIMessage.apiWithToken[RetryChronicleAPIMessage, Boolean]
  )
