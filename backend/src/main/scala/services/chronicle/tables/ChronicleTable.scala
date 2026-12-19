package services.chronicle.tables

import io.circe.parser.decode
import io.circe.syntax.*
import java.sql.{Connection, PreparedStatement, ResultSet}
import java.time.{LocalDate,ZoneId}
import java.util.UUID
import scala.util.Using
import services.chronicle.{ChronicleConfig,TokenHubKeys}
import services.chronicle.objects.*
import system.HttpError

/** Synchronous JDBC helpers. Public operations run inside IO.blocking and a short transaction. */
object ChronicleTable:
  def initialize(conn: Connection): Unit = Using.resource(conn.createStatement()) { stmt =>
    stmt.execute("""CREATE TABLE IF NOT EXISTS stellar_chronicle_settings (
      save_id VARCHAR(64) PRIMARY KEY REFERENCES stellar_saves(save_id) ON DELETE CASCADE, payload TEXT NOT NULL)""")
    // The outbox and its result share one row. An early ending may share a tick with an era.
    stmt.execute("""CREATE TABLE IF NOT EXISTS stellar_chronicles (
      entry_id VARCHAR(40) PRIMARY KEY, save_id VARCHAR(64) NOT NULL REFERENCES stellar_saves(save_id) ON DELETE CASCADE,
      tick INT NOT NULL, slot VARCHAR(16) NOT NULL, phase VARCHAR(16) NOT NULL,
      requested_mode VARCHAR(16) NOT NULL, payload TEXT NOT NULL, source_json TEXT NOT NULL,
      image_prompt TEXT NOT NULL, image_path TEXT NOT NULL,
      lease VARCHAR(40) NOT NULL, touched BIGINT NOT NULL, UNIQUE(save_id,tick,slot))""")
    stmt.execute("CREATE INDEX IF NOT EXISTS stellar_pending ON stellar_chronicles(phase,touched)")
    stmt.execute("""CREATE TABLE IF NOT EXISTS stellar_generation_usage (
      entry_id VARCHAR(40) NOT NULL, attempt INT NOT NULL, kind VARCHAR(10) NOT NULL,
      save_id VARCHAR(64) NOT NULL, day_key VARCHAR(16) NOT NULL, tokens BIGINT NOT NULL,
      PRIMARY KEY(entry_id,attempt,kind))""")
    stmt.execute("CREATE INDEX IF NOT EXISTS stellar_usage_day ON stellar_generation_usage(day_key,kind)")
    stmt.execute("CREATE INDEX IF NOT EXISTS stellar_usage_save ON stellar_generation_usage(save_id,kind)")
    stmt.execute("CREATE TABLE IF NOT EXISTS stellar_generation_lock (lock_id INT PRIMARY KEY)")
    stmt.execute("INSERT INTO stellar_generation_lock (lock_id) SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM stellar_generation_lock)")
    stmt.execute("CREATE TABLE IF NOT EXISTS stellar_image_cleanup (save_id VARCHAR(64) PRIMARY KEY)")
    ()
  }

  private def prepared[A](c: Connection,sql: String,args: Seq[Any])(f: PreparedStatement => A): A =
    Using.resource(c.prepareStatement(sql)) { ps =>
      args.zipWithIndex.foreach((arg,i) => ps.setObject(i+1,arg))
      f(ps)
    }

  private def run(c: Connection,sql: String,args: Any*): Int =
    prepared(c,sql,args)(_.executeUpdate())

  private def query[A](c: Connection,sql: String,args: Any*)(f: ResultSet => A): List[A] =
    prepared(c,sql,args)(ps => Using.resource(ps.executeQuery()) { rs =>
      val out = List.newBuilder[A]
      while rs.next() do out += f(rs)
      out.result()
    })

  private def entry(rs: ResultSet): Chronicle =
    decode[Chronicle](rs.getString("payload")).fold(throw _,identity)
  private def now = System.currentTimeMillis()
  private def day = LocalDate.now(ZoneId.of("Asia/Shanghai")).toString

  def previousMarks(c: Connection,save: String): Set[String] =
    query(c,"SELECT payload FROM stellar_chronicles WHERE save_id=?",save)(entry).flatMap(_.reasons).toSet

  def enqueue(c: Connection,save: String,slot: String,e: Chronicle,source: String,mode: String): Unit =
    run(c,"""INSERT INTO stellar_chronicles
      (entry_id,save_id,tick,slot,phase,requested_mode,payload,source_json,image_prompt,image_path,lease,touched)
      SELECT ?,?,?,?,'queued',?,?,?,'','','',? WHERE NOT EXISTS
      (SELECT 1 FROM stellar_chronicles WHERE save_id=? AND tick=? AND slot=?)""",
      e.id,save,e.tick,slot,mode,e.asJson.noSpaces,source,now,save,e.tick,slot)
    ()

  private def lock(c: Connection): Unit =
    query(c,"SELECT lock_id FROM stellar_generation_lock WHERE lock_id=1 FOR UPDATE")(_.getInt(1))
    ()

  // Claim only one job. A lost lease is never automatically charged again.
  def claim(c: Connection): Option[GenerationJob] =
    lock(c)
    query(c,"SELECT payload FROM stellar_chronicles WHERE phase='running' AND touched<? FOR UPDATE",now-300000L)(entry)
      .foreach { e =>
        val fallback = e.copy(status="fallback",notice="后台任务中断，已保留现有内容。")
        run(c,"UPDATE stellar_chronicles SET phase='done',payload=?,lease='' WHERE entry_id=?",fallback.asJson.noSpaces,e.id)
      }
    val pending = query(c,"""SELECT ch.*,
      (SELECT s.user_id FROM stellar_saves s WHERE s.save_id=ch.save_id) AS user_id
      FROM stellar_chronicles ch WHERE ch.phase='queued'
      AND NOT EXISTS (SELECT 1 FROM stellar_chronicles WHERE phase='running')
      ORDER BY ch.touched,ch.tick LIMIT 1 FOR UPDATE""") { rs =>
      GenerationJob(rs.getString("save_id"),entry(rs),rs.getString("requested_mode"),rs.getString("source_json"),
        rs.getString("image_prompt"),UUID.randomUUID().toString,rs.getString("user_id"))
    }.headOption
    pending.map { job =>
      val previous = query(c,"""SELECT payload FROM stellar_chronicles WHERE save_id=? AND tick<? AND phase='done'
        ORDER BY tick DESC LIMIT 1""",job.save,job.entry.tick)(entry).headOption.map(_.text.take(200)).getOrElse("")
      run(c,"UPDATE stellar_chronicles SET phase='running',lease=?,touched=? WHERE entry_id=?",job.lease,now,job.entry.id)
      job.copy(prompt=s"前情摘录（仅供衔接）\n$previous\n本期已核实的记录\n${job.prompt}")
    }

  def store(c: Connection,job: GenerationJob,e: Chronicle,prompt: String="",path: String="",done: Boolean=true): Boolean =
    run(c,"""UPDATE stellar_chronicles SET payload=?,phase=?,image_prompt=?,image_path=?,touched=?
      WHERE entry_id=? AND lease=? AND phase='running'""",
      e.asJson.noSpaces,if done then "done" else "running",prompt,path,now,e.id,job.lease)==1

  // Count charges against the original game even if a child branch is deleted.
  private def budgetId(c: Connection,save: String): String =
    query(c,"SELECT root_id FROM stellar_branches WHERE save_id=?",save)(_.getString(1)).headOption.getOrElse(save)

  private def used(c: Connection,save: String,kind: String): Int =
    query(c,"SELECT COUNT(*) FROM stellar_generation_usage WHERE save_id=? AND kind=?",budgetId(c,save),kind)(_.getInt(1)).head
  private def today(c: Connection,kind: String,date: String): Int =
    query(c,"SELECT COUNT(*) FROM stellar_generation_usage WHERE day_key=? AND kind=?",date,kind)(_.getInt(1)).head

  def settings(c: Connection,save: String,base: ChronicleConfig): ChronicleSettings =
    query(c,"SELECT payload FROM stellar_chronicle_settings WHERE save_id=?",save) { rs =>
      ChronicleSettings.bounded(decode[ChronicleSettings](rs.getString(1)).fold(throw _,identity),base)
    }.headOption.getOrElse(ChronicleSettings.defaults(base))

  def settingsView(c: Connection,user: String,save: String,base: ChronicleConfig,
                   update: Option[ChronicleSettings]=None, encryptedKey: Option[String]=None,
                   clearKey: Boolean=false): ChronicleSettingsView =
    own(c,user,save)
    update.foreach { p =>
      ChronicleSettings.validate(p,base)
      lock(c)
      val payload = p.asJson.noSpaces
      if run(c,"UPDATE stellar_chronicle_settings SET payload=? WHERE save_id=?",payload,save)==0 then
        run(c,"INSERT INTO stellar_chronicle_settings(save_id,payload) VALUES (?,?)",save,payload)
      if encryptedKey.nonEmpty || clearKey then TokenHubKeys.live.change(user,encryptedKey,clearKey)
    }
    val source = TokenHubKeys.live.source(user)
    val date = day
    ChronicleSettingsView(settings(c,save,base),ChronicleSettings.defaults(base),
      ChronicleSettings.modes(base),ChronicleSettings.texts(base),ChronicleSettings.images(base),
      Set("personal","shared")(source),source,used(c,save,"text"),used(c,save,"image"),
      (base.dailyTexts-today(c,"text",date)).max(0),(base.dailyImages-today(c,"image",date)).max(0))

  enum Reservation:
    case Local, Exhausted
    case Granted(settings: ChronicleSettings)

  // Read settings and reserve under the same lock before each stage, including after a slow text call.
  def reserve(c: Connection,j: GenerationJob,kind: String,base: ChronicleConfig): Reservation =
    lock(c)
    val p = settings(c,j.save,base)
    val date = day
    val image = kind=="image"
    val (perSave,perDay) = if image then (p.imageLimit,base.dailyImages) else (p.textLimit,base.dailyTexts)
    if p.mode=="MOCK" || j.mode=="MOCK" ||
        (image && (p.mode!="FULL" || j.mode!="FULL" || (j.entry.reasons==List("era") && !p.periodicImage))) then
      Reservation.Local
    else if used(c,j.save,kind)>=perSave || today(c,kind,date)>=perDay then Reservation.Exhausted
    else if run(c,"""INSERT INTO stellar_generation_usage(entry_id,attempt,kind,save_id,day_key,tokens)
        SELECT entry_id,?,?,save_id,?,0 FROM stellar_chronicles WHERE entry_id=? AND lease=? AND phase='running'""",
        j.entry.attempts,kind,date,j.entry.id,j.lease)==1 then Reservation.Granted(p)
    else Reservation.Local

  def noteTokens(c: Connection,j: GenerationJob,tokens: Long): Unit =
    run(c,"UPDATE stellar_generation_usage SET tokens=? WHERE entry_id=? AND attempt=? AND kind='text'",
      tokens,j.entry.id,j.entry.attempts)
    ()

  private def own(c: Connection,user: String,save: String): Unit =
    if query(c,"SELECT 1 FROM stellar_saves WHERE user_id=? AND save_id=?",user,save)(_.getInt(1)).isEmpty then
      throw HttpError.NotFound("未找到指定存档。")

  def book(c: Connection,user: String,save: String,base: ChronicleConfig,configured: Boolean): ChronicleBook =
    own(c,user,save)
    val config = settings(c,save,base)
    val entries = query(c,"SELECT payload FROM stellar_chronicles WHERE save_id=? ORDER BY tick DESC,slot ASC",save)(entry)
    val tokens = query(c,"SELECT SUM(tokens) FROM stellar_generation_usage WHERE save_id=?",budgetId(c,save))(_.getLong(1)).head
    ChronicleBook(entries,config.mode,configured,used(c,save,"text"),config.textLimit,used(c,save,"image"),
      config.imageLimit,today(c,"image",day),base.dailyImages,tokens,config.periodicImage)

  def imagePath(c: Connection,user: String,save: String,id: String): String =
    own(c,user,save)
    query(c,"SELECT image_path FROM stellar_chronicles WHERE save_id=? AND entry_id=?",save,id)(_.getString(1))
      .headOption.filter(_.nonEmpty).getOrElse(throw HttpError.NotFound("没有该插图。"))

  def retry(c: Connection,user: String,save: String,id: String,base: ChronicleConfig): Boolean =
    own(c,user,save)
    val config = settings(c,save,base)
    val e = query(c,"SELECT payload FROM stellar_chronicles WHERE entry_id=? AND save_id=? AND phase='done' FOR UPDATE",
      id,save)(entry).headOption.getOrElse(throw HttpError.Conflict("条目不存在或正在生成。"))
    val mode = config.mode
    val eligibleImage = mode=="FULL" && (e.reasons!=List("era") || config.periodicImage)
    if e.illustrated || e.attempts>=2 || mode=="MOCK" || (e.aiText && !eligibleImage) then
      throw HttpError.Conflict("当前条目不支持再次生成。")
    val kind = if e.aiText then "image" else "text"
    val limit = if e.aiText then config.imageLimit else config.textLimit
    val daily = if e.aiText then base.dailyImages else base.dailyTexts
    if used(c,save,kind)>=limit || today(c,kind,day)>=daily then
      throw HttpError.Conflict("该模型已达到本局或今日调用上限。")
    val next = e.copy(status=if e.aiText then "text_ready" else "generating",attempts=e.attempts+1,notice="")
    run(c,"UPDATE stellar_chronicles SET phase='queued',payload=?,requested_mode=?,touched=? WHERE entry_id=?",
      next.asJson.noSpaces,mode,now,id)==1

  def cleanupLater(c: Connection,save: String): Unit =
    run(c,"INSERT INTO stellar_image_cleanup(save_id) VALUES (?)",save)
    ()
  def pendingCleanup(c: Connection): List[String] =
    query(c,"SELECT save_id FROM stellar_image_cleanup LIMIT 10")(_.getString(1))
  def cleaned(c: Connection,save: String): Unit =
    run(c,"DELETE FROM stellar_image_cleanup WHERE save_id=?",save)
    ()
