# 星胞 · Astrocell 游戏设计文档

（本文基于作者本人手搓框架完善补全）

---

## 0. 基础组件与技术栈

- **前端**：负责渲染画面（2D 星图 / 2.5D 往来走廊 / 3D 星球）、播放回合演化动画、传递用户交互 API，技术栈 **React + TypeScript + Three.js**；
- **后端**：负责全部主要业务逻辑、元胞状态转移、迷雾裁切、结局判定及 LLM/生图异步编排，技术栈 **Scala 3 + Cats Effect + http4s + Circe**；
- **数据库**：负责存储用户账户、多局存档、历史编年史与插图记录，技术栈 **PostgreSQL**；
- **并发边界**：课程首版面向单人私有存档与低并发场景，暂不引入消息队列与分布式缓存，但回合提交需通过 `expected_tick` 保证幂等。

---

## 1. 游戏世界观设定

在一个平行时空的可观测宇宙内，存在有不同的、可数的星系，每个星系内有不同的星球，星球种类各异，有诞生了生命甚至演化出了高等文明的，有无生命迹象、环境恶劣的，有演化超前的、滞后的，也有无机资源丰富的……与此同时也有很多文明体系，他们可能只在一个星球上蓬勃发展，也可能已经实现了跨星球、星系发展。

某一时刻，在某个与太阳系相近的星系，一个文明演化与地球相近的星球（名字待定，项目之后也期望以该星球命名）中，意外降临了某种无上的意志，便是玩家。玩家需要引导该星球，一步步打开本星系之外的可观测宇宙的面纱，与外星文明交涉，或许是战争、或许是贸易、或许是文化交融。总之，星球的发展如何，完全取决于玩家的规划。

游戏有不同结局，我们设定可观测宇宙大小是有限的，因此我们设计了 6 种结局：

1. **统治结局**：玩家带领本星球，一步步扩张——不一定是战争，也可以凭文化领导力使之和平臣服——最终得到了宇宙中所有已发展出文明的星球的统治权（含直接占领与和平臣服）；
2. **混沌结局**：玩家由于领导欠佳，这可以体现在频频与其他文明主动或被动发生战争，也可以体现在发展失衡导致资源、财力、军事力量崩塌，致使星球环境急转直下、文明演化停滞，最终母星被未建交的敌对势力攻占、殖民，或因内乱/环境崩溃化为废墟；
3. **一切如初结局**：文明演化缓慢，在可观测的漫长岁月之后，星球依旧未和任何外星文明有过往来；回过神来，所谓的星际交融，如大梦一场；
4. **文明大团结结局**：我们相信，团结始终是任何文明的最终追求，时间证明我们是对的。在玩家领导下，在现存独立外星文明数 $\ge 1$ 的前提下，玩家文明成功与所有现存独立外星文明达成建交；
5. **乌托邦式幻想结局**：我们相信，团结始终是任何文明的最终追求，但时间证明我们是错的。在玩家领导下，母星被**曾经与本方建交、后发动外交背刺**的外星文明攻占或毁灭；
6. **诗歌结局**：或许你努力过，或许你消极过，但是在你的领导下，你的文明最终未曾消亡；或许你未曾实现宏大霸业或全员建交，但在璀璨闪耀的宇宙中，你们的故事也像星星一般书写着属于自己的普通而独特的诗歌。

> **关键判定补充**：
>
> - **母星存续规则**：母星被攻占或稳定度归零化为 `Ruins` 即触发灭亡结算（不自动迁都）；当母星稳定度 `< 25` 或处于被围攻状态时，前端向玩家发出高危预警。
> - **孤岛阈值（30 回合）与回合上限（150 回合）**：第 30 回合设为「孤岛预警节点」——若前 30 回合仍未接触任何外星文明，系统弹出孤岛编年警示（玩家可选择提前结算结局 3，或继续尝试突破）；若推进至回合上限 150 仍未接触任何外星文明，则强制结算 **结局 3：一切如初结局**。
> - **背刺追踪**：当已建交文明宣战时，战争会话记录 `was_allied_before = true`；即使开战后外交关系已转为 `War`，只要母星毁于该场战争，仍准确触发 **结局 5**。

