package services.chronicle

import io.circe.Json
import io.circe.parser.parse
import io.circe.syntax.*
import java.nio.charset.StandardCharsets.UTF_8
import java.nio.file.{Files,Path,StandardCopyOption}
import java.security.{KeyFactory,KeyPair,KeyPairGenerator}
import java.security.interfaces.RSAPrivateCrtKey
import java.security.spec.{MGF1ParameterSpec,PKCS8EncodedKeySpec,RSAPublicKeySpec}
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.{OAEPParameterSpec,PSource}
import scala.util.control.NonFatal
import system.HttpError

/** The browser can replace only the authenticated account's entry. No API exports stored keys. */
final class TokenHubKeys(file: Path, privateFile: Path, environment: Option[String]):
  private val shared = "@server"
  private val encoder = Base64.getEncoder
  private val decoder = Base64.getDecoder

  private def replace(path: Path,bytes: Array[Byte]): Unit =
    Files.createDirectories(path.getParent)
    val temp = Files.createTempFile(path.getParent,".tokenhub-", ".tmp")
    try
      Files.write(temp,bytes)
      Files.move(temp,path,StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING)
    finally Files.deleteIfExists(temp)

  private lazy val pair: KeyPair =
    if Files.exists(privateFile) then
      val factory = KeyFactory.getInstance("RSA")
      val key = factory.generatePrivate(new PKCS8EncodedKeySpec(Files.readAllBytes(privateFile))).asInstanceOf[RSAPrivateCrtKey]
      new KeyPair(factory.generatePublic(new RSAPublicKeySpec(key.getModulus,key.getPublicExponent)),key)
    else
      val generator = KeyPairGenerator.getInstance("RSA")
      generator.initialize(3072)
      val result = generator.generateKeyPair()
      replace(privateFile,result.getPrivate.getEncoded)
      result

  private def label(user: String) = ("stellar/tokenhub/v1/"+user).getBytes(UTF_8)
  private def cipher(user: String,mode: Int): Cipher =
    val rsa = Cipher.getInstance("RSA/ECB/OAEPPadding")
    val params = new OAEPParameterSpec("SHA-256","MGF1",MGF1ParameterSpec.SHA256,new PSource.PSpecified(label(user)))
    val key: java.security.Key = if mode==Cipher.ENCRYPT_MODE then pair.getPublic else pair.getPrivate
    rsa.init(mode,key,params)
    rsa

  private def checked(key: String): String =
    require(key.length>=8 && key.length<=300 && key.forall(ch => ch>='!' && ch<='~'))
    key

  private def decrypt(user: String,value: String): String =
    require(value.length==512)
    checked(String(cipher(user,Cipher.DECRYPT_MODE).doFinal(decoder.decode(value)),UTF_8))

  private def write(entries: Map[String,String]): Unit =
    val json = Json.obj("sharedApiKey" -> "".asJson,"accounts" -> entries.asJson)
    replace(file,(json.spaces2+"\n").getBytes(UTF_8))

  // A manually provided server key is imported once. Keep only ciphertext after import.
  private def read(): Map[String,String] =
    if Files.notExists(file) then Map.empty
    else
      val root = parse(Files.readString(file).stripPrefix("\uFEFF")).fold(throw _,identity)
      require(root.isObject && root.asObject.get.keys.forall(Set("accounts","sharedApiKey")))
      val entries = root.hcursor.getOrElse[Map[String,String]]("accounts")(Map.empty).fold(throw _,identity)
      val input = root.hcursor.getOrElse[String]("sharedApiKey")("").fold(throw _,identity).trim
      if input.isEmpty then entries
      else
        val sealedValue = cipher(shared,Cipher.ENCRYPT_MODE).doFinal(checked(input).getBytes(UTF_8))
        val imported = entries.updated(shared,encoder.encodeToString(sealedValue))
        write(imported)
        imported

  private def safely[A](task: => A): A = synchronized {
    try task
    catch
      case e: HttpError => throw e
      case NonFatal(_) => throw HttpError.Conflict("无法处理密钥配置，请检查配置文件、私钥和目录权限。")
  }

  def publicInfo(user: String): Map[String,String] = safely {
    Map("publicKey" -> encoder.encodeToString(pair.getPublic.getEncoded),"label" -> encoder.encodeToString(label(user)))
  }

  def change(user: String,encrypted: Option[String],clear: Boolean): Unit = safely {
    if user==shared || user.isEmpty || (clear && encrypted.nonEmpty) then
      throw HttpError.BadRequest("无效的密钥操作。")
    val entries = read()
    if clear then write(entries-user)
    else encrypted.foreach { value =>
      try decrypt(user,value)
      catch case NonFatal(_) => throw HttpError.BadRequest("无法验证密文，请重新输入完整的 TokenHub API Key。")
      write(entries.updated(user,value))
    }
  }

  private def resolve(user: String): (String,Option[String]) = synchronized {
    try
      val entries = read()
      if entries.contains(user) then ("personal",Some(decrypt(user,entries(user))))
      else if entries.contains(shared) then ("shared",Some(decrypt(shared,entries(shared))))
      else if environment.nonEmpty then ("shared",environment)
      else ("none",None)
    catch case NonFatal(_) => ("error",None)
  }

  def source(user: String): String = resolve(user)._1
  def keyFor(user: String): Option[String] = resolve(user)._2

object TokenHubKeys:
  val live = TokenHubKeys(Path.of("config","tokenhub.local.json"),Path.of("data","tokenhub-private.pk8"),
    sys.env.get("TOKENHUB_API_KEY").map(_.trim).filter(_.nonEmpty))
