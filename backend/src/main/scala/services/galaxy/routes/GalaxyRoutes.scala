package services.galaxy.routes

import services.galaxy.api.{
  CreateSaveAPIMessage,
  ListBranchesAPIMessage,
  ForkBranchAPIMessage,
  DeleteSaveAPIMessage,
  GetVisibleWorldAPIMessage,
  ListHistoryAPIMessage,
  GetHistoryFrameAPIMessage,
  GetFieldGuideAPIMessage,
  ListSavesAPIMessage
}
import services.galaxy.objects.apiTypes.{BranchInfo, FieldGuide, DeleteSaveResponse, HistoryEntry, SaveListResponse, VisibleWorldResponse}
import system.api.RegisteredAPIMessage

object GalaxyRoutes:
  val apiMessages: List[RegisteredAPIMessage] = List(
    RegisteredAPIMessage.apiWithToken[CreateSaveAPIMessage, VisibleWorldResponse],
    RegisteredAPIMessage.apiWithToken[ListBranchesAPIMessage, List[BranchInfo]],
    RegisteredAPIMessage.apiWithToken[ForkBranchAPIMessage, VisibleWorldResponse],
    RegisteredAPIMessage.apiWithToken[ListSavesAPIMessage, SaveListResponse],
    RegisteredAPIMessage.apiWithToken[GetVisibleWorldAPIMessage, VisibleWorldResponse],
    RegisteredAPIMessage.apiWithToken[ListHistoryAPIMessage, List[HistoryEntry]],
    RegisteredAPIMessage.apiWithToken[GetHistoryFrameAPIMessage, VisibleWorldResponse],
    RegisteredAPIMessage.apiWithToken[GetFieldGuideAPIMessage, FieldGuide],
    RegisteredAPIMessage.apiWithToken[DeleteSaveAPIMessage, DeleteSaveResponse]
  )