为了进一步明确区分不同结局的演化，我们构造结局判定树如下：

```mermaid
flowchart TD
    Start([游戏开始：母星演化]) --> Contact{是否已与任意外星文明<br/>产生过接触?}

    %% 未接触分支
    Contact -- 否（孤岛状态） --> Warn30{是否到达第 30 回合?}
    Warn30 -- 是（孤岛预警，可选提前结束） --> End3
    Warn30 -- 否 --> T_Limit1{是否达到回合上限 150?}
    T_Limit1 -- 否 --> Contact
    T_Limit1 -- 是 --> End3[<b>结局 3：一切如初结局</b><br/>星际交融，如大梦一场]

    %% 已接触分支
    Contact -- 是（开启星际时代） --> Alive{母星是否存续?}

    %% 灭亡分支（实时结算）
    Alive -- 否（母星被攻占/变废墟） --> Betrayal{致灭战争是否满足<br/>was_allied_before == true?}
    Betrayal -- 否（非盟友敌对势力/环境崩盘） --> End2[<b>结局 2：混沌结局</b><br/>内忧外患，彻底毁灭]
    Betrayal -- 是（遭已建交方背刺） --> End5[<b>结局 5：乌托邦式幻想结局</b><br/>信任错付，被建交文明攻占]

    %% 存续分支（实时胜利检测 vs 回合上限）
    Alive -- 是 --> RuleAll{是否统治/臣服所有<br/>已发展出文明的星球?}
    RuleAll -- 是 --> End1[<b>结局 1：统治结局</b><br/>武力征服或领导力臣服，星海共主]

    RuleAll -- 否 --> AllyAll{现存独立外星文明 >= 1<br/>且已与全部独立文明建交?}
    AllyAll -- 是 --> End4[<b>结局 4：文明大团结结局</b><br/>星际大同，全员建交]

    AllyAll -- 否 --> T_Limit2{是否达到回合上限 150?}
    T_Limit2 -- 否 --> Alive
    T_Limit2 -- 是 --> End6[<b>结局 6：诗歌结局</b><br/>未竟霸业亦未消亡，书写平凡史诗]
```

---

## 2. 核心领域结构定义（统一面向 Scala 3 / PostgreSQL）

为彻底消除结构体与第 3 节元胞行为之间的字段冲突，本节采用**类型封闭的领域模型**定义，避免 `-1` 魔数（改用 `Option[...]`），并拆分出「核心三大实体」与「拓扑/持续状态/外交」四类关联结构。

### 2.1 星球 (`Planet`)

```scala
enum PlanetState:
  case Void        // 虚空/无人区占位
  case Barren      // 荒芜星球（无生命，可开采无机矿产或拓荒殖民）
  case Primitive   // 原始生命/前文明星球（自然演化，发展度达阈值可晋升为 ActiveCiv）
  case ActiveCiv   // 活跃文明星球（元胞自动机主活跃单元）
  case Ruins       // 废墟星球（曾有文明但因战争或生态崩溃毁灭，可经高成本修复重建）

final case class Planet(
  // --- 1. 标识与空间坐标 ---
  id: PlanetId,
  name: String,
  x: Double,                       // 宇宙/星系内平面坐标
  y: Double,
  systemId: StarSystemId,          // 所属星系 ID（同星系内默认彼此可见、直接相邻）

  // --- 2. 离散状态与归属 ---
  state: PlanetState,
  ownerCivId: Option[CivId],       // None 表示无主
  isHomeworld: Boolean,            // 是否为某文明母星（母星沦陷/变 Ruins 触发关键结局）
  isAutoManaged: Boolean,          // 自动托管开关（仅对玩家星球生效：true 时沿用文明 logits 自动决策）

  // --- 3. 原子数值指标（直接参与每回合状态转移，均归一化至 0.0 ~ 100.0） ---
  mineral: Double,                 // 无机矿产储量（开采缓慢衰减，决定产能上限）
  environment: Double,             // 生态环境质量（静养/备战/战争消耗，生态修复可再生；<20 引发严重衰减）
  wealth: Double,                  // 本星球财力储备（静养民生积累；用于备战、修复、殖民与战争消耗）
  techLevel: Double,               // 本星球科技发展度（影响转化率、运送速度、战争胜率，汇总贡献文明 techTier）
  development: Double,             // 文明发展度（Primitive 达 100 时跃迁为 ActiveCiv 并诞生新文明）
  stability: Double,               // 稳定度 [0 ~ 100]（战争、低环境会降低稳定度；归零则化为 Ruins）
  militaryPower: Double            // 星球驻守战力（战争攻防与殖民冲突裁决的直接数值）
)
```

