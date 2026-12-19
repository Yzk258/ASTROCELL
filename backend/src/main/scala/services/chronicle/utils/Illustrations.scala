package services.chronicle.utils

import cats.effect.IO
import java.io.ByteArrayInputStream
import java.nio.file.{Files,Path,StandardCopyOption}
import java.util.{Base64,UUID}
import javax.imageio.ImageIO
import scala.util.Using
import services.chronicle.objects.GenerationJob
import system.HttpError

final class Illustrations(root: Path):
  private val filename = "tick_[0-9]+_[0-9a-f-]{36}\\.png"
  private def directory(save: String) = root.resolve(UUID.fromString(save).toString)

  def store(job: GenerationJob,bytes: Array[Byte]): IO[String] = IO.blocking {
    require(bytes.length<=12*1024*1024)
    val dir = directory(job.save)
    Files.createDirectories(dir)
    val name = s"tick_${job.entry.tick}_${job.entry.id}.png"
    require(name.matches(filename))
    val temp = Files.createTempFile(dir,"part-", ".tmp")
    try
      Using.resource(ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) { in =>
        val reader = ImageIO.getImageReaders(in).next()
        try
          reader.setInput(in)
          val w = reader.getWidth(0)
          val h = reader.getHeight(0)
          require(w>0 && h>0 && w.toLong*h<=20000000L && w<=8192 && h<=8192)
          require(ImageIO.write(reader.read(0),"png",temp.toFile))
          require(Files.size(temp)<=24*1024*1024)
        finally reader.dispose()
      }
      Files.move(temp,dir.resolve(name),StandardCopyOption.REPLACE_EXISTING)
      name
    finally Files.deleteIfExists(temp)
  }

  def read(save: String,name: String): IO[String] = IO.blocking {
    require(name.matches(filename))
    val path = directory(save).resolve(name)
    if !Files.isRegularFile(path) then throw HttpError.NotFound("插图文件不存在。")
    "data:image/png;base64,"+Base64.getEncoder.encodeToString(Files.readAllBytes(path))
  }

  def discard(save: String,name: String): IO[Unit] = IO.blocking {
    require(name.matches(filename))
    Files.deleteIfExists(directory(save).resolve(name))
  }.void

  def clean(save: String): IO[Unit] = IO.blocking {
    val dir = directory(save)
    if Files.isDirectory(dir) && !Files.isSymbolicLink(dir) then
      Using.resource(Files.newDirectoryStream(dir)) { files =>
        files.forEach { path =>
          if path.getFileName.toString.matches(filename) then Files.deleteIfExists(path)
        }
      }
      if Option(dir.toFile.list()).exists(_.isEmpty) then Files.deleteIfExists(dir)
    ()
  }
