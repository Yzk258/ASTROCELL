package routes

import cats.effect.IO
import cats.syntax.semigroupk.*
import org.http4s.HttpApp
import org.http4s.implicits.*
import org.http4s.server.middleware.CORS
import services.account.routes.AccountRoutes
import services.chronicle.routes.ChronicleRoutes
import services.account.utils.AccountUtils
import services.galaxy.routes.GalaxyRoutes
import services.simulation.routes.SimulationRoutes
import system.api.APIMessageRouter

object ApiRouter:
  private val allApiMessages =
    AccountRoutes.apiMessages ++ GalaxyRoutes.apiMessages ++ SimulationRoutes.apiMessages ++ ChronicleRoutes.apiMessages

  private val rawRoutes =
    HealthRouter.routes <+> APIMessageRouter.routes(allApiMessages, AccountUtils.resolveUserToken)

  val httpApp: HttpApp[IO] =
    CORS.policy.withAllowOriginAll(rawRoutes).orNotFound