### 2.2 星系 (`StarSystem`)

```scala
enum GalaxyMorphology:
  case Spiral      // 旋涡星系
  case Ring        // 环状星系
  case Elliptical  // 椭圆星系

final case class StarSystem(
  id: StarSystemId,
  name: String,
  x: Double,                       // 可观测宇宙大地图坐标（用于计算跨星系距离与可见度）
  y: Double,
  morphology: GalaxyMorphology,    // 星系宏观形态（驱动前端背景与拓扑密度场）
  planetIds: List[PlanetId],       // 该星系包含的星球 ID（通常 3~8 颗）

  // --- 星系级宏观缓存（每回合结算后汇总刷新） ---
  dominantCivId: Option[CivId],    // 主导控制该星系的文明（多文明割据或无主为 None）
  isContested: Boolean,            // 内部是否存在多个敌对文明星球
  systemHazard: Double             // 星系环境修正（如恒星耀斑/小行星带，影响内部所有星球演化）
)
```

### 2.3 文明 (`Civilization`)

```scala
enum CivTendency:
  case Player        // 玩家引导
  case Expansionist  // 扩张型（高侵略性，初始偏重战争/备战）
  case Diplomatic    // 交融型（倾向建交、物资互助与文化劝服）
  case Isolationist  // 孤立型（低探测欲望，偏重静养与生态修复）

enum ActionType:
  case RestAndDevelop, DeclareWar, TransferInternal, ProposeAlliance,
       TransferExternal, Colonize, BuildMilitary, RestoreEco, CulturalOutreach

final case class Civilization(
  // --- 1. 基础身份 ---
  id: CivId,
  name: String,
  tendency: CivTendency,
  homePlanetId: PlanetId,
  isAlive: Boolean,                // 母星未被占领或毁灭即为 true
  hasEverContacted: Boolean,       // 是否曾与任意外星文明接触（服务于结局 3 判定）

  // --- 2. 决策倾向向量（驱动 AI 元胞及玩家“自动托管”星球的行为采样） ---
  actionLogits: Map[ActionType, Double],

  // --- 3. 邻域范围与迷雾参数 ---
  techTier: Int,                   // 全局科技层级（由旗下星球最高/均值 techLevel 派生，>=2 解锁跨星系跃迁）
  visionRadius: Double,            // 跨星系观测半径（以玩家控制的星球/星系为圆心揭开战争迷雾）
  influenceRadius: Double,         // 跨星系交互半径（可发起战争、建交、殖民、文化辐射的距离上限）
  growthRate: Double,              // 全局演化速率修正

  // --- 4. 全局共享指标（每回合由旗下星球汇总） ---
  totalEnergy: Double,             // 全局财政/能源总览
  culturePower: Double,            // 文化/领导力（用于和平劝服周边文明臣服，服务于结局 1）

  // --- 5. 结局判定索引 ---
  ownedPlanets: List[PlanetId],
  destroyedByCivId: Option[CivId], // None 表示内乱/环境崩盘（结局 2）
  wasBetrayedByAlly: Boolean       // 若致灭战争由曾建交方发动则为 true（结局 5）
)
```

