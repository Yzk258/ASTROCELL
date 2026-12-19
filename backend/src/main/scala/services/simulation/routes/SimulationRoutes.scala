package services.simulation.routes

import services.galaxy.objects.apiTypes.VisibleWorldResponse
import services.simulation.api.{
  AdvanceTurnAPIMessage,
  ToggleAutoManageAPIMessage,
  TriggerIsolationEndingAPIMessage
}
import services.simulation.objects.apiTypes.AdvanceTurnResponse
import system.api.RegisteredAPIMessage

object SimulationRoutes:
  val apiMessages: List[RegisteredAPIMessage] = List(
    RegisteredAPIMessage.apiWithToken[AdvanceTurnAPIMessage, AdvanceTurnResponse],
    RegisteredAPIMessage.apiWithToken[ToggleAutoManageAPIMessage, VisibleWorldResponse],
    RegisteredAPIMessage.apiWithToken[TriggerIsolationEndingAPIMessage, VisibleWorldResponse]
  )
