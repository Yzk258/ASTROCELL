import cats.effect.{IO,IOApp,Resource}
import com.sun.net.httpserver.HttpServer
import io.circe.Json
import io.circe.syntax.*
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.net.InetSocketAddress
import java.nio.file.Files
import java.sql.{Connection,DriverManager}
import java.util.{Base64,UUID}
import java.util.concurrent.atomic.AtomicInteger
import javax.imageio.ImageIO
import services.account.objects.UserId
import services.chronicle.{ChronicleConfig,TokenHubKeys}
import services.chronicle.objects.{Chronicle,ChronicleSettings}
import services.chronicle.providers.TokenHub
import services.chronicle.tables.ChronicleTable as Table
import services.chronicle.utils.{GenerationWorker,Illustrations,ChronicleEngine}
import services.galaxy.api.{CreateSaveAPIMessage,DeleteSaveAPIMessage,ForkBranchAPIMessage}
import services.galaxy.objects.TurnEvent
import services.galaxy.tables.SaveTableInitializer

/** No external HTTP requests. Exercise the actual TokenHub client against a loopback fixture. */
object ChronicleCheck extends IOApp.Simple:
  val textCalls = AtomicInteger()
  val imageCalls = AtomicInteger()
  val recording = "观测站的记录写道，两个文明在这片星海中相遇。".repeat(6)

  private def server = Resource.make(IO {
    val http = HttpServer.create(InetSocketAddress("127.0.0.1",0),0)
    val stream = ByteArrayOutputStream()
    ImageIO.write(BufferedImage(16,8,BufferedImage.TYPE_INT_RGB),"png",stream)
    val picture = Base64.getEncoder.encodeToString(stream.toByteArray)
    http.createContext("/v1/", exchange => {
      val body = String(exchange.getRequestBody.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8)
      val path = exchange.getRequestURI.getPath
      val (code,result) =
        if exchange.getRequestHeaders.getFirst("Authorization")!="Bearer local-only" then (401,Json.obj())
        else if path.endsWith("/chat/completions") then
          textCalls.incrementAndGet()
          if body.contains("slow-response") then Thread.sleep(1550)
          val draft = Map("era_title"->"群星之间","chronicle_text"->recording,"image_prompt"->"quiet star","mood"->"solemn")
          val content = if body.contains("invalid-draft") then "broken" else draft.asJson.noSpaces
          (200,Json.obj("choices"->List(Map("message"->Map("content"->content))).asJson,
            "usage"->Map("total_tokens"->270).asJson))
        else if path.endsWith("/world2-panorama") && body.contains("quiet star") then
          if imageCalls.incrementAndGet()==1 then (429,Json.obj())
          else (200,Json.obj("data"->List(Map("b64_json"->picture)).asJson))
        else (400,Json.obj())
      val bytes = result.noSpaces.getBytes(java.nio.charset.StandardCharsets.UTF_8)
      exchange.sendResponseHeaders(code,bytes.length)
      exchange.getResponseBody.write(bytes)
      exchange.close()
    })
    http.start()
    http
  })(h => IO(h.stop(0)))

  private def entry(tick:Int) = Chronicle(UUID.randomUUID().toString,tick,tick,List("war_declared"),Nil,
        "generating","本地标题","本地原文","war_declared",false,false,"",0)

  private def checkSettings(c: Connection,user: UserId,save: String,config: ChronicleConfig,worker: GenerationWorker): IO[Unit] =
    for
      next <- CreateSaveAPIMessage(user,"独立设置",Some("small")).plan(c)
      other = next.saveId.value
      prefs = ChronicleSettings.defaults(config).copy(textLimit=1,textTimeout=1,mode="TEXT_ONLY")
      _ <- IO(assert(ChronicleConfig().mode=="FULL"))
      _ <- IO(Table.settingsView(c,"outsider",other,config,Some(prefs))).attempt.map(r=>assert(r.isLeft))
      _ <- List(prefs.copy(textLimit=3),prefs.copy(imageLimit= -1),prefs.copy(imageTimeout=0),
        prefs.copy(textModel="unknown"),prefs.copy(mode="invalid")).foldLeft(IO.unit) { (acc,p) =>
          acc *> IO(Table.settingsView(c,user.value,other,config,Some(p))).attempt.map(r=>assert(r.isLeft))
        }
      _ <- IO(Table.settingsView(c,user.value,other,config,Some(prefs)))
      _ <- IO(assert(Table.settings(c,other,config)==prefs && Table.settings(c,save,config).mode=="FULL"))
      _ <- IO(Table.enqueue(c,other,"turn",entry(1),"slow-response","FULL"))
      _ <- worker.once
      timed <- IO(Table.book(c,user.value,other,config,true))
      _ <- IO(assert(timed.textUsed==1 && timed.entries.head.notice.contains("超时") && timed.entries.head.text=="本地原文"))
      branch <- ForkBranchAPIMessage(user,next.saveId,0,"共享用量").plan(c)
      branchId = branch.saveId.value
      _ <- IO(assert(Table.settings(c,branchId,config)==prefs && Table.book(c,user.value,branchId,config,true).entries.isEmpty))
      _ <- IO(Table.enqueue(c,branchId,"turn",entry(1),"branch-over-limit","FULL"))
      _ <- worker.once
      _ <- IO(assert(Table.book(c,user.value,branchId,config,true).entries.head.notice.contains("限额")))
      _ <- DeleteSaveAPIMessage(user,branch.saveId).plan(c)
      _ <- IO(Table.enqueue(c,other,"turn",entry(2),"over-limit","FULL"))
      _ <- worker.once
      _ <- IO(assert(Table.book(c,user.value,other,config,true).entries.head.notice.contains("限额")))
      _ <- IO(Table.enqueue(c,other,"turn",entry(3),"switch-off","FULL"))
      updated <- IO(Table.settingsView(c,user.value,other,config,Some(prefs.copy(mode="MOCK",textLimit=2))))
      _ <- worker.once
      _ <- IO(assert(updated.textUsed==1 && Table.book(c,user.value,other,config,true).entries.head.status=="ready"))
      _ <- IO(assert(textCalls.get()==3 && imageCalls.get()==2))
      _ <- DeleteSaveAPIMessage(user,next.saveId).plan(c)
      _ <- IO(assert(Table.settings(c,other,config)==ChronicleSettings.defaults(config)))
    yield ()

  private def checkKeys(folder: java.nio.file.Path): TokenHubKeys =
    import java.security.KeyFactory
    import java.security.spec.{MGF1ParameterSpec,X509EncodedKeySpec}
    import javax.crypto.Cipher
    import javax.crypto.spec.{OAEPParameterSpec,PSource}
    val file = folder.resolve("keys.json")
    val keyFile = folder.resolve("keys.pk8")
    val keys = TokenHubKeys(file,keyFile,None)
    def encrypt(value: String): String =
      val info = keys.publicInfo("reader")
      val pub = KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(Base64.getDecoder.decode(info("publicKey"))))
      val rsa = Cipher.getInstance("RSA/ECB/OAEPPadding")
      val label = new PSource.PSpecified(Base64.getDecoder.decode(info("label")))
      rsa.init(Cipher.ENCRYPT_MODE,pub,new OAEPParameterSpec("SHA-256","MGF1",MGF1ParameterSpec.SHA256,label))
      Base64.getEncoder.encodeToString(rsa.doFinal(value.getBytes(java.nio.charset.StandardCharsets.UTF_8)))
    Files.writeString(file,"""{"sharedApiKey":"server-demo","accounts":{}}""")
    assert(keys.keyFor("reader").contains("server-demo") && !Files.readString(file).contains("server-demo"))
    val first = encrypt("reader-secret")
    keys.change("reader",Some(first),false)
    assert(!Files.readString(file).contains("reader-secret"))
    assert(keys.keyFor("reader").contains("reader-secret") && keys.keyFor("other").contains("server-demo"))
    assert(scala.util.Try(keys.change("other",Some(first),false)).isFailure)
    assert(scala.util.Try(keys.change("reader",Some("plaintext"),false)).isFailure)
    assert(keys.keyFor("reader").contains("reader-secret"))
    keys.change("reader",None,true)
    assert(keys.source("reader")=="shared")
    keys.change("reader",Some(encrypt("local-only")),false)
    val restarted = TokenHubKeys(file,keyFile,None)
    assert(restarted.keyFor("reader").contains("local-only"))
    assert(restarted.keyFor("other").contains("server-demo"))
    restarted

  def run: IO[Unit] = server.use { h =>
    Resource.fromAutoCloseable(IO(DriverManager.getConnection("jdbc:h2:mem:ai;MODE=PostgreSQL"))).use { c =>
      val dir = Files.createTempDirectory(java.nio.file.Path.of("target"),"chronicle-check")
      val config = ChronicleConfig(mode="FULL",textLimit=2,imageLimit=2,storage=dir)
      val keys = checkKeys(dir)
      val worker = GenerationWorker(config,user => keys.keyFor(user).map { key =>
        val provider = TokenHub(key,"http://127.0.0.1:"+h.getAddress.getPort+"/v1")
        (provider,provider)
      },[A] => (f:Connection=>IO[A]) => f(c))
      val user = UserId("reader")
      for
        _ <- SaveTableInitializer.initialize(c)
        view <- CreateSaveAPIMessage(user,"AI 验证",Some("small")).plan(c)
        save = view.saveId.value
        _ <- IO(assert(ChronicleEngine.triggers(view.copy(tick=1,recentEvents=List(
          TurnEvent(1,"diplomacy",Some(0),None,"发出建交照会")))).isEmpty))
        first = entry(1)
        book = IO(Table.book(c,user.value,save,config,true))
        _ <- IO(Table.enqueue(c,save,"turn",first,"facts","FULL"))
        _ <- IO(Table.enqueue(c,save,"turn",entry(1),"duplicate","FULL"))
        _ <- worker.once
        partial <- book
        _ <- IO(assert(partial.entries.size==1 && partial.entries.head.aiText && partial.entries.head.status=="fallback"))
        _ <- IO(assert(partial.entries.head.text==recording && partial.tokens==270L))
        _ <- IO(Table.retry(c,user.value,save,first.id,config))
        _ <- worker.once
        complete <- book
        _ <- IO(Table.retry(c,user.value,save,first.id,config)).attempt.map(result=>assert(result.isLeft))
        _ <- IO(assert(complete.entries.head.illustrated && textCalls.get()==1 && imageCalls.get()==2,
          (complete.entries.head.notice,textCalls.get(),imageCalls.get())))
        path <- IO(Table.imagePath(c,user.value,save,first.id))
        data <- Illustrations(dir).read(save,path)
        _ <- IO(assert(data.startsWith("data:image/png;base64,")))
        _ <- IO(Table.imagePath(c,"outsider",save,first.id)).attempt.map(result=>assert(result.isLeft))
        _ <- IO(Table.enqueue(c,save,"turn",entry(2),"invalid-draft","MOCK"))
        _ <- worker.once
        local <- book
        _ <- IO(assert(local.textUsed==1 && local.entries.head.status=="ready" && !local.entries.head.aiText))
        _ <- IO(Table.retry(c,user.value,save,local.entries.head.id,config))
        _ <- IO(Table.retry(c,user.value,save,local.entries.head.id,config)).attempt.map(result=>assert(result.isLeft))
        _ <- worker.once
        _ <- book.map(b=>assert(b.entries.head.status=="fallback" && !b.entries.head.aiText))
        _ <- IO(Table.enqueue(c,save,"turn",entry(3),"over-limit","FULL"))
        _ <- worker.once
        _ <- book.map(b=>assert(b.entries.head.notice.contains("限额") && b.textUsed==2 && b.imageUsed==2))
        _ <- IO(assert(textCalls.get()==2 && imageCalls.get()==2))
        _ <- checkSettings(c,user,save,config,worker)
        _ <- DeleteSaveAPIMessage(user,view.saveId).plan(c)
        _ <- worker.cleanDeleted *> worker.cleanDeleted
        _ <- IO(assert(!Files.exists(dir.resolve(save).resolve(path))))
        _ <- IO {
          Files.deleteIfExists(dir.resolve("keys.json"))
          Files.deleteIfExists(dir.resolve("keys.pk8"))
          Files.deleteIfExists(dir)
        }
        _ <- IO.println("ChronicleCheck OK: encrypted keys, restart, user isolation, auth, dedup, text/image, 429, retry, invalid JSON, caps, save settings, timeout, PNG, deletion")
      yield ()
    }
  }
