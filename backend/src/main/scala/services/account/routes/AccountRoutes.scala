package services.account.routes

import services.account.api.{LoginAccountAPIMessage, RegisterAccountAPIMessage}
import services.account.objects.apiTypes.AuthResponse
import system.api.RegisteredAPIMessage

object AccountRoutes:
  val apiMessages: List[RegisteredAPIMessage] = List(
    RegisteredAPIMessage.api[RegisterAccountAPIMessage, AuthResponse],
    RegisteredAPIMessage.api[LoginAccountAPIMessage, AuthResponse]
  )
