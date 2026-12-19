package routes

import cats.effect.IO
import io.circe.syntax.*
import org.http4s.HttpRoutes
import org.http4s.circe.CirceEntityEncoder.*
import org.http4s.dsl.io.*
import system.DatabaseSession
import system.objects.HealthResponse

object HealthRouter:
  val routes: HttpRoutes[IO] = HttpRoutes.of[IO] {
    case GET -> Root / "api" / "health" =>
      Ok(HealthResponse("ok", DatabaseSession.activeMode).asJson)
  }