### 2.4 拓扑边、持续状态与外交关系（补齐第 3 节所需容器）

```scala
// 1. 连通边（同星系内部全连通或局部连通，跨星系由跃迁桥连接）
final case class HyperlaneEdge(
  id: EdgeId,
  fromPlanetId: PlanetId,
  toPlanetId: PlanetId,
  isInterSystem: Boolean,          // 是否为跨星系跃迁边（需 techTier >= 2）
  weight: Double                   // 边权值（距离/跃迁成本，决定物资运送与殖民的固定回合数）
)

// 2. 持续多回合任务（物资运送 / 拓荒殖民）
enum TaskKind:
  case TransferInternal, TransferExternal, Colonize

final case class OngoingTask(
  id: TaskId,
  kind: TaskKind,
  fromPlanetId: PlanetId,
  toPlanetId: PlanetId,
  initiatorCivId: CivId,
  remainingTicks: Int,             // 固定回合数，每回合 -1，归零时结算
  mineralPayload: Double,          // 运送的矿产/资源量（或殖民初始投入）
  militaryPayload: Double          // 运送的军力量（或殖民初始驻军）
)

// 3. 持续战争会话
final case class WarSession(
  id: WarId,
  attackerPlanetId: PlanetId,
  defenderPlanetId: PlanetId,
  attackerCivId: CivId,
  defenderCivId: CivId,
  startedTick: Int,
  wasAlliedBefore: Boolean         // 开战前双方是否处于 Allied（用于结局 5 精准判定）
)

// 4. 文明间外交关系与延迟 1 回合请求
enum RelationType:
  case Uncontacted, Contacted, Allied, War, Subjugated

final case class PendingRequest(
  id: RequestId,
  fromCivId: CivId,
  toCivId: CivId,
  fromPlanetId: PlanetId,
  toPlanetId: PlanetId,
  kind: String,                    // "alliance" | "transfer_external"
  mineralAmount: Double,
  militaryAmount: Double,
  createdTick: Int                 // 下一回合由接收方判定同意或拒绝
)

final case class DiplomacyRelation(
  civA: CivId,
  civB: CivId,
  relation: RelationType,
  favorability: Double             // 好感度 [-100.0 ~ 100.0]，影响建交、贸易同意率与和平臣服
)
```

---

## 3. 战争迷雾与可见度规则

为营造“一步步揭开可观测宇宙面纱”的探索感，同时确保后端权威安全，迷雾定义如下：

1. **集合定义**：
   - 设玩家当前统治的所有星球集合为 $P_{\text{player}}$，每颗星球 $p \in P_{\text{player}}$ 的可见星球集合为 $V(p)$；
   - 玩家当前的**可见区域**为所有已统治星球可见集合的**并集**：
     $$
     V_{\text{player}} = \bigcup_{p \in P_{\text{player}}} V(p)
     $$
   - **战争迷雾区域**即为该并集的**补集**：
     $$
     F_{\text{player}} = U \setminus V_{\text{player}}
     $$
2. **同星系可见规则**：
   - 同星系内星球彼此默认可见：只要 $p$ 属于星系 $S$，则星系 $S$ 内的全部星球均落入 $V(p)$。
3. **跨星系可见规则**：
   - 跨星系探测受全局星系拓扑与文明可见度参数约束：当且仅当目标星系 $S'$ 与 $p$ 所在星系 $S$ 之间存在满足跃迁/拓扑条件的连通路径（或星系大地图距离 $d(S, S') \le \text{visionRadius}$ 且文明科技层级达到跨星系观测阈值）时，$S'$ 内的星球才逐步揭开迷雾。
