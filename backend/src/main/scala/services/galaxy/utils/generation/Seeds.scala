package services.galaxy.utils.generation

import scala.util.Random

/** Each subsystem owns a deterministic stream. Never use iteration order of a map as entropy. */
private[galaxy] final class Seeds(seed: Long):
  def apply(stage: String,index: Int=0): Random =
    val key = seed ^ (stage.hashCode.toLong << 32) ^ index.toLong
    new Random(new java.util.SplittableRandom(key).nextLong())
