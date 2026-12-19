# 图文编年史

在「图文编年史」中翻阅战争、接触、建交、母星危机与终局记录。每篇都能展开核对原始事件，按「查看当时星图」会跳到对应回合的只读星史。事件、文明数值和胜负由 Scala 引擎决定。模型只能生成标题、叙事、插图提示词与情绪标记。

![本地编年史](chronicle-preview.png)

## 体验与配置

1. 双击项目根目录的「三视角测试.html」，点「图文编年史」。四篇示例用 Scala 引擎的种子 32 存档生成。它们使用本地纪要和程序化星景，离线页面不发模型请求。
2. 正式游戏按项目 README 启动。后端默认使用 `FULL`，未配置密钥时自动使用本地内容。进入存档后点击右上角「设置」，选择模型、生成模式、每局上限、请求超时以及是否为周期纪元生成插图。按「保存本局设置」生效。重大事件与每 15 回合的纪元节点会触发编年史。
3. 在正式游戏的「设置」中填写 **API Key**，点击「保存密钥和设置」。保存后再打开设置，显示「个人密钥已配置」。这表示本地可读取密钥，保存操作不会向供应商验证权限，也不会消耗额度。首次试用可以选「仅文本 API」，将文本上限调到 1。

## 配置文件与密钥

- 个人密钥绑定登录账号，覆盖该账号全部存档。输入框只显示固定遮罩，留空会保留原值。输入新值替换，点「移除密钥」再保存可撤销个人配置。移除后如有共享密钥仍可产生费用。要关闭本局所有新请求，选择「本地离线」。
- 服务端读取优先级依次为个人密钥、配置文件共享密钥、兼容旧版的 `TOKENHUB_API_KEY` 环境变量。新配置从下一次模型请求生效，配置错误时回退本地。只用个人密钥时，无需配置共享密钥和环境变量。
- 默认在 backend 目录启动单个后端进程。配置文件是 `backend/config/tokenhub.local.json`。前端写入的密钥保存在 `accounts` 中，用账号 ID 区分。文件不存在时首次保存会创建。
- 如需手工设置所有玩家共用的密钥，只修改文件中的 `sharedApiKey` 字段，保留已有的 `accounts`。下次读取时服务会加密导入并清空明文字段，导入后的共享密文在 `accounts` 的 `@server` 中。删除该条并保持 `sharedApiKey` 为空可清除文件中的共享密钥。手工编辑会短暂留下明文，请注意编辑器备份。
- 浏览器通过 [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/encrypt) 使用 RSA-OAEP / SHA-256 加密，标签与登录账号绑定。请使用 localhost 或 HTTPS。后端只接受当前账号的密文，不返回密钥或密文。API Key 要求 8 至 300 个可见 ASCII 字符，不含空格。
- RSA 私钥自动保存在 `backend/data/tokenhub-private.pk8`。配置文件与私钥都已加入忽略规则。请限制目录访问权限，不要提交、分享或打包这两个文件。能读取两者的人可以解密密钥。迁移时需保留匹配的私钥，丢失后需重新配置。

**后端配置密钥后，默认自动请求模型，可能产生费用。** 已收录的本地篇章不会自动补扣费用。点击「生成 AI 版」并确认后只处理选中的篇章。切换「本地离线」可停止本局后续模型调用，已经发出的请求可能计费。

![游戏设置](settings-preview.png)

每局限额可以下调至 0。文本默认等待 45 秒，可选 1 至 90 秒。插图默认等待 130 秒，可选 1 至 180 秒。文本超时或耗尽额度时使用本地纪要和星景，插图超时或耗尽额度时保留正文并显示本地星景。单次超时只影响当前篇章，后续新篇章在额度内仍按设置请求。修改设置、恢复默认、重读存档均不会重置用量。

正式游戏将设置保存在 `stellar_chronicle_settings`，删除存档时一并清理。没有自定义设置的存档沿用后端默认值。后端会在每阶段预占额度前重新检查本局设置。演示页仅在浏览器本地保存设置，现有示例篇章保持不变。

| 后端环境变量 | 默认值 | 作用 |
| --- | --- | --- |
| `CHRONICLE_MODE` | `FULL` | 服务器允许的最高模式。`FULL` 可选三种模式，`TEXT_ONLY` 禁用生图，`MOCK` 或未知模式仅允许本地生成 |
| `TOKENHUB_API_KEY` | 空 | 未配置个人或文件共享密钥时的兼容选项 |
| `CHRONICLE_TEXT_MODEL` | `deepseek-v4.1-flash` | TokenHub Chat Completions 模型 |
| `CHRONICLE_IMAGE_MODEL` | `hy-world2-panorama` | 课程指南的全景图。账号开通普通插图后可选 `wand-vega-image-lite` |
| `CHRONICLE_TEXT_LIMIT` | 20 | 每局文本上限 |
| `CHRONICLE_IMAGE_LIMIT` | 4 | 每局图片上限。启用生图需要同时设置 `FULL` 和正数限额 |
| `CHRONICLE_DAILY_TEXTS` | 60 | 同一数据库全部用户共用的每日文本上限 |
| `CHRONICLE_DAILY_IMAGES` | 10 | 同一数据库全部用户共用的每日图片上限 |
| `CHRONICLE_ERA_IMAGES` | 0 | 设为 1 时默认开启周期纪元插图，玩家可在本局设置中调整 |