4. **接触触发与后端裁切**：
   - 一旦某外星 `ActiveCiv` 星球进入 $V_{\text{player}}$（或双方 `visionRadius` 相互覆盖），两国关系自动由 `Uncontacted` 转为 `Contacted`，并置 `hasEverContacted = true`。
   - **安全边界**：迷雾过滤必须在**后端查询接口**执行，处于 $F_{\text{player}}$ 中的未探索星球只返回星系轮廓/未知占位（或完全不返回详细数值），防止前端抓包泄露全图信息。

---

## 4. 元胞自动机行为定义与状态转移

星球作为元胞自动机的最小原子单元，所有操作均以单颗星球为基础执行。每一回合（Tick）结束时，每颗活跃星球（`ActiveCiv`）根据自身状态、所属文明的分化倾向（`actionLogits`）及周边邻域环境，选择并执行以下行为之一（补充第 9 项「文化辐射/外交劝服」以闭环结局 1）：

1. **静养民生**：提升本星球的**财力 (`wealth`)** 与**科技发展 (`techLevel`)**，同时消耗一定量的**生态环境 (`environment`)** 与少量矿产。
2. **发动战争**：向交互半径内已有异种文明归属的星球发动战争（若对 `Allied` 文明发动，则立即解除建交转为 `War`，并在 `WarSession` 标记 `wasAlliedBefore = true`）：
   - **持续效果**：每回合削减双方的 `militaryPower`、`environment`、`wealth` 与 `stability`；
   - **结束判定**：每回合有概率直接结束，结束概率与胜负取决于双方 `techLevel` 与 `militaryPower`；
   - **结算结果**：获胜方夺取战败方星球的领导权（变更 `ownerCivId`）。
3. **搬迁物资（文明内）**：向同文明其他星球输送或借用资源，生成固定回合的 `OngoingTask(TransferInternal)`（时长由发送方 `techLevel` 与边权 `weight` 决定）；结束时双方 `mineral` 与 `militaryPower` 发生总和为零的转移（$\Delta R_A + \Delta R_B = 0$，$\Delta M_A + \Delta M_B = 0$）。
4. **文明建交**：向交互半径内异种文明星球发起建交请求（写入 `PendingRequest`）；下一回合接收方根据自身 `actionLogits` 与双方好感度进行概率判定，同意后双方**整个文明**进入全局 `Allied` 状态。
5. **搬迁物资（文明间）**：向异种文明星球发起资源互助请求（写入 `PendingRequest`）；下一回合接收方判定同意后，创建固定回合的 `OngoingTask(TransferExternal)`，结算时零和转移矿产与军力，并提升双方 `favorability`。
6. **拓荒殖民**：向交互半径内**无主星球（`Barren` / `Primitive`）**发起殖民，消耗 `wealth` 与 `environment`，创建固定回合的 `OngoingTask(Colonize)`；结束后将目标星球转为 `ActiveCiv`、赋予归属权与初始驻军。
7. **整军备战**：消耗本星球 `wealth` 与一定比例 `environment`/`mineral`，按 `techLevel` 转化率直接提升 `militaryPower`（微幅强化文明 `actionLogits` 中的扩张倾向）。
8. **生态修复**：消耗本星球 `wealth`，按 `techLevel` 恢复效率再生 `environment` 并小幅回升 `stability`（微幅强化文明 `actionLogits` 中的和平/内敛倾向）。
9. **文化辐射 / 外交劝服（新增，闭环结局 1）**：向交互半径内异种文明星球施加文化影响力，消耗本星球少量 `wealth` 并依赖文明 `culturePower`，提升双方好感度并降低目标文明抵抗意愿；当本方 `culturePower` 显著压制对方且好感度达阈值时，有概率使对方文明和平转为 `Subjugated`（臣服），计入统治结局。

### 4.1 元胞动作空间总览

