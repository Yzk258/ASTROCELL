package system

enum HttpError(val message: String) extends RuntimeException(message):
  case BadRequest(msg: String) extends HttpError(msg)
  case Unauthorized(msg: String) extends HttpError(msg)
  case Forbidden(msg: String) extends HttpError(msg)
  case NotFound(msg: String) extends HttpError(msg)
  case Conflict(msg: String) extends HttpError(msg)