次数按北京时间自然日计算，每次请求前预占一次额度。失败、限流、超时均计入次数，查询同一个图片任务的状态不重复计次。令牌数仅统计成功解析的文本响应中返回的用量，界面不估算人民币金额。实际费用以模型服务账单为准。建议演示期间先用模拟模式，确认预算后再开启真实调用。

## 数据与执行流程

- `SimulationEngine` 为首次接触、正式建交、宣战、背刺和母星危机标注事件。母星遭受新的攻击或稳定度从 25 及以上跌到 25 以下触发危机。每个存档仅收录第一次正式建交。出生时和常规事件不会单独调用模型。
- `ChronicleEngine` 从当时可见的星史索引选取最多 16 条相关事实。重大事件取本回合，周期取近 15 个已结算回合，终局从可用记录起点汇总。同回合多项触发合并，终局优先。主动提前结局可以与已经收录的同回合篇章并存。
- 回合事务同时写入 `stellar_chronicles`。该表将任务、素材和结果保存在同一行，按存档、回合和类型去重。任务提交后由 `GenerationWorker` 按顺序处理。外部请求期间不占用数据库连接。删除存档后会级联删除篇章，后台按 `stellar_image_cleanup` 清理该局插图。用量记录保留，防止删档绕过当日上限。
- `stellar_generation_usage` 记录文本与插图调用。工作进程通过数据库锁串行领取和预占额度。运行中断超过 5 分钟的任务转为本地降级。没有自动付费重试，每篇最多再手动提交两次，仍受额度限制。
- 文本请求包含本期事实、玩家文明名、领星统计和至多 200 字前情。不会发送账户、会话、存档密钥或整张地图。模型输出经 JSON、字段和长度校验，仍可能存在文学性推断，可对照原始事件核实。
- `generating` 表示等待或撰写，`text_ready` 表示正文已保存，`ready` 表示完成，`fallback` 表示已降级。限流、鉴权失败、额度耗尽、格式异常或超时均保留可读内容。插图失败保留成功生成的正文。
- 图片响应支持 Base64 或指定腾讯域名的 HTTPS 临时链接，下载时不携带模型密钥，不跟随重定向。验证图片尺寸并重编码成 PNG，文件位于后端工作目录的 `storage/chronicles/<saveId>/tick_<tick>_<entryId>.png`。多实例部署需要共享该目录。
- 旧存档从更新后的新触发点开始收录，不会自动重放过去的回合。已生成正文与插图不会因回看或刷新而再次请求模型。

## 查询与测试

以下接口沿用项目的 APIMessage 路由机制。均使用 POST 和 JSON 请求体，路由验证用户令牌，服务端校验存档归属。

| 路径 | 输入 | 输出 |
| --- | --- | --- |
| `/api/gettokenhubpublickeyapi` | `userToken` | 浏览器加密用的公钥和账号标签，均为 Base64 |
| `/api/getchroniclesettingsapi` | `userToken, saveId` | 本局设置、服务器默认值、可选模式和模型、密钥状态 configured 与来源 keySource、本局用量和今日剩余次数 |
| `/api/updatechroniclesettingsapi` | `userToken, saveId, settings`，可选 `encryptedKey` 或 `clearKey` | 完整提交设置后返回与读取接口相同的结构。settings 含 mode、textModel、imageModel、textLimit、imageLimit、textTimeout、imageTimeout、periodicImage |
| `/api/listchroniclesapi` | `userToken, saveId` | 倒序篇章、当前模式、用量和上限 |
| `/api/getchronicleimageapi` | `userToken, saveId, entryId` | 已落盘的 PNG 数据 URL |
| `/api/retrychronicleapi` | `userToken, saveId, entryId` | 接受请求后返回 true。仅限可升级或可重试的篇章 |

在 backend 目录运行 `sbt "Test / runMain HistoryCheck"` 验证 H2 回合、可见性、任务入库与回滚。运行 `sbt "Test / runMain ChronicleCheck"` 验证本机模拟服务、结构化输出、限流、单独补图、额度和资源回收。测试不会请求真实模型。在 frontend 目录运行 `npm test`、`npm run build`、`npm run demo`。

接口参考 [DeepSeek 调用指南](https://cloud.tencent.com/document/product/1823/132248) 和 [WAND 生图调用指南](https://cloud.tencent.com/document/product/1823/137203)。