| 编号        | 原子行为                 | 目标对象     | 状态持续机制                                         | 核心参数变化                                                                  |
| :---------- | :----------------------- | :----------- | :--------------------------------------------------- | :---------------------------------------------------------------------------- |
| **1** | **静养民生**       | 自身         | 即时结算                                             | $+\text{wealth}$，$+\text{techLevel}$，$-\text{environment}$            |
| **2** | **发动战争**       | 异种文明星球 | 持续 `WarSession`（每回合概率结束）                | 每回合 $-\text{军力}/-\text{环境}/-\text{财力}/-\text{稳定}$；胜者夺权      |
| **3** | **搬迁物资（内）** | 同文明星球   | 固定回合 `OngoingTask`                             | 结束后零和转移 `mineral` 与 `militaryPower`                               |
| **4** | **文明建交**       | 异种文明星球 | 延迟 1 回合 `PendingRequest`                       | 同意后双方全局进入 `Allied`                                                 |
| **5** | **搬迁物资（间）** | 异种文明星球 | 延迟 1 回合 $\rightarrow$ 固定回合 `OngoingTask` | 结束后零和转移资源与军力，提升好感度                                          |
| **6** | **拓荒殖民**       | 无主星球     | 固定回合 `OngoingTask`                             | $-\text{wealth}$，$-\text{environment}$；结束后获得归属并转 `ActiveCiv` |
| **7** | **整军备战**       | 自身         | 即时结算                                             | $-\text{wealth}$，$-\text{environment}$，$+\text{militaryPower}$        |
| **8** | **生态修复**       | 自身         | 即时结算                                             | $-\text{wealth}$，$+\text{environment}$，$+\text{stability}$            |
| **9** | **文化辐射/劝服**  | 异种文明星球 | 即时结算 / 累积判定                                  | 消耗 `wealth`，依赖 `culturePower`，可触发和平 `Subjugated`             |

### 4.2 非活跃星球演化与并发冲突裁决规则（补齐盲区）

- **非活跃星球状态转移**：
  - `Primitive`：每回合自然增长 `development`（受 `systemHazard` 修正）；当 `development >= 100` 且仍未被殖民时，自动晋升为 `ActiveCiv` 并生成一个全新的独立 AI 文明。
  - `ActiveCiv`：若 `stability <= 0`（或长期 `environment <= 0`），文明崩溃，星球转为 `Ruins`、`ownerCivId = None`。
  - `Ruins`：允许高科技文明（`techTier >= 3`）通过更高成本的「拓荒殖民」重启为 `ActiveCiv`。
- **双缓冲快照与冲突裁决**：
  - 每回合结算严格遵循**读旧帧写新帧**（遍历顺序无关）。
  - **并发殖民冲突**：多个文明同时殖民同一无主星时，先到达（`remainingTicks` 先归零）者胜；同回合到达时，比较 `militaryPayload + techLevel`，胜者获得星球，败者退回 50% 投入。
  - **运输中断**：物资运送途中若目标星球易主或化为 `Ruins`，任务提前终止，物资按 70% 折损退回出发星。
  - **持续状态动作互斥**：星球处于 `WarSession` 期间，仍可执行「整军备战」「接收物资」或「生态修复」，但不可发起新的「拓荒殖民」或向外调出军力。

---

## 5. 玩家决策、自动托管与回合运行逻辑

### 5.1 玩家手动决策与自动托管机制

- 玩家所属文明下的每颗星球在每回合结束前都需要确定本回合动作（类比《文明 VI》）。
- **自动托管（解决后期操作疲劳）**：
  - 每颗玩家星球均带有 `isAutoManaged: Boolean` 开关（母星默认 `false` 手动，新殖民星可一键设为 `true` 托管）。
  - 开启自动托管的星球，在玩家点击「结束回合」时，由后端依据玩家文明的 `actionLogits` 与当前局势自动采样执行合理动作；玩家随时可以接管任意托管星球改为手动下令。
  - 外交请求（其他文明发来的建交/物资互助 `PendingRequest`）在回合开始时汇总弹出，由玩家决定同意或拒绝。

### 5.2 全局回合运行逻辑

