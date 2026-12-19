import cats.effect.{IO,IOApp,Resource}
import cats.syntax.all.*
import java.sql.DriverManager
import services.account.objects.UserId
import services.galaxy.api.*
import services.galaxy.objects.*
import services.galaxy.tables.*
import services.simulation.api.*
import services.simulation.objects.PlayerCommand

object BranchCheck extends IOApp.Simple:
  def run: IO[Unit] = Resource.fromAutoCloseable(IO.blocking(
    DriverManager.getConnection("jdbc:h2:mem:branch;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE")
  )).use { c =>
    val user = UserId("owner")
    val other = UserId("other")
    def snapshot(id: SaveId) = SaveTable.findSnapshot(c,user,id).map(_.get)
    def advance(id: SaveId, tick: Int, action: ActionType = ActionType.RestAndDevelop) =
      AdvanceTurnAPIMessage(user,id,tick,List(PlayerCommand(0,action)),Nil).plan(c)
    def fork(id: SaveId,tick: Int,name: String) = ForkBranchAPIMessage(user,id,tick,name).plan(c)
    def denied[A](action: IO[A]) = action.attempt.map(r=>assert(r.isLeft))
    for
      _ <- SaveTableInitializer.initialize(c)
      _ <- SaveTableInitializer.initialize(c)
      _ <- IO(c.setAutoCommit(false))
      start <- CreateSaveAPIMessage(user,"原宇宙",Some("large"),Some(47),worldSeed=Some(32L)).plan(c)
      root = start.saveId
      _ <- advance(root,0)
      past <- snapshot(root)
      _ <- advance(root,1)
      _ <- advance(root,2)
      original <- snapshot(root)
      _ <- IO(c.commit())
      _ <- denied(ForkBranchAPIMessage(other,root,1,"越权").plan(c))
      _ <- denied(ListBranchesAPIMessage(other,root).plan(c))
      _ <- denied(fork(root,4,"未来"))
      _ <- denied(fork(root,0," "))
      child <- fork(root,1,"分支一")
      id = child.saveId
      restored <- snapshot(id)
      _ <- IO(assert(restored == past.copy(saveId=id,saveName=child.saveName)))
      _ <- advance(id,1,ActionType.BuildMilitary)
      _ <- snapshot(root).map(s=>assert(s==original))
      _ <- snapshot(id).map(s=>assert(s.tick==2 && s.planets!=original.planets))
      nested <- fork(id,2,"子分支")
      same <- fork(nested.saveId,2,"同回合分支")
      sibling <- fork(root,1,"分支二")
      _ <- ToggleAutoManageAPIMessage(user,sibling.saveId,0,true).plan(c)
      _ <- snapshot(root).map(s=>assert(s==original))
      _ <- IO(c.commit())
      _ <- ListBranchesAPIMessage(user,same.saveId).plan(c).map(rows=>assert(rows.size==5 && rows.exists(r=>r.saveId==id && r.parentId.contains(root))))
      _ <- ListHistoryAPIMessage(user,same.saveId).plan(c).map(rows=>assert(rows.map(_.tick)==List(0,1,2)))
      _ <- GetHistoryFrameAPIMessage(user,same.saveId,0).plan(c).map(v=>assert(v==start.copy(saveId=same.saveId,saveName=same.saveName)))
      _ <- GetFieldGuideAPIMessage(user,same.saveId,2).plan(c).map(g=>assert(g.startTick==0 && g.tick==2))
      _ <- denied(GetHistoryFrameAPIMessage(user,id,3).plan(c))
      _ <- denied(GetHistoryFrameAPIMessage(other,id,0).plan(c))
      _ <- denied(SaveTable.deleteSave(c,user,root))
      _ <- SaveTable.deleteSave(c,user,same.saveId).map(v=>assert(v))
      _ <- IO(c.rollback())
      _ <- ListBranchesAPIMessage(user,root).plan(c).map(rows=>assert(rows.size==5))
      _ <- SaveTable.updateSave(c,user,original.copy(ending=Some(EndingType.Chaos)))
      _ <- denied(fork(root,3,"终局"))
      _ <- fork(root,2,"结局前")
      _ <- IO(scala.util.Using.resource(c.createStatement())(_.executeUpdate("UPDATE stellar_history SET world_gz=NULL")))
      _ <- denied(fork(root,1,"旧档"))
      _ <- fork(id,2,"旧档当前")
      _ <- IO.println("BranchCheck OK: full restore, isolation, siblings, nested forks, timeline, permissions, rollback, endings, legacy")
    yield ()
  }
