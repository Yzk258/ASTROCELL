package services.galaxy.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.galaxy.objects.TurnEvent

/** Small index for the scrubber. Only the selected tick needs a full map. */
final case class HistoryEntry(
  tick: Int,
  systems: Int,
  territory: Int,
  civilizations: Int,
  technology: Double,
  strength: Double,
  events: List[TurnEvent],
  partial: Boolean
)

object HistoryEntry:
  given Encoder[HistoryEntry] = deriveEncoder[HistoryEntry]
  given Decoder[HistoryEntry] = deriveDecoder[HistoryEntry]

  def from(view: VisibleWorldResponse, partial: Boolean): HistoryEntry =
    val owned = view.visiblePlanets.filter(_.ownerCivId.contains(view.playerCivId))
    HistoryEntry(
      view.tick, view.visibleSystems.size, owned.size, view.visibleCivilizations.count(_.isAlive),
      owned.map(_.techLevel).sum / math.max(1, owned.size),
      owned.map(_.militaryPower).sum, view.recentEvents, partial
    )