- 整个单局游戏共享一个全局回合计数器 `tick`，每次推进 `tick += 1`。
- **不可回溯原则**：为了模拟真实领导者的举足轻重，单局内**不允许时光回溯/倒退回合**（如需尝试不同路线，可通过独立存档位重开）。
- **回合时间常量**：回合上限暂定 **150**，孤岛预警阈值暂定 **30**。
- **结算与动画回放**：
  1. 玩家确认所有手动星球的指令（托管星球由系统补全）并点击「结束回合」，前端携带 `expected_tick` 提交至后端。
  2. 后端按固定顺序执行：① 结算到期 `OngoingTask` → ② 响应上一回合 `PendingRequest` → ③ 执行本回合所有活跃星球动作与战争结算 → ④ 刷新星系缓存、战争迷雾与文明存续 → ⑤ 按结局树判定是否触发结局。
  3. 后端返回新回合的**迷雾裁切后星图快照**与结构化事件流 **`TurnEvents`**；前端按事件流顺序播放各星球的航线往来、战争交火、殖民登陆动画；若触发结局，则在动画结束后进入专属结局演出。

---

## 6. LLM 宏大叙事与实时插图生成 API 设计

为了赋予游戏「历史长河与宏大叙事」的史诗沉浸感，后端引入**双模型异步叙事管线**：玩家专注于宏观决策与星际博弈，后端在关键历史节点由 **LLM 编织自圆其说的编年史故事**，并联动 **图像生成模型实时绘制纪元插图**。

> **核心架构原则**：
>
> 1. **只读权威事实，绝不篡改数值**：LLM 仅读取已结算的 `TurnEvents` 与历史纪要，负责文学化解释与串联，不干涉任何元胞数值或胜负判定。
> 2. **异步非阻塞与优雅降级**：叙事文本与插图均在后台异步生成，绝不阻塞玩家进入下一回合；接口超时或额度不足时，自动回退到本地模板文案与星球程序化快照。

### 6.1 触发时机（事件驱动 + 纪元周期）

| 触发类型                               | 典型条件                                                                               | 叙事与插图规格                                                    |
| :------------------------------------- | :------------------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| **重大里程碑（必触发）**         | 首次外星接触、首次建交、星际战争爆发、**盟友背刺**、母星危机、达成 6 大结局      | 完整纪元长叙事（150~260 字）+ **实时生成 1 张专属历史插图** |
| **历史长河纪元总结（周期触发）** | 每隔 10~15 回合（如第 15、30、45…回合），将过去一个阶段的离散事件串成一段“时代纪传” | 编年史段落（120~200 字）+ 纪元配图（可选开关控制额度消耗）        |
| **常规小事件**                   | 普通静养、常规内部调拨                                                                 | 仅用本地规则模板生成单行日志，不消耗 LLM 额度                     |

### 6.2 两阶段异步生成流水线

```mermaid
sequenceDiagram
    participant Sim as 后端模拟引擎
    participant DB as PostgreSQL
    participant LLM as 文本大模型 (deepseek-v4.1-flash)
    participant IMG as 图像生成模型 API
    participant FE as 前端星史卷轴

    Sim->>DB: 写入本回合权威状态与 TurnEvents
    Sim-->>FE: 立即返回新回合星图（不等待大模型）
    opt 命中里程碑或纪元节点
        Sim->>LLM: 传入前情摘要 + 本阶段 TurnEvents（结构化 JSON 约束）
        LLM-->>Sim: 返回 {title, chronicle, image_prompt, mood}
        Sim->>DB: 保存叙事文本（状态: text_ready）
        Sim->>IMG: 异步调用图像生成 API (image_prompt)
        IMG-->>Sim: 返回临时图片 URL
        Sim->>Sim: 立即下载图片并持久化到本地/对象存储（防临时 URL 过期）
        Sim->>DB: 更新插图本地访问路径（状态: ready）
        FE->>DB: 轮询/拉取最新星史条目，弹出「纪元插页」展示图文
    end
```

### 6.3 模型接口规范（兼容腾讯云 TokenHub）

