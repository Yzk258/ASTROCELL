package services.chronicle.objects

final case class GenerationJob(
  save: String, entry: Chronicle, mode: String, prompt: String, imagePrompt: String, lease: String, owner: String
)