参考课程统一接入配置（`https://tokenhub.tencentmaas.com/v1`，鉴权头 `Authorization: Bearer <TOKENHUB_API_KEY>`，Key 仅存后端环境变量，严禁泄露至前端或代码仓库）：

1. **叙事生成接口（LLM）**
   - **模型**：`deepseek-v4.1-flash`（`POST /v1/chat/completions`）
   - **输入构造**：
     - `system`：设定为“冷静、克制、带有宇宙历史厚重感的星际编年史官”，严禁编造未发生的星名或违背数值事实，强制输出严格 JSON。
     - `user`：包含当前回合区间、玩家文明名、上一段纪元摘要（1~2 句，保持历史连贯性）、本阶段核心 `TurnEvents` JSON 列表。
   - **输出数据结构（`ChronicleDraft`）**：
     ```json
     {
       "era_title": "裂隙初开 · 第一次星海照会",
       "chronicle_text": "星历第 14 纪，母星深空阵列在跃迁静默带边缘捕捉到非自然调制信号……",
       "image_prompt": "Wide cinematic astronomical chronicle illustration, two alien orbital fleets meeting near a blue-gold ringed planet, austere sci-fi realism, oil-and-ink plate aesthetic, no text",
       "mood": "solemn"
     }
     ```
2. **实时插图生成接口（Image Generation API）**
   - **接口抽象**：后端封装统一的 `IllustrationProvider` 接口，屏蔽底层厂商差异：
     - 可接入 OpenAI 兼容文生图接口（`/v1/images/generations`）或 TokenHub 图像/全景模型（如 `hy-world2-panorama` 用于特殊 360° 纪元全景纪念，或其他开通的文生图模型）。
   - **资源持久化规则**：生成模型返回的 URL 多为短期临时链接，后端拿到结果后必须**立即下载落盘**至 `storage/chronicles/{save_id}/tick_{tick}.png`，数据库仅存稳定相对路径。
3. **前后端星史查询接口**
   - `GET /api/saves/{saveId}/chronicles`：按回合倒序返回该存档所有已生成的纪元叙事、生成状态（`generating` / `text_ready` / `ready` / `fallback`）与插图 URL，供前端构建可翻阅的「文明编年史长卷」。

---

## 7. 工程实现细节、微服务边界与多存档设计

1. **多存档隔离机制**：
   - 每个用户账户可创建多个独立存档（`SaveSlot`），每个存档拥有独立的 `save_id`、`world_seed`（世界随机种子）、当前 `tick`、全量星系/星球/文明状态及专属编年史记录；删除或重置单个存档互不影响。
2. **后端微服务模块划分（遵循课程 `rules.txt` 规范）**：
   - `services/system/`：数据库连接池、事务辅助、配置与 TokenHub 客户端封装；
   - `services/account/`：用户注册、登录、会话令牌校验；
   - `services/galaxy/`：存档创建、宇宙拓扑生成、按战争迷雾裁切的星图查询；
   - `services/simulation/`：玩家指令校验、自动托管采样、元胞状态转移、并发裁决与结局树判定；
   - `services/chronicle/`：LLM 编年史编排、实时插图下载落盘与星史查询。
3. **幂等性与异常处理**：
   - 玩家点击「结束回合」的 `POST /api/saves/{saveId}/turns` 必须携带 `expected_tick`；若与数据库当前 `tick` 不一致则直接拒绝，防止网络抖动或双击导致连续推进两回合。
   - 整回合状态写入（星球、任务、战争、外交、存档 `tick`）包裹在同一个 PostgreSQL 事务中，保证原子提交。
4. **前端三重视角衔接**：
   - 前端采用 **银河 2D（全局迷雾与星系拓扑）→ 往来 2.5D（聚焦选中星球的连通边往来与交融）→ 星球 3D（基于数值动态生成的差异化星球模型）** 三重视角，共用同一份后端回合快照与 `TurnEvents` 动画回放流；并在关键回合侧边/弹窗呈现由第 6 节生成的「星史图文插页」。
