# NEXT · 伊雍历史工作台

## 2026-12-04 · 民俗骰子表与生成提示词定稿

- 按审阅稿更新民俗双骰子表，保留 33 个内容大类、32 个对象大类及原有抽签和输出结构。新词条采用日常和西幻语境，对象词用于选题，具体种族与称呼由世界书核定。
- 一次性写一次共同实行的事，周期性选写部分庆典，持续性写日常习惯。做法与沿革按内容决定篇幅。神话分量可由来历或传承体现，三组补充标签按实选填。
- JSON 提示样板改用空数组示意，标签校验沿用长度与数量规则，修复提示与正文一致。类型检查及 146 项相关测试通过，酒馆实机生成待试跑。

## 2026-12-01 · 事相博物馆民俗专项

- 民俗独立抽取存续方式和习俗大类，覆盖一次性、周期性、持续性与 25 个通用大类。小类由模型按本轮情况拟定，同一炉重试沿用既定结果。
- 根据抽中的存续方式拼装专项提示词，沿用共用叙事引导。在世界书取材中识别节庆条目及地方、族群条目中的相关习俗。沿革建议 180–280 字，年表接受同年和仅两条可靠记录，继续核验时地和探索线索。
- 民俗性质卡复用人物、物品的窄幅阅读器与品质色，显示存续方式、流传状态、适用范围、实行时机与由年表推得的历史跨度。确有聚集才显示人数、地点及单次时长。旧档的不同做法、破例和末次记录仍可从「归档依据」读取。
- 民俗关联启用的《品质效果限定》，状态增益与非战斗情境效果均按需写入档案并以短栏显示。历史跨度以首末实行记录计算，排除后世追述，年表仍可定位线索并进入墟境。
- TypeScript、140 项相关测试及 Chrome 桌面和两种手机宽度预览已通过，另用 v4.3.4 世界书实样核对启用的规则条目。真实酒馆生成待实机验收。

## 2026-11-26 · 墟境非当前场景隔离近期楼层角色串戏（SOURCE/TEST-VERIFIED / ST-PENDING）

- 遵循“不截断、不报错、不过死校验”原则，从检索源头、自动纪元、证据用途资格与大纲提示词四处同步收敛「自动纪元 + 不写时间」时外地墟境顺手借用近期楼层角色名的问题：
  1. **非当前现场不再把近期聊天混入检索候选与上下文加权**（`src/runtime/ruinContext.ts`）：以 `currentSceneSnapshot`（当前现场指代）和 `supplementaryDirection` 是否为空为界，探查外地且未填写方向时不再把近 8 层 `chat:*` 送入检索候选池，且非当前现场时 `contextQuery` 与 `retrievalQuery` 不再拼接近 8 层对话文本与现世地点，保留正常指向“这里/眼前”或明确剧情方向的查询通路。
  2. **自动纪元过滤无关近楼层正文并防默认落回现世**（`src/runtime/ruinAutomaticEra.ts`）：非当前现场下 `eraSources` 优先剔除 `chat:*` 来源（仅在无其他世界书/人物卡史料时兜底保留，不报空错），并在自动定纪元提示词中声明不因 `present` 处于复兴纪元就把仅给出地点的历史默认归入现世纪元。
  3. **取消外地 `chat` 的 `actor` 资格，保持非阻断参考可用**（`src/retrieval/qualification.ts`）：对非 `stage`/`inside-scope` 且非玩家必需演员的 `chat` 段落，从 `allowedUses` 移除 `'actor'` 并附加 `forbiddenUses` 约束，仍保留 `background`/`reference` 不断流。
  4. **强化大纲本地演员兜底与 `chat` 标签警示**（`src/prompts/ruin.ts`）：`contemporaryReferenceTag` 为 `chat` 补充不可挪用作异地/过往演员的标签；无 `currentSceneSnapshot` 时在大纲提示词中注入 `<LOCAL_CAST_FALLBACK>`，要求无当地史料人物时自创时代与地域相符的本土角色，不向 `validators/ruin.ts` 增加截断性报错。

## 2026-11-26 · 技能与装备全面接入世界书生成规则与角色管理库结构（SOURCE/TEST-VERIFIED / ST-PENDING）

- 修复人物炼金中技能/装备介绍脱离世界书规则、低层级偶现越阶法术以及缺乏「类型 / 消耗 / 标签 / 效果 / 碎片化描述」结构的问题（`src/alchemy/shixiangEnrichment.ts` / `src/alchemy/shixiangModel.ts` / `src/alchemy/shixiangPrompts.ts` / `src/ui/alchemyWorkbench.ts` / `src/ui/alchemyV2.css`）：
  1. **保留核心世界书协议段落并补充产业土壤**：`trimPersonRuleContent` 保留 `技能装备道具生成规则` 中的 `技能标签`、`通用伤害类型` 与解包后的 `装备距离与范围标签规则`、保留 `核心数值` 中的 `距离层次映射表` 及 `品质效果限定` 中的 `附加效果表`；`extractFormWorldbookRules` 额外纳入 `[本体][产业]` 下的 `锻造与装备`、`魔导`、`技能书和技能课程` 条目，仅继续裁掉战阵/位移/召唤/资产与低层登神成本。
  2. **扩展 `personGearEntry` 结构化字段与别名兼容**：新增可选 `kind`（`type` 别名）、`cost`（`consume` 别名）、`tags`（数组或分隔文本兼容并剥除 `[]`）、`effects`（字符串或 `{ name, effect }` 列表）与 `lore`（碎片化叙事；`effect` 已存在时接收 `description` 别名），完整兼容既有字符串及 `{ name, quality, description }` 旧存档。
  3. **提示词强约束分层品质与机制/叙事分离**：`PERSON_TIER_GUIDANCE` 与 `schemaHint` 强制按 `核心数值总表` 与 `品质效果限定规则` 约束各层级技能/装备品质上限与条数上限，并严格分离 `effects`（`效果名: 机械效果与局限`）与 `lore`（`碎片化叙事描述规则`）。
  4. **阅读器卡片与 `<char_info>` YAML 同步升级**：人物技能与装备卡片新增类型/消耗徽标、标签条、`effects` 结构化列表与底部虚线分隔的碎片化叙事脚注；`<char_info>` 导出同步输出 `品质 / 类型 / 消耗 / 标签 / 效果 / 描述`，可直接对照【命定之诗】角色管理库结构导入。

## 2026-11-25 · 因果炼金与人物档案六项 UI/模板打磨（SOURCE/TEST-VERIFIED / ST-PENDING）

- 对照【命定之诗】角色管理库与界面截图修复 6 项视觉与模板细节（`src/ui/alchemyWorkbench.ts` / `src/ui/alchemyV2.css` / `src/alchemy/shixiangPrompts.ts` / `src/alchemy/shixiangModel.ts`）：
  1. **因果树悬浮图层修正**：`.shadow-fruit:hover, .shadow-fruit:focus-within` 抬升至 `z-index: 40`（`.shadow-fruit__bubble` `41`），彻底解决悬浮提示气泡被旁支果实压住的问题。
  2. **三栏步骤卡片对齐墟境**：`.alchemy-tabs` 改为 `01/02/03` 编号 + `.alchemy-tab-kicker` + 圆角卡片与柔绿激活描边。
  3. **主节点资料上移标题区**：将「主节点资料」（种族/职业/实龄/层级/等级/身量/五维/资源）渲染为 `.sx-person-snapshot--header` 置于标题与身份下方、分页切换条上方。
  4. **人物细节去重**：取消「档案」分页右侧重复的 `.sx-person-sidebar`，「档案」专注生平/登神/技能/随身物品与摘录，人物细节（「初见与行踪」「行事与喜好」「相貌与装束」「关键关系」）仅保留在第三个分页按钮处。
  5. **关键关系排版对齐**：补充 `.sx-person-relations`（`13px` / `line-height: 1.65`）消除列表与正文/其他栏目的字体字号差异。
  6. **技能/物品必出与品质色彩背景美化**：提示词不再允许低层人物省略技能与随身物品（1–4 项，低层写手艺专长与日常工具）；`<char_info>` 导出同步按角色管理库规范输出 `技能` 与 `装备`；`.sx-person-entry[data-quality]` 为七档品质与 `uncommon`/`legendary`/`mythic` 别名提供渐变底色、描边与标题着色。

## 2026-11-25 · 独立 API 默认启用 SSE 流式输出（`stream: true`）与工作台开关（SOURCE/TEST-VERIFIED / ST-PENDING）

- 解决慢思考/重模型（如 `gemini-4-hydrogen`）因固定 `stream: false` 导致 120s 中转站/CDN 静默断流报错：
  - **默认流式协议 & SSE 解析加固**（`src/runtime/tavernRuntimeAdapter.ts` / `src/runtime/tavernGeneration.ts` / `src/runtime/contracts.ts`）：`requestCustomChatCompletion` 默认发 `stream: true` 并改用增量流读取；`parseBackendResponse` + `extractApiError` 支持 SSE 事件数组内的 `error` 识别与纯心跳/空 `[DONE]` SSE 判空；`extractStreamingSequence` 兼容跳过思考块（`reasoning_content`）、空保活 `delta` 及尾随无 `choices` 的 `usage` 包，避免误丢已接收的 JSON 分片。
  - **工作台 API 设置开关**（`src/runtime/workbenchSettings.ts` / `src/ui/settingsWorkbench.ts` / `src/ui/settingsWorkbench.css`）：新增 `customApiStream` 配置项（默认 `true`），并在工作台「API调用」顶部卡片增加「流式输出（SSE）」切换开关。

## 2026-11-25 · 事相博物馆全面一次跑通加固：来源尾部解析、非严格 Schema 与兜底自愈（SOURCE/TEST-VERIFIED / ST-PENDING）

- 参照传记/墟境/家族谱/炼金怪物四模块彻底对齐容错体系（`src/alchemy/shixiangModel.ts` / `src/alchemy/shixiangService.ts`）：
  - **JSON 与非严格 Schema**：`parseModelJson` 改用共享 `parseSingleJsonObject`（先剥除 `<think>`），无视模型前言、尾注与单/双引号包裹；`shixiangModel.ts` 全量 schema 由 `z.strictObject` 转为 `z.object` 静默忽略无害附加键，放宽背景/性格/ID 上限，支持对象化字符串数组、`era + start/end` 自动前置拼接、地名分隔符归一（`·/•/>/＞//`→`-`）、字符串技能/装备转对象、同卡合并与数值字段强制转数。
  - **世界书来源自愈与软降级**：`reconcileWorldClaimsAndRefs` 统一纳管 `入选史料：`、`人物世界设定：`、`事相世界设定：`、`证据定位：` 四类来源，经 `canonicalTaskSourceId` 与唯一尾缀 ID 解析（自动把 `worldbook:命定之诗与黄昏之歌v4.3:122` 对齐到实际白名单版本号），彻底未知出处降级移入 `doc.uncertainties`（`待核实（本轮未附对应原文出处）：…`）而不拒收整炉，并静默过滤 `annals.evidenceRefs` 越界引用。
  - **联动字段自愈与软篇幅边界**：`reconcileFusionCards` 按唯一卡名/规范名映射 `cardId`；`reconcileHookAndPersonAnchors` 自动对齐 `hook` 时地与缺失/跨死后的 `dossier.anchorId`，自动剥除 `ascension.name` 误带 `༺༻`，并对 ±1..2 的五维 `allocated` 偏差自动微调齐平（>2 仍拒收并给出公式诊断）；`change`（≤64）、`intro`（≤80）、`identity`（≤72）、`encounter`（≤140）与 `background`（≥60）放宽为软篇幅保护。
  - **地点自愈、第 3 层政区与时间跨度兼容**（`src/alchemy/context.ts` / `src/alchemy/shixiangEnrichment.ts` / `src/alchemy/shixiangModel.ts` / `src/alchemy/shixiangService.ts`）：`openPolities` 开放至第 2～3 层并优先带出本炉种子地点，扩大 `anchors.places` 至 64 条且从`世界设定`同步引用地理；`resolveAnnalPlace` 支持省略大陆前缀的子路径自动补全（如 `索伦蒂斯王国-银帆城` → `阿斯塔利亚大陆-...-索伦蒂斯王国-银帆城`）以及对齐 `anchoring.ts` 的本轮史料/设定原文地名兜底（继续拦截纯虚构大区）；年表相邻阶段允许前一条时间跨度与下一条事件起年重叠、兼容 `约`/`至今`/`period` 缺省、`lifeTier` 从 `level` 或阶位别名归一、`abilities`/`gear` 别名键与默认品质兼容、`ritual`/`proverb`/`creature` 数组安全默认空列表。
- 验证：见下方最新验证结果；尚未重新打包与真实酒馆验收。

## 2026-11-25 · 事相年表校验/归一化修复 + 共享检索引擎接入 + 八大类共用丰化引擎（SOURCE/TEST-VERIFIED / ST-PENDING）

- 一次过校验与自愈修复（`src/alchemy/shixiangModel.ts` / `src/alchemy/shixiangService.ts` / `src/alchemy/shixiangPrompts.ts` / `src/alchemy/cards.ts`）：
  - 新增 `normalizeShixiangModelOutput` 无损归一化（中英文/蛇形 `stage` 别名映射、`[""]` 空占位符清理、`null` 可选段清理、字符串 `level` 转整数、缺失 `era` 从 `start` 提取及 `>= 3` 节点可安全补缺 `stage`）。
  - 放宽 `AlchemyCardSchema.sourceKey`（256→2048）与 `AlchemySourceBindingSchema.biography.key`（256→2048）等长键上限，解决长角色名/聊天 ID 导致炼金失败原地重试 `cardsSnapshot` 报 `sourceKey too_big` 的阻塞。
  - `validateShixiangHistory` 正式开放人物在世终结（`last-record`）与先转折后成长顺序（只要终点前同时包含 `development` 与 `turning-point`），同时拒绝在世人物附带死后 `legacy` 与单节点残表；报错内嵌当前各行 `stage` 与修复指导。
  - `ShixiangService.forge()` 格式化 Zod 结构报错，支持最多 2 轮有界递进修复，并将 `证据定位：` 注入提示词 `evidenceBrief`。
- 共享检索引擎与八类共用丰化管线（`src/alchemy/shixiangEnrichment.ts` / `src/alchemy/context.ts` / `src/entry.ts` / `src/ui/alchemyWorkbench.ts`）：
  - `entry.ts` 接入工作台主 `retrievalShadow` 与 `ensureBaselineTime`，`assembleAlchemyContext` 输出检索引擎计算后的 `证据定位`（人物时间窗、可用证据段落、事件锚点句柄）。
  - 抽出 `shixiangEnrichment.ts` 作为八大类共有丰化引擎：`extractFormWorldbookRules` 按大类抽取对应世界书土壤（非人物分支隔离 `[角色]`）；`expandShixiangStage` 全大类共享开放舞台多跳扩召回与前两层主干地理；`FORM_RHYTHM_GROUPS` / `NON_PERSON_STORY_SCAFFOLDS` 给齐物品/民俗/仪式/信仰/俗语/生物/地点多切面演化节律；全大类支持 `uniqueReason` 模型字段、校验提示与阅读器横幅展示。
- 验证：`pnpm typecheck` 0 错误，全量测试 `1452/1452` 通过；尚未打包，未在真实酒馆模型端运行一次跑通验收。

## 2026-11-25 · 因果炼金与事相博物馆 UI 精准对齐墟境 + 因果树/因果卡还原（SOURCE/TEST/HEADLESS-PREVIEW-VERIFIED / ST-PENDING）

- 布局与色系精准对齐墟境：重写 `src/ui/alchemyV2.css` 与 `src/ui/alchemyWorkbench.ts` 主体外壳，直接继承 `appearance.ts` 注入的 `--archive-*` 淡紫灰令牌、字体变量（`--font-ui` / `--font-reading` / `--font-prose`）及 `ruinWorkbench.css` 末段 `--editor-*` 语法（`.ruin-app` 外框、`.ruin-page-head` 网纹顶栏、`320px` 左侧淡紫轨道 `.section.form-section` + `.parameter-heading` 分隔线、右侧 `.timeline-panel` 主舞台、`.generate-button` 柔紫主按钮与 `.geo-modes` 分段切换）。
- 因果之树完整修回：从 `v0.14.49` 基准取回并适配 `shadowTree.ts` 实际使用的 `.shadow-tree__leaf` / `.shadow-tree__tree` / `.shadow-tree__labels` / `.shadow-fruit` / `.shadow-fruit__art` / `.shadow-fruit__bubble` 与明暗图切换（`.is-light` / `.is-dark`），彻底消除果实原生图溢出与双树叠图。
- 因果卡与博物馆：按原版三屏设计与 7 类配色（`人物 / 言语 / 行动 / 物件 / 关系 / 地点 / 骨架`）还原 `.alchemy-card-showcase`、`.hand-thumb` 与居中详情卡 `.card-reader-card`；博物馆维持八类独立线稿 SVG + 世界书七档品质色；人物档案卡保持与墟境纸面统一的浅色底卡。
- 验证：`pnpm typecheck` 0 错误；全量测试 `1448/1448` 通过（含 `tests/alchemy-ui.test.ts` 新增断言）；并使用本地无头 Edge 实际渲染检查了因果之树、归一之台、博物馆、浅色人物档案卡及因果卡弹窗截图（未打包，未做真实酒馆 iframe 验收）。

## 2026-10-22 · 0.14.50 打包（树定型 + 三项修复）

- 树：确认 src 即「舒展版」（根盘外扩、干宽 19.5·(1-t)^1.45+4.4、半弧冠、刻线羽叶）；v1–v10 原型全部留在 prototype/shadow-tree，未进构建
- 落点核对：只核对前两段（大陆/地区），末段与中间现场允许新造
- 卷宗删除：仓库 deleteArtifact + 阅读器删除按钮与二次确认
- 遣返竞态：生成中拒绝准备；冻结前等 isGenerating 落定 260ms，收尾写入不再让来源哈希失效
- 验证：炼金 176/176、蝴蝶 85/85、tsc 0
- 产物：release/…v0.14.50.json（15,519,157 B，SHA-256 e1e5e640…），版本 0.14.49→0.14.50

## 2026-10-19 · 回退树冠，覆盖 0.14.49 包（BUILD-VERIFIED）

- 按用户要求撤掉树冠（对称拱枝与散叶两版都删），视图回 y=166/650，恢复有枝无冠的树；果实节点、气泡、卷宗删除等改动保留
- 覆盖同一产物 release/…v0.14.49.json（15,517,072 B，SHA-256 11cfb9ef…），未新增版本号
- 验证：炼金 176/176；tsc 0；静态预览 1280 docOverflow 0
- 未验：真实酒馆观感

## 2026-10-19 · 树冠重做：对称拱枝 + 刻线羽叶（SOURCE/TEST-VERIFIED / DRIVER-PENDING）

- 丢弃「散叶堆叠」方案：改为九条对称锥形拱枝（外五内四），枝梢卷曲，每条枝挂两枝小枝与刻线羽叶（描边不填充），与主干同一套 ribbon 描边
- 冠顶金菱、两侧星芒沿用参考包的金饰；视图维持在 y=118 起的 720×702
- 验证：炼金 176/176；tsc 0；静态预览 1280 docOverflow 0
- 产物：release/…v0.14.49.json（15,518,699 B，SHA-256 f65ebfcc…），版本 0.14.48→0.14.49
- 未验：真实酒馆观感与 390 宽表现。driver-accepted=false

## 2026-10-19 · 果实节点化、树冠重做、卷宗删除（SOURCE/TEST-VERIFIED / DRIVER-PENDING）

- 果实即节点：编号改画在 SVG 果实里，HTML 只保留 44px 点击区与悬停气泡，不再用徽章盖住果实
- 树冠：三层穹弧改为「五条粗枝＋种子随机叶团」的实体树冠，沿用主干的锥形描边与卷梢；视图上移到 y=118 留出冠高
- 删除卷宗：`AlchemyRepository.deleteArtifact`（IDB/Memory）、`controller.removeArtifact`、`AlchemyWorkbenchApi.removeArtifact`、阅读器「删除卷宗」按钮＋二次确认（已结算 FP 与已写正文不受影响）
- 验证：炼金组 176/176；tsc 0；静态预览 1280/390 docOverflow 0
- 产物：release/…v0.14.48.json（15,518,145 B，SHA-256 aed300af…），版本 0.14.47→0.14.48
- 未验：真实酒馆里的悬停/触屏/删除流程。driver-accepted=false

## 2026-10-19 · 影子之树与档案页接入 src/ui（SOURCE/TEST-VERIFIED / DRIVER-PENDING）

- 影子树：新增 `src/ui/shadowTree.ts`，把 `prototype/shadow-tree/tree-plate.html` 的几何搬成字符串渲染（主干／主枝／侧枝／根／罗盘水印／果实）；`renderAlchemyTree` 改为委托它。保留 `data-chain` 复选框、`data-chain-detail` 开合、`data-selected`、`.causal-tree` 类名，工作台事件绑定不用改
- 档案页：`renderHuntDossier` 换成游戏档案版式（英雄卡＋纹章＋层级条＋火印、六格信息条、传闻／外观＋征兆／习性／余波、能力带来源标签、战利品带品质色点）；旧卷宗的 debt／closure 仍渲染，不丢内容
- CSS 并入 `alchemyWorkbench.css`（`--archive-*` 令牌，暗色可用）；三处 UI 测试改为匹配新类名与新位置
- 验证：炼金组 174/174；全量 1410/1410；`tsc` 0；静态预览 `tmp/ui-preview.html` 在 1280 与 390 均 `docOverflow 0`、无越界元素
- 果实标签改气泡：果上只留编号徽章（选中绯红实心／未选浅金描边），悬停或键盘聚焦才弹气泡（标题＋已摘/点击摘取＋节点数），靠边果实气泡自动左右对齐；叶框不再裁切气泡
- 未验：真实酒馆 iframe、暗色实际观感、移动端果实触达、真实悬停手感。`driver-accepted=false`

## 2026-10-19 · 怪物提示词对齐墟境/蝴蝶档位 + 落点锁定（SOURCE/TEST-VERIFIED / MODEL-HOST-PENDING）

- 参照 `prompts/ruin.ts` 的 `<PERIOD_ANCHORING>` 与 `core/butterflyProseContract.ts`，给怪物提示词补四块：`<时间与人物锚定>`（人物在场／背景在场／时间在场／借名即查证／推断有尺度）、`<证据边界>`（当前时地／入选史料／受控机制三类用途，加新增机构上限与不冒称正史）、`<篇幅验收>`（字段目标＋900–1400 目标区间＋700 字下限＋超长不裁剪）、`<分层数量表>`（六层篇幅／能力／战利品区间）
- 落点锁定：新增 `<落点锁定>`——era 逐字取自材料、time 以 era 开头、location 至少三层且除末层现场外逐字来自材料；新增 `src/alchemy/anchoring.ts` 的 `assertMonsterAnchoring`，在 craft 保存前核对，不通过即拒收；材料里没有任何「××纪元」时只查格式，不假装核对
- 验证：炼金组 174/174（新增 4 条落点测试）；`tsc` 0；全量 1410 项 1409 通过，唯一失败为既有检索性能门（隔离复测 72/72）
- 未验：真实模型是否遵守四块与落点锁定；真实酒馆 iframe。`driver-accepted=false`

## 2026-10-19 · 怪物档案 v2：提示词细化 + 字段接入渲染（SOURCE/TEST-VERIFIED / MODEL-HOST-PENDING）

- 归属：tavern-card-builder（提示词／CoT 契约）；schema 复核走 sillytavern-database-rolecards；界面归 sillytavern-embedded-ui。路由回执：consult-tavernweave-library snapshot 2026-08-18，route `tavern-card-builder`，读 A0／A2／A3／A4／A6／B1
- 提示词：怪物生成改为七块档案（omen 传闻／基础信息／外观／profile.signs／behavior 末句滞因／能力带 kind／战利品／余波）；补回生命设计链路、鲜明而可狩猎、联想素材、profile 字段；新增文风纪律（单句 ≤40 字、连续专名 ≤2、禁用机制词表、画面要求）与七条自检；旧的 closure 三条不再生成
- schema：新增可选 `dossierVersion`／`omen`／`faction`／`aftermath`、`abilities[].kind`；阵营限定九宫格，自造阵营拒收；旧卷宗照读
- 渲染：`renderHuntDossier` 输出传闻、阵营、余波、能力来源；`hasStructuredDossier` 认 v2；`reviewMonsterDossier` 对 v2 改查 omen／aftermath／faction，不再要求 closure／debt
- 验证：炼金组 170/170；`tsc` 0；全量 1406 项 1405 通过，唯一失败为既有检索性能门（隔离复测 72/72）。真实模型产出与真实酒馆 iframe 未验，driver-accepted=false
- 未做：原型 CSS 未并入 `src`；三屏版式未重排；旧档缺 omen 时用 hook 顶替的兜底未实现

## 2026-10-19 · 因果链提取放开到五条并加定向补提（SOURCE/TEST-VERIFIED / MODEL-HOST-PENDING）

- 用户要求一层楼与一篇传记都能产出 3–5 条更细的因果链。只改提取：候选上限 3→5（`model.ts` 的 `AlchemyExtractionSchema`、`extraction.ts` 的 envelope 与报错文案），提示词改成六面向清单（行动与阻碍／决定与后果／误解与反应／交换与代价／时地与时机／关系变化）并要求一个节点只放一个动作或一次回应；清掉两条与新清单重复的旧规则
- 新增定向补提：首轮只得到 1–2 条、且可用片段 ≥6 时追加一次请求，只补没写到的面向；结果按证据序列去重、重编号后追加，总数 ≤5，已有链不被覆盖；补提请求失败或取消时保留首轮结果；首轮 0 条仍按原逻辑报空，不触发补提。选择口径不变（1–3 条进入炼成），节点 2–5、逐字证据、链内严格递增等校验一律未放松
- 未改事件／怪物／结算／EJS 契约、世界书、正则、`dist/`、`release/`、版本号；未打包、未提交
- 验证：炼金组 167/167；全量 1403 项 1402 通过，唯一失败是既有检索性能门（热检索 p95 353ms>100ms，隔离 72/72 通过，与本次无关）；`tsc` 0 错误。真实模型能否稳定产出 3–5 条未验，driver-accepted=false

## 2026-10-19 · DSH 工作区迁移与影子之树样张修复（PROTOTYPE-ONLY / MEASURED / NO-BUILD）

- 用户要求把 DSH 工作区根目录迁到本仓库，并清理旧工作区残余。工作区登记改为本目录；`D:\DSH` 只删可重建的缓存与临时目录（plugin-manager-cache、cache、.dsh-tmp-nai5、acl-recovery，共 11.84 MB），会话、配置、技能、插件源与 node_modules 未动
- 上一轮三张 UI 样张（影子之树空态／常态、因果档案）从 `D:\DSH\eyon-wb\samples` 复制进 `prototype/shadow-tree/`，源文件未删。样张仍是独立 HTML，未接 `src/` 界面层，未接正则占位符与构建链路
- 修窄屏横向溢出：三处 `@media` 断点里的 `width:calc(100vw - 28px)` 把滚动条宽度算进了面板宽，有经典滚动条时面板比 body 内容盒宽 15px、右边框被裁；改为 `width:100%;max-width:100%`。02 的「唯一全实」改为「最实的一颗」
- 验证：本机 Chrome 无头（CDP），390×560／390×900／1280×800 三视口逐张量 `getBoundingClientRect`。修前 390×560 溢出 15px，修后三张三视口溢出 0、未裁切越界元素 0。探针与截图在 `tmp/shadow-tree/`（`tmp/` 已 gitignore）
- 未改 `src/`、`rules/`、`regex/`、schema、`manifest.json`、版本号（仍 0.14.41）、`dist/`、`release/`；未 build、未打包、未跑 `pnpm test`、未 commit。真实酒馆 iframe、手机真机、横竖屏未验，driver-accepted=false
- 上一轮五组只读审查的结论（炼金结算无事务边界、必需来源只在蝴蝶补齐、26 人群展三模块必挂、组合根与回滚屏障、渲染分工）记入 `docs/DSH迁移交接-20261019.md` §3，均标为待议意见，未实施、未复核，不当作修复
- 下一门：三张样张的视觉方向待用户定（上一轮三问未答）；项目自身真机门仍是 G-08 与 G-07

## 2026-10-18 · 炼金怪物：历史债／收束抉择与三屏卷宗（SOURCE-VERIFIED / MODEL-HOST-PENDING）

- 用户授权按脑暴结论一并实施。改动只落在炼金生成与展示：不碰 FP 结算路径、不碰执行器、不碰 Canon 提交、不改版本号与正式 dist／release，不运行 package:release，不提交 Git
- schema：怪物新增可选 `debt`（历史债）与 `closure`（收束抉择），战利品新增可选 `category`（物／权／债）。旧卷宗零迁移照常加载；内层用非严格 object、只设上限不设下限、不为凑条数拒收内容——宽松是刻意的，已写进注释
- 提示词：新增「本层存在形态」表，层级不再只约束强度而约束它在历史上是什么东西；加入历史债与收束抉择；战利品分物／权／债三类；historyFit 必须写出与当地既有生态的关系。沿用同次生成内自检，**不增加模型调用**
- `context.ts`：受控机制通道由「只约束能力与奖励」扩为「同时约束存在形态」，世界书里的怪物生态条目开始参与落点判断；检索 query 仍是因果链，未拓宽召回，避免把炼金做成地方志生成器
- 新增 `alchemy/dossierReview.ts` 软自检（本地、只提示、不抛错）与 `ui/alchemyDossier.ts` 三屏渲染（征兆／机理／抉择）；含 `debt`／`closure` 的卷宗走三屏，0.14.44 旧卷宗保持原版式。落点输入改为更具体的提示，未新增地点选择接口
- 验证：新增 `tests/alchemy-dossier.test.ts` 6 项全过；炼金组 164/164；副本内全量 1400/1400；`tsc` 类型检查 0 错误；四正则 4/4；dry-run 通过；六 bundle 与完整内嵌脚本通过；泄漏扫描（合成宿主／预览标记／私人绝对路径）均为 0
- 本地测试包：`release/酒馆助手脚本-伊雍历史工作台-v0.14.45.json`，15488414 bytes，SHA256 b489435a47deaab96d860e1758bf59eae6619ea654e00cbcf1364caa335f4b61。在独立副本 `tmp/alchemy-local-package-20261018-v01445` 内构建，稳定 ID／开关／按钮／data／export_with 与 0.14.44 逐项一致；主仓库仍 0.14.41、`dist/` 未重建；回执见该目录 `validation.json`。未上传、未安装、未提交 Git
- 未验证：真实模型是否真的产出更有趣的卷宗、真实酒馆里的三屏版式与手机排布、落点与生态关系是否真的更具体。**没有真实酒馆与真实模型样本，driver-accepted=false**

## 2026-10-17 · DSH迁移交接（DOC-ONLY / NO-FUNCTIONAL-CHANGE）

- 用户要求整理项目、已完成与剩余事项并迁移到DSH；新增入口文档 `docs/DSH迁移交接-20261017.md`，只作为日期快照，NEXT仍为唯一实时续接。未更改源码、规则、提示词、数据库、构建、封包、安装、真实聊天/FP、Git或分发；不恢复已暂停的整体炼金目标
- 只读核对主仓库main与维护隔离副本均为1a4ead0357925fed6cd8a709209444a6878f89ec；主工作树写入前80项状态记录，隔离副本干净。正式仍β1.9.2/0.14.41、loader0.3.2，最新本地测试0.14.44。两份离线包字节/SHA及正式六入口清单匹配；0.14.44的250项来源记录仅独立副本版本文件与主仓库不同，其余249项一致。未重新探测远端、运行全量或真实宿主/模型
- 交接记录轻量长河/点击读卷/三锚迁移、自动纪元、完整检索兜底、因果材料容错、受控EJS编辑、历史怪物、首次正文MVU结算、证据路径、版本/数据/发布红线和DSH只读开场指令。最近“十步名契的扰动”的17状态审查及五项内容风险仍是未实施意见，不把审查当修复或新包
- 已明确旧文档可能误导：RUNTIME中的旧入境/镜像流程、alchemy-v1的旧包预扣/只读文稿记录、规则索引“最高跨国”等均不能盖过当前源码；ButterflyScopeSchema已包含大陆，待议的是核心王庭回响奖励依据。未顺手重写旧权威文档。下一门为DSH只读接手复述，由用户选择事件链改进、真实首正文验收或其他单项，不自动扩展或发布；driver-accepted不变

## 2026-10-16 · 首正文结算本地测试包0.14.44（PACKAGED / MODEL-HOST-PENDING）

- 用户明确要求打包，component模式只交付一份酒馆助手脚本，不上传、不安装、不发聊天/改真实FP、不调用真实模型；不恢复暂停的整体炼金目标。正式β1.9.2/0.14.41、loader0.3.2与旧0.14.43等产物保持
- 从当前维护源码新建tmp/alchemy-local-package-20261016-v01444独立副本，仅修改副本版本/清单/生产预览元数据。项目六入口生产编译、既有4处空JIT探针清理、六bundle哈希同步、四正则、script-only/local-test dry-run与封装均通过；不运行自动更新加载器打包或Git提交/推送
- 包含生成卷宗不扣FP、首次生效正文MVU一次结算、旧付款不重扣、漏更停核查且不后台补扣，以及待确认怪物不能仅本地放弃的提示。保留怪物卷宗直入原历史流程、>16必需资料完整兜底、自动纪元、侧栏精简、因果树/EJS编辑/狩猎卷宗等维护源码功能，不含合成预览宿主或私人路径
- 重新全量1394/1394、类型检查、遣返预算专项9/9、四正则4/4、组件plan/dry-run/重建/验证、六bundle与完整内嵌脚本语法通过；250份源/规则/构建脚本/正则逐份同源，内嵌runtime/UI与生产编译逐字一致，405份维护文件及旧产物保持。原3条体积警告保留，未删字体/美术资源或改依赖
- release顶层只新增酒馆助手脚本-伊雍历史工作台-v0.14.44.json，15473995 bytes，SHA256 3b8a5905df28c3fa7680b3256fe56814e4630477706cd69b3978ebe2536180bb。验证回执tmp/alchemy-local-package-20261016-v01444/validation.json，操作范围package-plan.json，完整测试full-test.log；Library snapshot2026-08-18，A0/A2/A6/B2/D1/D4，无候选采用
- 未验证真实酒馆导入、首正文FP算术与模型表现，driver-accepted=false。先导出工作台资料，停用旧工作台及自动更新加载器后导入测试脚本并完整刷新，避免双实例；若来自v8旧脚本，新包可能升级本地库到v9，不能保证直接降级读取，不自行删库回退。包内保留字体许可与独立浏览器测试警告；沿用现有酒馆助手、MVU/变量结构和角色世界书，不替换这些宿主组件。下一门为用户真实酒馆测试

## 2026-10-16 · 炼金改为首次正文结算（SOURCE/PREVIEW-VERIFIED / MODEL-HOST-PENDING）

- 用户批准生成卷宗不扣FP，事件首次实际展开、怪物成功入境的首正文由正常MVU一次结算；工作台只读实际FP。只改炼金路径，不改契约/赎出价格，不重新打开暂停的整体炼金目标。本轮未打包、安装、发聊天、调用真实模型、修改真实FP或上传
- `pay`旧接口明确退役，生成取消严格空闲的付费前置；启用为只读余额检查与楼层绑定。已知宿主忙碌仍不启用，未知空闲能力不再挡住免费生成/只读确认；未改宿主状态适配器，放弃已生效进程的原信号写回仍保持严格空闲保护
- 新可选startIntent仅为本地请求记录，运行内许可在重载/切聊天/回滚时清除。首楼正常MVU合并费用、唯一付款回执与开始信号；漏更或部分记录停在待核查，不补扣、不自动重试。旧付款仍认当前楼层信号；paidAt不作付款凭据。首楼重生成从前楼状态重算，不沿用被替换正文的扣款/进度，无数据库升级
- 怪物卷宗不是参考入口：生成后由玩家另点“进入这段历史”，把完整目标交给既有入境流程，发送玩家楼并触发首正文；不重新生成普通候选。原多次访问、追猎、条件奖励、遣返和>16资料不截断兜底保持
- 全量1394/1394、类型检查与diff-check通过；首次默认并发全量有1项检索性能门失败（435.04ms>100ms），隔离复测1/1、并发2全量1394/1394通过，未改门限。浏览器三轮86/86、87/87、87/87，含真实UI/client/controller/IDB、原怪物入境桥接，合成MVU/模型/发送后端，不证明真实酒馆或模型算术/文学质量
- 文档docs/alchemy-body-settlement.md；源码范围/文件哈希回执tmp/body-settlement-validation.json，改前458文件哈希tmp/body-settlement-before-20261016/hashes.json。正式dist/release/规则/正则/分发版本保持；v0.14.43旧包不含本轮改动，未冒充已更新。下一门为用户是否另打本地测试包，再验证真实模型的首楼FP计算与宿主时序；driver-accepted=false

## 2026-10-16 · 当前维护源码本地测试包0.14.43（PACKAGED / MODEL-HOST-PENDING）

- 用户询问遣返检索补丁是否包含并明确要求打包；component模式只交付单脚本，不上传、不安装、不调用真实模型、不发聊天/改FP，不恢复暂停的炼金全目标。沿用现有工程打包工具与稳定脚本ID，线上β1.9.2/0.14.41、loader0.3.2及旧0.14.42保持
- 已直接核对butterflyContext独立行动查询、shadowEngine必需资料预算兜底、群体展开与全文证据路径；专项9/9重跑通过，覆盖背景/行动分离、17份来源、26人群体、跨48000字符完整原文与尾部引用，不把其他三个模块的原预算说成已放开
- tmp/alchemy-local-package-20261016-v01443独立复制当前维护源码，只修改副本版本/清单/生产预览元数据为0.14.43。包含炼金提取容错、因果树/EJS编辑/狩猎卷宗、轻量长河、自动纪元和侧栏调整；不含合成预览宿主、测试场景或私人路径，不更新主仓库版本或正式dist
- 项目webpack六入口构建→4处空JIT探针清理→六bundle哈希同步→四正则验证→脚本dry-run→script-only/local-test封装。component工具另做plan/dry-run/重建/校验与字节一致对照，249份源/规则/构建脚本/正则逐份同源，403份维护文件及旧产物保持。3条原体积警告保留，未更改资源或依赖
- 最终1384/1384、typecheck、六bundle与完整嵌入脚本语法、导入格式/固定ID/按钮/data/export_with、源码与内嵌runtime/UI逐字一致通过。release顶层只新增酒馆助手脚本-伊雍历史工作台-v0.14.43.json，15468602bytes，SHA256 471dce973f2b855aa98cfa17ab3a3de352382f19263e9235190618c59452c1a2；未新建release子目录、替换核心或正则、运行自动更新打包、Git提交或推送
- 使用component-update/card-pipeline与Library snapshot2026-08-18的A0/A2/A6/B2/D1/D4，无目录候选采用。验证回执在tmp/alchemy-local-package-20261016-v01443/validation.json；包内保留字体许可及DB升级/先导出资料/独立浏览器测试警告。仍依赖现有酒馆助手、MVU和角色世界书，不另装或更改这些宿主组件
- 未验证真实酒馆导入和模型效果，driver-accepted=false；新包可能升级本地库至v9，旧v8脚本不保证直接降级读取。用户应先导出工作台资料，停用旧工作台后完整刷新，避免多套同时启用；下一门为用户本地导入/新遣返轮次和自动纪元实际测试，不据离线全绿宣告系统验收

## 2026-10-16 · 默认自动纪元与侧栏减负（SOURCE/PREVIEW-VERIFIED / MODEL-HOST-PENDING）

- 用户授权添加默认“自动识别纪元”，按参考方向和人物史料判断，移除侧栏计数及墟境探索装饰箭头。本轮只改维护源码、测试和本地预览，不构建正式dist、不更新0.14.42包、版本、Git或线上分发；炼金全目标仍暂停
- 新草稿、跨聊天重置和新建任务默认自动；已有保存的手选/自定义纪元不强制迁移。切换纪元保留方向与日期，修正纪元change持久化先后顺序。侧栏删除计数/箭头DOM与样式，原点击、折叠、可访问状态及子菜单保留
- 自动模式先按方向/地点/人物检索当前相关证据，再增加一次简短的纪元判定模型请求，明确区分原历史童年与赎出后仍年轻的现世外观。短引用映射回真实来源，保留选中完整资料且转义模板符号；失败/缺资料/伪引用/已知未来纪元明确中止，不默认套回现世纪元
- 判定后按真实纪元重新组装一次相关资料，继续原自动时间范围、大纲及正文流程；自定义纪年仍经完整世界书精确命中检查。候选展开/重试继续复用最终冻结上下文，不重复判纪元。手选模式不增加模型请求，旧稿在新稿合格前保留，跨聊天/变楼检测仍有效，无数据库升级
- 全量1384/1384、typecheck、diff-check通过；新增纪元判定/工作流7项，补齐既有渲染VM常量。浏览器三轮各14/14，覆盖自动/手选/自定义、字段保留、折叠与1440/390/320px无横向溢出；看图确认桌面及手机所属纪元可读，数字及小箭头不再显示
- 浏览器只接合成预览设置，工作流模型为测试替身，不代表真实Gemini判断质量或真实酒馆已安装。未调用真实模型、改FP或发送聊天。范围/源码哈希回执tmp/auto-era-validation.json，截图与浏览器报告prototype/timeline-source/evidence/auto-era；下一门为用户查看及另行决定本地打包/真实模型测试，driver-accepted=false

## 2026-10-16 · 因果树、事件全文编辑与狩猎卷宗（SOURCE/PREVIEW-VERIFIED / MODEL-HOST-PENDING）

- 用户授权改UI及生成提示词，并选择char_info档案结构与狩猎特征，不另造等级/五维/HP-MP-SP体系。只改维护源码、本地预览与检查，不更新正式dist、0.14.42测试包、版本号或上传；原整体目标暂停状态未更改
- 因果材料改成可键盘勾选的分枝挂签，展开后链环串联节点与原文依据，事实/意图/推断有明确文字与样式。沿用轻量紫黑日夜主题，未新增贴图/字体/编辑器依赖，手机垂直排布
- 事件查阅改为完整EJS大输入框，附保存、复制、确认重载和折叠阅读预览。只JSON.parse故事字段，不执行编辑代码；保留外壳、节点图与信号，阻止改写已发生关口、结束/异常文稿和生成中保存。失败/普通刷新/读卷开合保留输入，跨聊天清空，离开页面未保存草稿不持久化
- 保存核对命名空间、楼层、分页、原稿版本；IDB同一事务再比较原稿并合并文稿字段，保留最新付款缓存与未知字段。实际正文投影随保存更新，不扣FP、不调模型、不写进度。新怪物profile可选兼容旧卷宗，新增字段供完整狩猎档案展示及既有挑战prompt使用，无数据库迁移
- 怪物按时地/目标/生态/追索征兆/背景/弱点/能力反制/器物/胜败/条件战利品分区，六层使用灰银绿蓝紫金绯红且保留文字等级，深浅主题适配。提示词重写为“关系→新困境→有效转向→介入→收束”和“关系→生态→征兆→技能→反制→条件战利品”，示例不照抄，同次生成内部自检，不新增重试
- 已完成全量1377/1377、炼金专项148/148与typecheck；维护UI合成后端三轮60/60，实际UI/client→controller→IDB/付款/投影联合三轮85/85。合成数据与真实源码证据分开，不冒充真实酒馆或模型文学质量。源码/产物范围核对见tmp/alchemy-hunting-validation.json，446文件改前哈希和重叠文件备份见tmp/alchemy-ui-before-20261016
- Oil存量界面独立只读视觉审阅一轮，不打分；根据截图修正手机首屏旧成功提示占位、状态/出处层级和留白。主Agent查看日夜、窄屏、全卷截图；未做独立动效审阅，不虚构Oil lint。设计说明与参考边界在docs/alchemy-hunting-ui.md
- 角色管理库附件只是固定v0.3.4加载器，已只读查看固定runtime编译代码，不执行参考脚本；char_info来自世界书“角色生成”条目，附件内容均当数据。Library snapshot2026-08-18，A0与既有控制中心/响应式约束；没有采用额外目录候选
- 预览服务仅127.0.0.1:54493，当前进程55909；?view=alchemy&showcase=hunt采用单独合成预览分区，可看现成选材与卷宗，不接触真实存档。下一门：用户审美确认与是否另打本地测试包，随后另定真实模型/酒馆/FP测试许可，driver-accepted=false

## 2026-10-16 · 炼金提取容错修复（SOURCE-VERIFIED / PACKAGE-HOST-PENDING）

- 用户授权按只读排查结论修改，并明确未知正则标签不能导致提取失败；不重启已暂停的全目标，不打包、不上传、不安装、不调用真实模型、不改真实FP
- Gate：因果提取边界采用 Local Fix / Staged Refactor，三段实施：原文定位与未知标签透传、逐链验证和统一空结果、控制中心反馈与回归。每段维护源码目标200行上下（需超预算则先复核），测试另计；无依赖升级/数据库升级/破坏性删除，已有收藏和成品结构不改
- 行为合同：完整冻结原文仍为唯一证据；未知标签保留内文且不执行；明确协议/旁白/重复摘要隔离；新请求引用片段编号由脚本回填原文，旧quote响应仍须逐字核验；只接纳合格完整链、不补节点、不静默裁链；全部不合格或空结果保留旧链和选择；不增加隐式模型重试
- 预检61/61；修改前副本在tmp/alchemy-extraction-before-748d6516f8df4c4b9f5bdf7eecb6a3c8。只动src/alchemy提取相关、现有UI反馈、对应测试及本续接/功能文档；正式dist、release、清单、价格/付款、世界书检索、墟境/传记/宗族不动
- 技能：code-quality-workflow + consult/A0（snapshot2026-08-18），embedded-ui只处理既有状态反馈、不改视觉方案。新反馈仅作为API瞬时返回，不新增持久字段或迁移；真实模型与酒馆验收仍待用户测试
- 已完成：未知/嵌套/未闭合标签的内文透传，标签的说话者/地点属性保留为不可执行语境；分句编号及可跨行内标签的连续起止引用，由原文回填quote；已知协议/旁白/摘要隔离。模型选材仍须判断关系，机器不把结构正确冒充语义正确
- 已完成：逐链核验，坏链不拖掉好链、不裁数组/补节点/模糊改引文；全失败与正常空结果保留旧链及勾选，成功替换后重新确认所选链；缺少正文时不调用模型，旧error对象可读，失败转换为中文具体说明，未加隐藏修正调用
- 最终1363/1363、typecheck、git diff --check通过；新增24项（提取17、controller6、UI1），局部85/85。既有三轮真实维护UI/client/controller/IndexedDB联调扩至每轮81/81，覆盖编号回填、空结果/坏引文保留选择、单节点候选部分失败、320px换行和无隐式重试；共78份源码SHA与测试bundle/报告逐份一致，全部模型/宿主/MVU为合成，未操作用户存档或真实模型
- 浏览器首轮新断言失败因测试误读了正文区而不是独立data-notices，修正观察位置后通过；看图后把单节点候选的冗余quote格式错误合并为“不足两个节点”，没有放宽校验。原文切分也补上逗号/分号，避免一句因果句被误当单个材料
- 维护源码与0.14.42隔离构建快照对比：241份保持，只有本次6份维护文件变化，另有原本允许的core版本元数据差异；正式runtime/UI及既有0.14.42包SHA均保持。tmp/alchemy-extraction-validation.json及验证脚本存证，原全目录436份内存基线在中断后不可取回，未把它冒充持久化证据
- 全Git工作区通用5文件/200行预算门不通过：既有大量美化、开发、旧发行删除及二进制资产仍是脏改；完整视图未排除它们，也不以局部对照冒称全目录通过。按已批准三段核对本轮范围，不清理/重置用户改动；完整门结果保存在tmp/alchemy-extraction-full-scope.txt
- 仅源码和隔离测试已更新，不覆盖旧0.14.42、不新打包、不更新线上或安装；下一门是用户要求新本地测试包并实测真实模型的选材质量。当前54493普通预览仍用合成后端，不代表真实模型已加载修复，原大目标未据此宣告完成

## 2026-10-16 · 因果炼金本地测试包0.14.42（PACKAGED / REAL-HOST-PENDING）

- 用户明确答复“允许，只打本地测试包”；仅授权本地单脚本，不授权上传/安装/聊天发送/模型调用/真实FP操作。原先等待打包确认的门已解除，不再重复询问
- 本地候选在tmp/alchemy-local-package-20261016-v01442独立复制当前维护源码；只在副本改package/manifest/core version/正式预览为0.14.42，展示“因果炼金本地测试”。主仓库版本、清单、全部正式dist、loader0.3.2和旧离线包保持；不运行package:release、不动自动更新
- component交付，仅release顶层新增酒馆助手脚本-伊雍历史工作台-v0.14.42.json，15431231 bytes，SHA256 bf0feed880a136a379da08ed43b2c1fc9b4ebb6a954d3546adc1cf02eddd2157。稳定ID/开关/按钮/data/export_with与0.14.41一致；不新建release子目录，不打全卡/世界书/PNG，不提交或推送
- 复用现有webpack六入口→enforce-jitless-build（4处空探针）→sync-manifest-hashes→build-tavern-test-loader --script-only --local-test；项目脚本新增显式本地测试标记，仅修改导入名/说明，默认导出名称与运行代码不改，dry-run新增2项测试。首轮隔离构建缺既有悬浮球图片被拦下，补齐原资源后重建成功；保留3条既有体积提示
- 最终1339/1339、typecheck、四正则、六bundle与完整脚本语法/哈希、组件格式、组件只读计划/dry-run与生成字节SHA一致。246份源/规则/构建脚本/正则逐份核对，只有core版本是明确允许的源码差异；包内runtime和UI逐字同源，无AlchemyRuntimeHarness/EyonAlchemyPreview/合成场景或私人绝对路径，26项既有产物逐字保持。完整回执在tmp/alchemy-local-package-20261016-v01442/validation.json
- Library snapshot2026-08-18，component/pipeline与A0/A2/D1/D4、适配/配置/验收合同已读；宿主仍需原有TavernHelper/MVU/角色世界书，本包内置运行时/规则/UI/字体与许可，不另装构建依赖、不替换核心/正则。自动化不记driver-accepted
- 关键风险已在用户进度和脚本info明示：新库v9保留原八仓不等于旧版能降级读取；建议先导出工作台资料并在独立浏览器配置测试，不能只承诺“停用新包即可无损回退”。真实FP仍由当前聊天MVU控制，用户主动生成并确认报价才付款
- 只读真实宿主探查：Chrome驱动无DevToolsActivePort；可连接浏览器只有54493合成预览。按项目.vscode/launch.json访问127.0.0.1:8000明确ERR_CONNECTION_REFUSED，未启动酒馆、未更改网络安全设置；不能据此断言用户其他地址/设备未运行酒馆。未取得真实宿主、真实模型/事件信号与战斗质量、手机和用户审美验收
- 下一门是用户导入测试包后反馈，或另行提供实际酒馆地址与允许的测试操作；本地打包完成不等于“因果炼金系统”全目标已验收，目标保持进行中

## 2026-10-16 · 因果炼金小蛇入口与端到端本地联调（SOURCE/PREVIEW-VERIFIED / HOST-PENDING）

- 延续现有实施授权，只动维护源码、测试、隔离预览和续接；不安装、不调用付费模型、不动真实存档、不生产构建/封包、不提交上传。线上β1.9.2／0.14.41与loader0.3.2保持，本轮不将完成目标缩成“模拟器绿灯”
- 小蛇参考本地构画源码原生楼头挂载，完整保存宿主原始正文和分页指纹，不存HTML快照；重复点击不删除，玩家/正文楼均可收藏，嵌在正文内的伪楼不挂按钮，原工具栏点击不串触发。观察重渲染、切聊天、异步旧结果和卸载均有自有边界，普通反馈不覆盖炼金模型任务状态。参考SHA见docs/alchemy-v1.md
- UI默认收起来源列表/原文出处/链内依据，保留主选择与主按钮，炼金页去掉重复大头图；显式“查看事件链文本”展示完整关口，另可展开逐字EJS而不执行。失败后保留展开/选择，避免收藏列表自动收起；操作字体固定、正文仍14px可选，沿用轻量日夜方向
- 修复两项已复现业务缺口：多次入史后回滚到第一次访问仍识别该挑战，访问身份只用于归属不代替当前MVU进度；长生成期间变楼/分页/原文不在新目标自动扣款，保留未付卷宗供明确恢复，排队写前再核授权。没有换余额、自动奖励或重写旧进度
- 最终串行全量1337/1337、typecheck、diff-check通过，炼金专属110项在内；先前并行时一项性能门曾失败，隔离及串行重跑通过，未改门限。UI合成接口三轮50/50；实际controller/IDB/旧入史桥接/小蛇及实际UI/client联合三轮76/76，联合10项完整覆盖收藏→提取→扣款→查全文/EJS→显式启用→逐关推进→完结清空追加→重挂仍可阅卷，报告evidence/alchemy-runtime/check-report.json
- 两类浏览器都只用独立临时存储与合成模型/宿主/MVU；联合UI使用实际维护组件和控制器，但原生消息DOM仍合成，EJS查看不等于实际插件执行。未完成真实酒馆、真实正文请求、模型文学/战斗质量、手机真机与用户审美验收。预览54493进程16336已重新核实存活，未另开重复服务
- 技能按consult/A0、embedded-ui沙盒规范、数据库与接口边界执行，未启动新视觉方案。下一门：用户确认不上传的本地测试包，之后另定测试聊天、允许的发送/模型/FP操作；未经确认不安装或调用。目标继续进行，driver-accepted=false

## 2026-10-15 · β1.9.2自动更新分发维护（GIT-PUBLISHED / LIVE-DOWNLOAD-VERIFIED / HOST-PENDING）

- 用户确认旧包退出当前分发、延长下载时限；沿用隔离旧版副本，不带因果炼金或本地新版页面。主因实测为CDN 403明确提示Package size exceeded the configured limit of 50 MB，原Git树93423185 bytes；并核实旧loader统一15秒会导致整组退回0.14.40
- 19份旧离线包逐字复制并SHA回读到同级隔离副本tmp/beta192-loader-maintenance-before/offline后从Git当前版本移出，最新0.14.41包不变；历史提交仍可恢复。当前发布树48612269 bytes，Git历史未清理；下一次发版仍需保持只分发最新离线包并检查50MB门槛
- loader升0.3.2，固定ID/清单URL/缓存协议保持；清单每来源30秒，代码每份每来源120秒。CDN HTTP/格式/哈希失败均尝试同仓库GitHub raw，仍fetch字节、校验SHA、Blob导入；两源失败退整组旧缓存，仅全组通过后提交新基线
- 1223/1223、typecheck、四正则、组件格式及维护产物校验通过；新增真实加载器函数执行测试覆盖403、坏清单、哈希错、abort和缓存不污染。所有src/dist与0cc5a59相同，最新离线包SHA仍4cef77117e501d2dea399470a8b9859ce7f74d840b3910b0d4b894be4535b2a0；维护不会部署本地炼金源码
- 提交1a4ead0357925fed6cd8a709209444a6878f89ec已推送main并安全快进本地；75项既有开发/脏改再次逐字核对保留。loader JS SHA=57deb9396c5a8be506ccc9d3d00c44e57cf068299ef7ab98bde3159222e59d8d，β1导入包SHA=4b43aa6cc7a28cdd580722ff2526f82de1c198b24d109889b7bac079c8fb95fc
- 六条本仓库分发缓存刷新finished；逐文件核验17/22通过，CDN仍混有旧50MB错误、旧loader和199字节坏界面响应，不能宣称纯CDN全绿。实际新版加载器网络/哈希函数对公开URL执行52.221秒成功，403/坏哈希时切raw，取得runtime1367007与UI13853171完整字节，版本0.14.41、两个SHA均一致；跨域响应CORS=*。未import运行时或访问真实酒馆变量，不冒充真实宿主验收
- 本次需用户重新导入release/酒馆助手脚本-伊雍历史工作台-β1.json替换原加载器一次并完整刷新；工作台仍β1.9.2／0.14.41，旧0.3.1自身不会自动变成长时限。证据在隔离副本tmp/loader-maintenance-validation.json、loader-maintenance-live-probe.json、beta192-hotfix-distribution.json；无需再执行全部业务构建，混合开发工作区仍禁止直接发布

## 2026-10-15 · β1.9.2遣返独立修复（GIT-PUBLISHED / CDN-PARTIAL / HOST-PENDING）

- 用户要求先修复遣返检索超预算，合入旧版源码、打包上传Git，公开名仍β1.9.2，明确不带开发中的因果炼金
- 以已发布76c0695创建同级隔离副本eyon-history-workbench-beta192-hotfix，从0.14.40只修蝴蝶检索；实际行动与完整背景分开识别、群体展开服从行动；真正必需来源超16按实际数量补齐且不裁原文，全体26人也不按旧24人边界丢弃，其他模块策略保持
- 正式提交0cc5a59469f0101df24126effe3c08dde50092ae已推送GitHub main并核对远端ref；本地main已安全快进，75项既有开发/脏改含删除逐字核对未变。因果炼金与新版时间线仍在本地未提交；以后直接在当前混合工作区生产构建会带入它们，维护发布必须继续隔离基线
- 公开β1.9.2，内部0.14.41；唯一新包release/酒馆助手脚本-伊雍历史工作台-v0.14.41.json，15310950 bytes，SHA256 4cef77117e501d2dea399470a8b9859ce7f74d840b3910b0d4b894be4535b2a0
- 最终1217/1217、类型、四正则、组件语法/格式、六bundle哈希、七校验和通过。201源码逐文件核对仅4个允许文件变化；原工作台除版本外逐字一致，宗族/墟境/传记/时间线bundle逐字一致，32旧发行文件不变，无炼金标记或依赖；真实酒馆未测，driver-accepted=false
- 隔离副本tmp/verify-beta192-hotfix.mjs及beta192-hotfix-validation.json记录产物证据，preserve-development.mjs和development-before.json记录开发现场；分发最终20/22通过：GitHub raw全部11项及CDN清单/主运行时/其他模块一致，只有CDN工作台文件与其实际eyon_v参数地址持续404回源失败/超时。两轮本仓库三路径purge均finished，延长大文件至120秒后仍404，不擅自改分发架构、删旧包或宣称自动更新可用；目前用内置离线包测试最直接，真实酒馆未验

## 2026-10-15 · 因果炼金首版（IMPLEMENTATION-AUTHORIZED / IN-PROGRESS）

- 用户明确设立“实现因果炼金系统”目标；接受历史地点挑战、FP购买机会而非保证回本，并授权拟可调整试行价格
- 首版闭环：楼层/传记收藏 → 逐字证据支持的因果链 → 叙事症结或第一至第六层级历史怪物 → 验证后单次支付 → 明确激活/共用墟境入境 → 信号追踪 → 结束撤掉追加文稿、保留卷宗
- 复用当前MVU命运点数作为唯一余额、事件.信号作为分支进度、现有入境/遣返内核；炼成内容不自动提交Canon，不伪造玩家胜利，不发放第二套战斗奖励
- 事件采用命定之诗推荐的信号型EJS文档，可信编译器与纯解释器共享结构，只注入当前关口；不执行模型JavaScript、不写世界书，不声称支持任意旧EJS
- 保留历史长河既有脏改、轻量紫黑/日间界面；新增一级因果炼金，手机六入口，不回到重贴图方案
- A0目标/红线/验收：只改维护源码、测试和续接；不安装、不调用付费模型、不改真实存档、不打包上传、不Git提交；验收分别记录静态/自动化/同源码浏览器/真实酒馆/用户审美证据
- 单一实施范围，runtimePersistentBlueprintBudget=0；数据/付款/受控EJS编译/正文追加/原墟境入口/UI均已本地实现，当前为联调与验收阶段；不扩展事相博物馆、宠物或直接装备炼成
- 价格提案：事件300FP；怪物六档200/500/1200/2500/5000/10000FP；均在确认前展示、可调整，不视为已在真实存档扣款
- 2026-10-16补牢：通知到达时宿主仍生成则500ms有界检查至60秒，空闲后更新/撤出提示；生成准备、切聊天、取消会废弃旧检查；按实际宿主常量订阅原生结束/停止事件，缺失保持未核验且有生成前兜底，不借用iframe独立生成事件，每个监听器单独注销
- 怪物在保存/扣款前复用原入境契约检查落点，恢复未付款也检查；实际入史再次校验现实锚点/年代，不让失败写入started或新访问；完整4～8层地点进入提示词，选中链标题作为创作出处而非旧史实进入入境契约
- 当前完整1327/1327，类型检查通过。真实controller+IDB+TavernWorkbenchHost+RuinEntryWorkflow+楼层锁/契约/元数据/遣返冻结读取隔离浏览器三轮，每轮47/47；覆盖购买/激活分离、不重扣FP、真实入境提交、原遣返时地可读、离开后暂停、重返新轮次/旧遭遇、空闲清理与分页回滚。AI/MVU更新、发送后端、返程结果为合成，不是真实酒馆或文学质量验收；报告prototype/timeline-source/evidence/alchemy-runtime/check-report.json，构建仅prototype目录
- 炼金专属100/100；同源码UI最终三轮44/44（320/390/768/1440、日夜、200%、焦点、失败/恢复/聊天切换），截图主Agent复看，未独立审美/真实手机验收。合成怪物示例时地已对齐4～8层实际入境合同、低层能力不冒用概念权能；仅UI示例不是模型质量证据。报告prototype/timeline-source/evidence/alchemy/check-report.json
- 最终读卷截图复看发现“纪元 · 完整纪元日期”重复，已只改显示去重，保留原始时地；最后一次修改后炼金100/100、typecheck及UI三轮44/44再次通过，不把旧截图当最终候选
- 预览仅本机54493，已请求在Codex面板打开，回执queued；先前沙盒54492服务已停止。Chrome只读连接检查找不到DevToolsActivePort，未连接真实酒馆，不据此断言酒馆未运行。下一门需用户确认不上传的本地测试包，真实聊天/模型调用另行确认；不以合成回归关闭目标
- 正式dist/index.js、dist/workbench.js SHA仍为2d55f0e5fd669fd0fe462fb4507f4128b787dd71ee7a031fcc4b4fea3e99bb5c / b7001bf7cadd541f95b7866041105ee184a4323abef4aad58f14f2d562f0931f，没有打包/安装/提交/上传炼金。下一门：同源码UI复核、用户看本地候选，然后单独授权测试包及真实宿主验证；driver-accepted=false，目标仍进行中

## 2026-10-14 · FP核查续接与因果收藏脑暴（READ-ONLY / DESIGN-PROPOSED）

- 用户要求记住上一轮FP意见，并启动Soul三席联席脑暴“因果树、事相博物馆”；本轮仅记续接，不实施脚本、UI、核心世界书、FP扣增、安装、构建、打包、上传或模型调用。Soul为当前任务级Portable、同一Agent三种镜头，非独立三模型
- 已核对维护核心TXT与角色卡世界书UID0内容一致；核心定义FP为历史改写产生的命运沉积。契约共涉包含已缔约对象共入墟境与历史NPC成功缔约后明确带回；本次才缔约赎出不倒算共入，遣返不重复扣契约费
- 现有王庭回响按最终波及范围给FP，而工作台范围为观察尺度且可自由选择；地区命名与大陆档也不一致。建议奖励脱离写作尺度、离奇程度及文风，但固定数额/分档/成立条件/叠加与去重仍未获用户确认，不视为已采用或已修复
- 建议未来前端只读现行MVU命运点数，缺值不展示为0；区分确定额度、满足条件后可得、待核定、已入账，奖励预览不能冒充入账。现有运行快照未暴露FP与契约状态，不应另建独立余额。第七层级费用未定义，不能假定免费；两条已启用MVU变量更新规则与核心旧镜像说明待后续同步修正
- 新功能已确认的仅是讨论愿望：因果树可收藏楼层并提取事实；事相博物馆考虑收藏历史链路、作为传记相关子系统，并接洽伊雍/FP。职责分工、奖励/消耗、新仪式、数据范围与第一版内容均为提案，未获实施授权
- 源码已有CanonFact的来源/时间/地点/置信信息与因果支撑引用、分支版本、回滚状态；蝴蝶causalStages已拆为事实并记录承接。任意楼层抽取与用户收藏层尚不能据此宣称已实现；现有支撑关系不是自动证明真实因果的通用引擎，收藏/模型推断不得直接改写正式Canon
- 主路由orchestrate-project-blueprint，Library snapshot=2026-08-18，已读ST-A0；角色卡边界参考tavern-card-builder与memory-architecture。方向id=causal-collection-loop，level=core，roundLimit=3，roundsUsed=1，status=proposed；本轮只收束两个功能的共同玩法与FP角色，未建立新权威文档。下一门为用户选择玩法方向，而非施工

## 2026-10-14 · 历史长河同源码网页版（SOURCE/PREVIEW-VERIFIED / DRIVER-PENDING）

- 用户要求从已认可轻量网页推进为可实装的同源码网页版；修改维护源timelineWorkbench.ts/CSS、timelineView.ts与外壳最小接入，新增prototype/timeline-source；只网页候选，不生产构建、打包、上传、安装、Git或模型调用
- 网页直接加载src/ui/workbenchPage.ts完整原外壳，历史长河用原客户端/档案投影/刷新保护；预览webpack仅编译本目录build，并按实际依赖记录source-receipt.json逐文件SHA；不是另外一套模拟展示模板，不临时CSS覆盖
- 时空牌单按钮双层切换，同轮刷新保留查看面；档案目录点击读卷，三节点时地取每份request.anchors、不以当前值补旧档，改写现世只隐藏头部不删资料；保留原待重试、提交失败、删除确认与完整正文
- 阅读设置通过原updateSettings保存与回读，并同步原外壳与其他已挂载页面；UI字体固定、正文14px默认。稳定原生dialog跨刷新保留位置，快速close事件不误关新档，移除条目回焦点，切页面/聊天/关闭/卸载时清理顶层读卷
- 仅历史长河头图压紧、隐藏该页英文眉标/长说明/重复摘要；其他模块源码和布局未变，原昼夜头图、字标/徽印保留，不新增人物/柜体/地板；oil-ui独立存量润色评审一轮无评分，三处手机箭头/留白/重复计数已修正并复看
- 最终浏览器连续三轮各60项共180项通过，相关30项回归、typecheck、受影响diff-check通过；覆盖真实设置页面/接口、失败与取消/成功、源动效采样、七档宽度、完整8000字、安全文本、自动刷新、焦点及跨聊天清理；证据prototype/timeline-source/evidence/report.json，真实酒馆/手机未测，driverAccepted=false
- adapter只在source-preview合成演示批次运行；网页删除/重试只改内存演示档、重载恢复，外观只专属localStorage，所有生成/遣返/世界书等未接能力抛错而非虚假成功；未读取用户聊天或附件。详细能力边界在同目录DESIGN.md
- manifest、dist/index.js/workbench.js/timeline.js、release/v0.14.40五项SHA未变，发布仍为既有β1.9.2旧UI；本地源码已含候选，下次包必须重建。预览http://127.0.0.1:54491/?state=active&revision=timeline-source-v1，旧54490视觉版保留供比对，下一门是用户看同源码候选后另行授权正式封装与宿主验收

## 2026-10-14 · 历史长河轻量预览（PREVIEW-VERIFIED / DRIVER-PENDING）

- 用户决定停止大型贴图王庭方向，参考正式v0.14.40优化；仅新增prototype/timeline-lite网页，不实装、打包、上传或改动其他模块，原shadow-court预览保留
- 沿用原控件、紫黑/灰紫昼夜配色及固定操作字体；只复用字标/徽记，不加载人物、柜体、房间或地板，正文默认14px霞鹜臻楷，字体在打开读卷后按需加载
- 保留点击查阅及单按钮现实/墟境双层阅览牌；档案头部改成现世出发→墟境进入→墟境离开三节点，桌面横向、手机纵向，独立保存的日期/时分/地点完整呈现；第四个现世落点只隐藏头部、不删除数据，缺字段不借当前运行值补齐
- 此网页为原界面风格的交互方案，不是正式源码直接挂载；复用既有纯投影和演示资料，没有读取聊天/真实存档，删除与重试仅说明、不会执行；未来实装另需正式数据绑定与宿主验收
- oil-ui减法精修和独立截图审阅改善夜间浅底浅字过渡、手机日期与归档状态碎行；最终主Agent复看夜间、桌面、320/390宽度与读卷截图
- 连续三轮各65项、共195项本机浏览器检查通过；证据prototype/timeline-lite/evidence/report.json，覆盖七档宽度、动效采样、键盘、刷新、长地点/全文、缺字段、安全文本及资源失败；未测试真实手机或酒馆，driver-accepted=false
- manifest、dist/index.js、dist/workbench.js、dist/timeline.js、release/v0.14.40五项SHA均未变；预览http://127.0.0.1:54490/?state=active&revision=timeline-lite-v1，说明在prototype/timeline-lite/DESIGN.md，下一门是用户查看轻量版

## 2026-10-14 · 独立王庭总览 v5（PREVIEW-VERIFIED / DRIVER-PENDING）

- 用户授权改总览网页；后续明确要求手机删掉伊雍并重配控件大小。只改prototype/shadow-court，不实装、不打包、不上传，不改变其他模块、MVU/聊天/API/世界书
- 复用既有资产，柜体边框与每排书脊承托层独立排版，标题嵌入上梁；桌面缩小桌前伊雍并接地，桌旁提示不遮挡书写，日间姓名增强可读性
- 单按钮切换现实/墟境双层阅览牌；只是本地查看，非进入或遣返；同轮刷新保留查看面，换轮/退出重置，隐藏背页内容与焦点，280ms平移不让柜体跳动
- 手机800px及以下不展示人物/书写区；文字14–16px、主操作48px、书脊54px，窄框保留可读空间；原文默认14px可选，不增加工作台字体选项
- JS语法与三轮各92项、共276项本机浏览器断言通过，覆盖320/375/390/414/768/1024/1440、昼夜、时空切换、实际动画采样、快速连按、长地点、键盘焦点、完整原文、失败/空档及缺图回退；未测试真实手机/酒馆，driver-accepted=false
- oil-ui独立审阅与针对性复看发现并改善人物版窄屏地面、姓名、承托条问题；最终无人物手机版由主Agent复看，不用旧评审替代新验收。证据prototype/shadow-court/evidence/checks-v5/report.json、源码SHA及截图，修改前源码在evidence/before-v5
- manifest、dist/index.js、dist/workbench.js和release/v0.14.40四项SHA与修改前相同，β1.9.2发布内容不变；预览http://127.0.0.1:54489/?revision=overview-v5-mobile-cabinet，服务只监听本机，下一门是用户查看此版

## 2026-10-13 · β1.9.2正式上传（GIT-PUBLISHED / CDN-VERIFIED / HOST-PENDING）

- 本轮用户直接授权上传既有v0.14.40，公开展示β1.9.2；业务内容只改显示标签，完整包比较证明其他可执行内容逐字保持，固定β1加载器代码/ID/URL/0.3.1协议不变
- 1208/1208串行测试、类型、四regex、六入口构建/jitless/哈希、包内runtime/UI同源、32+31+5完整释义、字体/贴图SHA、两脚本语法、七校验和通过，3项体积警告保留，无模型调用或真实宿主安装
- 72文件明确白名单已提交，生产commit 2b74d32f91564238cbb18f4fcf81658c20d190f8；新shadow-court网页与人物、私人资料、旧测试包、旧包删除及本NEXT未上传
- Git远端ref一致，raw/CDN/实际loader参数29/29 HTTP200且字节SHA一致；首次旧缓存及50MB限制错误经五个本仓库路径刷新后恢复，HEAD约78.1MB，未来关注容量，不擅自删除远端18份旧离线包（约29.5MB）
- 离线包15310593 bytes，SHA256 406e8eaf66e6a1d9f82c18a5653306d8d8286aeda44f45e036cef19ee7b1ff53；发布前40包及15项发布文件完整备份在tmp/beta1.9.2-before-20261013，证据为tmp/beta1.9.2-{validation,security,publish-files,distribution}.json与测试/构建日志
- 207文件静态扫描高危0，共同56形态逐文件规则计数不变，另27为包镜像；媒体URI作为非代码排除并单独哈希核对，源凭据模块被工具跳过但未改，不能把形态扫描当作动态安全验收
- 自动加载器用户完整刷新核对β1.9.2/0.14.40；离线包手动替换，核心与正则无需再换；新王庭总览仍只在独立网页，后续按模块设计，不扩展本次发布

## 2026-10-13 · 墟境创作与双模块选项0.14.40（ARTIFACT-VERIFIED / HOST-MODEL-PENDING）

- 用户明确批准墟境历史正文、讲述气质、蝴蝶效应选项一并实装并打包；component模式，只在release根目录交付单个新脚本，不上传、安装、提交、调用模型或删除旧包，driver-accepted=false
- consult/A0与组件、提示词、嵌入UI指引约束本次修改：原有篇幅、输出字段、四阶段、检索、遣返/MVU及旧归档不变，UI沿用短说明，不重做布局
- RUIN_WRITING_GUIDANCE改为结构化作者位置、故事组织、场面语言、讲述气质和事实交付；RUIN_REVISION在资料与风格之后装配一次，提纲、扩写、传输恢复共同使用，不增调用、裁剪或文学质量硬校验
- 墟境选项扩至11种讲述、8种节奏、13种情绪；旧值保留，新显示名四字化，循序推进显示为循序渐进，select显式value避免旧设置失配；32项均有简短UI说明与独立模型写法，只发送所选释义
- 31个蝴蝶在用离散选项与5档离奇程度分别补足含义、因果承接、现世呈现及短例；从实际行动和最近后果灵活生长，原题材可退出，示例不变成剧情库，不强制每步跨域、扩大或求新反转；旧九键存档及六项在用投影保留
- 全量串行1208/1208通过，类型检查通过，四项regex MATCH，diff-check通过；两个旧措辞断言与新释义同步，不放宽业务校验；新测试覆盖32项保存回读、四字标签与value、四组新题材的提纲/扩写/恢复、单次审阅和完整原文
- pnpm入口因realpath权限不可用，改为调用项目现有typescript/webpack本地入口，无安装；webpack成功，保留3条既有体积警告，jitless清理4处探针，六bundle哈希同步，script-only dry-run及构建完成
- 包后AST逐片核对32+31+5项完整释义、墟境主指导及审阅；JS语法、组件正负控、稳定ID与导入字段、完整runtime/UI/OFL、旧校验和、39旧包和线上加载器哈希通过；传记与时间线bundle未变，宗族bundle因共用选项schema扩展更新，宗族业务源码未修改
- 产物：release/酒馆助手脚本-伊雍历史工作台-v0.14.40.json，15310593 bytes，SHA256 ebe4f5f7ecf1803f2f87b5e8e6d905764d967c8ae01eb030b6325fc576d5a89b
- 证据：tmp/creative-v0.14.40-all.log、creative-v0.14.40-build.log、creative-v0.14.40-verify.mjs、creative-v0.14.40-validation.json，修改前源与dist保存在tmp/creative-v0.14.40-before
- 下一门：用户导入后新建墟境生成/遣返轮次，观察选项区别与灵活性；旧已归档文本及同楼重roll继续复用旧结果，离线测试不证明真实模型文学质量，不宣称已完成酒馆导入验收

## 2026-10-13 · 成稿审阅0.14.39本地单脚本（ARTIFACT-VERIFIED / HOST-MODEL-PENDING）

- 用户明确授权打包测试，component/checkpoint模式，仅release根目录一个新脚本，不建release子目录、不上传、安装、提交或调用真实模型；consult与component-update/card-pipeline已读，A0目标/红线/验收已确认，snapshot2026-08-18，A2/A6/B2/D1/D4及组件/工具适配/验收契约已读，无设计候选采用，driver-accepted=false
- 0.14.38升0.14.39，公开名仍β1.9.1；上一节源码完整编入，六份完整提示逐字AST解码核对通过，新增审阅在同次请求末尾，不增模型轮次，软目标300至600字；完整runtime/UI与OFL保留，稳定ID及其他导入字段与38一致
- 适配器：本地webpack写已确认的dist六JS（构建前备份tmp/butterfly-v0.14.39-20261013/dist-before），enforce-jitless移除4处空探针，sync-manifest-hashes更新六哈希，build-tavern-test-loader --script-only先dry-run再写入；不执行会更新线上入口的package:release
- 本次包相关45/45、整段脚本语法、组件验证、六bundle哈希与旧包/线上入口/旧校验和通过；上一节全量1205/1205及typecheck为本次提示源码证据，构建保留三条既有体积警告；墟境、宗族、传记、时间线四bundle与构建前同字节，index提示及workbench版本变化
- 唯一新包release/酒馆助手脚本-伊雍历史工作台-v0.14.39.json，15279999 bytes，SHA256=f75c0f7e0e24164b9af03774518e5ebd45ab21e41ea80fb7c55a374be613e64d；38包保留，验证脚本、构建及包测试日志、validation-report.json在tmp/butterfly-v0.14.39-20261013
- 下一门：停用旧脚本，导入39后用新遣返轮次测试；旧归档及同楼重roll仍复用旧文，不自动改写。真实酒馆导入、首次生成与文学质量待用户验收，离线通过不代表模型必然按指导自我修正

## 2026-10-13 · 关键关口、生活证据与成稿审阅（SOURCE-VERIFIED / NOT-PACKAGED）

- 用户批准将历史正文的具体关口、现世结果怎样被生活及审阅修正拼入原提示，建议篇幅增加100字；使用consult/A0与card-builder提示词指引，边界为提示、规则15和回归测试，不改检索、遣返/MVU、API调用、schema、UI、冻结请求或旧归档，不打包、上传、安装或调用真实模型，driver-accepted=false
- 两项核心交付放在靠前强制协议，详细方法明确关口的条件、实际事件、回应及启后，其他转折紧凑承接；300至500改为300至600软目标，单段及原有无分歧例外不变，不加硬上限、裁剪或文学拒收
- 旧交付前核对替换为独立BUTTERFLY_REVISION，在完整资料和已选参考之后仅装配一次；同次生成审阅事实起点、有效转折、自主生长、现世感知、本轮参考及全文一致，局部修正后只交付既有JSON，不输出草稿/审阅过程，不增加模型轮次、重试或字段；返程正文模型不承担该流程
- 文字及图像正常使用，安静或静态差异仍可成立，保留17组正向素材和5个示范，不添加媒介禁令或配额；精简的是旧核对副本，不删除写作指导，新指导无中文句号，来源原文不动
- 专项121/121、全量串行1205/1205（56.97秒）、typecheck及diff-check通过；新增3项覆盖前后装配、单次审阅、软长度、旧冻结兼容、无分歧例外及返程提示隔离，全量日志tmp/butterfly-editorial-review-20261013.log
- 当前仅源码更新，dist、版本号、release包均未更新；现有v0.14.38包SHA256仍为253a4297e0db9ba53dfd948dbcf213d4dd518bdb60a36a48469dc605d911ff7e，不含本节改动。下一门为用户授权打包，再以新遣返轮次验收真实模型效果；离线通过不证明文学质量或模型必然自我修正

## 2026-10-13 · 现世感知素材与单段历史0.14.38（SOURCE/ARTIFACT-VERIFIED / HOST-MODEL-PENDING）

- 用户批准将最新正向素材库并入并打本地测试包；component模式，仅脚本，不上传、安装或调用真实模型，driver-accepted=false
- consult组件路由（snapshot 2026-08-18），A0目标/红线/验收及A2/A6/B2参考、component合同与导入格式已核对；沿用项目打包器与稳定脚本ID，不重打整卡，不改变导入信封
- 替换原感知指导为17组短语素材与5组历史后果→接触场景教学；文字与图像正常使用，不设置媒介配额或文献禁令，每个示例大类仅标注一次不照抄
- 补清人物起点职责、后世成就与其他参与者自主应对；现世场景遵循冻结时地，展现正在发生的差异；historicalEvolution单段要求只作用于该字段，移除共用语言指导中的自然分段冲突，返程正文仍可自然分段
- 只改四份提示词常量及版本、预览标记、文档和对应旧文案测试断言；角色身份提示、长度函数、schema、检索、遣返事务、UI和旧档原文不改，不增加调用/截断/重试/拒收门
- 类型检查通过，专项初次35/37（两条旧文案断言随获批新措辞同步），全量1202/1202，四项正则MATCH，构建通过（既有3条体积警告），JIT清理及六bundle哈希同步完成
- 包后核对：五份提示词完整嵌入且无中文句号，runtime与UI完整嵌入，JS语法与组件格式通过，其他四模块bundle与0.14.37同哈希，旧包及既有SHA清单保持有效
- 产物：release/酒馆助手脚本-伊雍历史工作台-v0.14.38.json，15275402字节，SHA256 253a4297e0db9ba53dfd948dbcf213d4dd518bdb60a36a48469dc605d911ff7e；仅release根目录一个新脚本，无新release子目录
- 证据：tmp/butterfly-v0.14.38-20261013/tests.log、validation-report.json及verify-package.mjs；真实酒馆导入与模型文案质量待用户测试，旧同楼重roll仍复用旧蝴蝶文本，须新遣返轮次观察新提示

## 2026-10-13 · 转折意外感指导细化与0.14.37单脚本（SOURCE/ARTIFACT-VERIFIED / HOST-MODEL-PENDING）

- 用户批准详细转折成稿并要求写入、打包测试；consult/A0/A4、card-builder、code-quality、component-update与card-pipeline及相关合同已读，Local Fix / Local Fix Only，仅替换获批创作指导与包装表面，不上传、安装、Git提交、真实模型调用，driver-accepted=false
- 核心是前一结果打开下一件不同事情，局部可以理解而整体难预料；细化承接条件、具体事件、实际转向、留给后事条件，发展概括与结尾繁荣/成名/延续不算有效转折，保留至少三个顺接转折、起点不计数与无实际分歧例外
- 十种通用机制分别说明如何改变道路、短例及分寸；增加最近后果接续与失礼→谈判→交易→生计→公共事件→家庭命运教学，明确仅作示例、切勿照抄，不预写灾难、奖惩或固定剧情，不强制跨领域、逐次放大或更换主角
- 替换旧短转折语料，不叠加第二份主方法；AST核对只有BUTTERFLY_CREATIVE_METHOD_INSTRUCTION这一语句变更，4981→8661字符，其余四份提示、长度函数及旧冻结兼容函数同字节；原事实、选项释义、字段、检索、遣返/MVU、UI、schema、校验与重试路径不改，无句号，不硬切正文
- 基线专项33/33，新增4项先红；实现后初次36/37唯一失败是测试把通用机制标签也计入十项，改用缩进锚定后专项37/37，全量串行1202/1202（65.22秒）、typecheck、四regex MATCH及diff-check通过；生产指导本轮136差异行，获批文本替换范围内，不放宽业务校验
- 原生webpack、jitless、同步六bundle哈希及script-only dry-run/打包通过，保留原三条体积警告；五份完整提示AST解码与包内逐字核对、整段脚本语法、完整runtime/UI/OFL、媒体/字体哈希及独立组件plan/dry-run/rebuild/validate和空ID/content负控通过；墟境、宗族、传记、时间线四bundle与基线同字节
- 新交付release/酒馆助手脚本-伊雍历史工作台-v0.14.37.json，15269107 bytes，SHA256=1011b66ba42fbad95d47c3ea52f952c4dfc80301a1df0c0afc05389134b58de5；直接根目录一个新脚本，无新release子目录、说明、核心或regex包，旧36和固定线上加载器保留
- 事前534→535份普通文件SHA核对通过，仅11项批准文件改变、新增1个脚本、零删除/越界，旧36及线上入口同字节；批准源文件及六bundle备份在tmp/butterfly-v0.14.37-20261013，包后扩展54/54与全部release校验和通过；默认全HEAD scope包含既有dirty和历史搬移为170路径/6336已知差异行/67未知项，只作预算告警，不宣称整仓清洁；本轮以事前SHA差异白名单及单语句AST为范围证据
- 下一门：玩家停用旧脚本、导入新包并用新遣返轮次测试意外感与现世差异；旧归档及同楼重roll仍复用全文，不自动重写。离线检查不证明模型必达三转折或文学质量，真实酒馆、手机、API生成和人类验收待测

## 2026-10-13 · 新历史主轴、三个有效转折与0.14.36单脚本（SOURCE/ARTIFACT-VERIFIED / HOST-MODEL-PENDING）

- 用户批准将创作重点转向离开后的新事件、至少三个有效转折，并要求沿0.14.35升36、release不新建目录、仅交付一个新脚本及整理旧包；consult/A0、card-builder、code-quality、component-update、card-pipeline及相关合同已读，不上传、安装、Git提交或调用模型，driver-accepted=false
- 目标是写出改变后的世界又发生了什么，旧人生消失只作必要对照；转折沿前一结果继续形成新局面，玩家离开/留物/赎出是起点不计数，改名、换纪元、自然长大不充数，不固定三段、三个新人物或三场大事，允许扩大、平息、转向、收束及微小后果
- 已发生事实/无实际分歧边界保留，温馨不等于静态延续，有意义的缺席仍可成为证据；300至500字仍软目标，不增加风格拒收、自动评分、重试、结构化必填或字符裁剪，不改检索、遣返/MVU、UI、玩家原文、旧冻结及结果，共用可读性与长度兼容路径不动
- 提示替换而非叠加，规则15与causalStages指向唯一强制协议，旧字段兼容不代替新创作指引；新增script-only打包开关，不改变原默认行为，正式运行时/UI/OFL字体许可完整内嵌；内部0.14.36、公开展示β1.9.1，本地候选不表示已发布
- 专项33/33，全量串行1198/1198（清理前66.28秒、清理后64.10秒）、typecheck、四regex MATCH、diff-check、构建/jitless与六bundle哈希通过；第一轮唯一失败为旧缺席/后续发展措辞断言，更新到批准语义后全过，未放宽业务校验；既有三条体积警告仍在
- 五份完整提示逐字AST解码对照、整段脚本语法、完整runtime/UI、媒体/字体哈希及独立组件plan/dry-run/rebuild/validate和空ID/content负控通过；墟境、宗族、传记、时间线四bundle与本轮基线同字节，index提示和workbench版本更新
- 唯一新交付release/酒馆助手脚本-伊雍历史工作台-v0.14.36.json，15259499 bytes，SHA256=4526877da71e0d8386a9e6ea7b475456a0428dcd726114ec8918b2b3e84b1725；单文件直放根目录，无新release子目录，没有新正则/核心/说明包，在线入口仍保留且同字节
- 271文件/300945668 bytes旧离线包、重复核心、历史验收说明、archive/杂项/三个local目录原相对布局移至_backup_release_before_0.14.36_20261013，逐文件SHA核实，无永久删除或覆盖；清单cleanup-manifest.json可核对恢复，旧SHA表另备份后仅更新新包条目，仍被安装/测试引用的在线入口、当前核心、regex及公开说明保留
- 本轮前源文件与六bundle备份在tmp/butterfly-v0.14.36-20261013，包核验与全量回执同处；默认全HEAD范围检查含大量既有dirty与历史搬移为170路径/6169已知差异行/67未知项，仅预算告警，不宣称整仓清洁，不回退或处理不相关改动
- 下一门：玩家真实酒馆用新的遣返楼验证新历史/连续转折和现世感知质量；同楼重roll仍复用已生成旧全文，导入不自动改写旧档。离线结果不证明真实模型必达三转折或文学效果，宿主生成、手机首次加载与人类验收未执行

## 2026-10-12 · 转折链路成稿封装与本地测试包（SOURCE/ARTIFACT-VERIFIED / HOST-MODEL-PENDING）

- 用户批准整合后的蝴蝶效应成稿并要求封装打包；consult/A0、card-builder、component-update、code-quality及所需契约已读，属于获批提示词功能变更，不作架构重写。边界为一个创作模块，核心四份指导、规则15唯一方法指向、提示拼装标题、相关断言与三项新回归；不改检索、API、遣返/MVU、变量、schema、UI、冻结请求或旧结果，不上传、安装、Git提交、调用模型，driver-accepted=false
- 替换而非追加旧方法：转折明确承前、局面实际转向、启后，至少两个有效转折通常两至三个且至少一处展开具体过程；同一事件内可有多次转折，无分歧如实不造影响，不强制重大反转或升级。扩大、平息、转向、收束并列；局部走向国家/大陆补关键桥梁，不倒造人物原本的国家命脉地位；新语料/六条短链只作教学例子，不照抄，不成为抽取表
- 本轮选项只投递已选释义的路径不变；人物与历史有自主性，原物可退出，现世从实际结果寻找生活窗口，直接带回成果不能代替全部历史余波。通常300至500字、一至两条线索仍软目标，不新增校验、拒收、截断、重试、字段或模型轮次；新提示与规则15无中文句号，玩家和来源原文标点不动，共用返程可读性及旧长度兼容函数同字节
- 事前811普通文件SHA、13项候选覆盖文件和六JS绝对dist路径已备份核实至tmp/butterfly-turns-baseline-20261012；专项130/130、全量串行1197/1197（65.92秒）、typecheck、四regex MATCH、diff-check通过。专项首轮四项旧措辞断言分两次调整为获批新语义，未改业务门槛；pnpm/realpath受沙箱限制后经授权仅执行本地检查/构建，不安装依赖
- 本地构建、六bundle哈希同步、组件打包dry-run/写入通过，原有三项体积警告仍在。六份完整提示逐字AST解码核对、六bundle语法、五校验和、完整runtime/UI、字体/媒体哈希及独立组件plan/dry-run/rebuild/validate与空ID/content负控通过；其他五bundle同字节，schema/envelope/许可证与0.14.35 / β1.9.1不变
- 新包release/local-butterfly-turns-20261012/酒馆助手脚本-伊雍历史工作台-v0.14.35.json，15255323 bytes，SHA256=da663e657f9730579857e68cc40166eda8333dad70180ca0cba227faee20222b；保留上一包。811文件对比仅批准八路径改变，新增本地包八文件，零删除/越界；最终默认全HEAD含此前dirty，227路径/8650已知差异行/68未知项，仅作预算告警，不宣称全仓清洁；本轮获批成稿替换自身核心279、测试176、两个指向4差异行，采用单模块提示词变更预算而非全仓架构重构
- 下一门：玩家真实酒馆用新遣返轮次测试转折与现世感知质量；旧归档/同楼重roll仍复用旧全文，不会因导入新包自动改写。离线证据证明装配与兼容，不证明真实模型文学效果、宿主首次自动回复或手机首次加载性能，不记driver-accepted

## 2026-10-12 · 结构化蝴蝶写作协议与本地测试包（SOURCE/ARTIFACT-VERIFIED / HOST-MODEL-PENDING）

- 用户批准详细历史写作协议、少量强制指令，并要求删除句号后写入脚本打包；consult/A0、card-builder、component-update、card-pipeline及相关契约已读，仅本地组件包，不上传、安装、提交或调用模型，driver-accepted=false
- 作者、事实边界、历史分歧、新处境与事件、人物/环境自主性、偏好作用、叙述详略、语言和现世窗口改为结构化提示；强制核心要求作品落实后续发展承接前一事件留下的新处境、现世证据从新历史产生，不披露推理、不增输出字段、模型轮次或风格拒收门
- 新协议及规则15无中文句号，原规则句子改为换行保留分隔；不修改玩家原文、世界书、最后遣返行动、锚点或冻结请求的标点，原文长尾和小数保留测试通过；撤下重复方法与五段长范例，以六条短链路和多类可能示范连接，不照抄结局
- 专项26/26、扩展蝴蝶107/107、全量串行1194/1194（64.05秒）、typecheck、四regex MATCH与diff-check通过；初次全量2项失败仅为旧提示措辞断言，更新到获批结构化语义后全过，未更改业务校验或失败恢复
- 构建前明确验证dist绝对路径仅六JS并备份；构建、六bundle哈希同步、本地打包dry-run/写入通过，保留原有三项体积警告；六份完整提示在编译产物中逐字解码核对、六bundle语法、五校验和、完整runtime/UI内嵌及字体/媒体哈希通过
- 包目录release/local-butterfly-protocol-20261012，脚本15254011 bytes，SHA256=a71a6f817654eb917c4b2f6e6a602fb04b8d7e8a43cfbf99ab5d2627e1856131；独立组件plan/dry-run/rebuild/validate和空ID/content负控通过，稳定ID/envelope、schema及0.14.35 / β1.9.1不变；该包包含前一节小字号和自动回复回执修复
- 事前804普通文件SHA对比（不含.git/node_modules/tmp）：只七条批准路径改变，新增七份本地包文件，零删除；其他模块、检索、遣返/MVU、预设、旧包、在线加载器与清单非哈希metadata同字节；备份在tmp/butterfly-protocol-baseline-20261012，保留全部既有dirty
- 下一门：玩家真实酒馆用新的遣返轮次验证故事质量与首次自动回复；旧已生成/归档结果和同楼重roll仍复用原文，不会因导入新包自动重写，不能把离线装配测试当作真实模型文学效果或宿主验收

## 2026-10-12 · 固定界面字体、小字号与自动回复回执（SOURCE/BROWSER-VERIFIED / HOST-PENDING）

- 用户要求界面文字恢复旧形态且不再提供字体选择，正文仍可选，默认字号缩小；补充遣返玩家楼已出现但偶发无 AI 楼、无报错，再试可成功。consult/A0、embedded-ui、API-reference、code-quality 与相应指导已读；不改规则、历史正文、MVU/API 配置或既有包，不安装、打包、上传或调用模型，driver-accepted=false。
- 界面恢复固定黑体/宋体搭配，撤下工作台字体选择；正文保留五种字体，默认14px臻楷，行动、证据、历史演变同一规则。未标记的旧自动18px按14px显示；新的手动18px与旧16/20px保留。已认可的王庭布局、日夜贴图与SVG图标不变。
- 本机ST 1.18.0（51ad27fb8）只读源码确认 /trigger 默认立即返回，延迟生成是否成功不能从返回值判断；改为 /trigger await=true 后回读当前聊天、唯一原玩家楼及其后首个可见非系统楼，只有非空AI正文才算成功。不重发玩家楼、不自动重试模型，失败保留已准备资料并给出重新生成提示；共享正常回复入口同时用于进入/传记，业务授权与冻结流程不变。尚无用户那次偶发失败的执行轨迹，不宣称已证明具体插件或锁竞争原因。
- 事前10份目标文件逐字备份至tmp/compact-return-baseline；补正文显示迁移测试和实际生产绑定回执测试，覆盖延迟、静默返回、空/隐藏正文、插入新玩家楼、聊天切换、楼层改写及宿主异常。聚焦22/22、全量串行1192/1192、typecheck和生产构建通过；构建仍有原有三项体积警告，未缩减完整字库。
- 正式UI bundle加隔离预览门面浏览器62/62，零脚本错误、资源失败或外部请求；1366/390/320px长档案三段14px、正文尾部完整且不横溢，已查看桌面和手机截图。报告在prototype/court-runtime-evidence，离线日志tmp/compact-return-tests.txt；不冒充真实酒馆生成证据。
- 本轮生产差异限定字体/样式/设置与globalBindings，测试/预览和构建输出另核对。默认全HEAD检查含既有dirty为212路径/7924已知差异行/68未知项，预算告警，不宣称全仓清洁；git diff --check通过，没有清理他人改动。
- 下一门：另获打包授权后生成新本地包，由玩家在真实酒馆反复验证首次自动回复与重roll复用，手机首次字体加载与宿主取消/忙锁仍待实测。现有local-court-20261012包未包含本节修复，显示/协议版本未改，无Git提交或推送。

## 2026-10-12 · 王庭实装本地测试包（SOURCE/ARTIFACT/BROWSER-VERIFIED / HOST-PENDING）

- 用户授权按认可网页实装并打包，后确认默认字体霞鹜臻楷；仅组件本地包，不上传、不改 display β1.9.1 / protocol 0.14.35，不安装到真实酒馆、不调用模型。consult/A0、embedded-ui、component-update、card-pipeline、media-runtime及相应合同已读；保留既有 dirty，driver-accepted=false。
- 正式 shell 加入独立日夜宫殿头图、平面标题与徽印；功能小图标仍 SVG，无右上立绘。六个模块 shadow 样式共享王庭色板与圆角；界面/正文独立字体和16/18/20字号保存，未设字体的旧档默认楷体。字体按所属 document 引用计数注册并卸载，不安装系统字体；不支持的 WebView 可回退系统字体。
- 四张已认可图片仅机械缩放/WebP编码，共487652 bytes；两字体完整 WOFF2 内嵌，原/压缩 cmap 与 glyph order 一致，臻楷23722 glyphs / 23878 codepoints。许可随源码与脚本 info 保留，不进入模型提示。完整字库带来体积警告：workbench约13.2MiB，导入包15253295 bytes；未做字库子集、正文截断或外部资源依赖，真机首次解析和内存仍待验收。
- 类型检查、构建及四regex MATCH通过；全量串行1186/1186，最后移动端品牌占位修复聚焦30/30。初次并发回归1181/1182为原检索热耗时门受并发争用影响，未改门槛；串行全过。独立组件 plan/dry-run/rebuild/validate及空ID/content负控通过，稳定ID/buttons/data/export字段保留，运行时和UI完整逐字嵌入。
- 正式 bundle + 仅UI预览门面（不冒充真实酒馆）浏览器56/56通过，零错误/缺资源/外部请求；覆盖1366px与768/390/320px，独立日夜图、默认/独立字体、中文地点和关注对象、切页草稿、任务/蝴蝶往返、逐篇生成刷新、长正文完整尾部、传记字号与卸载。截图审阅发现并修复移动端品牌块挤占底部导航；报告和截图在 prototype/court-runtime-evidence。
- 475份事前 src/rules/regex/release/loaders/dist SHA核对仅11既有UI/字体schema文件与6 dist改变，业务、规则、原regex、旧包和固定加载器同字节。新增共享CSS/字体映射、媒体资产与机械构建/验证脚本；清单仅同步构建哈希，版本及发布时间保持。
- 输出 release/local-court-20261012/酒馆助手脚本-伊雍历史工作台-v0.14.35.json，SHA256=77fc2fb4414fef0d4ca3c15d3a03af0d339db19eff58393790da0f5e4484c064。本机只读预览仅暴露正式HTML与UI bundle，http://127.0.0.1:54486/prototype/workbench-runtime.html?view=ruin；原54484美术原型仍保留。
- 下一门：玩家手动导入本地脚本测试真实酒馆/手机，核对字体加载、中文输入、史稿逐篇刷新、任务切页及遣返。真实生成质量、API、MVU/宿主CSP和手机性能没有在本轮浏览器夹具中证明。没有 Git提交、推送、自动更新发布或全卡打包。

## 2026-10-12 · 影蛇王庭最终网页样稿（BROWSER-VERIFIED / DRIVER-PENDING）

- 当前授权：只完善 prototype/eyon-atelier 的独立网页，并更新本节。读取正式 src/ui 与 creativeReferences 的栏目、选项和渲染结构，不改正式源码/存档/业务/规则，不实装、安装、模型调用、打包、上传或改版本。
- 默认工作台与正文均为霞鹜臻楷；仍可分别选择六/五项字体与阅读字号，切页/主题/重置草稿不重置外观，刷新恢复默认。保留已认可的紫黑中世纪王庭、平面艺术字/大徽印、日光头图与侧栏、SVG功能小图标；右上立绘仍不出场。本轮没有新增素材或字体下载。
- embedded-ui 的分区、状态及浏览器门用于对齐当前七页：历史长河锚点/档案，谱系人物/详情/构装体源流，墟境30/70及分级地点/参考/3至5候选/四阶段，任务草案编辑与暂存，蝴蝶六项三卡/每轮确认/最后行动，书库封面章节与参考，设置四分类。输入不重绘，生成逐篇刷新；修正搜索失焦重绘吞点击，确认对话框清空旧returnValue。全部是本地静态演示，不代表模型、真实检索、消息发送或归档验收。
- 自动化168/168通过，浏览器脚本零报错、资源零404、无外部请求；覆盖日夜七页320/390px、主要页768/900px、字体隔离、中文及特殊字符、3/5候选生成、停止/切页、任务、反复遣返确认、较长行动原文、书库参考、谱系详情/清空恢复与特殊模板。人工查看日夜首屏和主要页截图；回执/截图在prototype/eyon-atelier/evidence，final-night.jpg与final-moon.jpg为最终首屏。
- 事前454份src/dist/release/extension文件SHA256复核全同，无新增/删除；保留既有dirty，不宣称全仓清洁。consult/A0、embedded-ui与C2/C3/D7按独立网页范围应用；宿主/手机真机/字体素材性能/实际模型不在本轮验收内。
- driver-accepted=false，runtimePersistentBlueprintBudget=0；下一门是用户审美确认，再另获生产迁移与性能预算授权。字体来源/许可证和既有生成贴图提示仍在原型README与asset-prompts.json。

- 用户授权“这个版本，打包，上传，为β1.9.1”，只发布当前已完成修复，display=β1.9.1 / protocol=0.14.34；component delivery、release-candidate，driver-accepted=false。consult/component-update/card-pipeline/code-quality/security及A0/A2/D1/D4/D6、组件合同、配置/适配器/发布门与安全契约已读；不调用真实模型、不安装、不修改业务、世界书、旧冻结或聊天。
- 包装改动锁定版本表面≤30行、发布说明≤120行、六dist、校验和、固定加载器metadata、同字节regex复制与新离线脚本；README/INSTALL同步。事前1139普通文件SHA捕获；16候选覆盖文件与INSTALL备份至Temp/eyon-beta191-9bafcbb6004e4596a51dd6820b265ce0。保留既有dirty、旧包和旧删除；失败仅回退本轮包装差异，发布采用66文件明确白名单，不加入NEXT的本地证据路径、私有资料、测试包或旧包删除。
- 原生pnpm build、sync-manifest-hashes、build-tavern-test-loader、build-auto-update-loader顺序执行；构建前确认绝对dist仅六JS。构建保留既有三个体积警告，移除4空Zod JIT探针；六bundle哈希/语法、runtime/UI与规则01/03/15逐字内嵌通过。字符串由TypeScript AST解码核对，不因压缩引号形式作误判。
- 全量1158/1158（54.99秒）、typecheck、四regex MATCH及diff-check通过；组件独立plan/dry-run/write/rebuild/validate、空ID/空content负控与七校验和通过。离线脚本1899093 bytes，SHA256=61d2f2f17db31b6c56c7177af3243e4e74f578cbf4e9d7ae53e722dbd4835dbd。固定β1加载器code与extension/auto-loader.js同字节，JSON仅info版本metadata改变，稳定ID/字段不变。
- 发布白名单安全静态筛查：无高危、68中危形态均无新增；自定义API凭据模块因扫描器文件名规则跳过，已人工核对差异只增地址校验，无硬编码凭据。选中文件未见用户本地路径/私钥/token。全HEAD scope=125路径/5348已知差异行/3未知/60未跟踪，含既有dirty和本地包，预算告警，不宣称整仓清洁。
- 下一门：明确白名单提交/普通推送main，验证GitHub与CDN的manifest及对应bundle字节；之后玩家用新任务/新遣返轮次验证真实模型和手机。旧冻结与已归档结果不自动重写；固定β1加载器电脑手机无需重导，完整刷新；离线包手动更新，对话框标题正则需替换原项。
- 打包后回归暴露旧版本展示名夹具只接受β1.9，误拒β1.9.1；按可观察失败打开单次非持久精化，仅增auto-update-loader.test.ts 9差异行，覆盖β1/β1.9/β1.9.1与三种坏名，不改加载器或运行时。原文件已备份，发布白名单67项、实际61有差异文件；聚焦5/5、typecheck及最后全量1158/1158（53.37秒）通过。安全规则新增1条测试正则量词形态提示：点分隔数字块无重叠分解，输入是固定短名/加载器meta，且不进生产运行时；人工判定非新增可达ReDoS，秘密/个人路径仍零。
- 生产提交abd13511f5884fbfc95a7ea0231f64014442ad16已普通推送main，Git远端ref相同。GitHub raw清单/六bundle/两脚本/校验和与CDN实际loader查询清单/六bundle，共17项HTTP200且与本地SHA一致；首轮仍旧缓存，仅purge本仓库manifest、四份改变的bundle、两脚本及原/复制对话框regex。固定loader代码保持，其他两bundle/旧包无变化。完整1139→1141 SHA只15路径包装/版本/测试夹具/NEXT变化，新2文件、零删除/越界。
- 为记录实际发布证据，仅将docs/RELEASE_STATUS.md加入文档收口白名单并单独提交（原文件已备份），不再构建或变更清单/运行时。公网日志只记录版本/哈希/提交号，不发布本地证据绝对路径。真实酒馆/手机/模型仍为下一门，未创建tag/Release，不记driver-accepted。
- 发布文档提交323bbbb已推送main，最终暂存区为空；补验CDN原对话框regex复制、两脚本与SHA清单4/4 HTTP200且哈希匹配，分发累计21项通过。保留本地NEXT、私人文件、测试包及15项旧删除；最终生产内容仍为abd1351的已验证产物。下一门只需玩家新任务与新遣返轮次验收，不再扩展实现范围。

## 2026-10-06 · 全命定系统资料用途隔离（SOURCE-VERIFIED / HOST-MODEL-PENDING）

- 用户授权“把全部的命定系统检索都修了”；consult/code-quality、A0及gate-change-verify已读，library snapshot=2026-08-18，无新库或宿主接口。Local Fix / Staged Refactor仅共享检索用途、传记补查、提示说明和验证，不打包/上传/安装/真实模型调用，不改版本、世界书、遣返、时空、MVU/API配置或已认可的传记写作规则；driver-accepted=false。
- 白名单：sourcePurpose/shadowEngine、biographySourcePurpose、activeEvidence、规则03、retrieval-fated-systems/applicability-rounds/biography-plan测试与NEXT，共9路径；生产改动预算≤200行。事前1138普通文件SHA已捕获，保留所有既有dirty/删除；失败仅撤本轮差异，不回退其他改动。
- 按命定系统归属统一识别纯运行核心，不再只认伊雍专用词；四模块在人物目录/附件之前隔离，传记章节名/sourceRefs不能绕过。明确研究只开放对应系统，呼语/背景提及不授权；全题名与全部系统研究仍可解释机制，不将核心实体化为古代人或物。
- 混合人物经历、世界事实、静态EJS及未知分支字面事实从宽保留全文，不执行模板，不提升为硬事实；真实聊天/MVU/传记/蝴蝶中的行动与契约后果保持。无新结构化字段、拒收门、模型调用或字符截断；purposePolicy=v3-fated-systems防旧派生缓存复用，旧冻结与归档不自动改写。
- 反例先红：新增6项2通过/4失败，修复后全过；聚焦38/38、扩展297/297、全量串行1158/1158（61.56秒）、typecheck、四regex MATCH与diff-check通过。四模块三轮12例真实离线装配新增两份非伊雍系统核心负控，检查最终提示、演员/附件、全原文/哈希/偏移及长尾年龄锚；合成系统明确标注，不冒充真实世界书或模型生成证据。
- 完整SHA核对1138→1139：仅本轮白名单变化、新增1份测试，无删除/越界；dist/release/版本与其他既有文件同字节。写入本节前默认全HEAD scope含既有dirty为119路径/5251已知差异行/3未知项/58未跟踪，超预算告警，不宣称整仓绿灯。
- 下一门为另获打包授权后玩家真实酒馆/模型验收；现有0.14.33导入包尚不含本轮修复，旧文本不会自动重写。未知混合资料仍可能保留噪音，不保证任意无归属写法零漏检。

## 2026-10-06 · 资料适用性修复与0.14.33本地包（SOURCE/ARTIFACT-VERIFIED / HOST-MODEL-PENDING）

- 用户授权按资料用途思路修改并继续三轮覆盖测试，后补“成功直接打包”。Soul MTTT.sir Portable及consult/code-quality/card-builder、A0/A3/A4与prompt验证已读；打包再读component-update/card-pipeline及全部相关合同，路由仅选A2组件格式，A6/B2/D1/D4因无正则/STScript/部署改变不选，无新库/宿主接口。
- 首段Local Fix分段≤200生产差异行：sourcePurpose/shadowEngine、activeEvidence/butterfly、规则03/15、两份新测试与NEXT。事前1134普通文件SHA/逐字备份在Temp/eyon-applicability-32665476675a4278a66284520ef3962e；25/25基线，新4组反例先0/4再通过。仅本轮白名单改变，无删除；不动预设、遣返/时空/MVU/API配置/存储/UI及已上传版本。
- 分类补变量输出协议、动态历史字段与闭合标签假事实；任务格式仅明确操作/研究适用，任务/奖励状态字段不触发；装备混合机制保留。未求值分支字面事实只保护混合来源，不提升为硬时间事实；全文/哈希/偏移保持，局部失败uncertain，无模型筛选轮/新字段/拒收/字符裁剪。purposePolicy v2防旧派生缓存复用，既有冻结与结果不自动重写。
- 四模块最终提示新增资料可读/相关/执行说明，过去身份/年龄/Canon继续核对，recommended不强迫登场；蝴蝶现实锚/MVU不指定古代演员或未来终点，干预后的可能历史开放，来源中的其他模块命令不执行。
- 三轮12例真实离线装配：墟境女皇长地点/古事件双人/未出生窗口；传记作者题注长年龄尾部/曾用名静态EJS/复生未求值死亡；宗族构装体主人型号/穿越者异界年代/夺舍双家系；蝴蝶档案员与终楼遗留/跨时代契约超24楼/放生无遗物及CSS与Patch值。12/12通过，不是实际模型写稿，不能声称特殊谱系生成质量已达标。
- 用户导出中12份已选世界书的用途回放，3份无关模板/协议共6121字符不再用于史料，3650字符装备混合机制保留；其他未知从宽。只回放保存的来源，不重建未导出的实际完整候选/历史评分/receipt，不宣称全库检索完成。
- 后补打包gate=component/checkpoint，显示β1.9/数字0.14.33，四版本表面≤25差异行；白名单六dist/manifest哈希、新脚本/说明、SHA256SUMS与同字节regex复制，旧包/固定β1加载器保持。事前Temp/eyon-package-0.14.33-32bf14409d8d41c7ad16850f5dde07ce备份，dist绝对路径及仅六JS/无同输出watcher已确认；原生pnpm build（webpack生产+JIT探针移除）、sync-manifest-hashes、build-tavern-test-loader顺序运行，无dry-run；组件独立plan/dry-run/rebuild在Temp通过。
- 验证：全量串行1152/1152（53.03秒；最后源码/版本改动后又全量dot退出0）、typecheck、四regex MATCH、diff-check；生产构建保留既有三体积警告并移除4空JIT探针。六bundle语法/哈希、runtime/UI及规则01/03/15逐字内嵌、48选项/5离奇档、适用说明/v2标记、旧限制退役、稳定ID/非内容字段保持、空ID/空内容负控、五校验和通过。
- 收尾明确“原生卒/职位用于核对介入当时，不锁死干预后的未来”，新增同一12例中的反锁断言，再跑全量dot退出0；候选重新从源码构建，首份未交付候选仅备份在Temp，最终脚本1895920 bytes，SHA=132be6dfc459af6ccfed56c115c9744dff1c64f8cf1e6f676ce2b969c6b7ab30。旧0.14.32 SHA=051fe8c2567427fd9c6f12da5d610e8cfd62869bd85d65f45766b5515169159f保持；最终离线回执为上述Temp/final-artifact-check/artifact-verification.json。
- 真实宿主/手机/模型文学质量未执行，driver-accepted=false，未安装/上传。下一门玩家导入后用新任务/遣返轮次验证，旧结算重roll仍复用原文本；全HEAD在说明写入前含既有dirty为116路径/5162已知差异行/2未知项/56未跟踪，默认预算告警，不冒称整仓绿灯。
- 完整1134→1138普通文件SHA核对：本轮源码/规则/测试8路径，包相关四版本表面、index/workbench、校验和、NEXT与新脚本/说明，总18路径变化；无删除/越界，其他四bundle、四regex、旧包及固定加载器同字节。保留用户既有修改和旧删除。

## 2026-10-06 · 0.14.32本地包 Gate（ARTIFACT-VERIFIED / HOST-PENDING）

- 用户授权“打包”；deliveryMode=component、checkpoint，仅新本地酒馆助手脚本JSON和说明；数字0.14.32、显示β1.9。保留旧包，不安装、调用真实模型、Git或上传，driver-accepted=false。
- consult/component-update/card-pipeline/code-quality与A0/A2/A6/B2/D1/D4、组件格式/适配器/配置/验收门已读，snapshot=2026-08-18；无新库或宿主接口，候选未采用。目标封装上两节检索修复；红线业务源码/规则/测试/世界书/旧存档/依赖/固定β1在线加载器不改；验收全量、类型/四regex、生产构建/JIT、六bundle哈希语法、逐字内嵌、组件重建/负控、校验和、完整SHA白名单。
- Gate=No Refactor / Local Fix Only：版本表面≤25差异行，NEXT/说明≤100行；白名单四版本表面/NEXT、六dist/manifest哈希、release/SHA256SUMS.txt、新v0.14.32脚本/说明与四regex同字节复制。事前1132普通文件SHA与16可变文件复制备份至C:/Users/荒原上~1/AppData/Local/Temp/eyon-package-0.14.32-jeJiqB；17项相关基线通过。失败保留诊断，仅恢复本轮备份差异，不回退既有dirty。
- 原生适配器已读：pnpm build=webpack生产配置只清理已确认六JS的绝对dist并移除空JIT探针；sync-manifest-hashes同步六哈希；build-tavern-test-loader校验版本/正式UI同源后内嵌运行时与UI，写新脚本、复制四regex、重写SHA256SUMS。cwd=本仓库，输入manifest，无dry-run/防覆盖；已预检新脚本和说明不存在，未发现同输出watcher，执行前复查。不运行package:release或在线加载器生成。
- 交付依赖现有酒馆助手、MVU和角色卡；运行时、工作台UI及生成规则内嵌，不提供全卡/世界书/PNG或新远程依赖。源码测试不等于真实模型/酒馆验收；下一门为玩家导入候选后以新的任务/结算轮次验证检索和文学质量。
- 结果：串行1136/1136（53.81秒）、typecheck、四regex MATCH、diff-check、生产构建/移除四空JIT探针通过，保留既有三体积警告。六bundle语法/哈希、完整脚本语法、runtime/UI与规则01/03/15逐字内嵌一次、检索用途/模糊年代/样式Patch键识别标记、48完整选项/5离奇档、旧限制退役、稳定ID和非内容字段保持、组件plan/dry-run/独立重建同字节、缺ID/空正文负控与五校验和通过。
- 新脚本1890127 bytes，SHA=051fe8c2567427fd9c6f12da5d610e8cfd62869bd85d65f45766b5515169159f；旧0.14.31 SHA=3d9b3aba1d4a496903198c1296a77204bcb1dcf27c641e7848a904bfc529fee4保持。回执在上述Temp/artifact-verification.json；本地说明明确24例为离线装配非模型生成，保留弱噪音/静态EJS/长提示边界。没有真实宿主/手机/文学质量执行证据，driver-accepted=false；未安装或上传。
- 完整1132→1134普通文件SHA核对：仅四版本表面/NEXT、index/workbench和校验和8路径改变、新增脚本/说明2项，无删除或越界；全部业务源码/规则/测试、四独立页面bundle、四regex、现存旧包与固定β1加载器逐字保持。完整HEAD范围检查含既有dirty/旧删除为112路径、4851已知差异行、2未知项、53未跟踪，报告超预算而非整仓绿灯；本轮以事前SHA白名单单独验收，不处理其他改动。

## 2026-10-06 · 四处检索补强与四模块两组回归（SOURCE-VERIFIED / MODEL-HOST-PENDING）

- 用户批准修改并要求复跑原三轮，再做内容不同的新三轮：四模块共24例。仅源码/离线验证，不打包、上传、安装、真实模型调用或改版本，driver-accepted=false；沿用已读Soul严格审查、consult/A0与code-quality gate，未采用新库/宿主接口。
- 白名单为src/prompts/ruin.ts、retrieval/catalog/index/sourceOwnership/sourcePurpose/shadowEngine、tests/retrieval-followup.test.ts与NEXT。事前1131普通文件SHA及逐字备份：Temp/eyon-retrieval-followup-S82ojm；生产差异100行、新增5项回归89行，各分段≤200行。保留既有dirty/旧删除；遣返、MVU写入、API配置、存储、UI、创作风格规则、版本、dist/release均不动。
- 实现：上游确认的required/group-required人物按稳定实体ID投递完整附件，不再要求参考方向重复全名；直接强主题命中的年代未定史料保守保留，明确异时代仍拒绝；事件内容只单跳关联现有唯一人物，推荐只读、不强迫入场；共享瞬时实体识别视图屏蔽格式标题/HTML样式/EJS非正文/Patch命令键，真实状态值与原文、哈希、UTF-16偏移保持。
- Canon/年龄/生卒约束不放松，无新模型字段、硬截断、错误门或额外API调用。原三轮12/12、新三轮12/12，共140断言；5新增源码回归通过，全量串行1136/1136（57.03秒）、typecheck、4份regex MATCH、diff-check通过。
- 新三轮：夜市作者题注/最后冲锋/出生前窗口；口头承诺/生态放生/终楼收回赠礼；曾用名/药师长篇尾部/EJS未知死亡分支；领养/共享意识分身/死亡后复生。旧12例的女皇完整附件、龙姬两人物、格式标题误演员出口均已复验，不以降低事实门槛换通过。
- 材料仅导出捕获的34份世界书（12有原metadata）、2名MVU与明确标注受控样本，不是开启全库或实际正文生成。Temp备份目录留有offline-test-report.md、JSON回执和8份可复跑装配程序；不保存API配置或密钥。
- 边界：弱相关/混合背景及静态EJS仍可能保留噪音；没有通用EJS求值、全格式零漏检或文学质量证据。最长提示约9.9万字符，真实模型容量/文学效果与酒馆仍待验收；旧导入包与旧冻结未自动改变。SHA核对1131→1132仅7份允许路径变化和1份测试新增，无删除/越界；完整HEAD含既有dirty为110路径/4794已知行/2未知项超预算，不冒称整仓绿灯。下一门为另获授权后打包与玩家真实模型验收。

## 2026-10-06 · 保守两阶段检索首段（SOURCE-VERIFIED / MODEL-HOST-PENDING）

- 用户批准详细方案并要求“第二轮不要误伤、不要截断、要求稳”。本轮实施全名保护与共享本地用途门，不启用模型筛选或旧语义编译，不打包/安装/调用实际API/Git/上传，不变版本，driver-accepted=false。
- consult/code-quality、A0与gate-change-verify已读，router snapshot=2026-08-18、route=code-quality、仅选ST-A0，无新库/宿主接口；沿用既有检索蓝图域，不新建平行蓝图。目标：候选命中不强迫史料入场；红线：原文完整、Canon/年龄/生卒/引用门不变，未知用途从宽，不新增模型字段或致命校验。
- Gate=分段Local Fix / Staged Refactor，每段约200行：身份26行、共享引擎/用途162行、适配器共用判据34行、测试180行、文档本轮≤30行。白名单cast/characterFacts/shadowEngine/sourcePurpose、biographySourcePurpose/butterflyContext、3份聚焦测试、规则03/NEXT；characterFacts因新增附件回归揭露裸别名兜底，已先补备份再作同域最小调整。其他源码/规则/schema/存档/遣返/时空/API配置/依赖/版本/dist/release禁止变更。
- 事前1128普通文件SHA与允许文件逐字备份位于Temp/eyon-purpose-stage-ea2d7ec718564513b6ba83bcf22599cd；基线161/161。失败仅撤本轮差异，保留既有dirty/旧删除。先复现4类问题，再修复与扩展反例；不以取消事实约束换通过。
- 身份：按每次出现保护完整姓名，别人的短名藏在全名中不升级为required演员；独立短名与两位分别点名保留。人物事实视图/原文附件沿用同轮EventFrame，不重新裸匹配别名。
- 用途：四模块共享本地判据，在演员/覆盖/预算冻结前隔离明确纯协议、纯输出模板和无关出版登记表；实际出版主题/显式引用/混合人物世界设定完整保留。不改变provider或完整语料回执，用途记录在既有receipt.reason；辅助失败局部uncertain，不抛新错误，不执行EJS，已选原文/哈希/偏移不改写。
- 验证：新增13项测试，相关174/174、全量串行1131/1131（56.23秒）、typecheck、四regex MATCH、diff-check通过；姓名/创造者方向、独立双人、纯协议中英文/JSONSchema、同源不同任务、长原文尾部、未知用途降级、自然混合/静态EJS/生命装备货币/模糊时代/藏人事件均覆盖。真实蝴蝶freeze+最终prompt测试确认格式模板出候选但不进入请求，玩家草稿与人物原文逐字保留。
- 离线32探针：仅导出捕获的34世界书（12有原metadata）、2MVU与明确标记的12合成样本，不是448开启条目的全库或实际宿主；艾琳一号不再把艾琳·思衡托升级必需，女皇仍定位维奥莱塔，出版研究保留ASBN，未知古时期/事件人物及长尾原文保持。实际蝴蝶装配/提示回放中WritingBook与CHAR_COMPILE污染消失，行动原文保持。
- 边界：正文行动中的3个UpdateVariable块仍保留；静态const profile模板保守保留匹配原文，未实现通用EJS语义求值；未知混合资料可能仍有噪音，不宣称全格式零漏检或文学质量已验收。后续另行处理正文协议/状态事实分离，避免直接删真实行动；现有返回、时空与归档不修改。
- 范围核对：1128→1131普通文件SHA仅上述11条允许路径变化，无删除/越界，版本/dist/release及其他既有dirty字节保持。完整HEAD默认scope含既有dirty为106路径/4592已知行/2未知项，报告超预算，不能冒称整仓绿灯；本轮分段预算以逐字备份对照。下一门为另获打包授权后玩家真实酒馆/不同任务与文学效果验收，旧包和旧冻结不自动改变。

## 2026-10-06 · 0.14.31本地包 Gate（ARTIFACT-VERIFIED / HOST-PENDING）

- 用户授权“打包”；deliveryMode=component、checkpoint，仅新本地酒馆助手脚本JSON和说明。数字0.14.31、显示β1.9；保留所有旧包，不安装、不调用模型、不操作Git或上传，driver-accepted=false。
- consult/component-update/card-pipeline与A0/A2/A6/B2/D1/D4、组件格式/工具适配器/配置/验收门已读；snapshot=2026-08-18，无采用新候选库或改变宿主接口。目标：打入上一节已验证的大胆构思、48选项/5离奇档/关注与组合、感知窗口及规则15；红线：业务源码/规则/测试/检索/遣返/时空/正则/依赖/固定β1加载器保持；验收：全量/typecheck/regex、生产构建/JIT、六bundle哈希/语法、逐字内嵌、组件负控与重建、校验和及完整SHA白名单。
- 原生适配器已读源码：pnpm build（webpack.config.cjs + enforce-jitless-build）仅清理重建本仓库绝对dist，现有内容为六JS；sync-manifest-hashes同步六哈希；build-tavern-test-loader核对运行时/UI/预览版本后写脚本、复制四regex并重写SHA256SUMS。cwd=本仓库、配置=manifest；原生无dry-run或碰撞保护，已预检0.14.31脚本/说明均不存在，运行前再次核实，不运行package:release/在线加载器。未发现同输出webpack watcher。
- 白名单：四版本表面/NEXT、六dist bundle/manifest哈希、SHA256SUMS、新v0.14.31脚本和说明、四regex同字节复制。1126普通文件事前SHA与上一节结束时完全一致；12可变文件复制至Temp/eyon-package-0.14.31-d77d3a9f9def443e9e47dcda86f461e5。失败保留诊断，只恢复本轮备份差异，不回退既有dirty或删除旧包；不导出全卡/世界书/聊天。下一门为玩家真实酒馆与模型质量验收。
- 结果：串行1118/1118（61.90秒）、typecheck、四regex MATCH、生产构建/四空JIT探针移除通过；保留既有三体积警告。六bundle语法/哈希、完整脚本语法、runtime/UI和规则01/15逐字内嵌一次、48完整选项/5离奇档/唯一感知块、作者与大胆构思标记、旧限制退役、稳定ID和非内容字段保持、组件plan/dry-run/独立重建同字节及缺ID/空正文负控、五校验和通过。离线报告位于本轮Temp/artifact-verification.json。新包1884063 bytes，SHA=3d9b3aba1d4a496903198c1296a77204bcb1dcf27c641e7848a904bfc529fee4；旧0.14.30 SHA=8761c00bfdc8445c46d081375efa2bd0a0da272610f549dedd81551d811617fa保持。没有实际酒馆/手机/模型执行证据，不宣称创作质量已验收；旧归档同楼重roll仍复用原结果，下一门需新轮次结算。
- 完整1126→1128普通文件SHA仅四版本表面/NEXT、index/workbench、校验和及新脚本/说明10路径变化，无删除或越界；四独立页面bundle、业务源码/规则/测试、四regex、所有旧包与固定β1加载器字节保持。既有dirty和旧删除不处理，不宣称整仓清洁。交付仅本地候选，真实宿主与人类验收仍待完成。

## 2026-10-06 · 蝴蝶大胆构思与感知窗口细化（SOURCE-VERIFIED / MODEL-HOST-PENDING）

- 用户批准“修改吧，提示词可以更长一点”；目标是已发生事实不倒写，未来优先探索延展性、趣味和意外，再核对关键连接，九项组合影响构思而非给传播史贴标签。可感知证据是生活中的真实差异，不是证明整条因果链的司法证物；允许身体、关系、公共景观与环境等窗口，不绑定玩家职业。
- consult/tavern-card-builder/code-quality及A0/A4、提示装配/验证/creative-authority/finish-mode已读；snapshot=2026-08-18，主工程route=code-quality，无设计候选或新宿主接口。沿用用户已确认设计，不重复索取同一授权；当前只修蝴蝶提示路径，不重写系统。
- Gate=Local Fix / Staged Refactor；三段预算：身份/方法/感知及装配≤100差异行，48选项/5离奇档/关注/组合≤160行，规则15对齐≤80行；聚焦测试≤150行，NEXT≤20行。白名单为butterflyProseContract、creativeReferences、butterfly prompt、规则15、creative-references/rules-contract测试及本节；其他源码/规则、schema/检索/存档/遣返/时空/正则/API/版本/依赖/dist/release禁止变更。不打包、安装、调用实际模型、Git或上传。
- 基线25/25通过；1126普通文件SHA已存，7可变路径逐字备份至Temp/eyon-butterfly-prompt-a323d23fcc964464b7c19d406981b53e。失败仅回退本轮差异，保留所有既有dirty。验证：先红后绿、真实提示装配/所选释义/长原文及旧字段保持、全量串行/typecheck/regex/diff与完整SHA白名单；文学质量不能由静态措辞测试证明，下一门为不同实际介入与选项组合的真人模型验收，driver-accepted=false。
- 实现：明确小说创作不是最大概率预测，先大胆构思再核对关键连接；未来可偏离原物用途，原物遗忘或损毁后，人的选择与已变条件仍可延伸。48选项抓手168—204字符、均值193（此前均值115），另细化5离奇档、关注与组合；只投递选中释义，保留既有标签/默认/字段。7种感知写法与独立PERCEPTION块把身体、关系、声音/气味、公共行为与环境作为生活窗口，1—2项为软目标，不绑定职业或原句/原图识别。
- 自动证据：4新增反例先红后绿；聚焦29/29、含旧规则联动35/35；全量串行1118/1118（54.78秒）、typecheck、四regex MATCH与diff-check通过。首次全量发现旧联动测试依赖“可信路径”措辞，保留兼容表达并澄清可信是可能成立而非最常见，不修改其他测试或恢复旧限制；无新文学拒收、重试、API调用或字符裁剪。
- 离线实案装配：导出Ruin-node-origin-c3e85748选中大陆/人物命运/时代回响/荒诞100等，22来源共67257字符与请求逐字相等；作者/方法/感知/选中释义块各一次，完整提示98364字符。没有实际HTTP或模型/酒馆执行证据，不宣称故事质量已验收；旧归档与0.14.30导入包不自动改变。
- 范围：1126→1126普通文件SHA仅本节与白名单6源码/规则/测试变化，无新增删除或越界，dist/release/版本及其余dirty字节保持。生产三段差异52/116/32行，均在预算；测试≤150、本节≤20。完整HEAD默认scope为96路径/4172已知行/2未知项，含既有dirty与旧删除，报告超预算而非整仓绿灯。未构建、打包、安装、上传或写Git；下一门另获打包授权后以多种实际介入测试创作质量。

## 2026-10-06 · 0.14.30本地包 Gate（ARTIFACT-VERIFIED / HOST-PENDING）

- 用户授权“先打包吧，我去测试”；deliveryMode=component、checkpoint，仅新本地酒馆助手脚本JSON与验收说明，不是全卡、安装、模型调用、Git或上传。数字0.14.30、展示β1.9，保留0.14.29和其他旧包；driver-accepted=false。
- consult/component-update/card-pipeline及组件格式、工具适配器、配置与验收门已读；snapshot=2026-08-18，选择ST-A0/A2用于本地helper格式与工程边界，未采用设计候选或改变正则/远程加载/宿主部署，无新增运行库或接口。目标：打入上一节已验证的蝴蝶作者身份与通用机制；红线：业务源码/规则/测试/共享检索/时空/核心/依赖/固定β1加载器/旧包保持；验收：全量/typecheck/regex、生产构建/JIT、六哈希/语法与逐字内嵌、组件负控/重建、校验和和完整SHA白名单。
- 原生适配器已读源码：pnpm build在已核实只有六JS的本仓库绝对dist目录清理重建并移除空JIT探针；node scripts/sync-manifest-hashes.mjs同步六哈希；node scripts/build-tavern-test-loader.mjs核对主/UI/正式预览同源，创建新版本脚本、复制四regex并重写SHA256SUMS。cwd=本仓库、配置=manifest，无dry-run，目标0.14.30预检不存在；不运行package:release或在线加载器生成。未发现同输出webpack watcher。
- 白名单为四版本表面/NEXT、六dist bundle/manifest哈希、SHA256SUMS、新v0.14.30脚本和说明及四regex同字节复制；1124普通文件事前SHA已保存，12个可变文件复制至本轮Temp备份目录。失败保留诊断，仅恢复本轮备份差异，不重置既有dirty、旧包或删除。脚本内嵌runtime/正式UI/API规则，宿主仍需酒馆助手/MVU/原角色卡与既有正则，开发工具不属于玩家安装；真实酒馆/手机/模型质量由玩家下一门验收。
- 结果：串行1114/1114（52.30秒）、typecheck、四regex MATCH、生产构建/四空JIT探针移除通过，既有三体积警告保留。六bundle语法/哈希、全脚本语法、runtime/UI及规则01/15逐字内嵌一次、作者与通用机制标记/旧限制退役、稳定ID与非内容字段保留、组件plan/dry-run/独立重建同字节及缺ID/空正文负控、五校验和通过。Temp校验器首次acorn解析路径有误，改为已安装webpack的依赖解析后通过，不修改被测源码或包；报告留在本轮备份目录artifact-verification.json。新包1865399 bytes，SHA=8761c00bfdc8445c46d081375efa2bd0a0da272610f549dedd81551d811617fa；旧0.14.29 SHA=0252d96d323a893e92fc2fec60860ae32203bef2785249a27d52505bc38345e7。
- 完整1124→1126文件SHA仅四版本表面/NEXT、index/workbench两bundle、校验和及新脚本/说明10路径变化，无删除/越界；其他四bundle、业务源码/规则/测试、四regex、旧包和固定β1加载器字节保持。diff-check通过；完整HEAD既有dirty与旧删除保持，不宣称整仓清洁。未执行实际酒馆/手机/模型/安装/Git上传；交付为本地候选，下一门玩家验收。

## 2026-10-06 · 蝴蝶作者身份与历史分岔权限（SOURCE-VERIFIED / MODEL-HOST-PENDING）

- 用户批准反事实历史小说家身份稿，追加多领域宏大参照，并要求不特殊化神明、统一通用演化机制；墟境/传记身份仅检查并回答建议，不扩大为其他模块改写。consult/tavern-card-builder/code-quality、A0/A4及提示装配/局部修正参考已读；snapshot=2026-08-18，无新增库或宿主接口。
- Gate=Local Fix / Staged Refactor：同一蝴蝶提示路径，生产6文件、测试3文件与本节，目标≤220差异行。白名单为butterflyProseContract、creativeReferences、butterfly prompt、tavernGeneration仅蝴蝶system分支、规则01/15、rules-contract/runtime/creative-references测试及NEXT。既有dirty与旧包删除不处理。
- 目标：实际system与任务提示作者定位一致，离奇程度与范围独立，有据未来可真正改变身份、权力、存续与世界格局；补多领域示例且不变默认结局。红线：保留实际行动/契约/三锚、来源全文、字段/schema/校验/请求数/重roll/归档/时空；不增加文学拒收、截断、评分重试，不改其他模块独立提示、版本或产物，不打包/安装/Git/上传/模型调用。
- 基线：相关7份测试通过；1124普通文件SHA及10份白名单原文已备份至本轮Temp目录。验收：新增反例先红后绿，实际直连与generateRaw兜底截获、用途隔离、全部选中释义和既有协议兼容、全量/typecheck/regex/diff及事前SHA白名单。失败只撤本轮差异，越界或需要数据/运行时重构则停止。
- 自动检查只证明提示装配与权限边界，不证明文案必然有趣；真实模型/酒馆与玩家文学验收仍待执行，driver-accepted=false。旧归档与已有v0.14.29包不自动改变。
- 实现：详细作者身份只有一个源，蝴蝶实际system与同次任务一致；所有对象按实际干预、接触、选择与反馈演化，未来可真正改变身份/关系/权力/功能/存续，不单列神明权限。退役神系本体禁止和未来寿命/组织绝对锁；保留已发生事实、起点身份与世界实现机制。战争/生态/文明/技艺/微小极诞五参照只教转折，不是本轮事实、默认剧情或必走步骤；既有JSON示例先排史稿再排观察窗口，无字段改动。
- 结果：4新增反例先红后绿，两实际装配通道7用途隔离及180偏好组合通过；串行全量1114/1114（57.95秒）、typecheck、四regex MATCH与diff-check通过。首轮1条旧测试仍要求神系不变，已按批准新机制改断言；后续并发全量性能计时失败，独立性能门及串行全量均通过，未改性能预算或检索实现。默认完整HEAD范围检查报告94路径/3985行/2未知行文件，包含既有dirty、旧产物与删除，不能宣称整仓清洁。
- 下一门：玩家用同一真实输入测试实际模型的文学质量；尚未打包、安装、发布或调用模型。墟境/传记system仍偏JSON编译器定位，建议分别设可介入历史故事作者、史料约束溯源作家，但不得沿用蝴蝶分岔权限；本轮不改这两模块独立提示。
- 本轮完整1124→1124普通文件SHA核对仅白名单10路径变化，无新增、删除或越界；dist、release、版本表面、共享检索、时空与其他模块源码字节保持。差异预算为本轮Temp原文比较，不把完整HEAD既有dirty排除后冒称整仓检查通过。

## 2026-10-06 · 0.14.29本地包 Gate（ARTIFACT-VERIFIED / HOST-PENDING）

- 用户授权“好，打包”；deliveryMode=component、checkpoint-package，仅新本地脚本JSON与说明，不是全卡、安装、模型调用、Git或上传。数字0.14.29、展示β1.9，保留0.14.28和全部旧包；driver-accepted=false。
- consult、component-update与card-pipeline及必需适配器/组件格式/验收/发布门已读；snapshot=2026-08-18，routes=component-update/card-pipeline，loaded=ST-A0/A2/A6/B2/D1/D4，无候选采用。目标：同源打入上一节已验证修正；红线：业务源码/规则/测试/共享检索/时空/核心/依赖/旧包/固定β1加载器不再修改；验收：回归、构建、包内源文和六哈希/语法、组件与校验和、完整SHA白名单。
- 白名单：package/manifest/version/正式预览三版本标记、NEXT、六生成bundle/manifest哈希、新v0.14.29脚本和说明、SHA256SUMS.txt及四regex同字节复制。1122普通文件事前全SHA已保存；13个可变文件已复制到独立Temp备份。旧0.14.28 SHA=3c2d39b986b38bf30ca7e12587a6cdbe0b067a14d1b8de88c8722e6c1d5bdd87，新目标不存在；确认dist仅六JS，未发现同输出webpack watcher，不更改现有服务器。
- 原生适配器（源码核对）：pnpm build=webpack生产配置清理重建已确认绝对dist目录并移除空JIT探针；node scripts/sync-manifest-hashes.mjs=同步六哈希；node scripts/build-tavern-test-loader.mjs=检查runtime/UI/正式预览同源，生成新版本脚本、复制四regex并更新校验和。均cwd=本仓库、配置=manifest，无dry-run，碰撞策略新脚本拒绝覆盖、可变生成物事前备份、失败保留诊断并只恢复本轮已备份差异；exit0及输出清单/哈希为成功条件。不执行package:release或在线加载器生成。
- 交付是依赖既有MVU角色卡的酒馆助手脚本组件，不含全卡/新世界书/PNG。runtime、正式UI、API规则已内嵌；宿主仍需酒馆助手/MVU/原角色卡与既有正则，Node/编译工具仅开发使用；不新增远程运行库或区域选择。下一门为玩家真实酒馆与实际模型质量测试；旧已归档结果不自动改写，同楼正文重roll仍复用原蝴蝶。
- 结果：1110/1110（34.13秒）、typecheck、四regex MATCH及diff-check通过；生产构建/4空JIT探针清除通过，既有三项体积警告保留。六bundle语法/哈希、全脚本语法、runtime/UI逐字内嵌、规则15完整内嵌一次、三个新提示与用途过滤标记、组件plan/dry-run/独立重建字节相同及缺ID/空正文负控、五校验和通过。验证程序最初模块解析路径与AST遍历有误，已仅修正Temp验证器并复核，不改被测源码或产物；报告留在Temp备份目录artifact-verification.json。新包1858457 bytes，SHA=0252d96d323a893e92fc2fec60860ae32203bef2785249a27d52505bc38345e7，旧0.14.28字节保持。
- 完整1122→1124文件SHA仅四版本表面/NEXT、index/workbench两bundle、校验和及新脚本/说明变化，无删除/越界；业务源码/规则/测试、其他四bundle、四regex、旧包与固定β1加载器字节保持。既有dirty和旧删除不处理，本轮白名单验证不冒充完整HEAD仓库清洁；未执行实际酒馆/手机/模型/安装/Git上传。

## 2026-10-06 · 蝴蝶事实起点与创作组织调整（SOURCE-VERIFIED / MODEL-HOST-PENDING）

- 用户批准上一轮三处调整。证据：0.14.28已冻结人物命运/荒诞100/幽默/人物关系，却仍生成知识标准传播；第40楼“折拢收好”被结算补成遗留原件；两份纯变量协议因“背景故事: string/check”被保护成真实人物资料。仅蝴蝶消费和同次提示边界，不全面改写世界书检索。
- consult/code-quality、A0及gate/finish已读，library snapshot=2026-08-18、route=code-quality-workflow、loaded=ST-A0；无设计候选采用，无新宿主接口。目标：纯协议不进入检索候选，混合人物/EJS/自然叙事全文保留；创作偏好不制造已完成行动；作者先创作未来历史，再整理既有JSON索引。红线：不增schema/硬文学校验/字符截断/模型调用，不动时空/遣返/Canon/其他模块/版本/产物/历史归档，不打包、Git、上传或安装。
- Gate=Local Fix / Staged Refactor：先资料用途局部修复，再提示组织局部调整；生产4文件合计目标≤200差异行，2份聚焦测试目标≤180行，本节≤20行。白名单butterflyContext、butterfly prompt/proseContract、规则15、creative-integration/rules-contract测试、NEXT。允许源码组织调整，不重写工作流，不新增模块或依赖。
- 基线88/88相关测试通过；1122份文件事前SHA与6份允许文件原文留在当前会话备份，既有dirty/旧包删除保持。先补失败回归，再最小实现；验证聚焦/全量/typecheck/regex/diff及完整白名单SHA。失败只撤本轮差异；越界或需要改变格式/归档语义则停止回Gate。
- Finish Mode验收对象是同一“纸条”失败例的输入边界与写作组织，自动检查只能证明过滤/装配/完整原文，不证明模型一定有趣；真实模型/酒馆和玩家文学验收仍是下一门，driver-accepted=false。现有错误归档不自动改写或删除。
- 实现：纯协议的背景故事string/check/JSON Schema/Zod声明不再触发人物豁免；有叙事值的自然文本、块文本、混合世界设定及明确人物/EJS档案仍原文保留。仅蝴蝶消费端过滤，不修改通用实体识别、provider或语料回执。用导出中827154/894261完整协议原文及受控行动做离线冻结验证，两份均未进候选/请求，共17335字符；不是实际API网络捕获。
- 提示：作者职责在共享背景前澄清JSON容器与叙事任务；同次创作方法置于索引计划前，偏好不制造行动，收好/遗留状态不得倒写；直接变化与未来演变用途分开。接力围绕承接者自己的处境、选择及转用展开，不以逐个纪元巡礼组织篇幅。保留原九项选中释义/三个教学示例、完整来源、既有字段与所有校验门；没有增加语义拒收、强制转折配额或评分重试，模型仍可能犯事实/创作错误，待实测。
- 验证：四项新增回归先红后绿；聚焦107/107，全量1110/1110（33.67秒）、typecheck、四regex MATCH及diff-check通过。1122份普通文件事前/事后SHA仅本节与6份允许源码/规则/测试变化，无删除/越界；dist/release/版本/其他用户dirty保持。完整HEAD默认scope89文件/3772已知差异行/2未知项因既有dirty超预算，不宣称全仓门绿色。未构建、打包、上传、安装或调用真实模型；旧0.14.28导入包不含本轮源码调整。

## 2026-10-06 · 0.14.28本地包 Gate（ARTIFACT-VERIFIED / HOST-PENDING）

- 用户授权“打包我去测试”，component本地脚本交付，不是上传、安装或真实模型调用。数字0.14.28、展示β1.9，保留0.14.27及旧包。consult/A0/A2/D1/D4、card-pipeline与component-update/适配器/验收/发布门、code-quality已读；无新增候选库，driver-accepted=false。
- No Refactor / Local Fix Only：元数据生产≤20差异行，记录/本地说明≤200行；允许package/manifest/version/正式预览三标记、NEXT、六生成bundle/manifest哈希、新脚本/说明、SHA256SUMS.txt及四regex同字节复制。禁止业务源码/规则/测试/依赖/核心/旧包/固定β1加载器/其他dirty变化，不提交或上传。
- 原生适配器源码已核对：pnpm build仅清理重建已确认六JS的绝对dist目录→sync-manifest-hashes→build-tavern-test-loader；不运行package:release。1150文件事前全SHA保存，可变产物备份Temp/eyon-local-01428-3c7d7eff225f48b88137061265aee26a（校验和实际文件名.txt已补备份）。新包不存在，旧0.14.27 SHA=acee3435c3a65ad7e08f15b4a40d37c4b35f33570c10fcd9b9b96f30bc7c2ada。
- 整合已经验证的23/48选项释义、五荒诞档、三个非范文教学例子、精简重试保留风格、API保存/冻结/传输预检及地点正式根名；不增加生成请求/硬校验/字符截断。根因未复现的换包配置/旧事务故障不冒称彻底修复。
- 验收门：全量/typecheck/四regex、生产构建/JIT与六语法/哈希、完整脚本封装/规则内嵌同源、组件导出结构/校验和/旧包与固定加载器保持、事前SHA白名单。后续真实酒馆/手机/模型由玩家测试，离线证据不等于driver-accepted。
- 结果：1106/1106（34.42秒）、typecheck、四regex MATCH、生产构建/4空JIT探针清除通过，既有三项体积警告保留。六哈希/语法与全脚本语法、runtime/UI逐字内嵌、规则15完整一次、组件plan/dry-run/Temp重建字节相同及缺ID/空正文负控、五校验和通过。独立报告在备份目录artifact-verification.json；新包1854008 bytes，SHA=3c2d39b986b38bf30ca7e12587a6cdbe0b067a14d1b8de88c8722e6c1d5bdd87，说明release/0.14.28-本地验收说明.md。未执行宿主/手机/模型/安装/Git上传。
- 1150→1152文件哈希核对：仅四版本表面/NEXT、四bundle(index/genealogy/ruin/workbench)、校验和及新脚本/说明变化，无删除；全部业务源码/规则/测试、其他两bundle、四regex、旧包及固定β1加载器字节保持。完整HEAD默认scope因既有dirty为89文件/3633已知差异行及2未知项超预算，不宣称全仓绿色、不清理旧删除或私人文件；本轮白名单与git diff --check通过。下一门为玩家真实酒馆测试配置/遣返/文风。

## 2026-10-06 · API地址预检与创作释义深化（SOURCE-VERIFIED / HOST-PENDING）

- 用户批准修正v0.14.27自定义API遣返报错，并深化墟境与蝴蝶全部选项；追加要求纳入三个教学例子、明确不得照抄并拆解趣味机制。consult/A0、API-reference/D3和code-quality gate已读，沿用已核对接口，不采用新依赖/宿主API；先冻结写入边界再实施，自动证据不能设driver-accepted。
- 分段边界：API仅凭据、设置、传输、controller钩子与entry；风格仅creativeReferences、ruin prompt；例子仅规则15。测试与本节另计。保留选项/schema/持久化与时空内核，不新增模型请求、校验字段、传播配额、字符硬切、自动配置继承或失败后强行返程；不改版本、产物、导入包、Git/上传/安装，不调用真实模型。
- 空地址显式保存/应用全部不能覆盖已保存设置；新遣返在冻结前核对实际蝴蝶模块地址，失败保留输入框与原楼、不发请求。传输端错误中文化且不输出密钥。已有结果同楼复用/正文重roll不走新冻结预检。用户确认地址已填已保存，后又反馈删遣返楼重新遣返成功；尚未复现“已保存非空→运行时为空”的根因，不能冒称修复全部遣返故障。
- 核对换包边界：API设置按当前脚本ID存取；本地导出稳定ID但携带data={}及export_with.data=true，实际导入是否覆盖设置需要宿主证据。待结算快照不保存API凭据，生成时读取当前设置。删除楼后新事务成功可支持旧事务/时序影响的假设，不能证明快照保存了空地址，亦不能证明空行识别错误。
- 墟境23个选项逐项写作抓手，完整所选释义进入提纲与扩写，末尾短回看；补上精简扩写重试原本漏掉creativeReferences的真实路径。蝴蝶48个离散选项、5档荒诞与关注对象均增加具体演化释义，仅发送当前选择。保持风格软参考，不要求模型输出解释、评分或新字段，不赋予“永久记忆”。
- 规则15增加孩子成圣、后代战时技术、金鸟笔记转为军旗三个例子，明确不是当前事实/默认剧情。教学重点为后来者自主目标、转用/误读/重新赋义、因果距离与自然感知窗口，不强制换人/扩大尺度/复制结局；实际prompt中例子只装配一次。
- 回归1106/1106（34.24秒）、typecheck、四份regex MATCH、diff-check通过。新检查先红后绿；全量发现旧设置测试曾用空地址显式“应用全部”，更新为先断言拒绝空保存、再用有效夹具验证模块继承，默认空配置读取仍保持。新增同楼复用/重roll预检测试验证只检查一次、不重冻结，旧记录revision保持。
- 本轮哈希基线437个rg非忽略文件，新增1测试、修改15源码/规则/测试/NEXT，无基线文件删除；该清单不是含忽略项的全盘审计。完整HEAD默认scope含既有产物、旧包删除和39未跟踪文件，84文件/3544已知差异行及2未知项（写本节前）超预算，不作全仓绿色、不清理用户dirty。仅本轮白名单变化，旧v0.14.27包SHA仍acee3435c3a65ad7e08f15b4a40d37c4b35f33570c10fcd9b9b96f30bc7c2ada，不含本轮改动。
- 下一门：如另行授权先构建/打本地包，再在真实酒馆核对换包前后配置、遣返事务与文学效果；当前没有真实宿主/手机/模型证据，driver-accepted=false。不能以离线释义覆盖测试保证文学质量或跨版本时序。

## 2026-10-06 · 地点根名称补全（SOURCE-VERIFIED / HOST-PENDING）

- 用户批准修正地点参考的“大陆”为“阿斯塔利亚大陆”。Local Fix / Local Fix Only：地点索引读取时仅补全无父级且完全等于“大陆”的根，以及显式回退路径首层；下级路径随之使用正式名称。原数据ID/父级、其他大陆名、带方位名、子级同名、循环/缺父校验保持，不写回MVU/世界书或旧档，不迁移旧自定义草稿。
- consult/library（snapshot2026-08-18）A0三开门已确认，code-quality/embedded-ui及C2内容数据链已读；未采用向量候选或改宿主API。预算≤80差异行，仅ruinGeography、creative-references聚焦测试及本节NEXT；禁止版本/规则/样式/检索算法/依赖/产物/包装/Git/上传变动，失败只回退本轮补丁。
- 基线19/19通过；两既有用例与两新增完整名称/原文不变/去重边界用例先红（4失败），再修复。验收为聚焦地点与地域称谓检索、类型检查、完整diff/scope；实际酒馆待测，driver-accepted=false。本轮不重打0.14.27包，已交付旧包保持字节。
- 结果26/26聚焦（含地域称谓/布局）与typecheck、diff-check通过；生产9差异行、地点测试35差异行，未改其他生产模块/版本/产物。完整HEAD scope仍包含之前源改、构建产物、私有文件/旧包删除和未知字节，超Local Fix全仓门，不宣称全仓绿色或清理用户dirty；0.14.27脚本SHA仍acee3435c3a65ad7e08f15b4a40d37c4b35f33570c10fcd9b9b96f30bc7c2ada。

## 2026-10-06 · 0.14.27本地测试包（PACKAGED / HOST-PENDING）

- 用户明确授权打包测试，保留β1.9展示名，数字版本0.14.27以新文件避免覆盖旧包；checkpoint/component交付，仅整合已批准的蝴蝶/遣返草稿与姓名正则，不装整卡或新增世界书条目。
- consult/A0/A2/D1/D4、card-pipeline/适配器/配置/发布门与component-update、code-quality已读；按A0分离源码、产物、真实酒馆与Git门，不采用额外库候选。禁止安装、模型调用、提交、上传及改固定β1加载器；driver-accepted=false。
- 原生适配器：仓库根pnpm build（读src/rules，重建已确认仅六JS的dist，移除空JIT探针）→node scripts/sync-manifest-hashes.mjs（更新manifest六哈希）→node scripts/build-tavern-test-loader.mjs（新v0.14.27脚本、四原regex镜像、SHA256SUMS）。无dry-run接口，源码已读，写入清单已审；不运行会改自动更新交付的package:release。组件验证在Temp独立检查，不混入角色卡。
- 本轮白名单：四版本表面、NEXT、六bundle/清单哈希、新脚本与本地说明、当前release/regex同源复制及SHA256SUMS；1117文件基线哈希已记录并备份可变产物。保留其他用户dirty与全部旧包；本地包内置runtime/UI/规则，宿主提供Tavern Helper/MVU/原卡，正则需手动替换原项，不要求玩家安装开发工具。
- 验收目标：全量/typecheck/四regex、构建JIT/六语法与哈希、导出脚本结构/内嵌源码同源/正则标题与校验和；文学质量及真实酒馆/手机导入时序等待玩家测试，不宣称自动验收。
- 结果：全量回归exit0、typecheck、四regex MATCH；生产构建移除4空JIT探针，三条既有体积警告；六bundle哈希/七语法、runtime+UI逐字封装同源、旧脚本非版本元数据保持、两组件plan/dry-run/Temp同字节/缺ID负控、四regex镜像及5校验和通过。展示名位于UI而非被tree-shake的runtime，诊断断言已按实际所有权修正。
- 新包1807017 bytes，SHA=acee3435c3a65ad7e08f15b4a40d37c4b35f33570c10fcd9b9b96f30bc7c2ada；姓名正则SHA=c18a3b497cd23668629fddce36e671160a44b6a92a2b85d325e20ed772838cef。独立验证报告留Temp/eyon-local-01427-090327414bb64a57a2654eb084ef0079/artifact-verification.json，交付本地说明；来源修复不再未构建，但下方历史记录保留。

## 2026-10-06 · 对话框姓名固定（SOURCE-VERIFIED / HOST-PENDING）

- 用户批准仅固定伊雍专属对话框的中文标题。Local Fix Only / deliveryMode=component：库内与作者目录两份原正则仅将标题`<h3>$1</h3>`改为`<h3>伊雍</h3>`；匹配表达式、组号、情绪、对白、CSS、头像、ID、显示目标与深度逐字段保持。
- consult/A0、render-regex、component-update、code-quality流程已读；library snapshot2026-08-18，A0/A5/A6/A2/B2，无候选采用。沿用card RegexScriptData格式，不新增宿主API或提示词；真实酒馆版本/导入/渲染待验。
- 基线四份regex MATCH；新增5项中3项先红，修复后5/5通过。12个完整替换与显示/提示/placement/深度边界夹具通过，regex结构及组件validator无警告；两份来源原SHA均2fa224b078e8fd9b96f399ee91d92404561f2e45a84d51c8da48680d468b1c5f，修后同源，除标题外完全等值。
- 本轮预算≤90差异行，仅两份正则、60行聚焦测试及本节；保留之前蝴蝶修复和全部用户dirty。完整HEAD scope含既有改动/私人未跟踪/旧release删除，局部门超限且有未知字节项，不宣称全仓绿色；不清理这些文件。
- 未构建、打包、安装、提交、上传或改版本，旧release及β1.9美化合集不覆盖。玩家须替换现有对话正则才生效，脚本自动更新不替换正则；真人验收仍待办，driver-accepted=false。

## 2026-10-06 · 蝴蝶演化与遣返草稿修复（SOURCE-VERIFIED / HOST-PENDING）

- 驾驶员明确授权“改脚本、规则文档，解决问题”。目标：九项偏好保留各自作用并精简重复表述，兼容围绕主角与跨人物转用/碰撞；证据目标1至2项，不改既有1至4项协议；输入框最后行动完整进入冻结、检索与结算，修复无标点换行遣返误判。
- consult/A0、code-quality与API-reference流程已读，library snapshot=2026-08-18，无设计候选采用。不新增宿主API，仅沿用本地已核对的串行发送器/内部冻结接口；真实酒馆版本与时序本轮未复验。
- 两组 Local Fix 阶段：草稿识别/候选接线生产≤80行；动态提示/九项语义/规则15生产≤160行；测试≤180行，NEXT≤20行。允许 commands、butterflyContext、creativeReferences、butterflyProseContract、butterfly prompt、规则15及聚焦测试。禁止schema/持久化/依赖/时空内核/核心/正则/加载器/版本/历史包变动，不新增调用、重试评分、硬字段或字符截断；不打包、安装、Git或上传。
- 基线24/24聚焦通过；实际失败点是trimEnd删掉独立指令换行，以及建楼前草稿只在请求原文而不在检索候选、空行动门早于草稿。先补红测试，再局部实现、全量/typecheck、完整diff与scope核对。失败只回退本轮差异，保留既有NEXT及旧release删除/私人文件。
- 验证：新增四项先红后绿；聚焦114/114，全量1090/1090（33.76秒）、typecheck、四项regex MATCH、diff-check通过。五档/九项独立释义保留，荒诞提示最小长度测试由130改为100以允许去重，不改运行时字数门；旧1/2/4条证据原文均被schema完整接受。没有真实模型/酒馆/手机测试，不冒称文学效果或时序已验收。
- 本轮生产：草稿10差异行；提示/规则65差异行；测试103差异行，共11份源码/规则/测试文件及本节NEXT。完整HEAD scope仍含原有NEXT、旧release删除及35份私人未跟踪文件，超过局部预算且有未知字节项，不宣称全仓scope绿色；未修改这些用户文件，也未生成产物。只核对本轮白名单差异，不清理旧dirty。
- 下一门：源码自动验证后等待玩家在真实酒馆/模型复验。文学惊喜不由离线测试保证，driver-accepted=false；同一遣返玩家楼重roll继续复用已有结果，删除玩家楼后按钮才新结算。

## 2026-10-05 · β1.9发布 Gate（PUBLISHED / HOST-PENDING）

- 交付闭环：版本同步后1085/1085全量（42.96秒）、类型/四regex、生产构建/JIT、六入口哈希/语法、两脚本组件plan/dry-run/Temp同字节/三负控、runtime/UI/核心/四regex同源及8校验和通过。离线0.14.26包1805735 bytes，SHA=4a1635b426e57c9d563c3df66548d97e84f8a3a8c814cd1387b9542437afff37；固定β1代码和旧0.14.25包字节保持。静态208文件高危0/中等83（HEAD75），新增8项是已转义UI模板及镜像，逐处复核登记，不误称计数基线绿色。
- Git/分发：119份白名单暂存字节/UTF-8/隐私检查通过、无删除，生产b59f83352fc05fe0a16ac84825db04bfc32802a1已推送main；本轮SHA仅15份版本/产物/公开说明/NEXT改变、无文件缺失。GitHub raw/jsDelivr含实际loader参数35/35 HTTP 200+哈希通过；仅purge本仓库manifest/index/workbench与新离线包四缓存。报告Temp/eyon-beta19-1791202787489/distribution-final.json。公开状态补记后单独文档提交；不改已验证产物。真实宿主/手机/模型待玩家复验，driver-accepted=false；从β1.8升级必须手动替换核心和原蝴蝶正则，不自动修旧污染。
- 用户明确授权“上传吧，这是β1.9版本”。发布现有0.14.25功能，不改业务逻辑；展示β1.9、内部协议0.14.26，保留本地0.14.25及全部旧包。仅GitHub main推送，不创建tag/Release，不安装或调用真实模型。
- consult/A0/A2/D1（快照2026-08-18）、card-pipeline/配置/适配器/发布门、code-quality gate、security/D6已读；不部署真实酒馆，D4不采用。技能使本轮将源码、打包、Git/CDN分发与真实宿主验收分门，不扩大功能。No Refactor / Local Fix Only：元数据生产差异≤20行，公开版本/安装/说明文档≤200差异行；原业务功能仅发布此前批准的累计差异，完整HEAD含旧dirty的局部范围门不作绿色声明。
- 红线：不上传NEXT、私人介绍、玩家世界书/聊天/绝对路径/密钥、旧本地测试包/杂项，不暂存既有旧release删除，不删除或reset用户文件。版本、README/INSTALL/RELEASE_STATUS、新公开说明、六bundle/manifest、当前离线脚本/固定β1说明与校验和/核心原文，以及已批准src/rules/tests与两蓝图文档构成写入/暂存边界。
- 事前全文件SHA已记录，备份在Temp/eyon-beta19-1791202787489；HEAD与远端main均8d488e2，暂存为空，新0.14.26路径不存在。基线全量1085/1085（43.22秒）、typecheck、四regex MATCH通过；固定loader代码及β1 JSON content须逐字保持。失败留证据并停止推送，不拉取/合并/force覆盖远端变化。
- 原生适配器已读：pnpm build→sync-manifest-hashes→build-tavern-test-loader→build-auto-update-loader；最后一步允许更新固定β1说明/SHA，但content及extension/auto-loader.js必须保持。核心使用0.14.22已确认原文逐字副本；没有整卡/PNG/绑定世界书装配。宿主仍需酒馆助手/MVU与原角色卡，自动加载器只下载本仓库校验后的runtime/UI。
- 验收：全量/类型/正则、生产构建/JIT、六哈希/语法、两个脚本导入结构与来源、核心/正则同源及校验和、安全形状与发布暂存白名单。推送后复核远端ref、GitHub字节及实际loader参数URL/CDN；只刷新本仓库必要CDN缓存。网络证据不替代真实酒馆/手机/模型，driver-accepted=false；发布授权独立成立。

## 2026-10-05 · 0.14.25蝴蝶控制台本地包 Gate（PACKAGING-AUTHORIZED）

- 交付ARTIFACT-VERIFIED / HOST-PENDING：新脚本1805735 bytes，SHA-256=22081db15b53f65f80f5419e41f6615e328692938b1bcc5653514b1d3a0c188b；说明release/0.14.25-本地验收说明.md。35/35相关回归、typecheck、四项regex、build/JIT、六bundle语法/manifest哈希、完整脚本语法、内嵌runtime/UI、四版本面、五release校验和及稳定元数据通过。组件plan/dry-run无写、Temp重建字节一致、validator及坏字段/空正文/整卡负控通过；既有三项体积警告保留，未重跑全量。git diff --check通过。
- 事前完整SHA核对本轮只有四版本面/NEXT、index与workbench两bundle、新脚本/说明/SHA256SUMS变化，无删除；UI业务源码、测试、其余四bundle、全部既有release/核心/四正则/固定在线加载器不变。旧0.14.24SHA保持。不冒称含旧dirty的全仓审计通过；上一轮离线桌面/800/320px日夜证据沿用，真实酒馆/手机/模型/玩家验收待办，driver-accepted=false。未上传/安装/Git/真实模型调用，下一门为玩家只启新脚本验收。
- 用户明确要求打包，deliveryMode=component，仅新增本地Tavern Helper脚本JSON与验收说明，不整卡、不安装、不Git/上传/模型调用；数字0.14.25，显示β1.8保留。收入已验证的短标题/短选项、两句组合提示及三个主题圆角卡片，不再改业务源码、提示词、检索、世界书或正则。
- consult/A0、component-update与card-pipeline已读，snapshot2026-08-18；选A2导出结构及D1内嵌加载边界，无设计/动画候选采用。目标是原样内嵌最新生产runtime/UI；真实酒馆、手机与玩家验收另门，driver-accepted=false。
- 事前1111文件SHA已记录，四版本面/NEXT/六bundle/SHA256SUMS备份在系统Temp/eyon-pack-01425-1791202258111；旧0.14.24脚本SHA=97379ae28b354d04f7549fa62bb12849d0ddb78fd569dbc4ecda191dbfd44762。允许四版本面/NEXT、原生六bundle/manifest哈希、新0.14.25脚本/说明及SHA256SUMS；既有其他release、固定在线加载器、四正则复制均须字节不变，无删除。
- 适配器源码已核实：pnpm build→sync-manifest-hashes→build-tavern-test-loader，分别重建六bundle/JIT、六哈希、新版本脚本及四正则镜像/五校验和。新版本路径事前不存在；不运行package:release（避免改变固定在线加载器）。验收为35项相关回归/类型/正则、构建、六bundle与脚本语法、完整内嵌来源、版本、导出格式、组件plan/dry-run/重建/负控、旧包/白名单核对。

## 2026-10-05 · 蝴蝶选项易读与组合提示 Gate（WRITE-APPROVED）

- 交付SOURCE/BUILD/PREVIEW-VERIFIED：短标题/短展示值与底部两句组合提示已接线，最长组合≤120字符由短语自然拼成，不靠截字；提示只用本地refs派生，不写入存档/模型。三组各三项、语义区域/编号章头/15px圆角与轻量主题色区分，传奇选项归阅读体验；桌面三列，800px两列加全宽阅读卡，320px纵排，无折叠或额外说明。
- 自动证据：新增逻辑先红（3个失败）后绿，最终聚焦8/8、相关35/35；中文组字/长文本完整保存、焦点/滑块节点保持、原值与模型提示不变、预设/随机/组合提示、语义卡片均覆盖。typecheck、原生build/JIT、六bundle语法/manifest哈希与diff-check通过；既有3项体积警告仍在，未冒称全量回归。生产第一步91行≤180，第二步52+34=86差异行≤160。完整HEAD默认范围门161文件/9638已知差异行（含原有dirty、记录写入前）超限，不能宣称全仓审计通过；本轮1109文件SHA核对仅三UI源/两测试/NEXT、ruin与workbench两bundle/manifest变化，无删除，其他业务源码、版本与所有release不变。
- 离线生产预览：桌面三卡各327.4px宽/381px高，均15px圆角；800px与320px无卡片或提示横向溢出，320px卡/提示client/scroll均242px，提示12px。夜间卡片为深紫灰、文字rgb(240,234,241)，提示背景rgb(50,43,57)；下拉/预设/随机/键盘滑块/连续中文及底部提示已观察。Temp备份目录保存desktop与mobile-dark截图，测试方案、日间主题和viewport恢复，临时tab关闭。此前设置页短暂切回/驱动定位失败后稳定重定位成功，只作离线UI支持证据，不冒称真实酒馆/手机/模型验收，driver-accepted=false。
- 构建UI身份：dist/workbench.js SHA-256=fdc65f353e28c112af58a6786e7426c4ffe5c40ff4fd8a45c40387eafb88ac8e；manifest仅哈希变化，数字0.14.24/展示β1.8不变。现有0.14.24导入包仍为97379ae28b354d04f7549fa62bb12849d0ddb78fd569dbc4ecda191dbfd44762，不含本轮UI；本轮未打包/上传/安装/Git/真实模型调用。下一门：另行授权本地打包，再在酒馆/真实手机验收日夜、中文输入、确认与遣返流程。
- 追加授权：用户要求同时细化三个模块美化。本轮仅在原UI边界将影响重点/历史发展/阅读体验改为可辨识圆角卡片、编号章头和主题内轻量色调，传奇感归入阅读体验，使三组各三项；不新增说明/折叠/调用/字段，不动交互。重新consult路由仍为embedded-ui与C3/D7（已完整读取），无设计/动画候选；沿用现有token、桌面三列/窄屏单列，仍遵守第二步≤160生产差异行，不把授权扩为其他模块。
- 用户要求短标题/短选项，提示集中在面板最下方，并随组合更新；追加要求解释也只需一两句话。Finish Mode只解决这个可见问题，不顺带改生成质量/规则。目标：九项原值仍提交，展示用短语解释，底部两句组合提示只描述可能的风格，不预测具体剧情。波及范围保留原标签与选项。
- consult/A0、embedded-ui C3/D7与code-quality gate/finish已读，snapshot2026-08-18，无设计或动画候选采用。界面是既有Shadow DOM控制台；refs仍是轮次草稿，提示是本地只读派生视图，不持久化、不投递模型、不新增调用。中文组字、焦点、滑块、500ms保存、确认/遣返、上下文切换/清理保持。
- 结构决策Local Fix，执行Staged Refactor（仅UI展示边界的两步功能改动，不是业务重构）：①短展示词典/只读组合派生≤180生产差异行；②既有控件接线/主题样式≤160生产差异行，测试另计。允许src/ui/butterflyReferencePresentation.ts、butterflyWorkbench.ts、creativeWorkbench.css及相关测试/NEXT，原生构建六bundle与manifest哈希另计；禁止core创作参数/提示词/规则/schema/工作流/运行时/版本/正则/世界书/已有release/固定加载器，不打包/上传/安装/Git/真实模型。
- baseline：现有19/19相关回归通过，事前1109文件SHA及对应UI/CSS/测试/NEXT/构建备份在Temp/eyon-butterfly-copy-1791200908789。无删除；若存储值/模型提示发生漂移、组字节点被替换、检查需扩到业务层或超预算，停回Gate，只对照备份撤本轮差异。
- 验收：每项每选项均有短展示与解释，raw option value不变；底部提示响应下拉/预设/随机/滑块/中文最终输入，不触发额外保存/模型调用或重建正在编辑的节点。新回归先红后绿、既有UI/创作/访问回归、typecheck/build/六bundle哈希语法/diff与白名单核对；离线生产原型桌面/320px、日夜、长中文和组合切换。真实酒馆/手机待玩家，driver-accepted=false；本轮无新导入包。

## 2026-10-05 · 0.14.24本地布局检查点包（ARTIFACT-VERIFIED / HOST-PENDING）

- 新包已生成：release/酒馆助手脚本-伊雍历史工作台-v0.14.24.json，1799829 bytes，SHA-256=97379ae28b354d04f7549fa62bb12849d0ddb78fd569dbc4ecda191dbfd44762；说明release/0.14.24-本地验收说明.md。12/12相关回归、typecheck、4项regex MATCH、原生build/JIT、六bundle语法与manifest哈希、完整脚本语法、runtime/UI逐字内嵌与五校验和通过；组件plan/dry-run/Temp重建字节一致、validator及坏字段/整卡负控通过。既有3项体积警告保留；本轮未重跑全量1079项，0.14.23上一轮全量通过不冒称为本轮。
- 完整事前哈希显示本轮仅四版本面/NEXT、index与workbench两bundle、新包/说明/SHA256SUMS变化，无删除；CSS/全部测试/其他四bundle/四正则/核心/固定在线加载器/全部既有release字节不变，旧0.14.23的aee74edc5ac87a2681e9a87ec1378c300db68c8f43d449105cda8d310edf98b3保持。git diff --check通过；不宣称含既有dirty的全HEAD审计通过。上一轮桌面269.625/629.125px与390px原型证据仍仅为离线预览。真实酒馆/手机/玩家验收待办，未上传/安装/Git/模型调用，driver-accepted=false。
- 用户明确要求打包：component模式，仅Tavern Helper脚本JSON及验收说明；不是整卡/公开发布。数字版本顺延0.14.24，展示仍β1.8，整合既有0.14.23修复与已完成的电脑版30:70布局，移动源码不再修改。
- consult/A0及component-update/card-pipeline规范已读，路由snapshot2026-08-18；本次选A2导入结构与D1内嵌/加载边界，无设计候选采用。目标：新包准确内嵌生产源码；红线：不改业务逻辑、正则、世界书、固定线上加载器，不删除旧包/用户dirty，不上传/安装/Git/真实模型调用。下一门是真实酒馆导入与玩家验收，driver-accepted=false。
- 适配器：pnpm build消费现有webpack六入口，仅重建dist六bundle并做JIT检查；node scripts/sync-manifest-hashes.mjs仅更新manifest六哈希；node scripts/build-tavern-test-loader.mjs消费manifest与正式预览，创建release/酒馆助手脚本-伊雍历史工作台-v0.14.24.json，复制现有四正则并更新SHA256SUMS。不存在dry-run，源码已核实；拒用package:release，避免改固定自动加载器。新包事前不存在，旧0.14.23已记录SHA，相关可替换产物已有Temp备份，失败保留证据并不扩大范围。
- 本轮写入白名单：package.json、src/core/version.ts、manifest.json、prototype/workbench-runtime.html、NEXT.md；dist六bundle；新0.14.24脚本/说明及release/SHA256SUMS。四正则复制须字节不变，其余全部以事前1107文件SHA为准，无删除。构建输入的业务源码均已完成，不从旧包倒灌源码。
- 验收：相关12项UI回归/类型/现有正则检查、生产构建，版本与六哈希/脚本语法/完整内嵌来源/导入元数据/旧包保留/五校验和/白名单检查。脚本内嵌runtime+UI，酒馆助手/MVU为既有宿主依赖；无需新的玩家依赖安装。已验的离线桌面3:7与窄屏切页不等于真实酒馆、真实手机或模型验收。

## 2026-10-05 · 电脑版墟境分栏比例（WRITE-APPROVED）

- 交付状态SOURCE/BUILD/PREVIEW-VERIFIED：CSS仅一处值改为minmax(0,3fr)/minmax(0,7fr)，旧360px下限退役；全部移动样式逐字不变。原断言先红后绿，相关12/12、typecheck/build/JIT/diff-check、六bundle语法与哈希通过，既有三项体积警告保留。
- 生产构建原型桌面实测269.625/629.125px（精确0.3/0.7）；390px浏览器仍单列且编排/阅览可切换，无卡片横向溢出，测试临时tab已关闭、viewport已复原。这不是实际酒馆/手机验收，driver-accepted=false。未打包/上传，之前0.14.23导入包不含本次比例改动。
- 原生独立ruin入口也消费同一CSS，dist/ruin.js纳入对应生成产物范围；最终完整事前哈希只有CSS/布局测试/NEXT、workbench/ruin两bundle与manifest变化，index字节不变，无删除、版本/正则/release变化。生产2差异行、测试2差异行；全HEAD含旧dirty仍超默认局部门，不能宣称全仓scope通过。
- 目标：只将生成设置/史稿阅读的桌面两列由40/60与360px下限改为30/70；移动820px容器切页、草稿/刷新/主题/按钮与其他模块不动。Local Fix Only，CSS一行与原布局断言，生产/测试合计≤10差异行；NEXT及原生构建产物另计。
- consult/A0、embedded-ui C3/D7（snapshot2026-08-18）、code-quality gate已读，无新增设计/依赖/API。用户明确授权本次比例修改，不再重复问批准。事前布局5/5通过；全文件哈希与CSS/测试/NEXT备份在会话记录Temp/eyon-ruin-ratio-*。
- 验收：比例断言先红后绿、相关UI测试/类型/构建，浏览器实测3:7与窄屏切页；真实酒馆/手机待用户，不标driver-accepted。仅CSS/测试/NEXT、dist/index与workbench及manifest哈希允许变化；不改版本、不覆盖已交付包、不打包/上传/安装/Git。不删除，失败只对照备份撤本轮差异，越界停下。

## 2026-10-05 · 0.14.23蝴蝶偏好与原面板交付（SOURCE/ARTIFACT-VERIFIED / MODEL-HOST-PENDING）

- 仅蝴蝶消费边界追加focus/domain检索，偏好不强制演员；纯变量更新协议与史料隔离、混合/EJS人物原文保留。结果增加大陆枚举；完整证据在前、本轮参考在后，现代投递移除兼容dice.scope但旧冻结/旧方案保持。无新字段/调用/文学拒收/字符截断，返程与Canon内核不动。
- 指定原正则ID/全部flags/depth不变，实际范围使用第2捕获，去掉假影响层级；七个完整文本捕获不越过下一面板。用户原文件、仓内镜像和release镜像逐字相同，其他三个正则及世界书核心不变，没有新增条目。
- 新回归先红后绿6/6，全量1079/1079（33.82s）；typecheck、4项regex MATCH、diff-check通过。正则位置/目标/深度离线5/5；component plan/dry-run/validator及坏格式负控通过；原生build/JIT、六bundle与完整脚本语法、六manifest哈希、五校验和、runtime/UI逐字内嵌通过。既有3项webpack体积警告保留。
- 800/320px离线浏览器预览四节及尾部完整、无横向溢出、正确显示大陆。驱动日志有一条MutationObserver错误；面板不含脚本，预览正常，但未定位该驱动/页面错误，不冒称真酒馆无日志错误。UI仅沿用原圆角紫色风格，无新增设计/动画。
- 全HEAD范围156文件/9298已知差异行/4未知项包含先前dirty，超默认局部门，不宣称全仓scope通过。本轮1104文件事前哈希仅白名单变化、无删除；生产三阶段差异30/20/4行均≤80，新增测试148行。备份系统Temp/eyon-butterfly-01423-1791196173302，保留旧包、固定在线加载器和其他用户改动。
- 原生build→sync-manifest-hashes→build-tavern-test-loader；本地数字0.14.23、显示β1.8。脚本1799833 bytes，SHA-256=aee74edc5ac87a2681e9a87ec1378c300db68c8f43d449105cda8d310edf98b3。说明release/0.14.23-本地验收说明.md；未上传/安装/Git/真实模型，driver-accepted=false。下一门：只启新包、原正则替换，验偏好/范围与返程重roll；既有归档不自动改写，文学质量仍需驾驶员实测。

## 2026-10-05 · 蝴蝶偏好接线与原面板修正 Gate（IMPLEMENTATION-AUTHORIZED）

- 目标：关注对象/领域进入蝴蝶检索而不强制演员；结果支持大陆范围；资料在前、本轮创作参考在后，旧兼容骰子不再盖住新方案；只修改原蝴蝶正则，纠正范围/骰子栏错位。不新增正则或世界书条目。
- 工程选择：三个已批准 Local Fix 阶段（检索消费、提示词/范围、原正则），每阶段生产改动≤80行；若超出返回 Gate，不扩大成全检索重写。测试/版本/产物另计。事实/年龄/Canon/完整行动、旧冻结兼容和遣返事务不变，无新字段、依赖、调用、评分重试或字符切正文。
- 证据：0.14.22导出中九项偏好已冻结，但focus未进入query；大陆不在结果枚举；变量更新协议混作史料；原面板把第1捕获（骰点/顺势演化）标为范围，第2捕获（范围）标为影响层级。
- 范围：butterflyContext、butterfly prompt/schema、规则15、聚焦回归测试、指定正则与已有两处镜像、版本元数据及原生生成产物。禁动其他三个正则、玩家世界书、时空内核、固定在线加载器和历史包；不提交/推送/安装。原始脏改动以本轮1104文件哈希快照隔离，授权文件已备份到会话记录的临时目录，无删除计划。
- 基线：蝴蝶/创作参考/规则88/88通过，原四项regex MATCH。验收：先红后绿、全量/typecheck/正则管线/构建与哈希、组件dry-run；真实酒馆与模型输出效果仍待玩家，不标driver-accepted。
- Skill receipt：TavernWeave A0/A2/A5/A6/B2（离线导航快照2026-08-18）、code-quality audit/gate/finish、regex及component规范。沿用现有Tavern Helper脚本和ST display正则导出契约，无新增宿主API或flag，真实宿主版本未复验。

## 2026-10-05 · 0.14.22剩余规则修正交付（SOURCE/ARTIFACT-VERIFIED / MODEL-HOST-PENDING）

- 收入此前未打包的墟境/任务/蝴蝶规则重构；本轮纠正传记年龄/长寿边界和文学软自评、宗族未知生年处理，同步03/05/06/08/09/10/13/14。保留既有schema、检索、MVU/返程内核、传记骰表数据与特殊谱系，不新增字段/调用/字符截断。
- 新增契约先红后绿；聚焦9/9，全量1073/1073（39.74s），typecheck、4项regex MATCH、diff-check通过。build/JIT、六bundle及完整脚本语法、六manifest哈希、五release校验和、runtime/UI逐字内嵌、稳定元数据与component plan/dry-run/validator及空正文负控通过；既有3项webpack体积警告。
- 原生build→sync-manifest-hashes→build-tavern-test-loader，仅新本地0.14.22，展示β1.8保留；未运行package:release，固定在线加载器及旧包保持。脚本1797612 bytes，SHA-256=0337fbdc7ae27f84af0974bf19bc4381c7430eb0a2d945453bd560066e0b656d。配套核心原文与当前源逐字相同（23257 bytes），须替换原世界书条目，不新建重复核心。
- 完整HEAD范围152文件/9069已知差异行/4未知项（含先前dirty）超默认局部门，不宣称全仓scope通过；本轮事前1100文件哈希核对29个白名单变动，无越界/删除，分阶段预算生产48/200、文档119/250、测试147/250通过。备份与numstat证据位于Temp/eyon-remaining-rules-01422-1791194120121。
- 交付说明release/0.14.22-本地验收说明.md；未安装、未真实模型/宿主/手机验收、未Git/上传。大陆结果枚举和偏好检索边界仍未解决，driver-accepted=false；下一门只启新包，验收安静传记、未知/明确生年、特殊谱系、创作偏好及按钮返程/重roll流程。

## 2026-10-05 · 剩余规则一致性修正与0.14.22本地包（WRITE-APPROVED）

- 驾驶员批准“找到问题后一并修改，然后打包”；deliveryMode=component，只交付本地helper-script、配套核心原文副本与验收说明，不组装角色卡、不安装、不调用真实模型、不Git/上传，旧包及固定β1加载器保留。
- library snapshot=2026-08-18；consult/A0、code-quality-workflow及component-update已读，路由A0/A2/A6/B2用于组件交付与格式边界，无新目录方案/依赖。先前源码重构一并入包，展示β1.8保留，数字版本四面同步0.14.22。
- 分门Local Fix：传记规则/实际提示纠正年龄算式和长寿例外；文学elementChecklist保留既有字段但作为诚实软自评，不再因false拒收。宗族无可信出生/实际年龄锚时允许unknown，保留明确日期、年龄反推、低权约年与特殊谱系；不新增字段、不强推未知年份、不按字符切正文。
- 预算：生产6文件≤200差异行；03/05/06/08/09/10/13/14文档≤250差异行；3既有测试及1新契约测试≤250行；版本四面、NEXT/说明另计≤120行，构建产物另验。禁止修改检索实现、MVU/返程内核、输出schema、依赖、在线加载器和其他dirty文件；新增错误/状态迁移即停下复审。
- 事前专项134/134通过；1100文件完整哈希基线及本轮允许文件备份位于Temp/eyon-remaining-rules-01422-1791194120121。回退只撤本轮差异，不reset用户已有修改。验收为先红后绿、全量/类型/正则、原生构建与JIT/语法/哈希/组件校验、增量范围复核；真实模型/酒馆与手机仍待驾驶员验收，driver-accepted=false。

## 2026-10-05 · 墟境规则重构完成（SOURCE-VERIFIED / MODEL-HOST-PENDING）

- 重构11/15创作规则与12现行交接；索引及开发契约同步当前流程。实际butterfly装配移除03/05完整技术说明，旧RuleSet字段兼容保留；原文只投递一次，sourceIndex全文不切。静态规则文本由25236字符降到5626（约少78%，不是整个请求/token预算）。
- 清退强制利益摩擦、压力/反转模板、固定范文、规模绑文风及当代人物一刀切排除；恢复提示同样改为事件本身的动作/关系/发现。九项偏好先寻找可融合的可信路径，具体事实冲突仅局部退让；协议、日期/年龄/身份/赎出与完整原文约束保留，不加文学评分拒收或模型调用。
- 伊雍核心仅同步骰表、入口、货币兜底与原文召回说明；21个EJS代码块逐字不变。01/共享背景不改变传记与宗族的生成规则，09/10/13/14/08原文件不动。开发契约中的Canon/本地档案说明仅反映既有实现，没有改变数据库、检索或时空内核。
- 先红后绿的新契约9/9；完整回归1066/1066（33.65s），typecheck、4项regex MATCH与diff-check通过。测试覆盖实际提示装配、字段键、完整长原文、备用恢复、任务和开发流程；冻结/重抽/授权/MVU既有测试仍绿，不以桩或文本检查冒充真人模型效果。
- 事前完整哈希核验：仓内21文件及外部核心文件均在白名单，无删除、版本/manifest/dist/release/Git/安装/上传改动。生产5文件差异49行、开发索引/契约342行、测试303行、核心10行；主文档是已批准整篇删旧重写，逐模块未超事前预算。首次自定义1600行统计门超11行，按事前分模块预算合并2200行门复核通过（1611行，完成记录后1620行）；不是默认局部200行门通过。全HEAD134文件/8423行/4未知项含旧dirty，不能宣称全仓范围门通过。
- 保留Temp/eyon-rule-refactor-6a13e266-9e93-4a9f-a157-2a81955532ac基线与范围统计。未build、未打包，旧0.14.21包不会自动含本轮源码；未调用真实模型/酒馆/手机，driver-accepted=false。下一门：驾驶员审阅后另行授权构建/打包，并以极诞、日常稳定期、具名角色过去及按钮返程实测。大陆结果枚举、偏好检索质量、传记/宗族遗留规则另行处理，本轮不宣称解决。

## 2026-10-05 · 墟境创作规则重构（WRITE-APPROVED）

- 驾驶员批准重构旧文档；范围为墟境生成、任务、蝴蝶效应的规则/实际提示词及伊雍核心流程说明。分阶段：①墟境创作②蝴蝶创作与技术契约脱离③任务/流程说明④回归与增量范围核验。不是检索、数据库或时空内核重写。
- 文档预算：11≤180行、15≤240行、12≤160行；索引及01/02/03/04/05/06/07只改上述模块的过时说明，合计差异≤240行。生产提示词与创作释义5文件合计差异≤200行；测试3文件及新增契约测试合计≤260行；核心文本差异≤40行，EJS逻辑不动。超界先复核，不扩到传记/宗族规则。
- 输出schema/必填字段、事实/年龄/身份/赎出连续性、命名空间、完整原文与按钮返程流程保持不变；无新增模型调用、文风评分拒收或字符切正文。旧08骰表保留传记用途。大陆偏好与现有结果枚举的差距、偏好未参与检索另列未解决边界，不假装规则修改已修复它们。
- consult-tavernweave-library/A0及code-quality-workflow已读；library snapshot=2026-08-18。事前专项232/232通过；完整文件哈希及允许改动文件备份：系统Temp/eyon-rule-refactor-6a13e266-9e93-4a9f-a157-2a81955532ac。保留既有dirty，不reset；不改版本、不打包、不安装、不上传、不Git、不调用真实模型。
- 验收：先用回归确认旧技术契约仍被投递、当代角色一刀切排除，再验证新装配/文风释义/事实与协议保留；全量测试、typecheck、regex、diff与增量哈希。真实模型的趣味/偏好体现由驾驶员后续验收，自动化不得标记driver-accepted。
- 文本复核后预算细化：04/07仍有整段已退役世界书镜像流程，需在同一已批准文件内替换为现行本地/Canon说明；索引及开发契约差异预算调至650行，测试预算400行（替换旧章节标题/固定范文锁定测试为实际装配契约测试）。不增加生产模块、协议或检索改动。发现史稿恢复提示仍强制制度/资源/压力，同属ruin提示词边界，纳入本轮替换并加回归。
- 同一提示词契约测试中，butterfly.test.ts另有3项固定范文标签断言，纳入已备份的测试白名单，预算10行；不改运行行为测试。ruin的当代资料提示标签也同步生命阶段口径，只改展示给模型的说明，不改资格判定或选源。

## 2026-10-05 · 0.14.21 返程授权助手兼容（ARTIFACT-VERIFIED / HOST-PENDING）

- 仅修既有授权写入：message原样随extra提交以进入助手普通消息分支，不写data；写后回读原文、当前swipe、轮次、来源与命名空间。不删安全门，不改检索/提示词/输出协议，不额外调用模型；未上传/安装/Git。
- 新严格宿主桩模拟36d8889/chat_message.ts的message/data分支与swipe extra读取；真实RuntimeAdapter+Controller+发送器+时间内核完整链路先复现“事务未登记”再绿。无操作writer、原文被改、swipe/行动/聊天变化均拒绝，不触发正文且保留玩家楼。冻结/模型/宿主IO是桩，不当真机证据。
- 专项111/111；版本同步后全量1059/1059（42.07s）、typecheck、4项regex MATCH、build/JIT、六bundle语法、完整导出脚本语法通过。六manifest哈希、五校验和、runtime/UI逐字内嵌、稳定ID/按钮/data/启用/导出字段、组件plan/dry-run/validator和空正文负控通过；既有3项webpack体积警告保留。
- 原生pnpm build→sync-manifest-hashes→build-tavern-test-loader；未运行package:release或在线加载器生成器。release/酒馆助手脚本-伊雍历史工作台-v0.14.21.json：1813819 bytes（较0.14.20+250），SHA-256=738cc4513577aad0d827606f6aee6173858aa49fb2415ca190cfa6b6b60532ec；数字4面0.14.21/展示β1.8，核心/正则无需再导入。
- 1096文件前哈希增量只有预告源码/2测试/版本4面/NEXT、index与workbench、SHA、新包和说明；无删除，所有既有release除SHA不动，固定β1加载器不动。生产8增2删，旧桩6增12删，新测试146行，未超冻结预算；全HEAD范围126文件/7051行/4未知项含既有dirty，超默认局部门，不能宣称全仓scope通过。只按事前完整基线核验本轮增量。
- 回退对照系统Temp/eyon-return-auth-01421-eaa63d8a-1130-4cc9-9053-af8b2d7fee93，不重置用户dirty。真实安装助手版本未知、真实酒馆/手机/真实模型未验，driver-accepted=false；下一门：停旧包刷新、只启新包，按钮遣返自动续写与现实MVU时地恢复，再验重roll及删玩家楼后重新生成。说明见release/0.14.21-本地验收说明.md。

## 2026-10-05 · 返程授权助手写入兼容（WRITE-APPROVED）

- 驾驶员明确批准修改并打包；Local Fix / Local Fix Only，deliveryMode=component。目标：按钮预冻结→唯一玩家楼→授权确实落盘→内核登记→一次正文触发；保留已有原文、extra未知字段、MVU data及全部同卡/聊天/run/swipe/来源门，不改检索、提示词、协议或额外调用。
- 已复现P1：助手36d8889a99f1cf09d3d1f8aabd0eba33975dc64d/src/function/chat_message.ts的普通消息分支仅接受message或data，extra-only成功返回但不写；本地类型声明不能证明实际落盘。实际安装版本未知，真机门待验，不以桩冒充宿主。
- library snapshot=2026-08-18，A0三门及A2/B2/C1/D1用于接口与组件交付；code-quality/API-reference/component-update/card-pipeline已读。仅授权源1文件（预算30行）、新增集成回归1文件（预算180行），另版本4面/NEXT/构建产物；禁止安装、Git/上传、固定β1加载器改写或清理旧dirty。
- 事前专项108/108通过；备份系统Temp/eyon-return-auth-01421-eaa63d8a-1130-4cc9-9053-af8b2d7fee93，完整文件哈希基线已采。失败只撤本轮差异；若需扩大生产模块或放宽身份守卫，停止重审。
- 写后回读使两个既有重roll/取消测试的“成功但永久不写”桩显露合同缺口；仅将这两处桩补为真实持久写回（另测试文件预算30行，已先备份），不更改原行为断言、不放宽生产守卫。新增严格分支3项已先复现原报错再通过。
- 验收：严格助手分支完整链路先红后绿；无操作/损坏写入拒绝且不触发，文本/data不变且无重复楼；全量/类型/正则/打包语法、哈希和内嵌一致。新本地0.14.21，展示β1.8保留；真实酒馆验收及发布独立，driver-accepted=false。

## 2026-10-05 · 0.14.20 九偏好、返程与重 roll（ARTIFACT-VERIFIED / HOST-PENDING）

- 驾驶员追加“测试完直接打包”；本地component交付，不组装整卡，不安装，不调用真实模型，不Git/上传。component-update/card-pipeline及A2/D1已用于规格、元数据、构建和产物校验；数字版本顺延0.14.20，展示β1.8不变，固定β1在线加载器原字节保留。
- 九项偏好中七组选项各有独立具体释义，荒诞分段和关注对象也有独立写法；改写力度不再把全部档位混在一起。移除实际嵌入模型的骰点规模映射、强制每阶段变形、固定七槽思考账本、具名人物永久改写要求等旧创作限制，保留锚点、身份、契约、已有事实与输出协议；控制项仍为软参考，不预定结局、不加字段/调用/字符切正文。
- 按钮冻结返程成为同一真源，MVU解析前/更新后、渲染恢复与迟到写回共用现实/进入/离开三锚；此前楼状态缺失或仍留历史时间也可恢复。渲染先到时最多等3秒取得本楼MVU容器，不克隆上一楼整份变量，不覆盖其他更新；换卡/聊天/新轮/隐藏或改写楼/卸载拒绝旧写。
- 原玩家遣返楼仍有效时，重roll只复用原请求和蝴蝶全文；Canon回滚后重新绑定原结果，不追加模型调用或重复入账。删除玩家遣返楼后，即使旧记录曾committed也撤销对应有效状态；下一次按钮重新冻结并生成。手动同楼输入不借用已回滚结果。
- 全量1056/1056通过（版本调整后41.67秒），typecheck、4项regex MATCH、build/JIT后处理、diff-check通过。6bundle语法/哈希、5校验和、完整脚本语法、runtime/UI逐字内嵌、58项释义实包探针、组件plan/dry-run/validator及空正文负控通过；既有3项webpack体积警告仍在。新增返程错锚测试先红后绿；真实工作流重roll/删楼测试使用宿主IO桩，不冒充真人酒馆。
- release/酒馆助手脚本-伊雍历史工作台-v0.14.20.json：1813569 bytes（较0.14.19增8636），SHA-256=1801d39f978da66f1859b8d1c9b96f126a671735f75e8c29ff87069101763c20。原生build→sync-manifest-hashes→build-tavern-test-loader，未运行package:release或在线加载器生成器；旧包已在archive且原哈希保持。
- 源备份增量只触及17个白名单路径，无删除；打包前release的224个旧文件（除SHA256SUMS）全部保留，package仅版本、manifest仅版本与6hash改变，仅index/workbench两bundle实际字节变化。查验时完整HEAD范围123文件/6805行/4未知项含此前大量dirty，超默认局部门，不宣称全仓scope通过；本轮按源备份和打包备份单独核验。两份备份均在系统Temp/eyon-return-source-*与eyon-package-01420-*，不清旧dirty。
- 核心世界书和正则无需重复导入。真实宿主/手机/模型文风仍待验收，driver-accepted=false；下一门：只启新包，核对冻结时地、迟到MVU、重roll复用及删玩家楼后重新按钮生成。包内说明见release/0.14.20-本地验收说明.md；Git/发布另需授权。

## 2026-10-05 · 当前修复门事前记录（WRITE-APPROVED）

- 驾驶员授权：九偏好细化、旧创作限制退役、按钮遣返 MVU 恢复、同玩家遣返楼重 roll 复用；删玩家楼后重新按钮生成。使用 library/A0、API reference、code-quality；不改版本、不打包、不安装、不调用真实模型、不 Git/上传。
- 分阶段局部修复，不重写：偏好语义（生产预算180行）、实际嵌入规则清退（220行，四份共享规则已证实仍进入模型）、返程冻结真源接线（240行，重复恢复来源需跨事件/渲染统一）、重 roll/删楼区分（160行）；各阶段回归测试预算180行。保留协议、事实边界和原文完整性，不新增输出必填项。
- 基线聚焦109/109通过；已有大量 dirty（含旧删除）不清理。源/测试/rules/NEXT备份：系统Temp/eyon-return-source-1c4fcb1e-35a0-4315-938c-498ac82b72d7。每阶段失败回到该源备份对照，禁止整树reset。验收：冻结三锚在迟到MVU仍一致；同楼重roll零新蝴蝶调用、Canon不重复；删除玩家楼再按钮重新生成；跨卡/聊天/新轮/后续楼拒旧写。
- 宿主声明为本地 @types/iframe/exported.mvu.d.ts：BEFORE_MESSAGE_UPDATE修改context.variables，VARIABLE_UPDATE_ENDED修改新变量，replaceMvuData为异步整楼写回；现有binding能力门保持。声明置信中，真人酒馆时序及文风另需验收，driver-accepted=false。

## 2026-10-05 · 0.14.19 方案消费、返程时地与正向创作（ARTIFACT-VERIFIED / HOST-PENDING）

- 驾驶员批准修复并直接打包；library/A0、API声明/MVU闭环、code-quality分阶段局部修复及component-update/card-pipeline checkpoint已用。模式component，不组装角色卡、不安装、不调用真实模型、不上传。
- 事前导出显示当前保存方案与冻结方案不一致，源码两条复用路径确实绕过当前方案对比；本版再次按钮准备先核对已确认偏好，内容改变就重新冻结和生成，相同内容不同键序复用，显式冻结归档重试不变。
- 返程正文生成后，以经行动来源核验的同楼按钮pending重新签授权，再从冻结三锚恢复真实MVU时地/idle/归档和快照，回读检查成功后才归档；保留其余变量。跨卡聊天、后续楼、新轮次、隐藏楼及disposed拒写；延迟回放不重新锁回历史。正文提示增加精确现实锚点。导出缺实际楼MVU/授权元数据，原现场授权失效原因未被真机锁定，不宣称所有宿主竞态已验证。
- 正向方法在同次调用内部探索2—3条可信可能性，沿NPC愿望、处境、选择与用途变化生成历史；九偏好组合，范围独立解释。移除单一宗教误读/行政串联样例和强制反转代价；不以禁令列表取代创造力。400—700字仅软目标，无新增字段/调用/评分/超长拒收/字符切正文。
- 数字版本package/manifest/core/正式预览同步0.14.19，展示β1.8不变；原生build→sync-manifest-hashes→build-tavern-test-loader。固定β1线上加载器不变，不运行package:release。
- 本地交付release/酒馆助手脚本-伊雍历史工作台-v0.14.19.json：1804933 bytes（较旧包+5394），SHA-256=dda9e6daf6819c3f98f510a07ec5adc7f2dd72e90f25ae42c11db63f569e928f；附0.14.19-本地验收说明.md。旧0.14.18包原哈希保持，核心/正则无需重复导入。
- 自动证据：新增方案/交接测试先红后绿；全量1051/1051（39.39s）、typecheck、4项regex MATCH、build/JIT与diff-check通过。六bundle语法/哈希、脚本JSON和完整语法、runtime/UI逐字内嵌、helper稳定元数据、组件规格dry-run与产物验证、5项校验和通过；3项既有webpack体积警告。
- 本轮前1092文件哈希增量核验17个既有路径（仅index/workbench两bundle字节变）+新脚本/说明/NEXT，无删除，其他旧dirty和加载器保持；不宣称整树干净或全仓scope过门。快照位于系统Temp/eyon-butterfly-01419-*.json，仅供本次哈希核对，不入交付。
- 实机/手机/真实模型文风未测试，driver-accepted=false。下一门：停旧加载器完整刷新、只启新包，核对当前方案、新一轮遣返实际MVU时地以及延迟/续楼不回历史，再验风俗日常等文风。Git、自动更新和发布另需授权。

## 2026-10-05 · 0.14.18 本地组件打包（ARTIFACT-VERIFIED / HOST-PENDING）

- 驾驶员批准“好，打包”，deliveryMode=component；library/A0三门、A2/D1、component-update及card-pipeline checkpoint已用。仅本地包，不组装整卡、不安装、不调用真实模型、不提交或上传；固定β1在线加载器与旧0.14.17包保留。
- 数字版本同步为0.14.18（package/manifest/src/core/version/正式预览），展示仍β1.8，公开README与发布日期不变；原生build → sync-manifest-hashes → build-tavern-test-loader，未运行package:release/build-auto-update-loader。纳入下节遣返携带草稿、历史演变无上限拒收及易读文风，保留此前布局、输入、刷新等全部修复。
- 交付release/酒馆助手脚本-伊雍历史工作台-v0.14.18.json：1799539 bytes，较旧包+1266 bytes；SHA-256=003fc2cb2c577c3f490487d5d62d674f8f5577c9737a7e27d9ca8df18264f3dc；另有0.14.18-本地验收说明.md。核心/正则未改，不需重复导入，本地包不更新线上玩家。
- 自动证据：全量1042项回归退出0、typecheck、四项regex MATCH、build/JIT后处理、diff-check通过；六bundle语法/manifest哈希、导出完整脚本语法、UTF-8 JSON、runtime/UI内嵌逐字一致、组件规格/构建dry-run与产物校验、五项SHA256SUMS通过。稳定ID及enabled/button/data/export_with不变，旧包原SHA-256保持；三项既有webpack体积警告仍在。
- 本轮不新增真实宿主证据，不将离线桩等同真人手机/酒馆时序验收，driver-accepted=false。下一门：玩家停用旧同类脚本、完整刷新、只启用新包，测试草稿/空框按钮遣返→正文→长文本归档，以及取消、失败、新输入保护；Git和发布独立授权。

## 2026-10-05 · 按钮遣返携带草稿与蝴蝶正文长度/可读性（SOURCE-VERIFIED / HOST-PENDING）

- 驾驶员批准遣返像进入一样发送宿主输入框，并追加无命令也要返程、蝴蝶787字被上限拒收及难读文风问题。本轮 library/A0、接口参考/C1、本地助手类型、嵌入UI与质量门已用；Local Fix Only，两条已授权局部路径，生产增量预算110行、测试260行、交接18行。未调用真实模型、不安装、不改版本、不打包或上传。
- returnRuin先读取输入框；有草稿时保留全部内容（仅沿用发送器首尾trim），缺少明确返程指令才以空行追加“遣返”，已有指令不重复，空/空白框发“遣返”。没有可用输入框明确中止，不把读取失败当空框。完整同文贯穿冻结、唯一玩家楼、授权确认；不改变正文口头遣返退役、偏好确认或跨卡/聊天/runId/来源哈希门。
- 唯一玩家楼核验成立后、触发正常正文前，仅清空仍与捕获草稿一致的宿主输入框；新写文字不清。准备失败/取消/切聊天不建楼、不清草稿；已建楼但授权失败不触发模型、不恢复已发送草稿造成重复。元数据仍沿用既有NFKC比较，聊天原文全角标点不重写，不增加临时系统楼或第二次模型调用。
- 历史演变移除acceptedMax及超长拒收分支，787/1200/2400字完整放行，不截字、不摘要替换；原最低完整性160/220字及身份、因果、锚点等校验保留。新控制台建议400—1000字、需要时更长；旧冻结个人/双人建议320—650、小队/聚落/城市450—900、大范围650—1200，只是写作参考。最低字数报错显示实际采用的effect.scope，不再把新请求跨国结果误标为内部兼容“个人”。
- 后台蝴蝶及遣返正文协作同用清楚、自然的现代中文指引：谁做了什么/为何/后来怎样、具体解释新概念、跨时代承接与明确代词；不堆术语、四字辞藻、公文黑话。规则15同口径，不用固定段数逼压缩，不另加可读性评分、字段、重试或后处理改写。模型实际文风效果待人验。
- 自动证据：事前专项106/106；新回归先复现丢草稿/超长拒收，再修复。最终全量1042/1042（并发2，41.64秒）、专项77/77、typecheck、4/4正则、build/JIT后处理、六bundle语法与diff-check通过。追加真实门面+真实串行发送器的离线桩、真实授权控制器及真实工作流长史稿归档回归；所有宿主/模型IO为桩，不冒充真实SillyTavern。
- 本轮前593文件哈希对照，新增1测试，无文件删除；仅entry、长度合同、prompt、validator、规则15、三份测试、dist/index与本交接变更，其他版本/manifest/release/预览/源码及旧dirty逐字保留。原生构建仅index实际字节改变为1293941（+1258 bytes），其他五bundle字节不变；3项既有webpack体积警告保留。本轮增量生产59行/测试200行/交接11行在声明预算内；完整HEAD+未跟踪scope包含126个dirty文件/6094行/5项未知行，仍超默认局部门，不宣称全仓scope绿色。
- 回退只撤本轮前后差异；事前相关源/测试/NEXT备份位于系统Temp/eyon-return-audit-1175f734a62644b99846c48cd52052d4，不清用户dirty。0.14.17交付包与固定线上加载器未修改，不含本轮修复；dist仅本地源码构建，发布manifest哈希暂未同步。下一门为单独授权本地打包，再验真实宿主草稿/空框按钮遣返→正文→归档、失败重试及真实模型文风；driver-accepted=false。

## 2026-10-05 · 0.14.17 本地组件打包（ARTIFACT-VERIFIED / HOST-PENDING）

- 驾驶员追加“直接打包”，deliveryMode=component。本轮使用 library/A0/A2/D1、component-update 与 card-pipeline checkpoint 门；不组装整卡、不安装、不调用模型、不上传。已有打包授权不重复询问。
- 为保留0.14.16旧包，数字版本增为0.14.17；展示仍β1.8，package/manifest/src/core/version与正式预览同步，公开README/发布日期不变。原生build → sync-manifest-hashes → build-tavern-test-loader，未运行package:release/build-auto-update-loader；固定β1加载器不变。
- 交付 release/酒馆助手脚本-伊雍历史工作台-v0.14.17.json：1798273 bytes；SHA-256=989f80d9259c6692adddb5c9c2d1be9547212a43ff9750bd05c5cf13d225079d。另有0.14.17-本地验收说明.md；五项SHA256SUMS由原生打包器更新。正则和伊雍核心不变，不需重复导入。
- 纳入下节左右双卡片、三段常驻设置、窄屏编排/阅览保持、蝴蝶中文组合输入/轻量自动保存/嵌套事件隔离与切页、最终完成不抢候选的修复。没有额外业务改动，旧存档、检索、MVU、模型协议、规则及依赖不变。
- 自动证据：最终1031/1031（并发2，39.98s）、typecheck、四项regex MATCH、build、diff-check通过。六bundle语法/JIT和manifest哈希、完整导出脚本语法、UTF-8 JSON、原生包runtime/UI逐字一致、稳定ID及enabled/button/data/export_with不变、组件规格/构建dry-run与组件产物校验、五项校验和通过。原生包较0.14.16多1665 bytes；仍有3项既有webpack体积警告。
- 本轮打包前543文件哈希隔离：8个已有版本/产物/预览/校验/交接文件变化，新增脚本和说明，共10路径，无缺失；旧包、固定β1、规则、四正则、锁文件和刚修好的UI/回归逐字不变。此为当前增量检查，不宣称整棵工作树干净或全仓scope通过。
- 本轮没有新的真实宿主证据，复用下节生产bundle本地预览；离线包通过不等于真实手机输入法或酒馆时序验收，driver-accepted=false。下一门：玩家停用旧同类脚本、完整刷新、只启用此包后验收双栏/窄屏、任务与蝴蝶切页、中文关注对象和生成自动更新；Git、线上更新/发布仍需独立授权。

## 2026-10-05 · 墟境左右双卡片与蝴蝶输入/切页修复（SOURCE-VERIFIED / PREVIEW-VERIFIED / HOST-PENDING）

- 驾驶员批准左右布局、必需设置常驻展开、压缩说明，并追加任务/蝴蝶切页卡住与关注对象中文输入被刷新打断。本轮使用 consult-tavernweave-library/A0/C2/C3/D7、embedded-ui、code-quality 分阶段修复及 computer-use 浏览器验证；不打包、不安装、不调用真实模型、不改版本、不提交或上传。既有脏工作区与旧包保留。
- 桌面左侧“编排历史”、右侧“阅览史稿”，约40/60；历史舞台、探索对象、讲述气质按01/02/03分区，日期、人物/传记参照及文风选择均直接可用。仅长篇“当前文风说明”可折叠；去掉重复页面抬头/步骤说明，真实四历史节点与全部文风提示词保留。字体、圆角和昼夜继续沿用工作台变量，无新图片、字体或依赖。
- 实际内容宽度不超过820px时显示编排/阅览页签，复用两块DOM，不销毁草稿或候选；切页保存各自阅读位置。有效生成开始只切阅读页一次，校验失败留在编排页；大纲后增量及最终完成不抢用户选择的记录、候选、节点或页签。UI视图状态不写入存档，无schema或检索链改动。
- 蝴蝶自动保存原会重建输入节点，截断中文组合输入；外层墟境又接收内层composition事件，输入节点被替换时可能遗留组合状态并阻挡切页。修复为各自shadow root隔离组合事件，组合期不保存拼音/不重绘，结束后再防抖保存；保存完成仅更新状态、按钮及错误。相同run的后台刷新不替换聚焦的关注对象/滑块，读取代次防止旧资料盖回新草稿。原确认撤销、遣返锁、run/聊天隔离与阶段锁不放宽。
- 自动证据：新增5项双卡片/展开/校验切页/嵌套IME/最终选择回归、2项蝴蝶中文保存和节点保留回归；既有FakeButton夹具补setAttribute，未删断言。最终全量1031/1031（并发2，39.07s）、pnpm typecheck、4项regex MATCH、build及diff --check通过。构建仍有3项既有体积警告，index约1.23 MiB/workbench约418 KiB/ruin约221 KiB；未声称体积门已闭环。
- 浏览器证据：生产bundle的本地模拟宿主验证桌面双栏、390px与320px窄屏、390px黑夜内页；日期和参照不被折叠，窄屏无横向溢出。关注对象中文完整保存后仍保留焦点，任务/蝴蝶反复切换保留文本；显式simulate=ruin的固定样稿完成3/3且无需手动刷新，控制台无error。此为定时模拟与DOM/合成composition验证，不是实际模型检索或真实手机拼音候选验收。截图在 .codex/visualizations/2026/08/20/01a01d40-47cb-72a1-96b7-8ac10a9143c3/eyon-dual-card-desktop.png、eyon-dual-card-mobile.png、eyon-dual-card-mobile-dark.png。
- 本轮事前541文件哈希隔离增量：3个UI源、2个新增测试、1个既有测试夹具、2份dist及本交接，共9文件；无原文件缺失。release、规则、检索/运行内核、package、manifest与锁文件不变。全工作树默认scope因历史dirty报123文件/5734已知变更行及5项未知行警告，不能宣称整树scope通过；不据此清理用户文件。
- 未验收/下一门：真实SillyTavern及手机输入法、连续切页和真实生成事件顺序待玩家验收，driver-accepted=false。现有0.14.16脚本包仍是本轮之前的包，不含本轮UI修改；dist仅本地预览用，清单哈希未同步，不应直接发布。下一步需另行批准本地打包；Git、上传仍是独立门。回退仅撤本轮UI、回归与本段差异并重建预览，不清空此前未提交修改。

## 2026-10-05 · 0.14.16 本地组件打包（ARTIFACT-VERIFIED / HOST-PENDING）

- 驾驶员授权“打包，我去测试”；使用 library/A0/A2/D1、component-update 与 card-pipeline 的本地组件交付门。不组装整卡，不安装，不调用真实模型，不提交/推送/上传，不改固定 β1 在线加载器。已有授权不重复询问。
- 旧 0.14.15 包保留，新数字版 0.14.16，展示名仍 β1.8；package、manifest、src/core/version 与正式预览同步。原生 build → sync-manifest-hashes → build-tavern-test-loader；未运行 package:release/build-auto-update-loader。伊雍核心与四项正则本轮不变，已装旧核心者不用再次替换。
- 交付 release/酒馆助手脚本-伊雍历史工作台-v0.14.16.json：1796608 bytes；SHA-256=3eb79244009817764a4daad91ae3f0be6c4f83aba63829e0e38e6d14a4d66217。另有 release/0.14.16-本地验收说明.md；原生 SHA256SUMS 更新为当前本地包的五项校验，不删除旧包。
- 包含下节称谓/地点检索、墟境横向编排台、中文输入及落库逐份刷新、23项文风参考细化，保留 0.14.15 全部已批准行为。未新增模型调用、依赖、作者必填字段、输出结构或字符硬切；不改旧史稿或存档。
- 自动证据：1024/1024 回归（并发2，41.47秒）、typecheck、四项 regex MATCH、build、diff --check 通过；六份清单哈希和语法、包内 runtime/UI 精确字节、UTF-8 JSON及导入元数据通过。稳定ID=eyon-history-workbench-loader，enabled/button/data/export_with 与旧包一致。组件规格与 builder dry-run 校验无误，实际产物由原生打包器交付。
- 打包前539份文件哈希核对：仅8个声明的版本/产物/交接文件变化，新增脚本和说明，无缺失。旧包、线上加载器、规则和四项正则保留；未清理已有脏工作区。构建3项既有体积警告仍在，index约1.23 MiB/UI约417 KiB。
- 下一门：玩家导入后核验帝国地域+“女皇”是否命中维奥莱塔、真实中文组合输入、开始/大纲/逐份史稿即时更新、文风特色及窄屏昼夜。真实酒馆/MVU/模型事件顺序和质量仍未验收，driver-accepted=false；Git与发布仍需另行授权。

## 2026-10-05 · 称谓检索、墟境编排台与文风细化（SOURCE-VERIFIED / PREVIEW-VERIFIED / HOST-PENDING）

- 本轮授权：修正称谓/地点漏检索，重构墟境生成布局与地点下拉，修复中文输入及生成开始/逐份完成的自动刷新，逐项细化讲述方式/叙事节奏/情绪色彩。使用 consult-tavernweave-library/A0/C1/C2/C3/D7、embedded-ui、API-reference 与 code-quality 的分阶段修复门；不调用真实模型、不安装、不打包、不改版本、不提交或上传。保留已有脏工作区，未清理任何旧文件。
- 检索：本次查询中的“女皇/店长/校长”等称谓由既定人物身份、具名职责和地域证据消歧；唯一有据时绑定既定人物，歧义时只读召回并提示，不编造替身。地点链按层级命中，书名去掉书名号后检索。标题栏目不冒充人物；EJS代码不作身份依据。书名《女皇》不强制君主；“女皇父亲”只作亲属资料参照，不把女皇出生年压到父辈史上。默认纪元不再强塞所有仅提及纪元的条目；自定义纪年仍保留解释来源。既有生年、事实和完整原文投递链不改成新结构化作者协议。
- 布局：嵌入式前端技能用于“历史舞台 + 探索方向”横向卡片、全宽史稿气质和独立阅读区；压缩重复抬头，日期/参考资料按需展开。地点分逐级选择/中文搜索/自定义三种方式，逐级仅一个下一层下拉，可返回上级或停在任意层。统一工作台字体、圆角与主题变量；窄屏垂直重排，保留底部模块和进入/遣返阶段锁。
- 输入/刷新：中文搜索只更新结果，不逐键拆输入；composition期间推迟重绘。大纲与候选状态先落库后通知UI并传记录键；带request的状态也更新页面，重复心跳不重绘。独立记录读取租约阻挡旧全量刷新/换聊天的迟到结果，新档大纲就绪选中一次，增量同步不抢手动浏览。
- 文风：23个选项（含三种独立自动项）均有专属详解，说明视角、展开、语言、特色与边界；只拼接本次选中的三项，不投递整张选项表。情绪不强制爱情、灾害或死亡，题材冲突可退让，不新增输出字段、风格评分/重试或字符硬切。通用示例不夹带二叶等具体角色。
- 自动证据：全套 node tests 1024/1024；pnpm typecheck 通过；pnpm test:regex 四项 MATCH；pnpm build 成功并去除4处空JIT探针。仍有既有webpack体积警告，当前index约1.23 MiB/workbench约417 KiB；本轮未引入依赖或图片贴图。新增8项称谓/地点/生年回归、3项实际UI函数检验及落库通知测试。源码单元与构建不等于真实模型文本验收。
- 浏览器证据：生产workbench bundle的本地网页，桌面中文连续输入、组合搜索、单层下拉、自定义地点与文风说明联动可用；390×844暗色内页和底部入口可用。显式 ?simulate=ruin 仅用内存固定资料、定时事件验证开始/大纲/逐份正文自动出现、按钮busy恢复；默认预览仍禁止生成API，模拟不是模型成功证明。预览console无error。截图位于本机 .codex/visualizations/2026/08/20/01a01d40-47cb-72a1-96b7-8ac10a9143c3/eyon-ruin-composer-desktop.jpg 与 eyon-ruin-mobile-dark.jpg。
- 未测/下一门：真实中文输入法候选操作、真实SillyTavern事件顺序及模型对女皇原条目的生成质量仍待驾驶员验收；本轮提及的Downloads两份JSON在当前磁盘不存在，因此称谓问题用有据固定语料回归，不能声称重新验证了整个真实世界书。driver-accepted=false。release/、package.json、manifest.json、规则与旧包的本轮前后哈希相同；dist仅供源码/预览构建，发布哈希尚未重新同步，不能作为新发布包使用。下一步须单独授权本地打包并完成真实酒馆验收，Git/上传仍需另行授权。
- 回滚边界：仅回退本轮23个源码/测试/预览/bundle文件及此交接段的本轮差异；不使用git reset/checkout清空之前未提交的更改。旧0.14.15交付仍保留可回用。

## 2026-10-05 · 0.14.15 本地组件打包（ARTIFACT-VERIFIED / HOST-PENDING）

- 驾驶员授权“打包，不要上传”；library/A0/A2/D1、组件更新与卡管线交付门已读并使用。只做本地 helper-script 包、核心规则文本副本与验收说明；不组装整卡，不安装，不调用真实模型，不提交/推送或更新线上 β1 加载器。
- 旧0.14.14包已存在，为避免覆盖使用本地数字0.14.15；展示名保持β1.8，公开发布README/发布日期不变。package/manifest/src版本/正式预览版本同步，六份bundle重建并同步哈希；仅运行原生build→sync-manifest-hashes→build-tavern-test-loader，不运行会改线上加载器的package:release。
- 新交付：release/酒馆助手脚本-伊雍历史工作台-v0.14.15.json（1757697 bytes，SHA-256=7ce73705abb10490c7db5c1daa1cbdd8c9514bc880262cf33cb14033ded9a3f8）；release/命定系统-伊雍-0.14.15-核心规则.txt（23026 bytes，SHA-256=22d487de9ccb35d2c5847c347d94e1325cad77670ef059e3781ce2ed7dc507b1）；release/0.14.15-本地验收说明.md。四项正则字节不变；脚本稳定ID及按钮/data/export元数据保留，旧包及固定β1/extension自动加载器不改。
- 将此前已批准但未打包的原文召回、历史赎出本人连续性、探索三子页/创作参考、唯一按钮遣返及阶段锁纳入同一包。核心文本是手动替换原世界书条目的配套交付，不自动写玩家世界书，避免新增重复核心。
- 全量1012/1012（并发2，40.62秒）、typecheck、4/4正则、diff-check、六bundle/JIT与语法、六manifest哈希、包JSON/组件格式及component-only dry-run、嵌入源逐字一致、五项产物校验通过。核心21段EJS/宏/FP等保持不变，180组离线骨架夹具再次通过。未执行产物或真实模型；既有模拟宿主预览不冒充真实酒馆验收，driver-accepted=false。
- 本轮事前435文件哈希对照：仅8个允许的版本/清单/预览/产物/交接文件改变，新增3个声明交付物，无缺失、无越界新增/修改；旧0.14.14、固定β1、四项正则、extension加载器及其他预存dirty文件逐字不变。本轮增量scope通过，不宣称整棵工作树清洁。
- 已知边界：3项构建体积警告；核心旧骰表/严格币制说明另行校准，没有借打包改机制。下一门为玩家真实酒馆验收完整生成→进入→任务→确认→按钮遣返→归档、口头引导、跨卡/回滚、原文召回/赎出、移动端昼夜及核心实际EJS展开；发布必须另行授权。

## 2026-10-05 · 伊雍核心文本等义精简（SOURCE-VERIFIED / HOST-PENDING）

- 驾驶员授权删冗余、保留全部功能。TavernWeave library/A0/A3/A4、文本卡及代码质量流程已读；Gate=Local Fix / Staged Refactor，仅作者源文件“我的核心及美化项目/命定系统/伊雍系统/命定系统-伊雍(新).txt”与本交接，200行变更预算。禁止改执行器、EJS代码、宏、FP表、模型协议、存档、版本及产物；不打包、不安装、不提交/推送。
- 合并四项核心功能的重复总览，把其中MVU祖辈/后代信息保留到谱系定义；压缩同义禁令、流程及人设赘述。11项功能、免检定、人格层次、开场白、契约/历史赎出、隐蔽、时空隔离、工作台唯一遣返、任务草案/封缄/重抽、蝴蝶来源边界均保留。通用能力仍在EJS外，专属流程及兼容分支不移动。
- 精简前12845字符/27733 bytes，精简后11078字符/23026 bytes，减少1767字符（13.76%）/4707 bytes（16.97%），不是token测量。核心差异为+73/-83行；21段EJS代码/表达式、全部ST宏、FP消耗/奖励/同意条件/情感修正、开场白、台词格式与mood逐字一致。180组输入×状态×锁定夹具的JS骨架语法及分支选择对照通过，输出槽与变量字段检查通过；此为离线合成检查，不是实际EJS宿主或模型生成验收。
- 源文件修改前SHA-256=82f13919eb91b4692ced97e48ed72a414d2584c2ccb5847511e86689fda25e0a，修改后=22d487de9ccb35d2c5847c347d94e1325cad77670ef059e3781ce2ed7dc507b1。临时目录eyon-core-copy-cfd8b41d6f624c94a59783ec91c5a53c内保留“命定系统-伊雍(新)-精简前.txt”，回退仅恢复此份源文本与本条记录，不撤此前工作台增量。
- 既有“骰表结果”与严格实体币制等旧措辞仍需另行对齐新版工作台；本次没有借精简更改机制或清理旧卡副本。核心未替换到玩家实际世界书，真实酒馆EJS展开、人物语气和模型遵循待验收，driver-accepted=false。仓库此前大量dirty/旧包继续保留，不以全仓scope警告为由清理；下一门为单独批准核心规则校准或同步/打包验收。

## 2026-10-05 · 工作台唯一遣返入口与探索阶段锁（SOURCE-VERIFIED / PREVIEW-VERIFIED / HOST-PENDING）

- 驾驶员批准将正文遣返退役、遣返按钮收口到蝴蝶控制台，并追加未入境锁后两页、侧栏点击展开、入境锁生成三项要求。TavernWeave library/A0、C1/C11及已有C2/D7读入凭据、接口参考、嵌入UI、组件边界、质量Gate已用；只做源级局部修复及本地构建/预览，不改版本、不打发布包、不安装、不调用真实模型、不提交/推送。没有新依赖、模型必填字段、正文截字或检索机制改写。
- 正常新遣返只能在“墟境探索 → 蝴蝶效应”确认本轮方案后点击“遣返现世”；默认方案可直接确认，关注对象可空。编辑立即撤销确认，旧异步保存不能重新点亮按钮。移除时空页的第二个遣返按钮；已冻结的显式旧归档重试继续保留，不由新文字自动重建损坏冻结。
- 正文提出遣返（即使偏好已确认）只触发伊雍引导，既不冻结资料也不请求API。准备成功后脚本只在真实玩家楼extra中写入绑定卡/聊天/runId/玩家楼/命令/swipe/来源哈希的授权，不重写玩家正文、data或MVU。时间内核检查该授权才允许恢复现实时地及idle，跨卡、跨轮、前置楼编辑不能借用；已有真实成功的旧版归档面板仍可回放。正文协作隐藏请求明确承接已获授权的返程，不循环提示去工作台。
- 最后授权确认读库竞态新增回归先复现“取消后仍成功签发”，再修复：确认从调用起点捕获生命周期epoch，迟到的旧pending不能重新授权；同样保留现有取消、删楼、回滚与命名空间守卫。授权是脚本元数据校验，不宣称对任意恶意手改数据提供密码学认证。
- 探索阶段入口和运行入口共用状态门：idle只开放生成；有当前runId的活动轮次开放任务/蝴蝶，生成表单与新建/生成/补稿/再次进入锁住，自动转任务页；归返后恢复生成和原草稿，不清档。实际新生成、补稿、再次进入门面先读取当前状态并核对任务租约，换聊天期间迟到idle不放行。正文归档后按当前contextRevision通知状态刷新，退役或切聊天不发旧通知。
- 桌面侧栏默认收起，点击“墟境探索”才展开，重复点击、切离模块或切聊天收起；程序化导航不擅自展开。移动端五个主入口与内容区子导航保留，三页锁同源。按钮/表单字体、控制圆角及控制台面板圆角沿用工作台tokens，昼夜主题不独立覆盖；无新增图片或字体。
- 本地维护的作者核心“命定系统-伊雍(新).txt”同步了普通可见的遣返/阶段入口原则与原有遣返分支，不增加EJS包裹或执行器。只是作者源码更改，没有替换酒馆实际世界书或重封卡；EJS真实编译、宿主隐藏注入与伊雍台词效果待验收。
- 自动化：最终全量1012/1012（并发2，38.14s）、专项83/83、typecheck、4/4正则、diff-check及六入口build/JIT后处理通过。生产bundle浏览器预览覆盖未入境锁、活动生成表单撤下、侧栏展开、任务/蝴蝶切页、确认/编辑禁用遣返、390×844窄屏昼夜内页；控制台无error，视口已还原。预览为模拟宿主，未点击真实遣返或调用模型。构建仍有3项既有体积警告，index约1.22MiB/workbench约393KiB。
- 事前局部哈希和既有dirty均保留；版本/package/manifest/release未修改，dist只是本地预览构建，清单与发布加载器尚未同步，不能直接视为可发布包。完整质量scope检查覆盖101个dirty/未跟踪文件、4475行及4个未知行项目，含此前修改/私人文档/旧发布包，超默认小补丁预算；未宣称整棵工作树scope通过或执行清理。
- 真实酒馆还需核实完整生成→进入→任务→确认→按钮遣返→归档，以及口头遣返、期间升级/删楼/重roll、切卡/停用、真实移动端。旧脚本/旧核心世界书不会因为源码修改自动退役；driver-accepted=false。下一门是驾驶员另行批准本地打包并同步核心文本，再由玩家验收；回退只撤本轮增量，不重置此前用户修改。

## 2026-10-05 · 墟境探索创作参考第一版（SOURCE-VERIFIED / PREVIEW-VERIFIED / HOST-PENDING）

- 驾驶员批准实施，并追加字体与圆角统一；只改源码、本地构建与预览，不打包、不安装、不调用真实模型、不改版本、不提交/推送。consult-tavernweave-library/A0、接口参考、嵌入UI、数据库、蓝图与质量工作流已读；Soul三席是同一Agent的三个审阅视角，未另起Agent或平行蓝图，runtimePersistentBlueprintBudget=0。
- 墟境探索下设生成、任务、蝴蝶效应三子页；桌面侧栏展开，移动端五个主入口及内容内子导航保留。后两页只在当前墟境进入后解锁；任务沿用既有草案→审阅→确认→正文/MVU链。
- 地点读取当前聊天已加载的地理数据；无数据时用开启世界书的明确地点路径与当前位置补选项，始终可搜索/自定义。不执行地理脚本/EJS、不猜行政层级、不强套现代疆界。
- 各候选自行选择稳定/过渡/动荡期，允许同基调与起止同状态；只增讲述方式、叙事节奏、情绪色彩三类软参考。旧骰表不再决定题材，四阶段及演员、年龄、史料、Canon门保留。删除墟境正文650字符硬切与超长拒绝；仍检查正文下限和完整性，不新增模型输出字段或调用。
- 蝴蝶九项偏好由详细自然语言拼装，有四个不同默认方案与显式随机按钮；没有期望结局栏。历史因果先成立，再选择自然感知窗口；窗口不改变归返锚点，不强制误读、灾难或办公室文书。新控制台结果不把内部兼容编号显示成骰点，旧冻结请求/归档保持原格式。
- 草稿按卡/聊天、蝴蝶确认按卡/聊天/runId隔离；刷新不重抽，编辑取消确认。正常新遣返未确认时明确引导且不冻结、不调用API；已冻结失败重试复用原资料，不被新门困住。控制台持有单实例，切页/后台刷新不重复挂载或打断输入，退役释放队列、计时与监听器。
- 字体沿用工作台UI/阅读字族，无新增字体资源；按钮、表单、下拉框统一9px控制圆角、面板沿用既有圆角与昼夜配色。生产bundle预览完成1440×960桌面、390×844窄屏白天/黑夜、三子页切换、入境前锁定、地理级联/自定义、偏好确认/编辑/刷新保留检查；视口覆盖已还原，页面控制台无error。预览为模拟宿主，无真实遣返或MVU写回。
- 自动化：最终业务全量998/998（并发2，40.41s）；最后字体/圆角增量专项9/9，typecheck、4/4正则、diff-check与生产build/JIT后处理通过。默认高并行基线p95超预算，未放宽阈值，限并发完整跑通过。仍有3项构建体积警告，index约1.22MiB/workbench约392KiB；没有新增贴图/依赖，不声称已完成性能瘦身。
- 事前330份哈希比对：原文件无缺失，30个已有源码/规则/测试/蓝图文件在本轮改变、5个新增；另有原预览/NEXT与构建产物变化。事前检索、历史赎出、原文召回及私人/旧交付dirty保留，不宣称整棵工作树清洁或全仓scope通过。版本和release/manifest未重建；回退只撤本輪增量，不重置用户改动。
- 未验证：真实酒馆地理变量/MVU、聊天切换/回滚并发时序、完整生成→进入→任务→确认→遣返→归档，以及不同模型的叙事效果。driver-accepted=false。下一道门：另行批准本地打包（同步清单/加载器），再由玩家在真实酒馆验收；本地预览不是上线或模型质量保证。

## 2026-10-05 · 历史赎出本人连续性（SOURCE-VERIFIED / HOST-PENDING）

- 驾驶员批准修复本人赎出后旧成年人生仍延续，并追加“后续原历史墟境本人不得再在场”；明确不打包。本轮只改源码、规则与回归，不改版本、不构建正式产物、不安装、不调用真实模型、不提交/上传。consult-library/A0、code-quality Gate与API参考已读，无外部候选、依赖或宿主接口新增。
- Gate：Structural=Local Fix，Execution=Staged Local Fix。唯一问题=同一本人的时间轨连续性，按写入/提示、Canon投影/年龄、正文召回三个有界增量收口；写集12文件、源码/规则/回归及本条记录600行上限。禁止扩写检索架构、模型协议、存储schema或世界书/MVU正文；用户既有关键词原文召回增量保留。
- 已确认旧行为：结算可接受“幼体带回+旧成年本人继续旧人生”，稳定本人ID也只写所在地变化。新增回归先在历史抽离谓词和跨时地投递处失败，修后通过；不是玩家真实模型回放。
- 沿用已有可选directEffects自然语言stateHint识别成功历史赎出，内部开放Canon谓词记录本人离去与现世抵达双锚。既有正文/API提示补同一人而非复制品、旧后续人生停止、抵达年龄不累计跨纪元；没有新模型必填字段、额外调用、语义硬报错或按字符截字。取消/失败/意图/仅签约/独立复制品不建立抽离状态，缺索引仍正常结算。
- 仅在当前有效分支、本人精确命中且查询不明确早于离去点时，抽离状态可跨原墟境时地窗进入Canon。明确晚于离去点的同本人旧世界书/旧修订后续事实退出现行投影；早期经历、其他人物、现世新修订以及无修订号的新MVU/聊天生活保留，底稿不改。日期模糊只保留自然语言约束，不猜年份或判为死亡。
- 人物年龄投影不再用旧成年年龄跨纪元换算，原历史离去与现世新生活分轨；后续玩家明确携同本人再次穿越可构成新干涉，不能擅自借异常恢复原成年版本。有效抽离约束独立于档案命中/数量预算，删除显示档案不删除Canon；回滚、失效、未来修订、其他聊天或分支不注入。
- 自动化：新增6项回归覆盖结算双锚/稳定ID、可选连续状态不干扰身份键、失败取消、前后时段/模糊时间、旧成年/死亡退出、现世MVU保留、年龄提示与正文召回及回滚隔离。最终全量985/985（并发2，37.85s）、typecheck、4/4正则、diff-check通过。事前文件哈希隔离本轮增量；全仓scope仍含预存dirty及私人/旧交付未跟踪文件，不宣称整棵工作树scope通过。
- 未验证：Chrome连接不可用，真实酒馆及模型对“幼年二叶赎出→成年时期探查→赎出前探查→现世新生活→回滚”的叙事验收待用户测试，driver-accepted=false。旧错误史稿不自动重写；旧归档无抽离索引时只能依完整原文语义提示，日期未知/身份未唯一关联不能保证自动事实撤出。不承诺模型永不违背约束；下一门为另行批准的打包及真实宿主验收。

## 2026-10-05 · 正文长期关键词召回原文（SOURCE-VERIFIED / HOST-PENDING）

- 驾驶员批准先实施关键词召回，并明确蝴蝶效应、传记均投递原文；本轮只改源码与回归，不改版本、不打发布包、不安装、不提交/上传、不调用真实模型。TavernWeave library/A0、接口参考、code-quality Gate 与 Finish Mode 已读；无外部候选或新依赖。
- Gate：Structural=Local Fix，Execution=Staged Local Fix；档案索引/原文投递、入口等待/诊断两个有界增量，总写集8文件、900行上限。行为合同：当前聊天全部已保存归档可被当前输入和最近可见楼关键词命中；所选完整事件/章节不摘要、不截字；Canon有效性、回滚及跨卡隔离不得削弱。禁止改世界书检索、MVU、生成协议、存储格式与发布产物。
- 新增临时关键词索引，姓名/已有别名/标题/具名物件与正文双词匹配，NFKC/大小写/空格兼容；修改、删除、换作用域自动失效。不会执行原文、杜撰作者别名或另调模型。最近8楼只是话题源，不是档案年龄上限；旧传记没有连续性锚也可召回。
- 有效蝴蝶完整保存的行动记录、历史演变、现世落点及全部可感知证据进入正文提示；传记按完整origin/stage/status章节及已有时段标签进入，保留空行。每轮最近2条蝴蝶常驻、额外4条关键词命中、最多3个传记章节，按整单位取舍；未投递不等于删除/失效。
- 沿用Canon依赖评估：无关修订不淘汰旧传记，明确失效章节整体不投递；无绑定旧稿标低权、未经当前核定，不充当现行裁决。已知冲突/并存关系成组投递；缺另一边或整簇超数量预算则跳过，不静默选边。部分失效蝴蝶仍保留原有active操作投影，已删原文只保留原有紧凑残片，不伪造原文或倒灌旧事实。
- 正文生成前等待已有归档提交、资料读取和宿主提示写入；归档后台刷新不能取消生成前屏障（新增实际入口提取回归先失败、修后通过）。本通道1500ms超时/读取或写入失败清空旧提示并放行，保留失败诊断；代次/命名空间守卫阻止迟到结果和其他聊天注入。切聊天立即clear的既有隔离不变。
- 设置页诊断改为“正文原文召回”，完整章节与连续性锚分开计数，数量预算省略与未命中区分。未扩展常用界面、计时器、宗族或独立API业务。
- 自动化：相关基线39/39；新增27项回归，最终相关65/65、全量979/979（并发2，37.81s）、typecheck、4/4正则及diff-check通过。6入口webpack在任务专用临时目录编译通过，仍有3项体积警告；不是正式release/JIT后处理或打包验收。
- 实际本轮写集8文件、823行（另有事前NEXT 95行与36个私人/旧交付未跟踪文件保留）。全仓默认scope检查包含预存dirty，报超预算/未知行/旧release路径警告，不能宣称整棵工作树scope通过；本轮未更改dist、release、package或manifest。
- Finish card：唯一问题=关键词召回完整原文；授权=本轮用户批准；允许=上述8文件；禁止=新增模块/模型/存储/发布；退出=自动化合同通过并记录真实宿主缺口。Chrome list_pages连接失败（未发现DevToolsActivePort），没有真实酒馆/移动端或模型阅读验收；driver-accepted=false。
- 下一门：另行授权本地打包，再在酒馆验证旧档案题名/别名/物件召回、刚归档下一轮、回滚、切卡、停用及Prompt Inspector完整文本。完整章节仍占模型上下文，数量预算不是任意长度档案或任何输入都必命中的保证。回退仅撤本轮8文件增量，保留既有NEXT及用户文件。

## 2026-10-02 · 跨卡时地与历史记忆隔离0.14.13（PACKAGED / HOST-PENDING）

- 驾驶员明确授权修复并打本地包；deliveryMode=component，不上传/提交/安装，不调用真实模型，不自动修复或删除旧污染存档。TavernWeave A0、源码质量Gate、组件/管线合同和D1已读；沿用现有宿主接口，不新增模型字段、依赖或持久化格式。
- 两处源级P1已复现：旧MVU正文随延迟定时器写进另一张卡同号楼层，旧Canon异步读取在B清空后注入A记忆。公开β1.7时间内核与该刷新尾部亦存在相同缺口；不能据此宣称用户真实存档事故所有原因已闭环。
- Structural=Local Fix，Execution=Staged Local Fix：时间回放/事件退役与记忆读取/入口清理各一个有界增量，源码+回归总预算600行，版本/构建/文档另属交付写集。新增回归先出现4项旧行为失败，再实现修复；保留纯时间内核规则，避免另建模型身份协议。
- 时间内核绑定卡片名+聊天ID+切换epoch，CHAT_CHANGED立即取消旧计时并重置玩家楼标记，回放还校验正文/回复槽；读写前核对身份，关闭后即使缺unsubscribe也不修改事件变量。旧保存完成不解锁新批次；已有正常同聊天继承/遣返回正保留。
- 自动/手动Canon记忆共用refreshFromSource，入口捕获命名空间和contextRevision，切聊天立即clear，退役先设disposed并使旧读取失效。读取代次淘汰迟到结果，不把取消变成正文模型错误；旧注入确认不覆盖新诊断。没有新增等待旧Promise的串行阻塞。
- 自动化：新增17回归，相关37/37、全量952/952（并发2，39.86s），typecheck、4/4正则及diff-check通过。6入口构建+JIT后处理、6清单哈希与语法、整段脚本语法、runtime/UI内嵌一致、组件格式及5交付校验和通过；3项体积警告仍在。
- 交付release/酒馆助手脚本-伊雍历史工作台-v0.14.13.json，1,697,117 bytes，较前包+1,229 bytes；SHA-256 ae2ad95e496bb4aefd4ffcb11c263e6c82f2b5effb09449b76fd521f18501ff8。展示仍β1.7 本地测试，固定β1/自动加载入口未重建，旧包及正则逐字节保留。
- 623事前哈希隔离增量：4源码（含版本）/2测试、package/manifest/预览、index/workbench/校验和、新包与验收说明/NEXT。其他既有文件无缺失/意外改动。全仓默认local-fix检查因预存dirty等仍超预算，不冒称整棵工作树通过。
- 未验证：Chrome连接不可用，真实酒馆切卡/停用/回滚时序待玩家按release/0.14.13-本地验收说明.md复验；同名卡与同聊天标识的宿主身份歧义未单测。已有污染不会自动还原，需要对应存档清洁楼层/备份及外部记忆核对。回退只换回旧本地包或撤本次增量，不撤先前授权改动；driver-accepted仍为false。

## 2026-10-02 · 传记资料用途边界与0.14.12本地包（PACKAGED / HOST-PENDING）

- 驾驶员明确授权按已确认方案修复并打包；deliveryMode=component，只交付本地酒馆助手脚本，不重封卡/世界书、不安装、不调用真实模型、不提交/上传。consult-library组件路由快照2026-08-18，ST-A0/A2、组件合同与code-quality Gate已读；无外部候选、依赖或宿主API变更。
- Gate：Structural=Local Fix，Execution=Local Fix Only；首次Active、具名补查与现有规划/扩写/复核属于同一传记资料用途路径。源码与回归显式预算400行，预期biographySourcePurpose/context/evidence/prompt和三个测试；禁止改其他模块业务/输出协议/持久化/年龄与Canon门。版本与正式构建另属本地打包写集。52/52相关基线通过，通用反例证实地点误召与模型名字补查可绕入核心；不冒称重放旧失败导出。
- 实施：题名与本系统专属内容共证识别运行资料，仅限制传记用途，不从总语料删除/关条目。冻结玩家指令允许明确核心/伊雍/契约研究；模型自造对象和sourceRefs不能自授权限。首次检索先于索引/人物附件过滤，补查使用同一用途门；明确研究仍完整保留原文并标机制/设定参考，不统一当历史身份证。
- 现有规划、单块/整批扩写与复核增加自然语言用途约束：资料相关不等于在场，不把运行核心无据物化，不凭补查同名为初稿背书。普通“核心”器物、带EJS的人设、姓名/别名补查、空白层原创与年龄/事件原句保留；不新增模型必填字段/调用/强制重试/硬报错/正文截字。
- 打包基准为0.14.11；本次同时纳入此前尚未打包的完整原文、长轮次与途中升级遣返恢复修复。数字版本0.14.12，展示仍β1.7 本地测试；线上固定β1加载器与旧离线包保留。484项事前文件哈希用于隔离本次增量，预存dirty与私人文档不清理。
- 自动化：新增6项回归，相关49/49、全量935/935（并发2，39.16s）、版本变更后5/5加载器兼容、typecheck与4/4正则通过。本地作者核心识别成立，但不是读取玩家实际安装世界书。正式六入口构建通过，移除4个Zod空JIT探针，保留3项既有体积警告。
- 包校验：6项清单哈希及语法、整段脚本语法、内嵌runtime/UI逐字节一致、组件格式/计划dry-run、5项交付校验和、稳定与未知脚本元数据、私人绝对路径检查通过。交付release/酒馆助手脚本-伊雍历史工作台-v0.14.12.json，1,695,888 bytes；比0.14.11增加1,699 bytes；SHA-256 c200f54f87aceac4f63d220932a1314f203bde7bab9d32ccfc349a8e2a30253d。
- 保留：事前文件无缺失；旧离线包、四正则、固定β1和自动加载器逐字节不变，构建器/扩展入口未改；本次新增用途工具、新包及验收说明，既有src/tests写集限四份源码（含版本）和三份测试，其他原有源码/测试哈希不变。最终全仓live scope包含预存dirty和私人/旧发布未跟踪文件，仍报94文件/3927已知行/4未知项超预算，不能宣称整棵工作树scope通过；484项事前哈希复验无意外改动/缺失，原214项产物211项不变，仅index/workbench/当前校验和更新。没有安装、暂存、提交或上传。
- 未验证边界：Chrome连接不可用；未知作者自定义运行条目不能保证都由高置信规则识别，未全面收紧世界书检索或引入EJS执行器。完整正文会增加请求体，模型容量与叙事质量待真实酒馆测试；已有错误史稿不自动改写。回滚只撤本次用途补丁/恢复旧包，不撤先前已授权修改；自动化不标driver-accepted。

## 2026-10-02 · 本轮完整证据与升级中遣返修正（SOURCE-VERIFIED / HOST-PENDING）

- 驾驶员授权修复本轮已查出的全部问题并移除按字符硬切正文路径。边界为源码与回归测试；版本仍为0.14.11，本轮不构建、不打包、不安装、不调用真实模型、不暂存/提交/上传。consult-library/A0、code-quality、API参考按分阶段最小修改合同执行，未重写业务模块或增加模型必填字段。
- 当前轮次恢复：优先只读当前swipe各楼MVU中的runId、入场时地和活动状态；缺少入场extra时不借上一轮。兼容适配器优先本轮入场时间，不能跨更新的玩家入场楼借旧metadata；同地点/同纪元重复进入也隔离。不确定边界时明确报错而非串轮。
- 长轮次：取消当前轮次的最近36楼/24楼裁选；本轮完整可见楼层按顺序进入冻结来源，普通早期行动、契约确认与入场正文都保留。准备缓存无入口标记时也覆盖所有前置楼；内部来源身份版本升至3，让旧裁剪pending在再次准备时重新冻结，不改玩家数据schema。
- 完整证据：已选世界书、MVU、聊天、传记、宗族、蝴蝶来源完整投递，取消字符硬/软预算、章节截取和滑动字符窗。传记人设补召回、全文参考、首尾摘要、当前场景、连续性原文、Canon行动/演变记忆及模型提示投影同步去掉正文截字/按字符丢源。仍保留按来源/楼层/锚数量选取、界面目录预览、错误摘要、正常语法解析及Canon撤回事实掩蔽；旧字符配置仅为兼容字段，不控制正文。
- 年龄阶段：仅MVU中的半岁/年龄/人生阶段括号标签可关联唯一世界书本人，保留原世界书生卒，不强行并入跨时代同名、明确生卒冲突或身体/灵魂/分身分支。泛用操作词“寻根溯源”等不再作为目录实体或检索锚误召回伊雍核心；明确核心/契约查询仍可读取，没有全局禁用核心条目。
- 自动化：事前定向130/130；最终929/929全量回归（并发2，38.18s）、typecheck、4/4正则、diff空白检查通过。新增13项回归覆盖超长必需原文、四模块完整投影、阶段别名及冲突、泛用词污染、升级缺extra、62楼普通早期行动、同地点重复进入、隐藏楼/空玩家MVU、缓存旧行动、当前场景与非JSON传记。首次默认高并发运行曾触发性能门波动；保留性能阈值不放宽，限并发全量复验通过。
- 范围：事前175份源码/82份测试哈希隔离本次写集：24个已有源码、7个已有测试及1个新回归文件，其他151个源码/75个测试保持。6项dist和208项release全部逐字节不变，无新增包；版本/加载器保持。全仓live scope含既有dirty和未跟踪私人/旧包，仍有90文件/3745行/3项未知的超预算警告，不能声称整棵工作树scope通过。
- 未验证边界：这次用户的jsonl及相关工作台导出目前在原Downloads路径已不存在，未冒充再次完成该原档回放；以先前查验结果和去标识合成回归验修。真实酒馆的途中升级→遣返、长轮次和契约带回仍待玩家实测，不能标driver-accepted。完整正文增加请求体，模型上下文容量/输出上限仍可能报错；修复不承诺无限长度。下一门为用户另行授权的本地打包与真实酒馆验收。

## 2026-10-02 · 0.14.11 跨时代人物与遣返收集修正（PACKAGED / DRIVER-PENDING）

- 驾驶员明确授权“对，就这么改，然后打包”；交付边界为独立本地组件包，不上传、暂存、提交或安装，不调用真实模型，不重封卡/世界书，不改聊天档案和固定β1加载器。数字版本0.14.11，展示β1.7 本地测试。
- consult-library/A0、code-quality Gate及组件更新合同已完整读取；deliveryMode=component，stage=checkpoint，沿用项目构建器。Local Fix Only分两阶段：①catalog人物锚关联；②butterflyController冻结失败状态，每阶段源码不超过200行；三份测试与记录总增量不超过500行。版本/清单/正式预览与构建产物为单独打包写集。事前480份文件已留哈希，预存dirty diff与旧包保留，不以HEAD全仓差异冒充本次范围。
- 已确认复现：同一二叶世界书写混乱纪元出身、MVU说明提到神明纪元契约，旧目录拆成两个required人物，主档未分到证据，正式Active门报no evidence passage。此复现由玩家原世界书加合成MVU说明构成，不等于已取得卡住时完整聊天快照。
- 实施：明确出生纪元优先于介绍里先出现的事件；MVU无明确出生时保持未定时代参照，只经现有唯一身份/生卒无冲突门关联主档。同一MVU姓名种子继承主记录时间锚，嵌套其他人物不继承；不同同名主档或明确出生冲突仍隔离。无新必填字段/依赖/模型调用，不扩大合并、不去掉人物证据门、不新增截字。
- 收集失败：文本与按钮freeze异常均发butterfly_pending错误状态，终止气泡收集计时，保留错误并向上抛出；未生成半份pending，不启动模型。停止/换聊天后旧epoch的晚失败不覆盖新任务，原楼可在正常清理后重试。
- 离线证据：改动前911/911，改动后916/916全量回归；定向catalog/controller122/122及正式Active四模块8/8通过。玩家二叶原条目+合成MVU与全部448开启条目两组正式Active复测均通过，各仅一个二叶且有证据；单条37ms、全书742ms，仅为本机离线检索，不是模型或真机表现。类型与4/4正则通过；版本变更后5/5加载器兼容测试通过。
- 打包证据：正式六入口构建通过，移除4处既有Zod空JIT探针，仍有3项既有体积警告；组件格式无错误，六bundle与内嵌脚本语法通过，完整index和JSON内联workbench逐字节校验，6项清单哈希、5项release校验和一致。
- 交付：release/酒馆助手脚本-伊雍历史工作台-v0.14.11.json，1,694,189 bytes，SHA-256 d2d542205b2c50c6458b2b98b44a8e3674c6f290a6f7703828b98c28fe4240af；比0.14.10增加511 bytes。事前212项dist/release中209项逐字节保持，仅index/workbench/当前SHA256SUMS更新，无缺失；旧包、四正则与β1/自动加载器保持。本次源码写集仅catalog/controller/core-version及三份回归，其余事前src/tests/scripts哈希不变。
- 全仓scope检查含既有私人/旧发布未跟踪文件：71文件、2925已知变更行、3未知行数，仍报超预算；不能声明整棵工作树scope通过。本次增量另以480项事前哈希隔离，未删除、暂存或上传任何已有文件。验收说明单独新增，不进入脚本运行时。
- 验收门：版本四处一致、六bundle清单哈希/语法、组件格式和内嵌完整运行时/UI校验；旧包/正则/自动加载器哈希不变。真实酒馆中的神明纪元二叶遣返、回滚再遣返、停止后重试与不同同名人物仍须玩家复验；自动化不得标driver-accepted。

## 2026-10-02 · 0.14.10 本地整合包（PACKAGED / DRIVER-PENDING）

- 驾驶员明确授权“打包，别上传”；比较基准为已发布β1.7/0.14.9。目标为独立0.14.10离线脚本，展示β1.7 本地测试；不上传、暂存、提交、安装、不调用真实模型，不重封卡/世界书，不改旧档和固定β1自动加载器。
- consult-library/A0及组件更新、卡流水线已加载。deliveryMode=component，stage=checkpoint；沿用项目打包器，只执行pnpm build、sync-manifest-hashes及build-tavern-test-loader，不执行包含自动加载器重写的package:release。输入为维护源码/规则、六入口bundle与正式预览，输出为新脚本JSON和既有四正则的同字节副本，不携带私人世界书或聊天数据。
- 写集：package、core/version、manifest、正式预览和NEXT；六dist、release/SHA256SUMS和新版本脚本。新目标事前不存在，dist解析绝对路径在本仓库内且非链接；410份现有仓库文件及210份dist/release已记哈希，暂存区为空。旧包、自动加载器、正则、既有未跟踪私人文档均保留。
- 验收：新JSON可解析、脚本ID/按钮/数据导出结构与旧包一致、嵌入完整正式运行时/UI、六清单哈希一致、版本四处同源、JIT后处理/语法/类型/回归/正则通过。真实酒馆回滚重试、契约带回与自然实体检索仍待玩家测试，自动化不得标driver-accepted。
- 结果：911/911回归、typecheck、4/4正则及diff空白检查通过；正式六入口构建完成并移除4个Zod空JIT探针，保留3项既有体积警告。组件格式校验无错误，六bundle及整个脚本语法通过，新包嵌入完整index和workbench，六清单哈希及新包/四正则共5项校验和一致。
- 交付：release/酒馆助手脚本-伊雍历史工作台-v0.14.10.json，1,693,678 bytes，SHA-256 f6160238ccd0ee3522aee1aa8fc38b12cdc76be2b96a4f13beac13cb3ed791e8；比0.14.9增加14,885 bytes（约14.5 KiB）。原210项产物207项逐字节保持，只有index、workbench和当前校验和文件更新；没有缺失，所有旧离线包、四正则与β1/auto-loader保留。此前源码/测试修改未被打包步骤改写，暂存区仍为空，无上传或安装。
- 下一门：玩家停用旧自动加载器/同功能扩展及旧离线脚本，仅启用新本地包后测试。优先验证回滚后同句遣返、停止后再重试、连续删楼和未改动同楼重roll；再验证成功契约+明确带回、仅签约、失败/FP不足及取消同行，以及短称号/事件/亲属方向和模糊年代。已归档旧错误结果不自动重写，需按原回滚流程重新生成。

## 2026-10-02 · 回滚遣返与契约赎出补修（SOURCE-ONLY / DRIVER-PENDING）

- 驾驶员授权修复两项已调查问题；使用 consult-library/A0、API-reference 与 code-quality。只改源码和离线回归，不改版本、不打包/上传/安装、不调用真实模型，不修改玩家世界书；保留此前检索 dirty diff 和旧产物。
- 分阶段边界：① 请求队列/取消（约 80 行）；② 回滚屏障、同楼身份及提交锁（约 240 行）；③ 完整行动/契约事实与提示词（约 120 行）。连同测试/NEXT总预算 1200 行。不是重写，不增加模型调用/必填字段/运行时依赖；内部可选指纹用于旧楼隔离，不改变既有导出读取能力。
- 验收：忽略 abort 的旧调用不占住重试；删楼清理受影响 pending、旧结果失效但不删已归档历史；同楼未改动重 roll 复用冻结结果。完整行动与契约确认到达蝴蝶生成和遣返正文；成功契约且玩家明确带回才按核心赎出，意向/失败/仅签约不当作已赎出。
- 证据限制：新导出有 reverted 记录但没有卡住时 pending，不能定位该次唯一根因。离线可复现竞态与丢证据点；真实酒馆回滚、重试及模型叙事验收仍须驾驶员测试，自动化不得标 driver-accepted。
- 实施：取消脱离忽略 abort 的旧队列，准备缓存及同楼提交锁按请求身份清理；连续删楼对账作为屏障，期间换聊天不清新聊天。受影响 pending 撤销、预生成结果标 reverted，已归档历史交 Canon 对齐而非删除。旧钩子晚失败不再清空新任务；等待遣返正文单独显示，不伪装仍在后台判断。
- 契约原文：选中的行动楼不再逐条裁到1500字，不再把AI楼排在后面挤掉玩家；长轮次保留契约/带回与相邻完整楼。提示词重复来源以 sourceIndex 同ID引用，完整原文只投递一份；原字段不变。核心赎出例外同时进入后台规则和本楼正文，不从关键字机械判定签约成功，不替玩家决定同行。
- 自动化：911/911全量回归（含新增11项及原测试边界加强）、类型检查、4/4正则、diff空白检查通过。受控测试覆盖忽略取消、设置读取挂起、连续删楼、换聊天、同楼重试/重roll、晚finally、旧钩子、长楼契约、来源改变与orphaned原策略；不是模型语义正确或真实宿主证据。
- 隔离六入口构建只输出忽略目录 tmp/butterfly-return-build-20261002，语法及非空动态Function检查通过；保留3项既有体积警告。该临时构建仍有4个已知Zod空JIT探针，未执行会改正式dist的发布后处理，不是交付包。dist/release共210项与此前有效哈希基线逐字节一致；版本、清单、旧包、自动加载器未改，无暂存/提交/安装/上传。
- 下一门：驾驶员另行授权本地打包，之后在真实酒馆测试“生成→回滚→同句遣返→再停止/重试”，以及成功契约+带回、仅签约、失败/FP不足和取消同行。已归档旧结果不自动改写；未标 driver-accepted。

## 2026-10-02 · 实体与散文检索分阶段修复（SOURCE-ONLY / DRIVER-PENDING）

- 驾驶员已授权按调查缺陷依次修复；本轮不打包、不改版本、不上传、不安装、不调用真实模型、不修改世界书。沿用 consult-library / A0 / code-quality Gate；不是重写或向量化。
- Staged Refactor 合同：① 名称/模板/字段误识别及旧称、事件档案（源码约 300 行）；② 明确亲属事件主体与三模块原文投递（约 150 行）；③ 纪元规范与年龄字面兼容、反例验证（约 150 行）。总预算本轮 900 行（含通用测试/NEXT），仅 retrieval 与三个现有 prompt；先前任务 dirty diff 保留。
- 红线：原输出字段、冻结上下文、开启来源门、Canon/生日与对应经历约束、历史继承和回滚不变；不加模型必填字段/调用/依赖。名称索引只是阅读线索，关系跟读不等于在场，无法机械判定的年代仍 unknown，不编造精确时间。
- 实施：字段/数字/模板字符串与真实姓名分离，中点姓氏不误拆；简称需姓名、触发键与独立正文共证，旧称和事件 _info 档案可定位。事件/本体关联单跳只读；具名父母成为实际方向主体，资料主人不替代亲属、不转借生卒，也不沿主人拉入其他亲属。
- 三模块投递：谱系别名不再依赖先抽到机器事实，墟境亲属/关联资料原文去重，传记直接对象附件不再被二次裁到12000字。保留原文EJS/IF但不执行、不当作已发生事实；此处完整附件会增加长人设输入体量，未承诺任意模型上下文容量。
- 年代/年龄：纪元名剥离已识别的叙事前缀并保留精确年和自定义名称；相对阶段保持 unknown，不推定远古=某个年份。外表年龄不当实龄，明确年龄字段兼容纯数字/中文数词，范围和未知值不硬换算。
- 回滚仅撤回本轮源码与测试 diff；私人世界书只离线读取，不保存公开语料夹具。基线889/889，最终900/900；typecheck和git diff --check通过。真实语料448开启条目重放通过：珊奈三档、可露琪亚、骸响/润泽龙姬与父亲方向；470出生锚保留。123关闭条目不进入正式语料，关闭的事件档案只在内存夹具中测试，不改原书。事件名跟读/英文档案、宏条件遮罩偏移、亲属与三模块长原文均有通用反例。
- 210个既有dist/release文件SHA256逐字节一致，版本仍0.14.9/β1.7，暂存区不触碰。完整scope-check已包含所有untracked：45文件/2003已知变更行/3未知计数文件，因预存私人文档与旧release发出范围告警，未虚报整棵工作树clean；本任务与上轮检索补丁仅17份源码/测试/NEXT，均在900行预算内，无删除。
- 下一门：经驾驶员授权后再打包，在真实酒馆测试自然简称/旧称、事件名、亲属方向、模糊年代和长人设传记；核对珊奈明确生日/事件年龄不被挪用。模型生成质量、真实宿主开启过滤与上下文/输出容量仍待验收，不记driver-accepted。

## 2026-10-02 · 称号与关联人物检索（SOURCE-ONLY / DRIVER-PENDING）

- A0 回执：code-quality-workflow 路由，知识快照 2026-08-18，加载 ST-A0；向量检索候选未采用。驾驶员要求自然输入称号时读到本体与分身，不要求手选或全名；不把资料跟读等同于强制在场。
- Refactor Gate Decision：catalog/sourceOwnership/cast/ruin prompt；Structural=Local Fix，Execution=Local Fix Only（本次显式预算：四份源码、一份通用测试与 NEXT，最多 500 行任务变更）。证据为真实元数据离线复现：纪元＋地点＋短称号使主档被 temporal-scope-unanchored 拒绝，分身未跟读；prompt 又只按全名筛选完整附件。
- 行为合同：只从当前可读语料中的标题、姓名、明确别名/称号及人物关系定位资料；作者标签、通用触发词、同姓不是人物同一性。明确关联只读参照，不新增 required 演员，不放宽年龄/史实/Canon，不新增模型字段、依赖或调用；原文完整附件保持。
- 最小步骤：补人物名称共证、单跳明确关系、只读关联资料投递；禁止改宿主开启/排除规则、生成协议、持久化、版本、dist/release、Git 或远端。无删除；回滚仅撤回本任务 diff，保留用户原有未跟踪产物。
- 基线：相关四份测试 96/96 通过，事前没有 tracked 修改；私人文档与旧 release 未跟踪文件预先存在，不清理不发布。验证：通用反例与端到端 prompt、真实世界书内存启用后离线复现、全量测试、类型与 diff 检查；真实酒馆及模型质量另待玩家验收。
- 授权：approved local fix；本轮不打包、不安装、不提交、不上传、不调用模型。
- 实装：独立字面姓名/称号与题名共证；首段简称不误取共用姓氏；作者题注不并入实体。已有名称/别名保留；明确本体、分身、宿主等关系只单跳跟读，歧义、否定和未求值模板不强接关系。关联名册 role=context、recommended，完整附件投递不限于输入全名；原有时间、身份、史实与冻结检查未删除。
- 自动化：新增通用回归 12/12（改前首批 8 项中 7 项失败），全量 889/889、类型及 diff 空白检查通过。真实世界书离线复现：438 条开启语料，三条 DLC 只在内存开启且不反写；四种称号/简称方向均把两个主档完整投进 CHARACTER_CARDS_FULL，关闭 DLC 时未读取。无真实模型请求。
- 范围：本任务六项文件，四源码＋通用测试＋NEXT，任务增量低于 500 行。完整工作树 scope checker 仍警告：另有事前存在的 28 项未跟踪文档/旧包，三个文件行数不可判定；没有删除、隐藏或暂存这些文件来制造通过。版本、宿主适配器、生成字段、dist/release、世界书文件和 Git 暂存区不变。
- 下一门：先按驾驶员选择打本地包或发布，再在真实酒馆开启对应人物世界书，输入短称号验证历史时期、资料与关联人物一致。离线原文投递已证实，不代表模型剧情质量或宿主导入已验收，不记 driver-accepted。

## 2026-10-01 · β1.7 发布（PUSHED / DISTRIBUTION-VERIFIED / DRIVER-PENDING）

- 驾驶员授权打包上传GitHub；发布名β1.7，数字更新协议0.14.9，合并此前0.14.5—0.14.8已完成源码。仅发布维护源码、通用测试、正式bundle、当前脚本及公开状态文档，不安装、不调用真实模型、不重封卡/世界书、不创建tag/Release。
- TavernWeave发布/组件/安全路由与A0/A2/A6/B2/D1/D4/D6已读；适配器使用pnpm package:release，明确构建、清单、离线包、自动加载器说明与校验和写集。已确认dist绝对目标留在本仓库内且不是符号链接，新0.14.9包不存在，209项旧产物与固定β1代码哈希留档，暂存区为空；远端main与本地HEAD一致。
- 红线：沿用生成、年龄/冻结、身份、Canon与回滚约束，无新必填模型字段/依赖/调用，不裁已选历史正文，不改旧档。私人介绍、聊天导出、旧测试包仅本地保留；固定β1地址、ID、loader 0.3.1代码保持。
- 自动化完成：877/877测试、类型、4/4正则、六入口生产构建/jitless、六清单哈希/语法、两完整脚本语法与组件计划/dry-run/暂存字节、包内runtime/UI一致、7项交付校验和通过；保留三项既有体积提示。192份源码/扩展/构建/bundle/脚本安全扫描high=0，与HEAD的75项既有HTML/正则/CDN形状数量相同，无新增；66项发布允许清单未发现私人路径或聊天导出，忽略目录中的诊断证据不发布。
- 交付release/酒馆助手脚本-伊雍历史工作台-v0.14.9.json，1,678,793 bytes，SHA-256：33ec705e7522b89c5b6f60bbf9d10ce258a9643da30cadab1029b75c2b73df8a。固定β1 JSON仅版本说明更新，20,686 bytes，SHA-256：99cd3a89c785f6e1b8d3d237b7bb12726dc4df3b0ef6a293a2a04804584d713f；loader代码保持ebd436749781c8de62d91bc371d703a658c3df0683a53f30d56d925c26abab25。
- 旧209项产物中205项逐字节保持，只有主运行时、工作台bundle、β1产物说明和SHA256SUMS变化；新增0.14.9包，无缺失。全部旧离线包、四正则和自动更新别名保留。
- 精确暂存66项且Git暂存字节与工作树一致，diff空白检查通过；构建后的加载器/生命周期12项补验通过。生产提交19ec1e58cfc6d88c3d51fc230a88c8a90161d897已标准推送origin/main，远端ref相同，无强推/tag/Release。私人介绍、聊天导出和旧本地测试包未加入提交。
- 首次远端15/22一致，CDN的清单及六bundle仍为旧缓存；仅刷新本仓库七个对应路径，服务均返回finished，再验GitHub raw/jsDelivr共22/22均HTTP 200、字节/SHA-256一致。覆盖自动加载器实际请求的eyon_loader=0.3.1、eyon_v=0.14.9，六入口、两个脚本、校验和及loader文件；保留首次失败与缓存刷新报告，不用版本文字代替分发证据。
- 下一门：已导入β1加载器的电脑/手机玩家完整刷新酒馆并核对β1.7，无需重导；网络失败可能回退已验证旧缓存。离线用户导入0.14.9包且停用同功能旧脚本/扩展；复测自然遣返等待、已选蝴蝶行动/演变继承、同人谱系重复生成与清空、进度/气泡关闭、页面自动刷新和手机交互。旧档不自动重写，真实宿主/模型质量仍driver-pending，不以发布授权自动记driver-accepted。

## 2026-10-01 · 0.14.8 自然遣返与历史继承本地包（PACKAGED / DRIVER-PENDING）

- 驾驶员明确授权打包测试；component模式，只交付离线酒馆助手脚本，不重封角色卡/世界书、不安装、不调用真实模型、不提交或上传。数字版本0.14.8，界面β1.6 本地测试；新包目标事前不存在，旧包与固定β1/自动更新脚本保留。
- TavernWeave组件与流水线路由，知识快照2026-08-18，A0/A2/A6/B2/D1/D4及组件/适配器/配置/验收合同已读。目标为合并已完成修复并证明包内同源；红线为生成约束、旧档、远端和固定入口不变；真实宿主验收仍由玩家进行。
- 适配器沿用pnpm build（六入口生产bundle、jitless，写dist）、sync-manifest-hashes（只同步清单六哈希）、build-tavern-test-loader（新v0.14.8 JSON、同源四正则和SHA256SUMS）；不执行会重写自动加载器的package:release。各步骤无项目dry-run，按源码审查写集并预检；组件导出另做只读计划/dry-run。dist解析绝对路径确认留在本仓库，打包前208项dist/release及406项工作树文件哈希留档，暂存区为空。
- 宿主须已有酒馆助手、当前聊天MVU和角色世界书；本包内嵌运行时、规则、UI和像素资源，不增加运行时依赖。不产出全卡、世界书或PNG，保留全部已完成源码补丁。
- 自动化：877/877全量测试、类型检查、4/4正则、正式六入口构建/jitless、六清单哈希/语法、整段脚本语法、组件格式与UTF-8组件计划/dry-run、包内runtime/UI逐字节同源、5项交付校验和通过；保留三项既有体积提示。无新增运行时JIT探针或私人绝对路径；首次校验命令的Windows ESM路径写法及实验警告混入输出分别修正后重跑通过，不涉及源码变动。
- 交付release/酒馆助手脚本-伊雍历史工作台-v0.14.8.json，1,678,817字节，SHA-256：ca479e02368f7911fc2c27c3cc701900314aef1ee865d8f40ced472735d3c92d。比0.14.7增1,182字节（约0.07%）；稳定ID、enabled、button、data、export_with及未知字段保持。包内完整历史投递与承接提示标记已验证。
- 既有208项产物中205项逐字节保持，仅主运行时、工作台bundle和SHA256SUMS更新；新增一份0.14.8，无缺失。旧包、固定β1与自动更新JSON、四正则不变。暂存区保持为空，无提交、安装或上传。
- 下一门：停用旧工作台/自动加载脚本及同功能扩展，只启用本包并刷新；测试“好了，遣返吧，伊雍——”后台未完成时仍等待，然后重新探查日志3相关历史，核对原行动/地点/能力来源/后果不被改写。旧史稿不自动重写，真实电脑/手机、模型质量与宿主上下文容量均待玩家验收，不记driver-accepted。

## 2026-10-01 · 自然遣返与蝴蝶历史完整继承（SOURCE-ONLY / DRIVER-PENDING）

- 驾驶员授权修复自然遣返，并要求墟境拿到蝴蝶日志的行动记录与历史演变。仅源码：不改版本、不重打卡/本地脚本、不上传、不安装、不调用真实模型、不改旧档。0.14.7离线包与线上β1.6均未包含本轮修复。
- TavernWeave路线code-quality-workflow，知识快照2026-08-18，已读consult-library/A0与Gate合同；两个Local Fix Only，允许7个源码/测试及NEXT共8文件、350行内。红线：原有输出结构、年龄/人物附件/Canon修订与回滚门不变，无新必填字段/依赖/模型调用，不强制改变二叶生死。
- 遣返允许伊雍尾部呼语、破折号/省略号、礼貌“好吗？”、单独末句，以及明确退出/离开/结束墟境；原玩家输入仍用于楼层与事务绑定。否定、假设、第三人转述、普通“回去吧”不授权切换。MESSAGE_SENT和生成前仍共用同一准备事务，后台未完成时继续等待，不绕过结算。
- 当前有效且已被检索选中的蝴蝶日志完整成为一个EvidencePassage，不按段落得分只取时间表，不受通用摘录预算裁剪，也不挤掉required人物证据；usedChars仍记录实际全文长度。只完整投递已选来源，不把所有历史堆入提示词；相关日志较多时输入体量会增长，宿主模型上下文容量仍须实测。
- 异地reference渲染不再二次裁剪蝴蝶正文；大纲、扩写、精简恢复共享完整行动/演变。提示要求承接原事件行为、地点、能力来源与结果，原创只补未定内容，后世事实不倒灌成当时能力。Markdown时间表中的冒号不再被字段解析误造成人物，原表内容不删除；实体索引、完整人物原文和年龄锚其余路径保持。
- 先复现4项失败回归；修后877/877全量测试、类型检查、4/4正则、diff空白检查、临时六入口生产构建/语法及4个预期JIT空探针审查通过，保留3项既有体积提示。用驾驶员导出重放：日志3由旧189字时空表变为1167字完整原档，行动/演变均在且逐字匹配，假时间表演员0；此重放不含导出未保存的原始Canon分支，不能证明所有作用域筛选问题已解决。长非命令解析20次合计约1.6ms。
- 隔离构建只写忽略的tmp/return-continuity-build-20261001，主bundle比既有dist约增1174字节；dist/release/清单/加载器保持。整工作树scope包含既有脏文件及私人/旧发布未跟踪文件，仍超预算且有release禁区告警，不宣称全仓通过；本次独立增量另用事前406项文件哈希核验。
- 下一门：另行本地打包后，玩家在真实酒馆输入“好了，遣返吧，伊雍——”，观察后台等待、正文与归档，然后重新探查日志3的目击者后续，核对事件原因/地点/诅咒来源不重写。现成旧史稿不会自动改，未进行真实电脑/手机或模型质量验收，不记driver-accepted。

## 2026-10-01 · 0.14.7 补修整合本地包（PACKAGED / DRIVER-PENDING）

- 驾驶员授权先打包测试；交付模式component，仅离线酒馆助手脚本，不安装、不调用真实模型、不提交或上传。数字版0.14.7，界面仍为β1.6 本地测试；保留0.14.6及全部旧包，线上β1加载器代码与固定地址不改。
- 按TavernWeave组件与项目构建适配器执行。范围仅版本元数据、正式六入口bundle、清单哈希、新离线JSON及交付校验和，合并此前全部已完成源码。宿主仍须酒馆助手、当前聊天MVU及开启的角色世界书；不重封角色卡、不同步私人条目、不新增运行时依赖。
- 只执行pnpm build、sync-manifest-hashes与build-tavern-test-loader，不运行包含自动加载器重写的package:release。dist绝对目标已确认在本仓库内，新v0.14.7目标不存在；打包前dist/release共207项哈希留档。
- 自动化：872/872全量测试、类型检查、4/4正则、正式六入口构建/jitless、六bundle清单哈希及语法、完整脚本语法、组件格式/导出dry-run、包内runtime与UI逐字节同源、5项交付校验和和diff空白检查通过；保持三项既有构建体积提示。未并行运行性能敏感测试与构建，未修改性能门限。
- 交付：release/酒馆助手脚本-伊雍历史工作台-v0.14.7.json，1,677,635字节，SHA-256：435fe2af916d4cebb8b510c86884b9d9a2b21be88901f25f89949ba0e888c39d。脚本稳定ID、enabled、button、data与export_with元信息保留；新功能标记与默认展开进入正式UI。比0.14.6增加4,615字节（约0.28%）。
- 产物保留：既有207项中200项逐字节不变，仅六正式bundle与SHA256SUMS更新，新增一份v0.14.7包，无缺失；旧离线包、固定β1及自动更新JSON、四正则全部保持。暂存区为空，无提交、安装或上传。
- 下一门：停用旧工作台/自动加载脚本与同功能扩展后导入本包并刷新，测试气泡×不停止、不被同任务状态弹回，主动点击球恢复，空行与第N份/已完成x/x不重复；单人谱系清空确认后刷新不复活旧档，其他人物/手选MVU引用/史料保留，身份补充默认展开。真实电脑/手机、IndexedDB与模型生成质量仍待玩家测试；未标driver-accepted。

## 2026-10-01 · 气泡与单人物谱系补修（SOURCE-ONLY / DRIVER-PENDING）

- 驾驶员授权将此前查验问题一并修改：单人物谱系清空、身份补充默认展开、阶段/完成数/重试文案去重、气泡分隔用空行、新增关闭按钮。交付仍为源码，不改版本、不重新打包、不上传；之前0.14.6包没有本轮补丁，后续交付需另行构建。
- TavernWeave采用consult-library/A0/C2/C11、code-quality、embedded-ui与component-update路线；有界Local Fix，允许18项源码/测试/交接文件、750行内，不改检索、提示词、模型输出结构、年龄/冻结约束或MVU/Canon，不新增依赖。现有脏工作树、私人资料与旧产物保留，不把局部预算通过当成整仓通过。
- 单人清空需要确认，只作用于当前聊天所选MVU人物的全部新旧谱系与相应临时墟境引用；共用稳定身份匹配，旧无ID档精确姓名兼容，同名不同ID不混删。肉身/灵魂家族作为同一人物记录一起清空，构装体等身份不受模板差异限制；其他人物、手选MVU引用、已生成史稿、传记和历史档案保留。不改MVU/世界书/Canon；正在生成时拒绝清空，读人物期间换聊天则取消旧操作，已发起本地写只作用于捕获的旧聊天，不承诺跨存储原子撤回。
- 身份补充首次默认展开，玩家自行收起后仍由现有DOM状态恢复逻辑保留；清空入口放在构建按钮下方，使用工作台主题变量。结果经门面与UI窗口广播，让宗族、墟境与设置页同步刷新，迟到通知不得污染新聊天。
- 流程只提供总起点和已完成计数，请求只提供当前阶段；当前史稿用“第N份”，完成进度仅一处x/x，尝试次数只显示在重试标记。气泡详情及总耗时/模型等待分行空行显示，人物姓名内部间隔号不改；技术重试详情仍留错误日志。
- 气泡新增带可访问标签的×按钮，触屏44px；关闭不派发取消、不清任务/计时，同一任务的心跳、阶段、重试和完成不会强行弹回。主动点击悬浮球或新任务开始才恢复；原停止按钮保持取消链路，换聊天与卸载仍清理旧计时器。
- 提示新旧排序改用递增更新序号，与任务/请求时间戳分开；同毫秒内收到完成与新任务状态时，不会显示旧结果，也不会影响计时。
- 验证基线860测试通过；新增受控DOM/实际函数回归覆盖单人新旧档清空、同名与聊天隔离、特殊身份匹配、引用/草稿清理、生成互斥、迟到结果、气泡关闭/心跳/重试/完成/主动恢复/停止、默认展开与空行。受控DOM不是浏览器或真实酒馆证据；电脑/手机及真实IndexedDB操作仍待玩家验收。构建只输出忽略的tmp/bubble-followup-build-20261001，不改dist/release/清单或自动加载器；保留三项既有体积提示。
- 最终自动化：872/872全量测试、类型检查、4/4正则、六入口生产构建与语法预检、diff空白检查通过。本轮同时跑构建的测试轮曾触发旧性能门（热检索p95=446.94ms，门限100ms）；停止并行构建后全量复测通过，未改检索或放宽门限。临时bundle只做编译/语法与空JIT探针检查，不充当安装包；dist/release共207项字节哈希全部保持。增量修改15项源码/测试/NEXT文件，没有暂存、提交、打包、安装或上传。
- 下一门：完成最终自动化与字节保留复核后，由驾驶员决定本地包；真实宿主验证清空后刷新不复活旧档、其他人物保留、气泡关闭不停止/不弹回、主动恢复与原停止按钮。未标driver-accepted。

## 2026-10-01 · 0.14.6 状态、取消与刷新整合本地包（PACKAGED / DRIVER-PENDING）

- 驾驶员授权修复查验问题并合并此前三项修复打包；交付模式component，仅本地离线酒馆助手脚本，不安装、不调用真实模型、不提交或上传。数字版0.14.6，界面β1.6 本地测试；远端β1.6与固定自动加载器未改。
- TavernWeave采用library/A0、code-quality、embedded-ui、API-reference、component-update/card-pipeline路由，快照2026-08-18；目标为直观任务链与可靠刷新，红线为检索、年龄/冻结约束、模型输出及存储结构、旧档和旧包不动。只增加运行时状态/请求/上下文租约，不新增依赖、模型必填结构或调用。
- 状态统一投影：流程总耗时不被单次请求心跳、重试或单候选失败重置；分开展示请求等待、史稿已完成x/x和尝试轮次，准备/扩写/复核/保存/等待玩家/正文有明确标题，等待玩家不是模型忙碌。恢复请求仍保持忙碌且可停止；单候选失败不提前结束整批任务。
- 生命周期：同类流程和底层请求分别隔离；停止先撤销状态与租约再清理提示；上下文切换立即隔离旧请求、旧刷新、迟到错误和引用广播；停止后的旧任务不能武装下一楼或清掉重试状态。引用读改写按聊天排队，连续添加/删除不丢更新。已进入宿主的单次写操作无法保证撤回，守卫阻止后续动作，不承诺跨宿主原子回滚。
- 页面：史稿/任务草案/正文提交/归档自动刷新，跳过请求心跳重绘风暴；保留当前人物、节点、书/章节、任务编辑草稿、焦点、光标和滚动，设置页迟到的模型列表/诊断结果不覆盖新选择；切换聊天清理旧临时视图。合并完整MVU名单准入、双侧家庭与特殊源流展开、手动新增墟境人物默认启用；人数是合理扩展目标而非硬凑7人，旧谱系不会自动重写。
- 适配器为pnpm build、sync-manifest-hashes、build-tavern-test-loader；没有运行package:release的auto-update-loader步骤。生产六入口、清单哈希、新0.14.6离线JSON和SHA256SUMS为本地构建产物；四正则仅同源复制且字节不变。既有206份dist/release文件中199份不变，仅六bundle及SHA256SUMS更新；旧包/固定β1与自动更新JSON全部保留，缺失0项。
- 自动化：860/860测试、类型检查、4/4正则、生产构建/jitless、六入口哈希与语法、整段脚本语法、组件格式、包内runtime/UI逐字节一致、5项交付校验和及diff空白检查均通过。新回归覆盖时钟与计数、延迟入口读取取消、旧请求排队、停止后重试、旧聊天错误、引用竞态和章节/编辑状态保持；不把受控DOM测试记为浏览器或实机证据。构建保留三项既有体积提示。
- 离线包release/酒馆助手脚本-伊雍历史工作台-v0.14.6.json为1,673,020 bytes，比线上0.14.4多22,495 bytes（约1.36%）；SHA-256 `447cb3dc8076531ed444a3eebeac3857dcb1a0ed471e6d9385045e02d12d5c98`。运行时/界面/规则/像素资源已内嵌，酒馆助手与MVU仍由宿主提供，世界书沿用当前卡启用条目。
- 写集维持有界修复而非重构；功能源码/测试及必要版本/交接元数据合计41项，比初始40项估算多1项，仅为本地版本对齐，不扩展业务范围；生成产物另计，既有私人未跟踪文件未改、未清理。下一门：停用旧工作台、自动加载器及同类扩展，只导入本地包；电脑/手机复验x/x、重试计时、停止后重试/换聊天、自动刷新与编辑保留，再重新生成玲山/达蒙/构装体并检查新增人物参考默认开启。真实宿主、手机、模型质量未验收，不记driver-accepted。

## 2026-10-01 · 宗族与手选墟境人物三项修复（SOURCE-ONLY / DRIVER-PENDING）

- 驾驶员批准三项源码修复：当前MVU人物再次建立族谱被拒、普通家庭展开退化且每代人数过少、手动加入墟境重点参考人物默认启用。当前保持β1.6／0.14.4，不打包、不上传、不安装、不调用模型；旧档不自动重写。
- TavernWeave使用consult-library、code-quality及embedded-ui路线，快照2026-08-18；已读A0与控制中心状态链C2。三个Local Fix分别锁定准入、生成合同、界面选择状态；无重构、依赖或设计资源变更。合计允许11个源码/测试/NEXT文件、400行内；旧发布目录和现有私人未跟踪资料保留。
- 准入只核对本次读取的完整MVU名单，不再把active检索摘录误当完整名册。脚本专用可选名册不发送模型；当前名单为空仍拒绝，旧族谱不能赋予准入。检索选源、完整人物附件、引用句柄、Canon与年龄锚不变。
- 普通及原界生物恢复按父母两侧家庭、祖辈与旁系展开，人数作为尽量接近的目标；初次与纠正提示共享合同。构装体保留创造者/主人/具体前代分线、穿越者保留原界日期、夺舍/转生两家族分开计数，不为凑数硬造血缘。人数不足不新增报错、模型必填字段或额外调用，不改变旧v2存档和现有树线布局。
- 手动新增引用的事件只启用新增人物；已有关闭项不随重复广播或普通刷新打开。按钮、aria-pressed与实际生成selectedCharacters共用选择状态，已有有效输入草稿同步保存选择；新建任务继续清空选择，自动关联整个宗族仍默认关闭。尚未生成的空白表单不新增持久化格式，完整重载仍沿用原有草稿恢复边界。
- 自动化：846/846测试、类型检查、4/4正则与差异空白检查通过；覆盖完整MVU名单/空名单、无MVU摘录仍重复生成、双侧家庭与稀疏整图保留、特殊源流，以及编译后的实际UI绑定在受控DOM中的加入/取消/刷新/新建任务/生成输入。未做真实酒馆或手机验收，也未调用真实生成模型；自然语言人数目标不等于固定产出7人保证。
- 最终完整工作树scope检查包含既有25份私人/旧发布未跟踪文件，仍提示全局超预算、未知行数及release路径，不能记为全局scope通过。本次批准补丁为11文件；206份dist/release文件逐项SHA-256不变，清单/版本/加载器未修改。未清理、暂存或上传那些既有资料。
- 下一门：驾驶员决定本地包或同版本发布；打包后在酒馆重新生成玲山、达蒙与构装体谱系，右键加入单个人物确认默认启用，取消/新建任务后确认不被重新勾回。源码完成与玩家验收、生成产物、Git上传是独立门。

## 2026-10-01 · β1.6 同版本谱系补丁发布（PUBLISHED / DRIVER-PENDING）

- 驾驶员明确授权打包上传，并要求版本不变；展示保持β1.6、数字协议保持0.14.4。交付模式component，仅维护脚本源码、公开测试、清单/正式bundle与当前离线脚本，不重打角色卡/世界书，不安装或调用模型，不创建tag/Release。
- 已加载TavernWeave component-update/card-pipeline/security路由，快照2026-08-18，A0/A2/A6/B2/D1/D4/D6与组件/适配/验收/配置/安全合同；无设计候选。A0：目标为已批准谱系补丁发布，红线是检索/年龄/身份/Canon及固定加载器不动，验收分为自动化、产物一致性、Git推送、远端分发与玩家宿主实测。
- 适配器沿用pnpm package:release（六入口生产构建、jitless、六哈希、离线脚本/四正则、固定β1脚本和SHA256SUMS），写入均在当前仓库。它会覆盖同版本0.14.4：事前已将旧离线包/β1脚本复制到忽略的tmp/release-beta16-patch/previous，并记录207项现有产物哈希，Git历史也保留旧公开包。0.14.5及其他旧本地包不改不上传。
- 加载器逐次请求清单、优先联网取两bundle并验证哈希，无仅按版本相等跳过分支；同版本CDN缓存可能落后，推送后需核对实际清单与加载器URL。固定加载器内容、ID、开关、按钮与数据保持；网络失败仍回退旧已验证缓存。
- 依赖保持：离线包内嵌运行时/UI/规则/像素资源；自动版内嵌固定加载器、远程读取本仓库清单和两bundle；酒馆助手/现有MVU由宿主提供，世界书沿用当前卡开启条目。无新增远端依赖/库/媒体。真实谱系生成与手机执行待玩家复验，不以发布授权推断driver-accepted。
- 上传采用精确文件列表，排除私人介绍、导出附件、旧本地测试包与诊断说明；事前当前分支/远端main均为ebb1ffc且暂存区为空。838/838测试、类型、4/4正则、发布构建/jitless、六入口哈希/语法、组件计划/格式/暂存字节及包内runtime/UI一致性全部通过，保留三条既有体积提示。
- 安全基线复核189份文件：高危0，既有HTML/正则/CDN扫描形状75项与HEAD数量一致，无新增形状；未更改扫描规则。207项事前产物中仅两份重建bundle、当前离线0.14.4与SHA256SUMS变化，其余旧包/固定加载器保持；UI bundle回到线上β1.6后也与Git HEAD一致。
- 当前离线包1,650,525 bytes，SHA-256 `70f6ccedefb0478d2e93266c64725d1c96dd0d34fe7ef2d27442e66b907179d5`；β1 JSON 20,686 bytes，SHA-256仍为 `74a6126e0902b5a8def10af859c3906fe6850d3062cf20618c118e0383584d46`，加载器代码SHA-256仍为 `ebd436749781c8de62d91bc371d703a658c3df0683a53f30d56d925c26abab25`。下一门为精确暂存提交、Git推送与实际CDN URL校验；真实酒馆仍待玩家复测。
- 已精确提交11项公开文件并推送生产提交 `1bdba233313f50d6a3f41be9d0fe386d2543e8c7` 至main；暂存内容无私人绝对路径、导出附件、密钥形状。首次远端校验15/18通过，CDN的清单/主bundle/离线包仍旧；只刷新这三条本仓库@main路径，缓存服务均返回finished且未限流。随后按加载器实际0.3.1清单查询和0.14.4 bundle查询复核，GitHub raw/jsDelivr 18/18项均HTTP 200、字节与SHA-256一致。
- 下一门：仅启用β1自动加载器，停用本地离线脚本/同类扩展，电脑或手机完整刷新后重新生成谱系。界面仍为β1.6，不能凭版本文字判断补丁；网络失败仍回退旧已验证缓存，旧档不自动重写。发布与网络一致性不替代真实宿主/模型质量验收。

## 2026-10-01 · 0.14.5 本地谱系补丁测试包（CHECKPOINT / DRIVER-PENDING）

- 驾驶员明确授权打包测试，交付模式component，仅酒馆助手离线脚本；不重打角色卡/世界书、不安装、不调用模型、不提交/推送。线上β1.6／0.14.4与固定β1加载器保持。
- TavernWeave路由component-update + card-pipeline，知识快照2026-08-18；已读A0/A2/A6/B2/D1/D4及组件/工具适配/验收/配置合同。无设计候选采用。A0：目标本地补丁包、红线旧包/加载器/生成约束不动、验收构建/字节/语法/组件验证与玩家实测分离。
- 活动配置manifest/package/core version、扩展版本与正式预览均为0.14.5，界面标明本地测试。更新加载器说明是其发布时快照，不能强制等于本地源码；校验改为格式及版本先后，仍锁住loader代码哈希、身份与行为。
- 适配器：pnpm build（生产六入口、jitless，写dist），sync-manifest-hashes（只写清单六哈希），build-tavern-test-loader（新v0.14.5 JSON、同源四正则、SHA256SUMS）。不会执行package:release中的auto-update-loader步骤。生成目录dist绝对路径已核对在本项目内；旧包/加载器204项基线先记录哈希。
- 依赖：运行时/规则/像素资源/UI已内嵌，酒馆助手与现有MVU由宿主提供，世界书沿用当前卡开启条目；不交付新卡/世界书/PNG，不新增远端依赖。只读组件计划、导入结构与包内runtime/UI字节分别校验，真实宿主仍待玩家测试。
- 允许写集：版本配置、预览、测试、NEXT、六dist、清单哈希、新0.14.5离线JSON和校验说明/同源正则/校验和，tmp只存本轮验证产物；此前补丁三文件保留。下一门为离线校验收口后玩家重新生成谱系。
- 打包完成：838/838测试通过，类型、四份正则、生产构建/jitless、六入口哈希与语法、整段离线脚本语法、组件计划/格式/暂存字节及包内runtime/UI一致性均通过；保留三条既有体积提示。
- 包为1,650,556 bytes，比0.14.4增加1,360 bytes（约0.08%）；SHA-256 `fce38eb26b666b7a3b48ee02928ffc3388bc6d4a8c833f92149c58bc3de67311`。204项既有产物基线中201项字节不变，仅两份重建bundle与SHA256SUMS更新；新添0.14.5离线包，旧包及固定β1入口未变。
- 真实酒馆、移动端及模型生成质量未测。下一门：停用旧工作台与β1自动更新，仅启用本地0.14.5，刷新核对版本并重新生成谱系；旧档不自动重写。未提交、未上传，不能将本地通过记为驾驶员验收。

## 2026-10-01 · 谱系中心人物原文投递补齐（SOURCE-ONLY / DRIVER-PENDING）

- 驾驶员批准局部补齐；范围锁定提示词、回归测试与本交接，预算3文件/140行。不改检索、年龄/身份/Canon/引用约束、输出结构或调用次数，不打包、不改版本、不上传。
- 缺口复现：检索已有长主档及补充附件，但谱系初次/纠正提示词未投递，主档中部关系说明丢失；新增两项测试修复前均失败。
- 已补：只投递中心人物及其已归属的主档、习惯/背景/组织补充与MVU完整原文，不裁尾；按快照与内容哈希去重，不堆入无关人物。别名/已有实体身份匹配，不新增必填字段或引用句柄；原文只读、EJS分支不执行，当前有效Canon修订优先。
- 自动化：838/838测试通过、0失败/跳过；类型与diff空白检查通过。长主档中部、末尾、MVU末尾、别名、重复及无关附件、上下文不变均覆盖初次和纠正路径。
- 范围核验包含23份既有未跟踪私文/旧本地包，因此整工作区范围检查有超预算/未知行数/release禁区告警；它们未改、未删、未暂存，不能以局部通过声称工作区干净。生产dist/release、加载器与线上β1.6未变。
- 下一门：授权打包后再生成产物，真实酒馆重新生成谱系验收；旧档不自动重写。附件不再由此处裁切不等于上游永不截断；传记原有12k附件预算和墟境链路保持。

## 2026-10-01 · β1.6 发布收口（数字协议0.14.4）

- 驾驶员报告0.14.3三个已知事件候选的正文符合预期，并明确授权改为β1.6上传GitHub。此次仅版本、发布说明、生产构建及远端分发验证，不改生成逻辑或加载器代码；不重打角色卡，不新增模型字段/调用，不裁切人物原文。
- 展示统一为β1.6，manifest/package/扩展与数字更新协议为0.14.4，避免覆盖0.14.3本地包。β1固定文件名、ID、清单URL和loader 0.3.1保持；本轮发布须证明加载器代码哈希与β1.5一致。
- 上传仅维护源码、通用回归测试、生产bundle、清单、当前脚本/正则及必要文档；排除私人介绍、导出世界书/聊天、旧本地测试包、release/杂项与本地诊断报告。旧文件不删除。
- 自动化：836/836测试通过、0失败/跳过；类型、四份正则、发布构建/jitless、六入口哈希/语法、组件计划/格式/暂存字节与包内runtime/UI一致性通过；保留三条既有体积提示。β1.5到本轮的loader代码及ID/启用/按钮/data逐字节保持，原0.14.3包哈希未变。
- 安全：171份源码、扩展/构建脚本、六bundle及当前两脚本均无高危命中；HTML与CDN命中数量保持并核对转义/静态模板与本仓库SHA校验。主bundle正则形状计数比β1.5多一项，复核新增片段均为日期与奖励的算术表达式，并非正则（false-positive）；未改扫描规则或降低严重度。待上传文件无私人绝对路径或用户导出附件。
- 离线包1,649,196 bytes，SHA-256 `f682eea670fe32938aa4a5701df4387ad03c8360b06a882409871e359dd5888d`；β1 JSON 20,686 bytes，SHA-256 `74a6126e0902b5a8def10af859c3906fe6850d3062cf20618c118e0383584d46`（仅版本说明更新）；loader代码SHA-256仍为 `ebd436749781c8de62d91bc371d703a658c3df0683a53f30d56d925c26abab25`。
- 已推送生产提交 `50c7dbd53c17ac2ae894ca8aeba67df45ea81d4b` 至GitHub main。GitHub raw与jsDelivr共18/18项（清单、六入口、β1加载器JSON及0.14.4离线包）HTTP 200，字节与SHA-256全部和本地一致；CDN采用loader实际使用的0.3.1清单查询及0.14.4 bundle查询。无需清缓存或修改加载器。
- 下一门：真实酒馆自动加载执行需玩家完整刷新后核对β1.6；网络文件一致不等于宿主执行验收，其他未验收场景不自动写driver-accepted。

## 2026-10-01 · 0.14.3 墟境已知事件选时修复（本地包 / DRIVER-PENDING）

- 驾驶员批准直接修复并打本地包；不上传。只处理自动选时、明确日期被钳制、同事件候选日期要求冲突和恢复提示丢原文，不重写检索/谱系，不增加必填模型字段、事件抽取器或API调用。
- 证据：用户0.14.2导出中，自动范围479年起排除了478年生日事件；三个候选被改写到479/480/481年。完整习惯/生日原文其实已投递。三次尝试日志为TRUNCATED、EMPTY_RESPONSE/<none>、第三次恢复成功，不是三次史实复核。
- Local Fix分边界执行：自动范围在有明确方向/人物参考时成为完整历史包络，月日不再随机切走生日事件；参考人物不升级演员，父辈史不套子女生年。大纲不静默改明确节点日期，沿用范围校验修复；同事件可共日期，同日按时刻推进。规划前核对原句、年龄和相邻亲属经历；恢复只缩减输出，保留已有完整人物与舞台资料；同一附件重复命中只投递一次。
- 基线827项；新增8项，835/835全部通过、0失败/跳过；类型、四份正则、生产构建、jitless、六入口哈希/语法、整段导入脚本语法、组件格式/暂存字节与包内runtime/UI一致性均通过。保留三条既有构建体积提示。用户导出离线回放：四份人物附件1390/1488/4353/21492字完整投递，478年事件进入自动包络，原出场策略保持。未复制私人资料、未调用模型、未安装酒馆或推送。
- 本地包1,649,209 bytes，比0.14.2增加1,568 bytes；SHA-256 `c4189512cc677e3e2594468bcc4b926667d2c6bb4c3d7a97fa07c3247ab32340`。旧0.14.2、自动更新JSON和auto-loader.js哈希不变。
- 本地交付与最终自动化证据另存0.14.3本地验收说明（不随上传）。旧0.14.2和自动更新入口保留；导入新包后必须重新生成候选，旧冻结错误记录不自动改写。真实模型质量及接口稳定性仍待驾驶员实测，不承诺上游永不截断。

## 2026-10-01 · 0.14.2 已知事件与特殊谱系整合（本地包 / DRIVER-PENDING）

- 驾驶员批准本次修复并与之前源码完成的特殊谱系一并打本地包，不上传。版本按补丁递增为0.14.2，交付仅酒馆助手脚本组件，不重打角色卡或修改世界书。
- 最小修改合同：显式角色标签/详情包裹关联补充条目；EJS模板外独立生日字段及MVU明确实龄恢复既有年龄通路；墟境规划、扩写先遵守已知事件年龄/日期/时刻，再发挥未知内容。组织条目仍是组织，跟读不等于新增演员。
- 红线：不执行EJS、不抽取未求值分支为硬事实、不增加模型必填字段/语义预编译调用，不把历史事件中的年龄当作当前年龄；保留旧年龄、分阶段与冻结大纲约束。旧包、自动更新入口、私人资料均不覆盖；不提交/推送/安装或调用模型。
- 验收：补充条目整文交付、组织与角色不混同、生日/实龄兼容、条件分支与历史裸年龄反例、四模块和旧成功链路回归；测试、类型、正则、生产构建及脚本格式/包内字节分别核验。真实酒馆仍为driver-pending。
- 收口：827/827通过；类型、正则、构建、jitless、六入口哈希、整段语法、组件计划/格式/暂存字节与包内runtime/UI一致性通过。实际世界书三个开启的珊奈条目完整交付，470年生年恢复，习惯中八岁生日当晚原句不丢失；未复制私人资料。
- 本地交付：`release/酒馆助手脚本-伊雍历史工作台-v0.14.2.json`，1,647,641 bytes；SHA-256 `eae2371cc5960ac5fb4abe490bdab8da8cef94e88241eb77da23edfe82b5de91`。旧0.14.1与自动更新入口哈希保持，未上传/安装/模型调用。
- 下一门：仅启用0.14.2，重新生成珊奈已知事件候选（旧冻结记录不自动重写）；同时实测特殊谱系auto、原界相对日期和双家族。完整证据与边界另存0.14.2本地验收说明（不随上传）。

## 2026-09-30 · 特殊谱系质量修订（源码完成 / SOURCE-ONLY / DRIVER-PENDING）

- 驾驶员已批准实施：锁住身份延续、身体载体及关系成立时期；界面只呈现自然称谓、简介和必要的家族切换，不显示“本次原创”或技术时间轨。
- 冻结范围：构装体分清创造者、主人、具体前代个体与同源个体；抽象型号/组织只作来源说明，不伪造人物，也不把创造者祖先变成造物祖先。穿越者默认原界家族，保留原纪年或相对日期，不编新纪元、不用本界年倒推原界生年。夺舍/转生区分肉身与原身份家族，当前人格仍是固定中心；前身记忆、婚姻及死亡不自动继承。
- 追加拍板：默认从匹配世界书原文、MVU介绍与已选当前上下文自动判断身份/诞生机制，同一次生成内完成；手动类型只用于纠偏，不新增关键词硬判、分类调用或必填置信度。
- 兼容边界：沿用 v2 存档、现有检索、Canon、引用及楼层链路；关系和显示字段均可选，不增加模型调用或语义预编译门，不迁移资料库。普通血缘与原有年龄锚约束回归必须保持。
- 验收：普通血缘、构装体多重关系、无纪年原界、夺舍双家族、旧档可读、局部未知不截断；自动化和生产预览分别记录，真实酒馆仍待驾驶员验收。
- 授权仅本地源码、测试与构建；未授权本轮打包、上传或自动导入。runtimePersistentBlueprintBudget = 0。
- 源码已完成：扩展可选关系类型与关系时期；创造者兼主人只显示一个节点并保留两条关系；双家族为只读显示投影，各层独立计数，旧v2无须迁移。普通血缘与同轴年龄约束不撤销，肉身亲缘不会为原身份亲缘恢复事实引用。默认自动身份仍由原有生成模型理解，不新增硬分类器或前置API。
- 自动化：815项全过、0失败；类型检查、四份正则及git diff空白校验通过。六入口生产构建通过；仍有三条既有体积提示，无新增依赖或图片资源。可选原点/时期损坏、跨世界同名纪年、普通血缘、自动身份资料输入、两家族名额与原身份事实绑定均有回归。
- 浏览器证据：使用dist/workbench.js的本地夹具，桌面、390px与320px、日夜主题、肉身/原身份切换、构装体分线及原界相对日期通过；家族按钮点击高度44px。补全旧预览页缺失的当前设置/任务接口，未改生产启动逻辑。这是受控预览，不是真实模型识别率或手机触摸验收。
- 发布边界：0.14.1本地脚本、自动更新JSON和auto-loader.js的SHA256与本轮开始一致；未打包、未改版本、未Git提交/推送、未调用模型或导入真实酒馆。
- 下一门：驾驶员决定本地包版本后再打包；酒馆复测默认auto下的艾琳一号、原肉身穿越者、夺舍/转生双家族及普通珊奈年龄锚。机制不明时保留未知，不声称任意书写格式均能无误识别；缺少旧关系时期的存量档案不会自动编造回填。

## 2026-09-30 · 0.14.1 检索与任务结算（仅本地 / DRIVER-PENDING）

- 本次授权：先修世界书检索误判、原文保底与墟境任务货币，出本地脚本组件；宗族所有类型的生成质量问题留待下一轮，不上传、不调用模型、不导入真实酒馆。
- 必须保留的经验：珊奈的成功是检索原文、基准年龄、墟境/传记模块的冻结规划、分阶段扩写、具名对象二次检索及连续性复核共同作用的结果，不是单靠世界书检索。不得因改检索而撤掉这套一点点磨出来的约束；也不得新增模型必填字段或语义预编译前置门。
- 仅修复：定位到的人物原文不再依赖结构化事实数量；唯一人物的多时代身世不被来源纪元门整条删除；事件年份不当生年；年龄字段明确记录年份优先，含糊/分支资料保留原文；自定义纪年同轴可比，跨纪元不以排序键算年龄。超预算的传记资料明确标为节选，不伪称全文。
- 任务货币：先地域实体币，再世界书明确通用实体币；本体世界书只有Z抽象计价单位时显示固定数值Z（通用价值结算），不捏造实体币名称。不修改世界书，不改变FP/道具及任务确认、重roll封缄链路。
- 基线：787项全过；本轮自动化与包内验证结果另存0.14.1本地验收说明（不随上传）。真实酒馆验收仍待驾驶员完成。
- 下一步：先测珊奈18岁/488年基准/482年事件对应12岁和无归属海域任务结算，然后再修宗族所有类型的资料利用与生成质量。旧0.14.0包保留，自动更新加载器未改，未提交/推送。

## 2026-09-30 · 0.14.0 连续状态与特殊宗族（本地包 / DRIVER-PENDING）

- 当前授权：实现 G-01B 与特殊宗族双轨身份，打本地 0.14 包；不上传。当前数字版本 0.14.0，界面显示 v0.14。
- 已实现：当前 Canon 派生的持续状态区间、冻结时段查询、跨事件窗口状态召回、状态转变沿用现有因果依赖及删除重算；保留事件史，不用关键词替玩家判断意图。
- 已实现：宗族身份方式选择与说明；肉身/灵魂/原生年龄/现世界原点分轨，造物启用与创造关系、收养社会关系不强制当作普通血缘。字段可选、旧 v2 存档可读、未知时间不倒推假生年。
- 自动化与本地浏览器：787 项通过，类型/正则/构建/六入口哈希/组件格式与包内字节通过；正式 bundle 桌面、390px、日夜主题及跨模块输入保留通过。新增本地包 1,627,309 bytes，旧包和自动更新加载器未改动。
- 下一道门：驾驶员导入本地离线包（只启用这一份），实测监禁→越狱→赦免三时段与删除越狱回滚；穿越、夺舍、机器人/构装体、收养及普通族谱回归。未知日期及旧纯文本状态不能当作已完成自动回填。验收说明仅本地留存，不随上传。
- 未执行 Git 提交/推送、真实酒馆导入或模型调用；β1 自动更新远端仍为 β1.5。以下各版本记录保留历史授权与当时证据，不代表 0.14 已上传或真机验收。

## 2026-09-30 · β1.5 发布同步（数字更新协议 0.13.3）

- 授权：驾驶员要求改为 β1.5 并上传现有 GitHub 仓库 main；不创建 GitHub Release、tag 或安装到真实酒馆。
- 版本：界面统一显示 β1.5，manifest/package/运行时使用 0.13.3；保留 β1 加载器文件名与稳定 ID，不覆盖已交付的 0.13.2 本地包。
- 范围：上传此前 0.12.x—0.13.2 已实现的源码、回归测试和同源生产 bundle；不上传临时文件、私人文档、旧本地测试包和 release/杂项。
- 更新：β1 每次脚本重新执行读取 jsDelivr 清单并校验 runtime/workbench，成功后保存整组缓存。已运行页面不热替换，断网可继续旧缓存，已导入加载器自身不会被远程 bundle 替换。
- 验证：类型检查、完整回归、正则、构建、六入口哈希与组件格式须通过，推送后复核远端 main 与 CDN；结果记录在发布状态文档。手机/真实酒馆复验保持 driver-pending，不以 Git 推送代替验收。
- 收口：776 项通过；生产提交 `bef8f55` 已推送 main，GitHub 六入口及 β1 JSON 哈希与本地一致。jsDelivr 起初仍返回 0.12.0，刷新本仓库清单与六 bundle 缓存后，按加载器实际 URL 复核得到 β1.5／0.13.3，runtime/workbench 哈希均匹配。以后发布不可仅依赖查询参数，必须复核 CDN 实际字节。

## 2026-09-30 · 0.13.2 移动导航、画布浏览与圆角节点（本地包待真机验收）

- 范围：只改正式 UI、交互、测试和组件版本；未改生成、检索、存档、Canon、MVU 或楼层时序。
- 底部导航：≤1000px 改为 `.app` 自身第二行，正文单独滚动；不再依赖被宿主 transform 改变的 fixed/bottom 定位，保留安全区和五个原模块入口。
- 浏览：触摸使用原生双向滚动和缩放；电脑/笔支持拖动，画布焦点支持方向键。超过阈值才拖动，拖动后拦截一次误点击；取消、重绘、卸载不残留捕获和监听器。宗族保留居中/缩放，时间轴增加 44px 左右翻看按钮。
- 节点：四阶段改为间隔 10px 的独立 14px 圆角卡片，去掉穿过文字的旧网格/横线；全卡可选，进入链路和节点 ID 不变。
- 追加要求：窄屏黑夜传记内页使用深紫灰底和浅色文字；移动端模块/封面/章节标题分别收为 24/21/19px，章节正文仍为 14px。电脑端既有配色不覆盖。
- 自动化：775 项通过、0 失败；类型检查、四份正则、构建、整段脚本语法和组件导入校验通过。构建仍有三条既有体积提示，无新增依赖或图片。
- 浏览器证据：受控正式 bundle + 酒馆宿主 CSS 在 320/375/812×375/1000/1001/1280px 复验；320/375px 五个入口全部能切换；实际鼠标拖动不误选节点/人物；谱系双向平移和居中、时间轴方向键/翻看、末节点选择、明暗主题及字号均通过。此证据不是手机触摸真机验收。
- 交付：`release/酒馆助手脚本-伊雍历史工作台-v0.13.2.json`，1,604,349 bytes；比 0.13.1 增加 7,668 bytes。0.13.1/0.13.0/0.12.4 原包哈希未改变。未安装、未推送，不标记 driver-accepted。
- 下一门：导入本地包后手机实测底部切页、横滑/纵滑、轻点与滑动不误选、黑夜阅读和键盘/安全区；详细验收见 `release/0.13.2-本地验收说明.md`。

## 2026-09-30 · 0.13.1 紧凑宗族开关与窄屏弹层（本地包待驾驶员真机验收）

- 已确认旧版原因：真实酒馆 1.18.0 在宽度 ≤1000px 时固定 body，配合 html 的 transform，使 fixed 弹层 `height:100%` 解析为 0；不是 MVU 未初始化。普通 `.field input` 同时把宗族复选框覆盖为 44px 高的宽输入控件。
- 已实施：关联开关归入重点参考人物标题，轨道 32×20px、点击区高 44px，沿用原 data 绑定、默认关闭及业务边界；三个入口源码的弹层统一使用 100vw/100dvw、100vh/100dvh，不改宿主 html/body。
- 已实施：点击悬浮球后，仅在正式外壳和 `.app` 实际挂载、未隐藏、有正尺寸且进入可视视口时显示“已打开”；否则显示等待或未可见提示。
- 自动化：763 项通过、0 失败，类型检查、四份正则、构建、脚本整段语法、导入格式及组件暂存字节一致性校验通过。受控浏览器预览在 1001/1000/960/375/320px 及 812×375 横屏通过；旧宿主 html 高度仍为 0 时新弹层高度仍跟随视口。该预览不读写真实聊天或 MVU，不等同于真实导入验收。
- 交付：`release/酒馆助手脚本-伊雍历史工作台-v0.13.1.json`；未安装、未上传；0.13.0 与 0.12.4 原包 SHA-256 均未改变。详细证据及三步手机验收见 `release/0.13.1-本地验收说明.md`。

## 2026-09-30 · 0.13.0 墟境人物身份与出场边界（已实施 / 本地包待真机验收）

- 驾驶员明确要求：同一人物多条世界书不得产生互相冲突的身份要求；宗族资料互通不等于宗族人物默认登场，尤其不得把梵尼亚祖辈无依据搬到奥古斯提姆帝国。
- 身份冲突证据：`catalog.mergeSeeds` 按姓名＋时间域分实体，`normalizeSharedCast` 按姓名去重，`validateManifestCast` 却逐条严格比对身份。同名有纪元／无纪元人物冲突已可本地复现；美墨珊奈线上失败的完整 CastManifest 未保存在导出中，具体触发仍待捕获。internal.136 原包与当前相关函数一致，不归因于仓库清理。
- 出场边界证据：`getGenealogySources` 投影当前聊天的谱系及人物节点；全部进入墟境检索候选。`allowedNarrativeUses` 授予 actor 用途时未要求地理相容，现有演员硬缺席主要覆盖未出生／已故；已有“重点参考不保证出场”提示不足以控制跨地域登场。
- 已实施身份归并：同一规范姓名只有一个有日期的人物锚，且生卒无显式冲突时，将无日期补充人物条目合入该锚；保留不同纪元同名人物的分离，不盲目合并本体／分身。人物同一性与历史身份仍分开校验。
- 已实施出场控制：新增“自动关联宗族人物”，新旧草案未显式开启时均默认关闭。开启后仅考虑有本人在地活动记录的谱系人物；关闭不影响手选单人、方向点名本人或亲属，也不授权整族连带出场。地理和年龄依据不是强制登场名额。
- 已实施方向解析：按现有谱系关系定位“玲山父亲”等亲属，主体是亲属而非玲山；仅参考性格／资料不升级为 required 演员。父亲故事的自动时间范围不被女儿出生年抬高。亲属无法唯一确认时在模型调用前要求明确姓名或选择人物。明确跨境事件仍允许，原籍与归属不得被改写。
- 已实施转向修复：shift.from 与 shift.to 必须不同；其中一端可以等于主导 periodType。缺失或非法端点直接给出修复诊断，不再默默回退到主导时期制造自循环。大纲与扩写均执行出场边界校验。
- 验收场景：美墨珊奈主档＋无纪元补充条目不产生不可满足的身份要求；玲山年龄／出生前缺席回归保持；保存珊奈、玲山两份谱系后生成未点名的帝国墟境，不自动带入其无当地因缘的祖辈；明确请求梵尼亚宗族史或有据跨境事件仍可使用亲属；不改变 Canon 或旧档案。
- 自动化：修改前 738 项通过；修改后 755 项通过、0 失败；类型检查、四份美化正则校验、构建、导入格式、整段脚本语法和 SHA-256 核验通过。构建仍有现存 bundle 体积警告，不等于真实酒馆性能验收。
- 本地交付：`release/酒馆助手脚本-伊雍历史工作台-v0.13.0.json`；保留稳定脚本 ID、启用状态、按钮、data 与导出策略。0.12.4 原包哈希未改变。仅本地打包，未提交／推送、未安装、未触发付费模型；美墨珊奈实际失败的完整 CastManifest 仍缺失，真实生成须复测，不能用自动化替代驾驶员验收。
- 下一道门：先停用 0.12.4，仅启用 0.13.0，复测多条世界书的人物、未点名帝国墟境、手选单人、父亲早年史与明确跨境访问。检查点见 `release/0.13.0-本地验收说明.md`。G-01B 与特殊宗族双轨身份模型本次未扩张实现。

> **0.11.0 扩展候选（2026-09-29）**：已新增 SillyTavern Git 扩展入口、宿主能力契约与原生 API 回退桥；0.10.0 JSON 稳定发行物继续保留。自动化与本地构建通过，真实扩展管理器安装/更新/禁用/删除/断网回退仍是下一道真机门，未推送新 tag/release。

> **0.10.0 公开稳定版候选（2026-09-29）**：P1—P4、G-08、G-09 与 G-01 主路径已完成并有自动化及累计真机证据；G-07 已实现且自动化通过，但专项真机复验仍保留。G-01B 与特殊宗族双轨身份模型明确移入后续版本，不属于 0.10.0 承诺。发布口径见 [`docs/RELEASE_STATUS.md`](docs/RELEASE_STATUS.md)。

> 权威索引：[`docs/00-项目蓝图权威索引.md`](docs/00-项目蓝图权威索引.md)
> 当前主蓝图：[`docs/02-交叉检索、人物事实与Canon版本蓝图.md`](docs/02-交叉检索、人物事实与Canon版本蓝图.md)
> **P3-0 冻结合同 / P3-A+B+C 已验收 / P3-D 已收口**：[`docs/04-P3确定因果冲突与局部重基线蓝图.md`](docs/04-P3确定因果冲突与局部重基线蓝图.md)
> **P4-0 冻结合同 / P4-A2 internal.105 定点真机通过；当前时间原点补丁仍待独立验收**：[`docs/05-P4跨产物连续性蓝图.md`](docs/05-P4跨产物连续性蓝图.md)
> **P4-A2 internal.105 重测与验收记录**：[`docs/P4-A2-internal105-重测.md`](docs/P4-A2-internal105-重测.md)
> **P4-B 六项实施与验收合同（internal.107 v6，DRIVER ACCEPTED）**：[`docs/P4-B实施合同与验收.md`](docs/P4-B实施合同与验收.md)
> **P4-C 非结构化裁判修订（internal.112，DRIVER ACCEPTED）**：[`docs/P4-C实施合同与验收.md`](docs/P4-C实施合同与验收.md)
> **P4-C2 史料疑云叙事（internal.116，DRIVER CLOSED WITH KNOWN LIMITATION）**：[`docs/P4-C2史料疑云与冲突成因叙事合同.md`](docs/P4-C2史料疑云与冲突成因叙事合同.md)
> **P4-D 增量缓存 / P4-E 文档收口（internal.117 内测检查点）**：[`docs/P4-D-E实施与收口.md`](docs/P4-D-E实施与收口.md)
> **G-08 普通正文传记冲突感知（DRIVER ACCEPTED）**：[`docs/G-08普通正文传记冲突感知合同.md`](docs/G-08普通正文传记冲突感知合同.md)
> **G-09 删档后正史记忆残片（internal.118，DRIVER ACCEPTED）**：[`docs/G-09删档后正史记忆残片合同.md`](docs/G-09删档后正史记忆残片合同.md)
> **G-01 墟境四阶段与地点写回（DRIVER ACCEPTED）**：[`docs/G-01墟境四阶段与地点写回合同.md`](docs/G-01墟境四阶段与地点写回合同.md)
> **internal.124 触发楼锁 / 四阶段选中色（PACKAGED / DRIVER-PENDING）**：普通下一楼不再误报复用传记；高潮去除永久特色，只高亮当前点选节点
> **internal.127 伊雍像素伴生体 / 可拖动任务气泡（PACKAGED / DRIVER-PENDING）**：旧圆球与独立悬浮框已替换；全身拖动、位置恢复、多模块动作与传记分段进度已接入实际脚本
> **王庭档案院单一视觉源（internal.131 PACKAGED / DRIVER-PENDING）**：网页默认入口与酒馆整合包都加载同一份正式 `workbench.js`；外层固定、正文单滚动，打开与切换模块归零滚动；网页可直接目检正式传记封面、纸纹与章节，并以入口、版本和 bundle 查询戳交叉校验阻断旧界面回流
> **墟境任务卡与世界书币制同源（internal.135 PACKAGED / DRIVER-PENDING）**：任务模型只生成内容与道具；脚本在每次新草案时读取当前绑定世界书的经济价格指南，按墟境地点、个人/团队、D—S 难度及即时/短程/阶段规模确定明确数值与币名；世界书改币名后新任务自动跟随，旧封缄任务保持原值。正文使用请求专属占位符，脚本在生成完成后原子替换为固定 CSS 的 RPG 任务卡，重抽逐字复用；无法唯一解析币制时明确拒绝，不再回退“当地通货”
> **遣返正式事件链（internal.136 PACKAGED / DRIVER-PENDING）**：任务确认由玩家亲自发送，委托人与终态卡显示收口；遣返不再只依赖输入框 DOM，而在酒馆确认玩家楼的 `MESSAGE_SENT` 事件启动唯一准备事务，并由生成前钩子等待同一结果；旧宿主继续兼容兜底
> **玩家楼发送时序与姓名显示（internal.137 PACKAGED / DRIVER-PENDING）**：程序化玩家楼经唯一楼核验后先精确清空旧输入，再确认元数据并 `/trigger`；工作台蝴蝶档案把 `<user>` 实时展开为当前酒馆玩家名，底层仍保存通用宏
> **P3-A internal.94 真机验收记录**：[`docs/P3-A真机验收清单-20260919.md`](docs/P3-A真机验收清单-20260919.md)
> **P3-B internal.95 真机验收记录（R1—R4 已通过）**：[`docs/P3-B真机验收清单-20260919.md`](docs/P3-B真机验收清单-20260919.md)
> **P3-C internal.96 真机验收记录（R5—R7 已通过）**：[`docs/P3-C真机验收清单-20260920.md`](docs/P3-C真机验收清单-20260920.md)
> **P1-1 真机验收记录（交接 Codex/GPT 必读，2026-08-30 三剧本全绿）**：[`docs/P1-1真机验收记录-交接文档-20260830.md`](docs/P1-1真机验收记录-交接文档-20260830.md)
> **P2-B/P2-C 真机验收记录（2026-09-17 收口，合并验收通过）**：[`docs/P2-BC真机验收记录-交接文档-20260903.md`](docs/P2-BC真机验收记录-交接文档-20260903.md)
> **internal.90 真机验收记录（当前累计基线）**：[`docs/internal90真机验收记录-20260917.md`](docs/internal90真机验收记录-20260917.md)
> **internal.87+88 历史复验清单（已由 internal.90 累计验收收口）**：[`docs/internal87-88真机复验清单-交接文档-20260917.md`](docs/internal87-88真机复验清单-交接文档-20260917.md)
> **本批交接文档（给 GPT/Codex/后续 DSH 会话）**：[`docs/交接文档-GPT-internal86-88与6步AB-20260917.md`](docs/交接文档-GPT-internal86-88与6步AB-20260917.md)
> 当前阶段：G-01B 与特殊宗族已在 0.14 本地实现并通过自动化，真实酒馆待验收；P1—P4、G-01、G-08、G-09 既有累计真机记录保留。G-07 的 S 句柄迁移已实现且自动化通过，专项真机仍保留。
> 下一道门：**按 0.14 本地验收说明进行真实酒馆生成与回滚复验；本次没有上传授权，不推进远端发布。**
> 发行判断：`0.14.0 local / G-01B+special-lineage implemented+automated+driver-pending`
> runtimePersistentBlueprintBudget：0
> 完整历史：[docs/archive/NEXT-历史全量快照-2026-08-23.md](docs/archive/NEXT-历史全量快照-2026-08-23.md)

## 1. 当前已经具备

### 统一检索

- 四模块正式使用统一 Active 检索；旧 legacy 结果不得混入模型正式输入。
- 当前绑定范围内开启、非空、未排除的世界书条目进入 EnabledWorldbookCorpus，并获得覆盖状态。
- SourceSnapshot、WorldKnowledgeCatalog、双向关系、EvidencePassage、EvidenceBundle、EventFrame、CastManifest 已有首版。
- 计划、修复和扩写应消费同一 Bundle；公开回执不保存世界书正文副本。
- Qualified Evidence v1 第一阶段已实现：逐 passage 标注时间、地理、事件阶段、实体职责、版本资格和允许/禁止用途。
- **语义编译层已撤销（internal.71）**：SemanticEvidenceCompiler/View 类型仅作历史数据兼容，活动入口无引用、构建产物不含编译器；显式纪元时不再调用任何语义模型。替代为 internal.72 共证门纯确定性纪律（下方）。
- 固定词法、名称后缀和整来源共现只提供候选，不再直接产生 passage 硬资格；日期/流程噪声不再充当锚点；点名短生涯人物的自动时间范围是可行包络，不再随机锁死出生后数年。
- Citation Contract v2 已冻结并实施：EvidenceBundle 统一拥有 P/F/E/S 任务短句柄；传记、谱系、墟境、蝴蝶的模型边界与解析器共用同一注册表，内部稳定主键只由脚本解析与保存。
- 输出归一化在唯一边界逐项保全后再严格校验（无害多余字段/近义枚举不整批回退，坏子项单独丢弃并留回执）；骰表/基调与世界知识查询分流；长复合事件锚可召回精确相关的无纪元来源。
- internal.72 检索共证门：括号「(类别/品质)」标注不再拆成实体别名/搜索词（catalog.ts 与 index.ts 同款净化）；rankDirect 强词（≥3 字或索引实体）独证、2 字非实体弱词必须共证；`matchedEntities` 收编到查询片段集合。实体资格=索引实体集合（真实数据 2 字实体 81→10 纯专名）；「品质」「装备」字段实体保留为合理锚（「史诗品质装备」需求照常召回）。

### 人物事实与时间

- P0-A `CharacterCanonFacts / PersonCanonView / TaskAnchorAttachment` 已接入四模块共享检索链。
- 长人物条目可读取后部经历；人物事实带稳定 factId、来源 snapshot 和 source span。
- 普通历史事件日期不再误当人物出生年。
- 人物自动时间窗、阶段年龄和未出生/已故硬门已有首版。
- P0-C 不再把世界书或 fact 排列伪装成既定时间线；明确日期/时序/前提进入 CanonEventRelation，空白允许有据解释。
- reported/contested 与客观事实分开；传记和墟境可记录 hypothesis、使用事实、关键假设与替代解释。
- 谱系证据名册是权威事实锁，不再是准入白名单：已知人物/亲缘不可改写；资料空白可按上限补全父系、母系亲属，统一标为 generated、无来源、非 MVU、非 Canon。

### Canon 版本骨架

- P0-B `CanonBranch / CanonRevisionRecord / InterventionAction / InterventionDelta / CanonResolutionReceipt` 已落库。
- 分支按聊天隔离，修订 append-only。
- 删除最新遣返楼可回父 revision；删除较早 revision 时，后继效果降为 orphaned，不能继续伪装 active。
- P1-1 `resolveCanon(branch, revision, queryScope)` 已成为普通生成的唯一当前视图入口：只应用当前分支/revision 内可追溯、已验证、作用域重叠的 delta；坏 delta/operation 局部跳过并留下回执。
- 传记、谱系、墟境、蝴蝶在统一 Active Retrieval 边界读取同一 CanonRepository；当前事实、版本化 lifespan/关系/事件、CanonPassageView 与 Qualified Evidence 使用同一 viewId/revision/queryScopeHash。
- 混合 passage 只遮蔽失效事实 span；无法安全切分时使用当前 fact capsule，旧原文只保留为只读历史，不交给普通正文二选一。
- `listCanonResolvedViews()` 提供有界只读诊断，不保存世界书或 prompt 正文。

### 内容与交互

- 蝴蝶效应已有历史演变、承接者、传播载体、代价/反转和现世证物合同。
- 墟境固定为：批量提纲 → 自动扩写全部 3—5 份史稿 → 玩家阅读比较 → 选择候选和节点 → 进入。
- `enterRuin` 不再扩写候选；切换候选和进入动作不产生模型请求。
- 非 ready 候选禁止进入；失败候选可单项重试。

## 2. 最近自动化与包证据

- **程序化玩家楼发送时序 + 工作台玩家名展开（2026-09-29，internal.137，PACKAGED / DRIVER PENDING）**：工作台建立玩家楼后先核验楼层角色、正文与预期 ID，再按精确原文匹配清空宿主输入框，随后确认业务元数据并调用 `/trigger`；若建楼失败则输入保留，若玩家已输入下一句则不覆盖。蝴蝶档案显示层实时读取当前 SillyTavern `name1` 并展开 `<user>`，底层记录、Canon 与注入文本仍保存通用宏。全量 **720/720**、定向 **37/37**、typecheck、三份正则、production build、六份 bundle 语法与 manifest 哈希 **6/6** 通过；仅保留既有 bundle 体积警告。内测包 **1,532,164 bytes**，SHA-256 `3D23ACEA462C954C1D4D1BC22CF44830DF444047811525D743C7A0F79D31B691`；internal.136 原包已原样归档于 `release/archive/0.10.0-internal.136-v1/`，SHA-256 `C3ED1AA96E813EC069AA8963DF7AAAA53851DE57CA9624BAF000726C999B06A2`。真实 SillyTavern 尚待驾驶员验收。

- **墟境任务交互收口 + 遣返正式事件链（2026-09-29，internal.136，PACKAGED / DRIVER PENDING）**：任务建立卡委托人固定为伊雍；确认草案只把“确认墟境任务：名称”写入输入框，由玩家亲自发送；任务终态追加同源结果卡。遣返新增 `MESSAGE_SENT` 权威入口，严格读取事件携带的玩家楼 ID，只对可见 user 楼且解析为 `ruin.return` 的正文启动准备；生成前钩子等待同一 Promise，避免两个入口重复冻结或重复生成。普通消息不会触发；宿主缺少事件或程序化路径未派发时仍由 `GENERATION_AFTER_COMMANDS` 兜底。全量 **715/715**、定向 **154/154**、typecheck、三份正则、production build、六份 bundle 语法与 manifest 哈希 **6/6** 通过；仅保留既有 bundle 体积警告。内测包 **1,530,900 bytes**，SHA-256 `C3ED1AA96E813EC069AA8963DF7AAAA53851DE57CA9624BAF000726C999B06A2`；internal.135 原包已原样归档于 `release/archive/0.10.0-internal.135-v1/`，SHA-256 `A741C186893C7010CEAA32AEA713783E7E227EC069D1D825F94E507396D930E0`。真实 SillyTavern 尚待驾驶员验收。

- **墟境任务卡与世界书币制同源（2026-09-29，internal.135，PACKAGED / DRIVER PENDING）**：新增只读经济指南解析器，从当前绑定且启用的世界书条目识别地点所属势力、实体币名及个人/团队 D—S 奖励范围；即时互动、短程目标、阶段任务按固定区间位置取整为明确“数值Z + 币名”。模型不再生成货币字段；币制不唯一、地点无法归属或奖励档缺失时直接给出可定位错误，不使用“当地通货”兜底。任务正文改用请求专属占位符，生成完成后由脚本原子替换为 HTML 转义、响应式、无外部资源的固定 RPG 任务卡；确认楼与重抽继续复用同一封缄记录。使用真实角色卡世界书样本验证“梵尼亚/神迹群山/圣纹工坊 + 个人D级即时互动”解析为 `425Z 圣羽币`，改名夹具会让新草案跟随为 `羽冠币`，旧任务不变。全量 **711/711**、墟境任务专项 **9/9**、typecheck、三份正则、production build 与六份 bundle/manifest 哈希通过；仅保留既有 bundle 体积警告。内测包 **1,518,434 bytes**，SHA-256 `A741C186893C7010CEAA32AEA713783E7E227EC069D1D825F94E507396D930E0`；internal.134 原包已原样归档于 `release/archive/0.10.0-internal.134-v1/`，SHA-256 `23E0AD1C6417AF2B52DE7F2878163CA6870984EA33BA83DBDFCEDFB1685D7EE0`。尚未安装或完成真实酒馆驾驶员验收。

- **墟境任务奖励三件套（2026-09-29，internal.134，PACKAGED / DRIVER PENDING）**：任务奖励固定由难度FP、世界内货币和一件墟境相关道具构成；通用G占位与EXP从 API schema、提示、确定性物化、核心规则和测试中退出。货币优先沿用已有币制，无据时仅写少量当地通货；道具必须来自本次地点、人物、事件或物质环境，轻量任务只给纪念物、日用品或小型线索物。新增旧G/EXP结构和通用G占位拒绝回归；全量 **709/709**、专项 **20/20**、typecheck、三份正则、production build 与六份 bundle/manifest 哈希通过，仅保留既有体积警告。内测包 **1,512,110 bytes**，SHA-256 `23E0AD1C6417AF2B52DE7F2878163CA6870984EA33BA83DBDFCEDFB1685D7EE0`；internal.133 原包已原样归档于 `release/archive/0.10.0-internal.133-v1/`，SHA-256 `C55EBF9358AFC571E94CC282856651C3464B38904965DD9BA6D49E977A03A5A7`。尚未安装或完成真实酒馆驾驶员验收。

- **墟境任务草案审定与重抽封缄（2026-09-29，internal.133，PACKAGED / DRIVER PENDING）**：已进入墟境后，玩家可先选“原意锁定/情境补全/自由演绎”和“即时互动/短程目标/阶段任务”，由独立 API 生成不入聊天的草案；工作台允许修订名称、详情和目标，确认后才创建玩家楼并把完整任务、哈希和轮次上下文写入该楼元数据。普通生成、助手重抽与 swipe 都重新武装同一份封缄文本，不重新请求任务 API；删除助手楼不会解锁，只有删除确认玩家楼才恢复草案编辑。可见 `<task_info>` 使用单冒号六字段格式，轻量任务允许仅有 FP；活动任务锁、终态续建与 MVU 正常更新路径保持不变。伊雍核心规则和脚本交接规则已同步。全量 **708/708**、专项 **19/19**、typecheck、三份正则、production build 与六份 bundle/manifest 哈希通过；构建仅保留既有体积警告。内测包 **1,511,540 bytes**，SHA-256 `C55EBF9358AFC571E94CC282856651C3464B38904965DD9BA6D49E977A03A5A7`；internal.132 原包已原样归档于 `release/archive/0.10.0-internal.132-v1/`，SHA-256 `107A5C8832B64C9A2A8A7F776BF01BD04B38DC3F8C2F275D3C8055174C87DD3F`。尚未安装或完成真实酒馆驾驶员验收。

- **墟境任务模块（2026-09-29，internal.132，PACKAGED / DRIVER PENDING）**：进入墟境本身不会自动建任务；仅在 `exploring/anchored` 状态下于既有墟境页显示任务区。玩家填写具体干预方向后，独立 API 只返回严格 `eyon.ruin-task.v1` JSON，脚本确定性映射既有 MVU `stat_data.任务列表` 字段与 D—S 难度 FP，不直接写变量；随后发送一条可见玩家请求，并以一次性私密契约约束紧邻普通正文自然引出任务、输出唯一 `<task_info>` 并通过正常 MVU 更新写入。活动任务以 `[墟境任务·个人|团队]` 前缀识别，同一墟境只允许一个未结束任务；`已完成/失败/放弃/终止/已结算/可结算` 后重新开放拟定入口。聊天、轮次、触发楼或 swipe 变化会拒绝迟到提交。新增 5 项任务链专项与界面条件断言；全量 **707/707**、typecheck、三份正则一致性与 production build 通过，仅保留既有 bundle 体积警告。内测包 **1,493,014 bytes**，SHA-256 `107A5C8832B64C9A2A8A7F776BF01BD04B38DC3F8C2F275D3C8055174C87DD3F`；六份生产 bundle 与 manifest 哈希一致，包内版本、稳定脚本 ID、`eyon.ruin-task.v1`、任务建立/落地文案和历史任务选择器标记均已反查。internal.131 原包已原样归档至 `release/archive/0.10.0-internal.131-v1/`，**1,469,884 bytes**，SHA-256 `31EF6FCDC522252077110E4FF9051A94741E585960A877BC05C591916600DCAD`。尚未安装、调用真实 API 或完成驾驶员验收。

- **网页 / 酒馆像素级同源入口收口（2026-09-28，internal.131，PACKAGED / DRIVER PENDING）**：`prototype/index.html` 默认跳转正式 `workbench-runtime.html`，只有 `?legacy-design=1` 才保留旧手写视觉稿；运行时预览直接加载与内测包相同的 `dist/workbench.js`，并提供传记夹具及 mode/accent/text 主题参数，可目检正式封面、纸张纹理、章节与浅深主题。传记封面使用纯 CSS 菱纹和双线压框，封面露底与展开页统一取同一纸张色变量，内页纹理只做低对比叠加。酒馆 overlay 改为不可滚动的固定视口，工作台使用固定侧栏/顶栏与唯一正文滚动区，打开或切换模块时归零滚动，避免旧滚动位置造成顶部缺失和侧栏裁切。出包器新增默认入口、生产预览标记、清单版本与 bundle 查询戳交叉校验。自动化、类型检查、正则、构建、包哈希与浏览器目检证据见本轮交付；真实 SillyTavern 导入仍待驾驶员验收。

- **网页预览与正式包完全同源（2026-09-28，internal.130，PACKAGED / DRIVER PENDING）**：网页日常入口改为直接加载生产 `workbench.js`，旧静态视觉稿只作为带参数的参考档案；正式壳层补齐皇家书写院纹章、SVG 导航、三格模块摘要账册与传记藏书架，五模块主题状态同步进入内部根节点。内测打包固定为生产构建、六份 manifest 哈希同步、版本与视觉标记校验、嵌入同一份工作台产物，缺少新版标记会拒绝出包。包含 internal.129 的传记同年跨月年份修复。全量 699/699、typecheck、三份正则、六份 bundle 语法、manifest 哈希、包内版本/视觉标记和正式入口浏览器目检通过；包 1,468,365 bytes，SHA-256 `D5B4859BA741BECB9AA18ECD3A10ACB80FCB177462DC7F34D4C266E10403321D`。internal.129 原包归档于 `release/archive/0.10.0-internal.129-v1/`，SHA-256 `A5401602BBC70D71919D59B77CF652057E3896A778643DF17BCE7716D339E6F1`。真实 SillyTavern 安装、宽屏/窄屏和宿主主题组合仍待驾驶员验收。

- **王庭档案院正式迁移 + 传记阶段年份收口（2026-09-28，internal.129，PACKAGED / DRIVER PENDING）**：正式工作台五模块与公共外壳改用同源紫灰、旧金和低饱和宝石色，统一 9/15/21px 三级圆角、模块眉题、面包屑、空状态与浅深主题；不增加图片、字体或远程资源。传记日历跨度允许压缩重复终点字段，但不得省略共同纪元与年份；同年跨月显示为“复兴纪元482年1月 - 12月”，并新增从计划到最终 Biography 的回归测试。全量 699/699、typecheck、三份正则、六份 bundle 语法与 manifest 哈希、包内版本和正式外壳标记均通过；本地浏览器已复验历史、墟境、传记与设置正式界面。包 1,457,998 bytes，SHA-256 `A5401602BBC70D71919D59B77CF652057E3896A778643DF17BCE7716D339E6F1`；internal.128 原包已归档，SHA-256 `A74E4F5E8B39886138905D79A1D0B9497FF4A6B8D0791FEFA996659CA8E5CD8F`。未修改业务 schema、Canon、检索、模型提示、存储或生成调用；真实酒馆安装仍待驾驶员复验。

- **伊雍像素伴生体 / 可拖动任务气泡（2026-09-28，internal.127，PACKAGED / DRIVER PENDING）**：旧“伊”圆球与独立悬浮框被同一宿主级伊雍伴生体替换；10 组四帧动作覆盖空闲、传记、谱系、墟境地图/传送门、蝴蝶效应、系统处理、成功与报错。动作采用一次连贯引入后末段微循环，同阶段进度更新不重播。气泡平时隐藏，仅在任务状态需要时贴附显示。伊雍本体通过 pointer capture、4px 阈值和点击抑制实现拖动，坐标持久化并在重载与窗口变形时夹回视口。测试 loader 删除第二个独立 launcher，改由伴生体事件打开工作台。传记显示总段数、当前段落范围和标题，首次请求不再出现“第 1 次尝试”；其余模块统一使用具象阶段标题。未改变生成合同、Canon、检索、schema、存储或模型调用数。全量 696/696、伴生体专项与墟境专项 119/119、typecheck、三份正则契约、生产 build、六份 manifest 哈希及包内新旧标记检查通过；构建仅保留既有 bundle 体积警告。包 1,440,650 bytes，SHA-256 `AB3E0664650FE8479970A6819689AAB6005837FD4F9F8FEA7AD9C14879798ADA`。真实酒馆中的拖动、动效节奏与窄屏气泡仍待驾驶员复验。

- **传记触发楼锁 + 墟境四阶段选中色（2026-09-27，internal.124，PACKAGED / DRIVER PENDING）**：普通生成与类型不明的助手续写只认当前最末玩家楼，不再跨过已完成的助手楼误复用传记；明确 `regenerate/swipe` 仍可复用紧邻玩家楼的已提交传记。下一楼正文保持不重复传记，只消除误提示和误开窗。墟境缘起、经过、高潮、结果未选时统一基础样式，当前点选的卡片与时间圆点才变青，高潮无永久特色。全量 693/693、typecheck、三份正则契约、生产 build、六份 manifest 哈希及包内版本通过；仅既有 bundle 体积警告。包 1,210,155 bytes，SHA-256 `237A3BF6F987AE4C7746B6D63D8B315329045DF33E330A3B65CD182509F63420`；internal.123 原包已按 SHA-256 `C703AB255AD63A0DD277B674AD5A561232F11525863847609EB0DB76DE926E75` 归档。尚未安装、真机、调用远程 API 或正式发布。

- **G-01 墟境四阶段与地点写回（2026-09-27，internal.123，PACKAGED / DRIVER PENDING）**：玩家可进入缘起、经过、高潮、结果任一节点；内部 `anomaly` 键保留以兼容旧 schema 和存档，只把玩家可见名称改为“高潮”。四阶段均具备介入机会和可能分支，结果阶段可改变余波但不能无因抹除前史。玩家生成输入仍可简写地点；新候选节点和入境写回执行角色卡 MVU 4～8 层地点合同，三处地点逐字一致。旧简称节点在完整父级存在时确定性补足，证据不足则拒绝伪造。无新增地点数据库、模型调用或 schema 迁移。专项 124/124、全量 693/693、typecheck、三份正则契约、生产 build、六份 manifest 哈希及包内版本/关键标记通过；仅既有 bundle 体积警告。包 1,210,335 bytes，SHA-256 `C703AB255AD63A0DD277B674AD5A561232F11525863847609EB0DB76DE926E75`；internal.122 原包已按 SHA-256 `1510E7272E615FDF432BF061C50D927CF4143C5C9569D4260CBCBB6909EC59A4` 归档。尚未安装、真机、调用远程 API 或正式发布。

- **G-08 普通正文传记连续性感知 + G-09 删档后正史记忆残片（2026-09-27，internal.118）**：普通正文沿用既有私密提示生命周期，但把 Canon 源 A 与低权传记源 B 分层投递；源 B 只读取当前聊天/分支/revision/P2 有效且相关的锚，最多 3 个独立锚或 1 个完整关系簇，独立 1900 字预算，不暗选冲突正史。删除已形成当前有效 Canon 的蝴蝶档案时，原子保存不含归档全文的紧凑墓碑；后续从当前 action 与 active operation 重建因果，回滚、取代、孤立或失效后退出。无新增普通正文模型调用，不恢复已删面板，不把传记升级为 Canon。全量 687/687、typecheck、三份本地正则契约、生产 build、manifest 校验与包内版本/关键标记通过；包 1,200,755 bytes，SHA-256 `08B67F8A6A7CE7D7B4F5DDB468B360BEBA7CAA07538EFE4FF63C4939E2FF6E05`。G-09 已在 internal.126 真实宿主完成删档保留、紧凑注入与回滚退出，标记 `DRIVER ACCEPTED`；G-08 仍待专项真机。

- **P4-D 增量缓存 / P4-E 文档收口（2026-09-27，internal.117，PACKAGED / DRIVER PENDING）**：新增统一 96 项进程内缓存，只保存可重算的 `ContinuityView` 与 `GenealogyLocalView`；键包含 namespace、branch、revision、query、模块、对象/时间/地点、相关影响窗 anchorSetHash 与 `p4-derived-cache.v1`。连续性影响窗只含查询命中锚及其直接关系成员，无关锚不触发失效；相关锚删除、P2 事实状态、关系、revision、聊天或分支变化必定 miss。缓存值克隆读写，损坏/超限/写失败均冷算；公开有界诊断与独立清理，不触碰持久产物。实现过程中专项回归捕获并修复了同 branchId 跨聊天谱系视图复用风险。IC-01—IC-06 6/6、全量 684/684、typecheck、三份本地正则契约、生产 build、六份 bundle/manifest 哈希及包内版本/缓存标记核对通过；P4-E 已同步收束主蓝图、权威索引与本账本。包 1,195,579 bytes，SHA-256 `D2E6BCACA6B6A4A7B74265A5CEF81C03D3C76619419A95697433094B765DD8C7`；internal.116 已按原 SHA-256 `FA5D4AEA8071178D600022A69EE933750B3950B45EA322F6A6B3207FF4FF76E8` 归档。尚未安装、真机、调用远程 API 或正式发布。

- **P4-C2 较早时间窗独立语义裁决（2026-09-27，internal.116，PACKAGED / DRIVER PENDING）**：internal.115 的 484 年单窗真机结果仍有 3/3 候选在整段复核后用“悬置一年、次年解封、485 年合订”等语义坐实未来，证明结构合法不等于语义合格。新版把较晚锚的具体年份也从较早任务投影中遮蔽，只保留本窗之后存在异说；复核稿结构校验后追加一次仅看截止时间与候选全文的独立 `PASS/BLOCK` 裁决。任何跨截止点的完成、交付、持续、未来日期、官方归档/承认或后见史料成因都 BLOCK，只使该候选进入可重试失败态。控制回执不进入业务 schema 或存储；普通、较晚、跨窗、自动范围及非时间冲突零额外请求。无关键词黑名单、循环 repair、Canon 写入或 G-08/P4-D 扩权。专项 118/118、全量 678/678、typecheck、三份正则契约、生产 build、六份 bundle 语法与 manifest 哈希、包内版本和 4 项关键标记全部通过。包 1,189,829 bytes，SHA-256 `FA5D4AEA8071178D600022A69EE933750B3950B45EA322F6A6B3207FF4FF76E8`；internal.115 原包已按 SHA-256 `8469D21E26569DCB07335B8497B49D6221BFE138954D599CD8CA96BEAB685E1E` 归档为 `release/archive/0.10.0-internal.115-v1/`。

- **P4-C2 较早时间窗未来证据投影与整段复核（2026-09-27，internal.115，PACKAGED / DRIVER PENDING）**：internal.114 第二次 484 年单窗真机结果仍有 3/3 候选通过全知回顾确认 485 年结果，证明自然语言纪律不足以压过同轮输入中的未来答案。新版只在候选完整落于 `time` 冲突较早端时，创建任务级只读投影：保留冲突存在、较晚时间和共同实体，遮蔽较晚记录的具体主张、最终正文与现状摘录；候选结构校验通过后，再执行一次不重投未来证据的整段语义截止复核。复核失败只令该候选可重试，普通、较晚、跨窗和非时间关系零投影、零额外请求。无新增业务字段、存储、Canon 写入、关系类型或关键词审判；未改 P4-C 识别、G-08/P4-D。墟境专项 113/113、全量 677/677、typecheck、三份正则契约、生产 build、六份 bundle 语法与 manifest 哈希、包内版本和 3 项关键标记全部通过。包 1,187,073 bytes，SHA-256 `8469D21E26569DCB07335B8497B49D6221BFE138954D599CD8CA96BEAB685E1E`；internal.114 原包已原样归档为 `release/archive/0.10.0-internal.114-v1/`，1,182,115 bytes，SHA-256 `9F85DFA9882384A8F688372C82EC636A614234C156FE0B73B59458E4BF05A51A`。

- **P4-C2 较早时间窗认知截止线（2026-09-27，internal.114，PACKAGED / DRIVER PENDING）**：internal.113 的 484 年单窗真机测试确认关系召回和疑云成因有效，但 2/3 候选以全知回顾确认了 485 年后来结果。新版要求候选叙事知识严格截止于 `span.end`；之后只能写计划、条件、担忧、未履行约定或不确定可能，演变、史稿、转向和结尾均不得补叙未来结果。提纲、扩写与 DeepSeek 精简恢复同源；没有新增字段、validator、请求、repair、存储或 Canon 权力，也未修改 P4-C 识别、较晚/跨窗职责、G-08/P4-D。专项 119/119、全量 672/672、typecheck、三份正则契约、生产 build、六份 bundle 语法与 manifest 哈希、包内版本和 4 项关键标记均通过。包 1,182,115 bytes，SHA-256 `9F85DFA9882384A8F688372C82EC636A614234C156FE0B73B59458E4BF05A51A`。internal.113 原包已原样归档为 `release/archive/0.10.0-internal.113-v1/`，1,181,782 bytes，SHA-256 `E1404603386B5A646C8A226FC1A8868A801EB647BE16B0A81A325CD3F8CC1F2E`。

- **P4-C2 史料疑云与冲突成因叙事（2026-09-27，internal.113，PACKAGED / DRIVER PENDING）**：只在墟境命中当前 P4-C 关系簇时追加非结构化只读叙事纪律；已有成因优先，无成因时让模型结合人物、制度、媒介、物件、环境与证据自由形成有界局部假说。脚本按候选实际 span 区分较早因果种子、较晚旧说残迹与跨段分歧过程；非时间差异走通用责任，无关/无关系零注入。提纲、扩写与 DeepSeek 精简恢复同源；没有新增 causeType/mysteryType、schema、模型请求、repair、存储或 Canon 写入，也未改 G-08/P4-D。专项 118/118、全量 671/671、typecheck、三份正则契约、生产 build、六份 bundle 语法、manifest 双入口哈希及包内标记均通过。包 1,181,782 bytes，SHA-256 `E1404603386B5A646C8A226FC1A8868A801EB647BE16B0A81A325CD3F8CC1F2E`；internal.112 原包已按 SHA-256 `4C7AB31663612580A75420D0F2838D05A68288C24ED31B6D1E1C6FD8933659A5` 归档。

- **P4-C 驾驶员收口 + P4-C2/G-08 合同冻结（2026-09-27，DOC-ONLY）**：真实导出含 2 篇 committed biography、12 个 current anchor 与 1 个 current relation；唯一关系连接 484 年秋和 485 年 8—11 月的两次“暮潮移交”，为 `parallelView(time)`，`sourceConflict=0`。同源起点因无实质差异被拒绝，其他相似但不同事件均判为 `differentEvent`；驾驶员确认 P4-C 通过。新增 `docs/P4-C2史料疑云与冲突成因叙事合同.md` 与 `docs/G-08普通正文传记冲突感知合同.md`：前者负责墟境，后者负责未来普通正文；两者都只冻结触发、权力、时域、认知与验收，不固定冲突解释类型。本轮未改源码、提示词、schema、存储、构建或安装包。

- **P4-C 非结构化裁判修订（2026-09-27，internal.112，PACKAGED / LATER DRIVER ACCEPTED）**：普通传记正文 schema/prompt/workflow 删除 `continuityClaim`、`continuityRelations`、`continuityEventVerdicts`，最终 occurs 事件锚改由脚本根据冻结事件、段落时间和已校验实体索引建立；只有存在候选事件对的正文批次才运行一次独立中文短行裁判，失败或无法确认均不影响正文。关系种类、作用域和落库仍由脚本掌握；不改其他模块或 P4-D。专项 101/101、全量 667/667、typecheck、三份正则、生产 build、六份 bundle 语法与哈希均通过。包 1,175,382 bytes，SHA-256 `4C7AB31663612580A75420D0F2838D05A68288C24ED31B6D1E1C6FD8933659A5`；internal.111 原包按原 SHA-256 `8E6812CD4FB6B3CFEF95E5390A46F0A4CB0211750B2023FE7DE7DC822268B2F1` 归档。真实验收见上一条驾驶员收口记录。

- **P4-C 聚焦裁决合并修复（2026-09-27，internal.111，PACKAGED / DRIVER PENDING）**：真机导出证明事件对虽进入最后一次定点复核，但当模型保持正文逐字不变、只补 `continuityEventVerdicts` 时，工作流仍按“正文没有变化”丢弃整份聚焦结果。新版把正文替换门槛与事件裁决合并拆开：裁决按 `passageId` 独立接纳，并为每个投递对记录 accepted/rejected/missing 诊断；不新增模型调用、不恢复词段自动判同、不改墟境或普通正文。精确回归与全量 667/667、typecheck、三份正则、生产 build、六份 bundle 语法与哈希均通过。包 1,177,574 bytes，SHA-256 `8E6812CD4FB6B3CFEF95E5390A46F0A4CB0211750B2023FE7DE7DC822268B2F1`；internal.110 原包按原 SHA-256 `677DB97A6F5E0A1E5AFC15D8159088B78484C626FAC88172BF2FDBA21D9984A6` 归档。

- **P4-C 语义事件对裁决（2026-09-26，internal.110，PACKAGED / DRIVER PENDING）**：internal.109 真机证明词段兜底会把两次河床行动误连，却漏掉两次“暮潮移交”。新版删除确切年份/词段自动建关系：脚本只宽松召回最多 6 组事件对，传记既有全文复核在同一次请求中判断 `sameEvent/differentEvent/uncertain`，仅 `sameEvent` 经脚本校验后落库，关系种类由双边来源自动确定。语义裁决是可选小回执，缺失/畸形/不确定均零关系 fail-open；不新增模型调用、不迁移旧稿、不进入 P4-D。真实错配回归、针对性 101/101、全量 667/667、typecheck、三份正则契约与生产 build 通过；六份 bundle 哈希全匹配。包 1,176,777 bytes，SHA-256 `677DB97A6F5E0A1E5AFC15D8159088B78484C626FAC88172BF2FDBA21D9984A6`；internal.109 原包已按 SHA-256 `4999A2687569B1AB8468B5EC6444B29BC843A62CBC1580779E2CF1DCC66E5C7D` 归档。

- **P4-C 同事件关系漏报修复（2026-09-26，internal.109，PACKAGED / DRIVER PENDING）**：真实导出确认两篇《暮潮手札》传记与 11 个当前锚均已保存，但 484/485 年“暮潮移交”没有产生关系或诊断；根因是模型漏交可选候选，而非存档丢失。新版保留模型语义候选，并增加严格、零调用的 time 维度兜底：仅在同聊天/分支/revision、不同传记、同事件语义、至少两名共同参与者、同地点、同物品或更多共同参与者且时间锚不同的情况下建立 `parallelView`；双方存在不同有效来源时可建立 `sourceConflict`。同年换写法、只有同物品或证据不足不报关系。聚焦 27/27、相关联合 61/61、全量 665/665、typecheck、三份正则与生产 build 通过。包 1,176,090 bytes，SHA-256 `4999A2687569B1AB8468B5EC6444B29BC843A62CBC1580779E2CF1DCC66E5C7D`；internal.108 原包已归档。旧传记不迁移回填，真实重测需保留第一篇、删除并重生成第二篇。未进入 P4-D。

- **P4-C 第一版（2026-09-26，internal.108，PACKAGED / DRIVER PENDING）**：在新提交传记既有整篇语义复核中增加完全可选、失败即忽略的短句柄关系候选；脚本只在同聊天/分支/revision、双成员均为 P2 current 且共享精确事件或实体依据时建立 `parallelView/sourceConflict` 低权记录，来源冲突还要求双方有效来源及至少两个不同来源身份。后续传记与墟境每簇最多读取两个视图，并与普通连续性锚共享 6 锚/1600 字预算；谱系、蝴蝶、P3、普通聊天与 Canon 均不消费，不选赢家。删除、revision 前进与回滚均由当前投影确定性退出/恢复；坏候选、坏句柄、旧存档和损坏关系字段只局部忽略。工作台与导出新增只读诊断。P4-C 聚焦 24/24、全量 662/662、typecheck、三份正则、生产 build 与组件打包通过。包 1,173,772 bytes，SHA-256 `569899E47E5678C79A71A7E38A84BC6C004F0C2ABDAE15020CA0DBFA1FBBA648`；internal.107 v6 已按原哈希归档。未进入 P4-D，等待真实酒馆验收。

- **P4-B 驾驶员收口与 P4-C 合同冻结（2026-09-26，DOC-ONLY）**：驾驶员确认谱系人物“铃羽·哈姆斯沃思”能够进入墟境参考人物；在多身份对齐、完整短稿容错与中转占位错误重试修复后，三份墟境史稿均成功生成，P4-B internal.107 v6 在本次真实酒馆边界内 `DRIVER ACCEPTED`。最终包 1,158,997 bytes，SHA-256 `40e5d4aa5e862df1d1c0b0fcdbb776aebe0b88b73fffdfcef711f58fb1ffa1a9`，自动化 655/655。已新增并冻结 `docs/P4-C实施合同与验收.md`：只管理同分支、同 revision、低权可撤销的 `parallelView/sourceConflict` 关系；不自动选赢家、不新增模型调用、每簇普通消费最多两个视图，并共享现有 6 锚/1600 字预算。此轮未改源码、提示词、schema、存储、构建或安装包，也未进入 P4-D。

- **P4-B 事实锁与原创补全修订（2026-09-26，internal.107，PACKAGED / DRIVER PENDING）**：谱系名册由硬白名单改为权威事实锁；已知人名、亲缘、生卒保持不可改写，资料空白可在玩家上限内补父母及父系、母系部分亲属。脚本统一把原创节点/边标为 generated，清空来源、MVU 与 Canon 依赖并重写稳定局部 ID；重复、超限、断连、冲突边和原创错年只局部裁剪或降为年代待考；“亲属关系”总字段会按父亲/母亲/妹妹等关系词拆开，不再塞进单一 relative 槽。没有新增模型必填字段，未改传记/墟境/蝴蝶提示词或普通正文，未进入 P4-C/D。聚焦 34/34、全量 650/650、typecheck、三份正则与生产 build 通过。包 1,151,228 bytes，SHA-256 `342483401432091d687b93930577d2e397da1e1030827f2209c1247d1052a683`；internal.106 原包按原哈希归档。真实酒馆验收待驾驶员完成。

- **P4-B 六项第一版（2026-09-26，internal.106，PACKAGED / DRIVER PENDING）**：逐节点/边构造当前 Canon 的只读局部视图；共享来源与显式墟境引用统一使用该视图，回滚恢复选择；现存权威生卒校准结构日期，缺证据则未知；坏来源逐项丢弃并仅从精确名册恢复；非 MVU 合法人物可参考；同版已提交传记附注接入谱系，真实 historyRefs 由脚本建立并重验，来源消失不经旧短传残留。移除未使用二次选源函数，增加局部状态界面与导出原因；不新增模型调用，不反写 Canon/MVU，不改普通正文，不进入 P4-C/D。专项 GB 测试 16/16；打包重跑全量 647/647、typecheck、三份正则与生产 build 通过。包 1,144,864 bytes，SHA-256 `c153985b28dbcd7b82dc015abc0c9b541040702c3a84739c25b926ac3c1b4da0`；六份 manifest 哈希、组件格式、JS 语法与内嵌两份 bundle 逐字一致校验通过，旧 internal.105 包按原哈希归档。仅既有 bundle 体积警告；未安装/发布，真实酒馆清单与完整回执见 `docs/P4-B实施合同与验收.md`。

- **当前时间原点权威补丁（2026-09-23，internal.102，DRIVER PENDING）**：封死“事件现场裸年龄 → 来源标题被认作人物 → 反推伪出生年”的污染路径；世界书/MVU 明确出生、建立、成立、建造、落成字段可形成原点，普通叙事不猜；Canon 当前 revision 替换出生时间后同步重算 personTimeline 并清除旧 ageBased 元数据，回滚恢复父 revision；蝴蝶明确干涉可产生 `birth_time / established_time / created_time`；四模块收到有界只读当前原点自然语言块；蝴蝶现实/进入/离开时空锚进入本地记忆与工作台。全量 **625/625**、typecheck、三份正则契约、生产 build、六份 manifest 哈希与安装包关键标记反向校验通过，仅既有 bundle 体积警告。候选包 1,118,873 bytes，SHA-256 `10D1ABBA6B05AF69CD987D69C8A1297202322901B9028B12B366B1F5A880F334`；internal.101 原包已归档为 `release/archive/0.10.0-internal.101-v1/`，原 SHA-256 `6B9469E6780F2E011CCE4BCA73E82B16091A687C6DB6EC267CE1254F06176E7D`。未进入 P4-B/C/D，谱系尚未成为生成时间原点生产者。

- **P4-A internal.98 第一版（2026-09-22，DRIVER PENDING）**：仅从新 committed biography 已校验的 origin/stage/status 主事件槽派生 `eventUsage=occurs` 低权连续性锚，不扫描正文、不增加模型字段/调用；锚绑定既有 ArtifactCanonBinding，并按同聊天、同分支、同 revision 与 P2 Canon `current` 双门筛选。后续传记规划/扩写和墟境提纲/扩写只收到相关 C 短句柄自然语言视图，零 fallback、最多 6 条/1600 字；旧存档不回填，删除来源传记即退出未来视图，坏锚与评估故障局部跳过。未进入 P4-B/C/D。专项 6/6、全量 613/613、typecheck、三份正则契约与生产 build 通过（仅既有 bundle 体积警告）；候选包 1,107,843 bytes，SHA-256 `66341F59113E0F9B170CCEAB454DEB5725018AEAEFCDBEB020E75E0D727A71FA`。
- **P4-A2 最终正文关键连续性附注（2026-09-23，internal.103，DRIVER PENDING）**：真机病历证明主事件摘要无法保住成稿才明确的“486年秋沉睡之眼焚毁且未修复”，会让后作提前年份或无依据复活。现复用既有整篇语义复核，每个 occurs 段最多回报一条可选 `continuityClaim`；仅最终正文明确写出的建立/毁坏/归属/物品状态/唯一赠予/关系边界可进入，同一 eventId 只占一个投递槽并优先 final-prose，事件槽仍作失败 fallback。新锚可选保留具名物件索引，书名同时提供去书名号检索形态，旧锚缺字段保持兼容。字段畸形、复核失败、后置正文改写全部静默弃锚，不报错、不 repair、不新增模型调用；不回填旧稿、不入 Canon/P3、不进入 P4-B/C/D。专项 97/97、全量回归、typecheck、三份正则契约与生产 build 均通过（仅既有 bundle 体积警告）。候选包 1,125,511 bytes，SHA-256 `963A06003E3F2AFDC61F33C50699441144E5B0202D0A171340BFEE002DFFBBD1`，连续两次打包一致，六份 manifest 哈希与三个包内标记反向校验通过；同版本旧包归档至 `release/archive/0.10.0-internal.103-pre-p4a2-v1/`。等待真机验收。
- **P4-0 总合同冻结（2026-09-22，DOC-ONLY）**：新增 `docs/05-P4跨产物连续性蓝图.md`，明确 P4 只处理同分支、同 revision 下已提交生成产物之间的低权连续性；生成锚不等于 Canon，不扫描正文、不新增模型调用、不增加模型必填字段，缺锚/坏锚/旧存档全部 fail-open。P4-A—D 必须独立实施和验收；当前仅冻结合同，未修改源码、提示词、schema、存储、构建或安装包。下一道门只允许 P4-A First Usable。
- **internal.97 模型仿写蝴蝶面板防误归档真机验收（2026-09-22，DRIVER ACCEPTED）**：驾驶员确认模型仿写面板被清理且没有生成正式日志或 revision；正式遣返面板仍能正常结算并只归档一次。全量自动回归 607/607；候选包 1,097,590 bytes，SHA-256 `35C83C24D44041E10B471FDA47D7B87CCAC7EE1A66A369252CBB25A95E3797A6`。该修复属于 P3 后的独立运行时收口，不表示 P4 已实施。
- **P3-C internal.96 真机验收与 P3-D 收口（2026-09-20，DRIVER ACCEPTED）**：`P3C-R5.json` 证明确定性对照 `no-conflict / modelCalls=0`，R1/R2/R5 保持活动；`P3C-R6.json` 证明本轮新生断链 operation 可进入 consideredOperationRefs，整轮只 `modelCalls=1 / repairCalls=0`，不兼容 proposal 只产生 1 个 dropped，direct 救援行动与 R5 无关事实均不受影响，遣返正常完成；`P3C-R7-rollback.json` 证明删除 R6 遣返助手楼后 head 回到 R5，R6 revision 与六项 operation 全部 reverted，R1 监禁状态恢复 active，R5 三项事实继续 active，当前预演恢复 `no-conflict / modelCalls=0`。R6 reconcile receipt 仅作为 `canonRevision=6` 历史审计保留，不参与当前投影。驾驶员确认 P3-C 通过；P3-D 已同步蓝图、验收记录、权威索引与 NEXT，未修改源码、提示词、检索或普通生成正文，未进入 P4。
- **P3-C 第一版源码、自动化与候选包（2026-09-20，internal.96，真机可达性修正）**：新增唯一模型入口 `reconcileCanonIntervention()`；只有 P3-B 已定位到非 direct 的局部 orphaned/uncertain 前沿、该前沿明确依赖本轮替换事实且本轮存在可用新 operation 与真实来源时才运行，其余路径严格零调用。准入前沿同时覆盖“此前 active、被本轮改坏的旧结果”和“本轮刚生成、预演时已 orphaned/uncertain 的 supported 新结果”；后者在稳定 deltaId 分配后才解析为真实 operationRef，提交层再次保护 direct 行动根、拒绝自支撑与无支撑 current target，避免放宽成全局重写。模型只见 O/N/R 短句柄与有界局部上下文；坏句柄、越界替换、无效来源逐项丢弃；整体 JSON 无效最多一次 repair；生成失败仍提交确定安全子集并把局部标为 uncertain，不截断遣返。proposal 与当前 intervention 原子提交，回滚同步失效。工作台/导出新增“局部因果协调”回执。P3-C 专项 6/6、P3/P2/Canon 联合 122/122、全量 597/597、typecheck、三份正则契约与生产 build 全部通过（仅既有 bundle 体积警告；一次紧邻联合套件的高负载全量运行触发既有冷索引性能预算波动，干净重跑全绿）。候选包 1,091,836 bytes，SHA-256 `6089B90CE1922BD57BBB1F4F9FD25AC0E2AE2E954EC484492080ACA456526855`，连续两次打包哈希一致；同版本打包前候选已归档为 `0.10.0-internal.96-v1`。未修改四模块提示词、统一检索或普通生成正文，未进入 P4。当前为 `IMPLEMENTED / AUTOMATED / PACKAGED / DRIVER ACCEPTED`。

- **P3-B 第一版源码、自动化、打包与真机收口（2026-09-19—20，internal.95 / R1—R4）**：新增纯确定性 operation 级因果重基线，commit/rollback 均在内存候选 branch 上重算后原子发布；同 support 内 AND、同结果多 support 间 OR，direct 根锚不被下游反向判废，循环/缺引用局部 uncertain，512 active operation / 1024 active support 有界停止。`resolveCanon`、P2 assessment/consumption 与 Canon Memory 统一消费 active 安全子集；中间 revision 回滚不再把所有后继按顺序连坐 orphan；旧 revision 不会被未来同 fact 恢复者或未来替代 support 倒灌，大量已回滚历史也不计入活动上限。设置页与导出新增“确定性局部重基线”真实状态区，`modelCalls=0`。P3-B 专项 18/18、重基线与孤儿清扫联合 23/23、全量 589/589、typecheck、三份正则契约、生产 build 通过（仅既有体积警告）。候选包 1,073,536 bytes，SHA-256 `BCBCB0235600D4B24F21AC1A926DBD1896C5659A170E543641BC289BA935166C`，连续两次打包哈希一致；internal.94 已归档。真机 R1—R4 进一步确认无依赖后继不连坐、局部失效不扩成整批报废、删除冲突遣返楼后 R1/R2 与 4 条支撑自动恢复，P2 current=36 且无 stale/orphaned/uncertain/failure；驾驶员确认 `DRIVER ACCEPTED`。未修改四模块提示词、检索或普通生成正文。

- **P3-A internal.94 真机验收收口（2026-09-19）**：最终包版本 `0.10.0-internal.94`，1,061,210 bytes，SHA-256 `0B8E06F1E2EC04D335B6F13B46EFC2063A781501E3515119CAD67FEC04FA1127`；全量 571/571、typecheck、三份正则契约、生产 build 与包校验通过。真机导出 `eyon-canon-status-r6-20260919.json` 显示 branch headRevision=6、active=2、reverted=4、orphaned=0；R6 以 `replace + originalFactIds` 唯一承接 R2 的 `玲山|custody_status|world`，P3-A 只读预演返回 `conflict-preview`、1 个 conflict root、1 个 `would-be-superseded`、`modelCalls=0`、warnings=[]，同时没有自动改写 revision/delta/正文。R3—R5 的错误平行 assert 均已回滚，不参与当前历史；5 项 manualReview 仅来自旧版/已回滚蝴蝶产物的 `unbound` / `binding-missing`，与当前冲突无关。驾驶员已确认 **P3-A ACCEPTED**；P3-B/P3-C/P4 未进入。internal.93 已归档至 `release/archive/0.10.0-internal.93-v1/酒馆助手脚本-伊雍历史工作台-内测.json`，原 SHA-256 为 `430B1A075000EAABBFBFC0262C240EFA1C427BF95605312038BC1AAB597E458D`。

- **P3-A internal.93 当前分支状态承接修复与候选包门（2026-09-19，历史候选）**：真机 R4 证明 internal.92 的简称/全名唯一承接规则有效，但旧状态索引只来自本次任务检索的窄 Canon 视图；R2 仍在当前分支生效却未被 R4 选中时，旧 `custody_status` 对脚本不可见，R4 仍会错误 `assert`。修复在蝴蝶冻结阶段以现有 `resolveCanon` 和分支作用域投影当前分支仍有效的干预状态，仅把 `factId / subjectEntityId / predicate` 合并进脚本内部状态索引，不进入提示词、不增加模型调用；异常、歧义或无唯一命中继续静默降级。新增 R2 被任务检索遗漏而 R4 仍 `replace + originalFactIds` 的同形回归。全量 571/571、typecheck、三份正则契约与生产 build 通过（仅既有 bundle 体积警告）。internal.93 候选包 1,060,870 bytes，SHA-256 `430B1A075000EAABBFBFC0262C240EFA1C427BF95605312038BC1AAB597E458D`；internal.92 原包已按原哈希归档。未修改提示词、普通正文、检索选源、`resolveCanon`、P3-B/P3-C/P4；该候选后由 internal.94 / R6 完成真机验收。

- **P3-A internal.92 稳定实体承接修复与候选包门（2026-09-19）**：真机 R2/R3 暴露同一人物简称“玲山”与全名“玲山·哈姆斯沃思”被拆成两个 generated entity，导致后次 `custody_status` 未 replace 前次事实、冲突预演误报 no-conflict。修复仅在正式目录链接失败后，以当前活动 Canon、同一状态谓词和唯一确定的简称/全名包含关系复用旧 generated entity；歧义/无命中继续原有降级，不模糊猜测、不报错、不调用模型。未修改提示词、检索、普通正文、`resolveCanon` 或 P2 生效规则。定向 41/41、全量 570/570、typecheck、正则契约与生产 build 通过（仅既有 bundle 体积警告）。internal.92 候选包 1,060,511 bytes，SHA-256 `CC0ACD518F1E4D63A9DAA36BBDED2FF8FF05CB83B4D6A23A2837426E7E355C9C`；internal.91 原包已按原哈希归档。P3-B/P3-C/P4 未进入，等待最短真机回归。

- **internal.90 累计真机验收（2026-09-17）**：驾驶员报告全部测试完成且无错误；`eyon-canon-status-r1-20260917.json` 显示同一 branch 正常推进至 revision 1，delta/action 均 active、`verified=true`、5 项 operation 落库，37 项产物评估中 36 项 current、0 failure；`eyon-canon-memory-r1-20260917.json` 显示 1 条 resident 简报成功进入可注入记忆。此前截断的 `worldbook:...v4.` sourceRef 未再阻断遣返，证明字段级坏引用局部丢弃生效，`chat:` 玩家行动硬门仍保留。累计包 1,048,950 bytes，SHA-256 `92141CC02036878C8699B0E815B2040A16A364D7DCDEAEB16BC0D5102B9E7853`；详见 `docs/internal90真机验收记录-20260917.md`。P3/P4 仍未实施。

- **internal.80 文档短收口（2026-08-31）**：正文 RootTrace 与工作台书库共用传记展示身份；同一人物不同范围可显示不同书名，副标题不再复读玩家指令，旧记录按对象与跨度兼容回退。全量 447/447、传记专项 50/50、`pnpm typecheck`、三份本地美化正则契约、生产 build 与 package 通过；内测包 964,983 字节，SHA-256 `fc6a4330e910333c6741b9faeab25bb075a1ee2adf7fab79026960565419974b`。驾驶员已在真实酒馆确认验收成功。该验收只确认传记展示身份与 internal.80 包，不补造不存在的蝴蝶普通聊天注入证据。
- **internal.81 · P2-A 第一版（2026-08-31）**：主蓝图 8.1—8.4/H2 的 `ArtifactCanonBinding` 已进入源码：四模块按局部单位在既有校验后采集依赖，绑定内嵌于现有产物仓库，旧产物保持 `unbound`，单单位失败降级为有界 `binding-missing`，公开门面提供只读诊断。AB-01—AB-08、typecheck、455 项全量回归、正则校验和构建均通过；内测包 973,435 字节，SHA-256 `749c0be4930026096e35095efd5e508969a572b61932a6a442397dcad7ddb6c1`，已按同哈希归档。
- **P2-A 真机只读验收完成（2026-09-01）**：驾驶员生成新传记与新墟境并确认正文未被绑定层截断；最终导出 `eyon-internal81-artifact-bindings-1788177950898.json` 显示 2 个产物全部 `bound`、45 条局部绑定、`bindingMissing=0`、`failures=[]`，传记按 origin/stage/status、墟境按 candidate/history/node 保存独立绑定。当前仓库没有可供真机复测的旧产物，因此 AB-06 的 `unbound` 兼容只记自动化证据，不伪造真机样本。P2-A 标记 **ACCEPTED（当前可测试边界）**。
- **P2-B 第一版源码与自动化门（2026-09-01）**：按主蓝图 8.5—8.7/H3 实施 `ArtifactCanonAssessment` 纯确定性局部评估、同分支紧凑 Canon 目标投影和有界只读 `inspectCurrentArtifactCanonAssessments()` 诊断。AS-01—AS-10 共 11 项专项测试、typecheck、生产 build 与 477 项全量回归通过；没有修改四模块 prompt、模型调用、Citation Contract、检索排序、生成正文或既有产物 schema，也未打包。P2-C 的过滤、角标、比较和修复仍未进入。
- **P2-B 真机验收延期（2026-09-01）**：真实宿主当前无法向驾驶员展示可核验的蝴蝶 Canon 变化日志，变化也尚未进入后续正文，因此无法诚实完成“无关 revision 仍 current、相关事实只局部失效、回滚后恢复 current”三场真机验收。P2-B 保持 `IMPLEMENTED / AUTOMATED / DRIVER DEFERRED`，不标记 accepted；旧正文未改写与无额外模型请求继续由自动化证明，真机因果链待 P2-C 的冻结范围内只读观察出口补齐后复验。
- **P2-C 第一版源码与自动化门（2026-09-01）**：新增当前 head 的紧凑投影、`ArtifactCanonConsumptionDecision`、只读 `inspectCurrentArtifactCanonConsumption()` 与设置页“Canon 局部状态”展示/导出。消费规则为 current 可用、partially-stale 警告保留、stale/orphaned 只阻止局部自动复用、uncertain/unbound/binding-missing 只待人工判断。PC-01—PC-10、typecheck、生产 build 与 487 项全量回归通过；未修改四模块 prompt、模型调用、生成正文或旧产物，未打包。普通聊天蝴蝶/传记记忆注入仍未实现。

- internal.78 P1-1：RC-01—RC-07 12/12（含既有 P0-B 夹具）、全量 430/430、`pnpm typecheck`、`pnpm build` 通过；构建 manifest 的 `dist/index.js` SHA-256 为 `7e871bed7ce8ce86d553ee5a63ce5cb03bd4c244a6039fb66885873b5b4baf8b`。本轮未打包、未安装、未进行真实酒馆验收。

- P0-A/P0-B 实施时：全量 360/360，`pnpm typecheck` 通过。
- 谱系基础与蝴蝶内容实施后：全量 363/363，`pnpm typecheck` 通过。
- Qualified Evidence v1 第一阶段：全量 368/368，typecheck/build 通过。
- 墟境史稿先审后选：墟境 75/75、运行时与 UI 37/37、全量 369/369，typecheck/build 通过。
- P0-C 证据解释与部分顺序：全量 385/385、`pnpm typecheck`、`pnpm build` 通过；新增重复 Canon 事件拦截、替代解释放行与谱系 repair 同源夹具。
- P0-D 无向量语义证据编译：定向 63/63、全量 391/391、`pnpm typecheck`、`pnpm build` 通过；新增全目录轻量可见、passage-local 防投射、模型绑定/关系降级、缓存、一次补检上限、四模块共享与诊断夹具。
- P0-D 证据引用边界根修：全量 395/395、墟境 81/81、`pnpm typecheck`、`pnpm build` 通过；共享 TaskCitationRegistry 已落地，墟境只向模型暴露 P/F/S 短句柄，旧 snapshot/source/passage alias 校验分支已删除，引用句柄错误不再整批重写史稿。
- Citation Contract v2 统一收口：全量 398/398、`pnpm typecheck`、`pnpm build` 通过；四模块共用 P/F/E/S 注册表与解析器，空表语义、跨阶段编号稳定和墟境坏句柄降级均有回归夹具。
- P0-D 稳定化：全量 401/401、`pnpm typecheck` 通过；新增语义 schema 漂移逐项保全、查询噪声过滤、短生涯可行包络与无人物短窗口夹具。构建与包哈希见本轮安装文档。
- 墟境单次语义编译收口：专项 89/89、全量 402/402、`pnpm typecheck` 通过；3/4/5 候选及同任务重试复用持久化 frozenContext，候选模型产物不能反向触发召回。
- 四模块单次编译与本地补证根修：全量 405/405、`pnpm typecheck` 通过；新增语义误拒绝不删证据、长复合事件锚召回、骰表/风格不污染检索查询回归夹具。
- internal.72 检索共证门（同形词语义污染防护）：全量 406/406、`pnpm typecheck`、`pnpm build` 通过；真实世界书 343 条「英雄史诗」从 2133 分污染降为 0 入选；新增 8 项共证门测试（污染拦截/需求保持/专名回归/长词子串/2 字实体资格/聊天不扩污/提取层净化）。配套 `scripts/worldbook-pollution-scan.mjs`。
- internal.73 传记引用强制通道（forced-reference）：全量 409/409、`pnpm typecheck`、`pnpm build` 通过；工作台「引用传记」选中来源经 `forcedSourceLogicalIds` 强制入选（同池同门、时间资格门仍生效），新增 3 项测试（选中未命中入选 / 未选中无旁门 / 纪元不符被拦）。性能预算门在机器负载回落复跑稳定（单条隔离 387ms）。
- internal.74 Codex 迭代包：全量 413/413（+4）、`pnpm typecheck`、`pnpm build` 通过；新增 `territorialFragments`（工作台地点范围 → 疆域引用串、去通用词，经 territorialReferences 进共享检索门，R-05 机制接入墟境地点输入）；contracts/cast/prompts/validators 收口对齐；tests/ruin.test.ts 新增 4 项覆盖。
- 真机故障（internal.74 导入后，2026-08-27）：`Ruin candidate 1 does not structurally fulfill the player task`（TASK_ALIGNMENT_FAILED）——taskInterpretation/taskFit 硬校验收口过紧（mustServe 逐字匹配 + 贡献者三向一致性 + repair 无缺口指引），符合 Codex 反思「把软判断升级成硬门」的症状。
- internal.75 理解层收敛形态（故障修复，已打包）：taskInterpretation 只留最小硬锁（sourceText 逐字防偷换 + materialRole=support-only 防覆盖 + 主体/锚/mode 存在性）；候选级 taskFit 降为软记录（撤销 servedRequirements 逐字、贡献者三向、群像人数硬校验）；prompt 契约同步软自述语义；TASK_ALIGNMENT_FAILED 错误路径删除；群像测试改造 + 新增 2 条硬锁回归，全量 415/415、typecheck 通过。蓝图 docs/01 §15 新增「理解层收敛形态」条款。
- internal.76 结构化语义减法包（Codex，已打包）：墟境移除 taskInterpretation/taskFit/mustServe 等模型自述字段与硬门——prompt 明确「Do not output … taskInterpretation or taskFit」，完整保留玩家原句（sourceText）作为唯一主轴，理解由候选正文体现；传记移除四轴（subjectAnchor/changeAxis/meaningCarrier/dramaticQuestion）、派生指令、模型自评与模糊自然语言判重，扩写持续携带玩家原句且只复用本轮冻结证据；删除传记篇章上限设置；保留 Citation Contract v2、时间、身份、来源与确定性事件冲突硬校验。全量 415/415（与 75 持平）、针对性 182/182、typecheck 通过；包内确认 taskInterpretation 仅剩「禁止输出」句。
- internal.76 覆盖包（当代人物防错位引导）：真机回归——MVU 当代人物汀瓦尔·贾维（审判官/帝国猎犬）被英雄纪元 93 年候选以本名采用；根因：非主角的 MVU 当代人物无任何防护（主角有 PROTAGONIST_ANCHOR、世界书同名有双源适配），而 76 移除理解回执后模型失去「先声明任务再选人」的自我约束步骤。修复：prompt 选角段加软引导（非硬门）——「检索可能带回当代人物，历史候选不得以本名采用；角色契合时创作同职同构的古代原型，或仅在世界书明确记载同名历史人物时使用本名」；蓝图 §15 新增「六、当代人物防错位引导」；全量 415/415、typecheck 通过，internal.76 已同版本覆盖打包（924,139 字节）。
- internal.76 二轮覆盖（原创人物与造名规范）：真机回归——模型把「古代原型」字面执行为「为当代人及其家族/称号制造历史前身」（贾维·先驱者、帝国猎犬雏形）。修复：防错位引导措辞改为「invent an original person of that era」并明示不得为当代人/家族名/称号安排历史前身；墟境补入造名与反回声规范（新人物须有时代/地域/种族风味的独立记忆点名字，禁止通名/批发/借用 MVU 人名）与墟境创作基准（时代可信、人物独立鲜明、因果与翻转、结尾余韵、历史就是历史当代就是当代）；蓝图 §15 六二轮修正；全量 415/415、typecheck 通过，internal.76 二轮覆盖打包（925,120 字节）。
- internal.76 三轮覆盖（认知脚手架回归）：真机「跳跃」病历——76 全删 taskInterpretation/taskFit 后模型失去「先写主题→定规模→选人→候选认领」的思考台阶（self-scaffolding），出现主题漂移/选角随手/候选松散。落定形态「75 的桩子 + 76 的自由心」：恢复输出 taskInterpretation（sourceText 逐字/primarySubject/eventAnchor/castDemand(mode·minimum·requiredKinds·selectionRule)/mustServe/materialRole）与候选级 taskFit（soft self-record），脚本只查 sourceText 防偷换、materialRole=support-only 与字段存在性——不逐字/不查数量/不查三向，TASK_ALIGNMENT_FAILED 不回潮；与创作基准、防错位引导、造名规范并存；蓝图 §15 新增「七、认知脚手架回归」；全量 415/415、typecheck 通过，internal.76 三轮覆盖打包（926,355 字节）。
- internal.77 收尾包 + 传记全文参考（已打包）：①当代/DLC 角色资格降级（prompt 防错位覆盖 DLC；mvu passage 渲染「当代参考·不得采用」/「已选参与人物」标签）；②卡名/条目标题引导（Source titles are script labels，黄昏之歌防线）；③候选重名 warning（castNameWarnings，跨候选同名异身份提示，不 repair）；④传记全文参考（选中传记 biographyFullReference：原文≤8000 + 【事件时间线】明确纪年按绝对年排序去重、无纪年不出行；未选中 digest 升级 v2.1 带 timeline；每块总结=首尾保留策略）；人物不错位=当代标注+生卒锚，时间不错位=时间线+personTimeline。全量 420/420（+5）、typecheck 通过；蓝图 §15 八。
- **检索机制驻留基线声明（收尾承诺）**：自 internal.77 起，检索/引用/时间线机制进入「稳定驻留」——不再为单点症状追加专名补丁或语义门；后续只受理「真机出戏」级别的整类问题（§15 五：格式正确但历史变笨为最高优先级信号）。以下事项列入搁置清单（不再主动实施）：向量/embedding 评估、语义编译层任何形式回归、taskFit 逐字/数量/三向校验、史诗感词类召回调优、逐字验收替代真实游玩、无限迭代。
- **P0 阶段性冻结（2026-08-28）**：internal.77 是 P1-1 的唯一接续基线；package、manifest、runtime facade 与构建产物必须同为 `0.10.0-internal.77`。冻结不是 accepted，不允许原位追加单例检索补丁；解除冻结必须由跨任务整类阻断、数据损坏、安全问题或 P1 消费合同缺陷触发，并产生新版本。
- internal.77 覆盖（中文数字纪年提取）：真机（传记全文参考首测）——金雨/铃羽被选事件传记 476 年 vs 墟境候选 479 年（年龄 15 vs 18）「时间不错位」失守；根因：extractBiographyTimeline 年份正则只匹配阿拉伯数字，而传记通篇中文纪年（四七六年）→ 时间线为空 → 模型无事件年份锚。修复：新增 chineseYearToNumber（纯位拼接 + 位权双模式确定性转换，非法组合返回 null，不推断），时间线正则覆盖中文数字；全量 421/421（+2）、typecheck 通过，同版本覆盖打包 internal.77（929,319 字节，行为特征已验证）。
- internal.77 二轮覆盖（物件时间带，装备防漂移）：病历——候选把圣纹压制环写为 480 年判决扣环，传记 476 段已出现（成因：扣环是段内状态句无纪年锚→不进事件时间线；digest 首尾 180/220 窗口盖不到段中部；模型把装备当可搬的戏剧道具）。修复（**零新门、零新报错路径**）：digest v2.2 顶层新增 objectBands（各段物件×段跨度显式行，纯确定性、不猜年份、无物件段不出行）；biographyFullReference 追加【物件时间带】节（与事件时间线并列）；prompt 加软引导「物件属于其首次出现的时间带，不得在更晚候选中重新引入为新获，除非来源描述更替/易主」。全量 422/422（+2）、typecheck 通过，同版本覆盖打包 internal.77（930,147 字节）。
- internal.77 三轮覆盖（报错可操作化 + 物件语境摘录）：A) 真机病历——「Ruin node IDs must be unique」重复多次失败循环（repair 提示无结构指引，模型反复重生成同样错误）：报错改为带候选标题与重复节点 ID（n1–n4 建议），节点 ID 唯一校验提前到大纲端（早拦 + outline repair 闭环），大纲修复提示补充结构指引（节点 ID 唯一/时间单调/参与者来自 cast）。B) 真机病历——候选把圣纹压制环「赠送」妹妹，与传记 476 扣环、488 仍在戴矛盾（模型只见物件名单、不见语境）：objectBands 升级为「名单 + 原文语境句（正文首见句 ≤72 字原样摘录，不解释语义）+ 现状段『现状（延续）』语境行」；prompt 软引导「物件原主与功能遵循原文语境，转赠需来源描述或自洽」。全量 424/424（+2）、typecheck 通过，零新门零新报错路径，同版本覆盖打包 internal.77（931,674 字节）。
- internal.77 四轮覆盖（既定事件关键地点名一致性软引导）：真机病历——候选把铃羽去处由「无尽地城」结尾换写成「泣空遗迹」（世界书两处真实地点：泣空遗迹=翼族封印蚀界残痕的 13 座空岛遗迹群；无尽地城=战后建成的封印异神巨城；篇内两名同指 + 既定事件地点漂移）。修复：一句软引导（既定事件的关键地点名保持与参考一致，不得并入/替换为语义相近地点；同一篇不得用两个名字指同一目的地）——无提取规则、不压制替代解释；「关键地点锚点注入」增强经评估放弃（信息重复治不了本病例 + 地点提取规则=词面化回潮 + 压制 P0-C 替代解释空间）。全量 424/424、typecheck 通过，零新门零新报错路径，同版本覆盖打包 internal.77（932,148 字节）。
- internal.77 P0 基线短收口（2026-08-28）：`package.json`、manifest、runtime facade、`dist/index.js` 与同版本内测 JSON 已统一为 `0.10.0-internal.77`；全量 424/424、typecheck、生产 build 通过；manifest 六个构建产物 SHA-256 全部匹配；`src/prompts/*` 本轮前后哈希 5/5 不变。P1-1 仅冻结合同和 RC-01—RC-07，未实施 resolver、未改检索提示词；内测包只做同版本重建，不构成新版本或 accepted release。
- internal.79 传记篇内连续性 + Canon 解析层落地（Codex 包，已打包）：①传记多段扩写只接收「静默物件状态」（由既有 objects 与原文语境确定性生成——不传播前文摘要/剧情钩子，不强制物件登场；自然复用时保持来源/归属/去向/状态；与反回声/造名协同）；②不恢复 transitionFromPrevious/threadSummary；③人物年龄改由脚本按段跨度计算（覆盖 origin/stages/status），并修正规划提示词中错误年龄加法公式；④P1-1 的 RC-01—RC-07 从冷冻合同落地为实现（canonResolver 26KB + canonViewDiagnostics + entry 接线），新增强分支诊断（P0-B 原子追加/回滚/orphaned 降级/损坏发现不自动修）——未改 Canon 语义、检索、持久化 schema、墟境、API。验证：全量 432/432（+8，canon.test.ts 新增 12 条 RC/P0-B 用例）、typecheck、build 通过；internal.77 已按原 SHA-256 归档。
- internal.79 覆盖（段内年龄取值规则）：真机病历——79 把年龄改为「脚本注入段内年龄区间 + 禁止心算」后，模型在区间内自由取值（476 段场景写 17 岁，区间 [15,17] 取段末值放段首年；479 段写 19 岁区间中值），77 时代模型自算的事件年年龄反而全对。修复：`assessStagePerson` 两处 guidance 追加「正文写到段内某一年按该年取龄（段首场景用段首年龄，禁止把段末年龄套到段首年份的场景上）」，脚本区间保留作参考、零新门零新报错；全量 432/432、typecheck 通过，同版本覆盖打包 internal.79（951,354 字节）。
- internal.79 v3 覆盖（传记扩写柔性连续性 + 惰性身份目录，Codex 包，已打包）：新增 `biographyEvidence.ts`（createBiographyEvidenceResolver/selectBiographyEvidence，PASSAGE_EVIDENCE_LIMIT=8）：世界书与 MVU 只作「惰性身份目录」——规划/首稿实际借用具名实体时按标题、显式别名与直接引用精确补齐资料，**不按年代或正文碎词宽泛扩张历史事实集**；首稿漏召回已知实体或复用前段原创人物却改变身份时只局部复核当前一段一次；原创人物查无条目照常保留（开放层）；机构与持续物件用相关原句维持状态，普通地点不触发机械重写；每段仍独立骰表+冻结事件主导，不恢复前情摘要/强制登场链。审计：无黑名单/坏门/语义层回潮（「逐字」命中均为既有合法契约：playerReference 防偷换、sourceRefs Citation v2）；全量 439/439（+7，新增 biography-evidence/stage-person-timeline 测试文件）、typecheck、build 通过，同版本覆盖打包 internal.79（957,229 字节，旧 79-v2 已归档）。
- internal.79 v4 覆盖（G-07 最小止血：repair 报错文本消毒）：真机病历——同 UID 264039 两次失败：世界书查无此条目（真实 uid 均为小数字），确认是模型拼造的幻觉 ID；三处传记 repair（plan/passage/batch）原样回显 validationError → 模型把错误里的 ID 当合法示例照抄 → 自激循环。修复：`sanitizeRepairErrorText` 在回显前剥离 `worldbook:书名:数字` 形态 legacy ID（替换为 [source-id-hidden]，短句柄/普通文本原样保留）；G-07 根治（契约/渲染/knownSources 迁 S 句柄）留待收口日。全量 441/441（+2）、typecheck 通过，同版本覆盖打包 internal.79（957,345 字节）。
- internal.79 v5 覆盖（段落字数下限弹性化+指引化）：真机病历——`Passage content has 298 chars, minimum 300`（差 2 字被拒、报错无指引 repair 循环）。根因：79 v3 柔性方向使段落自然偏短，300 一刀切是「防敷衍」软质量代理被硬门化（§15 软判断不得升级成硬门）+ 契约单一真源被 origin/status 校验手写魔法数字 300 违反。修复：契约新增 `softMinPassageChars=260`（260~299 软放行、<260 才拒）；三处校验（stage/passage/origin+status）统一读契约；不足时报错带 `biographyPassageExpansionGuidance` 扩写指引（场景感官锚/人物动作/决定性时刻/物件在场细节，禁补前情摘要、禁新增冲突事实）——repair 一次可自愈。全量 442/442（+1）、typecheck 通过，零新报错路径，同版本覆盖打包 internal.79（957,921 字节）。
- internal.79 v6 覆盖（传记书架副标题修复）：真机——书架副标题显示成玩家输入原话（「我对伊雍说:对玲山…寻根溯源」）；根因：playerDirective.primaryDirection 在语义减法后由脚本确定性回填为玩家原话（validators L407-414），而 UI 副标题仍消费该「语义字段」；修复：subtitle 改显示 biography.summary（显示不复读），玩家输入方向保留为合法检索键（visibleBiographyItems 索引显式加入 primaryDirection/raw，检索功能不丢）；全量 442/442、typecheck 通过，同版本覆盖打包 internal.79（957,986 字节，仅 workbench bundle 变化）。
- internal.79 v7 覆盖（智能年龄处理）：千爻病历——MVU 卡「外貌16岁(实际28岁)」被 catalog 取 16 当实际年龄 → 出生年推成 472 → 注入区间按错轨 → 段 3-5 的 5/8/12 全是错轨区间内取值（模型忠实取值非瞎编），段 2 的 13 岁为按正文 460 生自算——两轨并存。修复三件：①catalog 智能提取 `extractRecordedAge`（显式「实际N岁」优先；剔除外貌/心理/生理/视觉/约/大概修饰；歧义不提取→年龄锚空→硬门放行、原文本交模型理解——整类新格式（活了三千年的精灵等）免补丁）②prompt 条款 2.1「年龄基准按人物卡原文理解：以实际年龄为历史在场基准、外貌只是外观描写、长寿命族外貌恒定不幼龄化」③目标出生年回填 `extractTargetBornYear`（起源标题确定性提取→后续段注入 TARGET_AGE_ANCHOR：实际年龄=本段年份−出生年）。全量 444/444（+2）、typecheck 通过，零新门零新报错，同版本覆盖打包 internal.79（959,653 字节）。
- internal.79 v8 覆盖（PASSAGE_SCHEMA_INVALID 报错可操作化）：真机病历——剧本 3 传记扩写 eventId 空 + eventUsage 非法枚举，报错抛 Zod 原始 issues JSON（模型 repair 看不懂）；修复：`describeBiographyPassageSchemaFailure` 包装为中文修复指引（eventId=本块冻结事件 / eventUsage 五枚举 / sourceRefs 许用句柄），原始 issues 追加尾部供诊断，校验强度不变——「空洞报错家族」传记侧收尾。全量 445/445（+1）、typecheck 通过，同版本覆盖打包 internal.79（960,658 字节）。
- internal.79 v9 覆盖（传记书签唯一键 BookId，脚本+美化双侧）：真机病历终极定位——两本同名传记（476/478 都叫《千爻》）时书签「点不开」：美化书签 id 用标题（eybi-open-标题）→ 同名共存 = HTML id 冲突 → label for 失效（用户改标题即修复，证明与截断无关）。修复：①脚本 `renderBiographyRootTrace` 头部新增 `BookId:: requestId 尾 8 位`（派生展示键：parse 增加解析、语义比对不参与、旧调用缺省渲染空行兼容）；②用户美化双侧更新（findRegex 增 BookId 可选捕获并整体前移、replaceString 引用顺延 + 书签 id 改「标题-书签键」）——同名传记共存永不冲突。全量 445/445、typecheck 通过，同版本覆盖打包 internal.79（960,803 字节）。
- **internal.79 v9 真机验收（2026-08-30）**：两本同名《千爻》传记书签并存——**各自能点开、各自展开各自内容**（BookId 书签键生效，「同名书签打架」整类结案）。
- **P1-1 真机验收完成（2026-08-30）**：三剧本全绿——①死亡缺席/复活（档案级）②事实遮蔽（档案替换法：478 覆盖 476、477 探查=启程前）③同视图+隔离（B 聊天干净、A 恢复如初）；BookId 同名验收通过；交接文档 `docs/P1-1真机验收记录-交接文档-20260830.md` 已置顶 NEXT。严格版（canon delta/蝴蝶链路）等 §6/G-08 修复后再验。
- internal.81 P2-A ArtifactCanonBinding 第一版（Codex 包，已打包）：传记/墟境/谱系/蝴蝶产物按局部单位记录生成时实际使用的 Canon 视图与事实依赖（绑定内嵌既有产物仓库）；旧产物保持 unbound、采集失败降级 binding-missing 不阻断正文；新增只读 `inspectCurrentArtifactCanonBindings()` 诊断；另含 `currentSceneReference.ts`（当前场景锚仅在指示语存在时生效、显式搬迁校验只拦父级地点冲突）。**未进入 P2-B/P2-C**（不评估 stale/conflicted、不改检索/提示词/生成质量/工作台角标/普通聊天注入）。验证：全量 459/459（Codex 声称 455，实跑 +4）、typecheck、build 通过；AB-01—AB-08 测试在位；internal.79 v9 已按原 SHA-256 归档，internal.81 新包 976,890 字节已生成并反向校验。
- internal.81 v2 修复包（GPT 收口，已打包）：currentSceneReference 当前场景锚修复（指示语门控/父级地点链约束），current-scene-reference 测试 +1（3/3）、biography-passage 8/8；全量 460/460、typecheck 通过；internal.81 v1 已归档，同版本覆盖打包 internal.81（977,479 字节）。
- internal.81 v3（GPT 接入当前场景参考到寻根溯源全程，已打包）：传记规划与扩写（单块/批量）注入 CURRENT_SCENE_REFERENCE——玩家指令含「这里/当前」等指示语时，MVU 当前地点链作为传记对象父级地点锚（同名别处不顶替、不跨城搬家、显式搬迁才算冲突），无指示语零注入（普通传记不受影响）；workflows 传递 currentSceneLocation。全量 461/461（+1）、typecheck 通过；internal.81 v2 已归档，同版本覆盖打包 internal.81（981,558 字节）。
- internal.81 v4（Codex 五条，已打包）：①墟境提纲前传记时间线软复核（防后期人物/器物/仪式/「最终封锁」事件提前；允许合理早期原型但须独立身份）；②P2-A 候选实际引用 evidencePassageIds 映射回传记/世界书来源、仅记对应 candidate-history（不污染兄弟候选/节点）；③传记当代人物年代资格提醒（MVU/当前状态/关系表默认现世——历史段落无明确依据时改用当地原创人物）；④已知人物补召回识别简称（entityNamesMatch 归一化：「伊莲娜」→「伊莲娜·A·梦露」）与运行时标题（「维奥莱塔变量」）；⑤全部辅助复核非致命（失败保留已校验产物，不截断传记/墟境）。全量 462/462（+1）、typecheck 通过；internal.81 v3 已归档，同版本覆盖打包 internal.81（983,804 字节）。
- internal.81 v5（Codex，2026-09-01）：对象边界与「点名即锚」——①`renderTaskSubjectBoundary` 四模块共用（传记规划/扩写 + 墟境）：玩家原话当完整对象意思（不拆词丢边界）、判断什么维持其为同一对象、**当前 MVU 地点链只证明对象「现在」的位置/占有/使用，过去需要带日期史料**（防以现世占有者反推历史，同时现状段占有者如实落位）；②CURRENT_SCENE_REFERENCE 升级「点名即锚」：玩家直接点名当前地点链末端具名对象（如黄昏花室）即触发场景锚（不再依赖「这里/当前」指示语），父级地点链注入；③fail-open 地点兼容 + 显式外迁识别（仅明确「对象在别地」才判外迁，普通提到外地材料不误伤）。全量 464/464（+2）、typecheck 通过；internal.81 v4 已归档，同版本覆盖打包 internal.81（987,290 字节）。
- internal.81 v6（Codex，2026-09-01）：当前场景证据快照——`buildCurrentSceneSnapshot`/`renderCurrentSceneSemanticSnapshot`：装配时从最近 12 条聊天抽取与当前场景相关的既定事实句（限 4 条×900 字）连同地点链构成 CURRENT_SCENE_SEMANTIC_SNAPSHOT 注入传记/墟境（context 挂载 currentSceneSnapshot）——「黄昏花室=维奥莱塔寝殿」这类聊天自造设定从「让模型自己找」升级为「递到眼前」；与 v5 对象边界/点名即锚叠加。全量 466/466（+2）、typecheck 通过；internal.81 v5 已归档，同版本覆盖打包 internal.81（989,592 字节）。
- internal.81 v7（小修订，2026-09-01 15:16）：prompts/biography 提示语微调（diceMaterial 骰材落点口径两处统一、自然语言终点指引措辞）与 biography-plan 测试同步。全量 466/466（持平）、typecheck 通过；internal.81 v6 已归档，同版本覆盖打包 internal.81（991,593 字节）。
- internal.81 v8（Codex，2026-09-01 20:42）：**P2-B/P2-C 落地**——①`artifactCanonAssessment`（`assessArtifactCanonBindingsSafely` 五态评估：current / partially-stale / stale / orphaned / uncertain——AS-01 同 revision 有效、AS-02 无关 delta 不误判、AS-03/04 单事实退休=partially-stale、全退休=stale、AS-05 上游 orphaned 才判 orphaned、AS-06 缺失项保持 uncertain、AS-07 unbound 不产生五态、AS-08 跨分支不借用、AS-09 回滚恢复 current 不改写绑定、AS-10 sourceRefs 不参与裁决）；②`artifactCanonConsumption`（`decideArtifactCanonConsumption(s)` 按评估决定产物局部消费）+ diagnostics/facade/entry/UI 接线（settingsWorkbench/workbenchClient）。全量 487/487（+21）、typecheck 通过；internal.81 v7 已归档，同版本覆盖打包 internal.81（1,008,341 字节）。
- internal.81 v9（穿越修复包，2026-09-01 21:53，Codex）：穿越/遣返链路修复——ruinTimeKernel + ruinTurnGuard（回合守卫失败降级时间内核兜底，不截断正文）、tavernButterflyShell/butterflyController（**遣返楼重掷优先复用同一玩家楼记录，不在 idle 后重新读取活动变量**；遣返隐藏提示严格绑定角色/聊天/相邻楼/玩家 swipe）、commands 命令解析收紧、workbenchLifecycle/entry/timelineWorkbench 同步。全量 493/493（+6）、typecheck 通过；internal.81 v8 已归档，同版本覆盖打包 internal.81（1,011,305 字节）。
- internal.81 v10（穿越机制二轮，2026-09-01 22:18，Codex）：新增 `visibleTurns.isLatestVisibleTurnPair`——「最新可见回合对」守卫接入宿主注入/蝴蝶壳校验/蝴蝶控制器提交：**只有当前楼对确为全聊天最新可见回合时才允许注入与结算**；楼层不在最新可见位置（swipe/删除/翻历史）时拒绝操作——防止隐藏提示写到旧楼、蝴蝶结算落在错误回合。全量 496/496（+3）、typecheck 通过；internal.81 v9 已归档，同版本覆盖打包 internal.81（1,011,699 字节）。
- internal.81 v11（遣返时序重排，2026-09-02 07:07，Codex）：新流程——①玩家首次输入「遣返」即被接管；②脚本先冻结历史并完成蝴蝶效应**预结算**；③结算结果注入同一条遣返正文（正文模型真正读到历史变化）之后生成；④生成后追加蝴蝶面板并提交世界书与 Canon；⑤传记与遣返提示只服务当前楼，**下一条可见玩家消息清除残留事务**（不重复插入）；⑥隐藏的 MVU/系统楼不误判，但额外可见玩家楼/AI 楼仍阻止错绑。涉及 biographyPreSend（新）/biographyController/workbenchLifecycle/prompts.butterfly/butterflyController/workflows.butterfly/tavernButterflyShell/tavernBiographyShell/entry。全量 499/499（+3）、typecheck 通过；internal.81 v10 已归档，同版本覆盖打包 internal.81（1,014,287 字节）。
- internal.81 v12（宿主绑定重构，2026-09-02 11:37，Codex）：新增 `runtime/globalBindings.ts`——`waitForGlobalMvu`/`createGlobalDataBindings`/`createGlobalScriptVariableBindings`/`createGlobalEventBridge`：宿主全局数据/脚本变量/事件桥统一绑定层（MVU 就绪等待、数据绑定与事件桥收敛，初始化更稳）；tavernHost 重构为 `TavernDataBindings` 接口（rebindGlobalWorldbooks 等），P2-A 绑定/消费/诊断与 facade/entry/timelineWorkbench/workbenchClient 接线同步。全量 502/502（+3）、typecheck 通过；internal.81 v11 已归档，同版本覆盖打包 internal.81（1,017,851 字节）。
- internal.81 v13（预结算配对校验，2026-09-02 16:10，Codex）：v11 预结算时序收紧——butterflyController 将预结算**绑定到已建立的玩家楼**（找不到该楼的预结算/预结算不属于该楼均抛错），workflows.butterfly 注释锁定时序（玩家楼建立后、AI 正文生成前）；新增测试：预结算进入同一遣返正文但面板仍由提交阶段追加、遣返楼绑定忽略宿主隐藏系统楼、隐藏系统楼后的可见 AI 楼正确交给结算。全量 504/504（+2）、typecheck 通过；internal.81 v12 已归档，同版本覆盖打包 internal.81（1,017,937 字节）。
- **internal.81 v14（蝴蝶竞态修复 + Codex 同链路重建，2026-09-03）**：Codex 本轮将蝴蝶链路改为「与传记同链路」——prepareText/prepareBeforeUserTurn **只认遣返命令**（普通消息不再唤醒 pending）；冻结+后台准备成功后才建玩家楼并触发正文；正文渲染后 commitRendered 提交；重掷命中同楼复用冻结结果；onRuinEntered 隔离旧飞行任务且保留快照供重试；失败 pending 可同命令重绑重试；文案改「蝴蝶效应尚未归档，等待重试」（不再谎称遣返完成）。但「隔离旧任务」测试暴露**竞态**：epoch 检查原在 armPending 入口，晚到旧请求会以新 epoch 重新武装旧遣返楼。**本次修复（阿瞳）**：epoch 快照前移到请求起点（prepareText/prepareBeforeUserTurn 开头）贯穿至 armPending（入口即查），晚到请求在重新 prepare 前即被拒。全量 506/506（隔离测试转绿，+1）、typecheck 通过；internal.81 v13 已归档，同版本覆盖打包 internal.81（1,020,219 字节）。
- **internal.81 v15（蝴蝶请求瘦身，2026-09-03，阿瞳）**：真机病历——蝴蝶单次冻结请求 72,248 字符（线上约 216KB），12 条干预全文×6000 字等全量 6KB 上限来源集齐后逼近 60s 超时线、反复重试导致 **4 分钟级卡死**（其余模块 prompt 小所以快，判定非中转问题）。修复（用户选定方案 1）：`butterflyContext` 全源内容上限 CONTENT_LIMIT **6000→1500**（chat/worldbook/character/genealogy/biography/butterfly 单源截断统一收口），冻结 request JSON 约 72KB→**~18KB（-70%）**，单请求回到 15-30s 区间；旧链路、预结算时序与校验契约不变，零新门零新报错。新增回归测试「冻结体量瘦身」锁定单源 ≤1500 字与 request JSON <40KB（真实 freeze 全链路 stub：host snapshot + sources + active 检索最小成功回执）。全量 507/507（+1）、typecheck 与生产构建通过；internal.81 v14 已归档，同版本覆盖打包 internal.81（1,020,220 字节）。
- **internal.81 v16（蝴蝶 80-180 隐形硬门契约化 + 旧快照体检，2026-09-03，阿瞳）**：真机病历——同一轮反复失败仍 4 分钟级卡死、v15 瘦身无效；console 证据 `ButterflyValidationError: Ruin action record length is invalid`。**根因**：validator 对 `ruinActionRecord` 手写 80-180 **硬门**，规则文本只写「建议长度」、prompt 从未告知拦截线——模型如实精简（行动少时自然不足 80 字）即被整轮拒收，每次重试都是一次完整慢生成（慢中转下数十秒/次），累计 4 分钟；该门不在任何契约内（违反单一真源）、无容忍窗口、报错无实际长度 = 软指标硬门化误杀，与请求体量无关（v15 因此无效）。**修复**：①长度契约化——`butterflyProseContract` 新增 `BUTTERFLY_ACTION_RECORD_LENGTH_CONTRACT`（target 80-180、**accepted 20-400**；防呆下限 20，空转/敷衍由 schema min(1) + PLAYER_ACTION_UNSOURCED 实质兜底；上限 400 防面板失控），validator 与 `rules/15` 措辞共用同一数值；②prompt 明示拦截线（模型不再盲飞）；③报错带实际长度与区间；④**旧快照体检** `isLegacyFrozenRequest`——复用旧冻结结果前检查任一来源是否超过当前 1500 上限，命中（6000 时代遗留 72K 快照）即删除并走全新冻结，否则 v15 瘦身对历史 pending 永不生效；⑤prepare 失败可见化 `armPendingGuarded`——失败原因写入 pending.failure 并点亮 `butterfly_pending`（此前无声失败：玩家只见「转圈后没反应」）。全量 510/510（+3）、typecheck 与生产构建通过；internal.81 v15 已归档，同版本覆盖打包 internal.81（1,021,850 字节）。
- **internal.81 v17（蝴蝶提交失败可见化 + 时空页失败条目可重试，2026-09-03，阿瞳）**：真机病历——v16 后正文秒出但显示「蝴蝶效应尚未归档，等待重试（遣返正文已保留）」，且时空页根本没有「重新归档」按钮。**根因**：提交（面板追加/镜像/Canon）失败时 record 停在 `validated`，而 `visibleButterflyArchives` 只显示 committed/mirror_pending/message_committed——失败条目连同按钮一起被过滤掉；提交失败文案也是不带原因的固定句，无法判断卡在哪一步。**修复**：①`visibleButterflyArchives(records, failedRunReasons?)` 纳入「validated + pending.failure」记录（状态标 **待重试**，照常给「重新归档」按钮），失败原因随条目显示在详情顶部；②facade/entry/workbenchClient 新增 `listButterflyPending` 通道供时空页读取失败原因；③commitRendered 失败文案带真实原因。全量 510/510、typecheck 与生产构建通过；internal.81 v16 已归档，同版本覆盖打包 internal.81（1,022,544 字节）。**真机待办：复现后时空页应能看到带原因的失败条目并可点「重新归档」；若原因指向宿主提交侧（面板/镜像/Canon），据此根治。**
- **internal.81 v18（蝴蝶提交候选收口 + 旧轮残留清理，2026-09-03，阿瞳）**：真机病历——v17 后正文秒出但提交报「渲染的 AI 楼不属于本次遣返请求」且 revision 连涨 8 次；console 取证（`listButterflyPending`）显示同聊天堆了 **5 条历史 pending**，其中 4 条共享同一玩家楼 id（含 6000 字时代 33KB 与 175KB 巨型旧快照），当前轮 `validated` 记录反而排后。**根因**：`commitRendered` 候选匹配只按「玩家楼 id + 最新可见对」，不校验玩家楼实际文本与该 pending 命令文本是否一致——渲染事件每次都劫持到最旧的「遣返」记录（玩家楼实际写「好了，伊雍，遣返吧」对不上）并抛错，真正当前轮永远轮不到。**修复**：①候选精确化——先按最新可见对过滤，再校验 `normalize(玩家楼文本)==normalize(pending.rawCommand)`，同文本多条取 updatedAt 最新，旧轮记录无法再劫持；②新冻结/归档重建前 `pruneStalePending` 清理同聊天其他 runId 的残留 pending（6000/175KB 时代垃圾自动清场，无需手动删）。全量 512/512（+2）、typecheck 与生产构建通过；internal.81 v17 已归档，同版本覆盖打包 internal.81（1,023,127 字节）。
- **internal.81 v19（缓存清理纳入蝴蝶待结算 + 重试可见反馈，2026-09-03，阿瞳）**：真机病历——「重新归档」点击后无任何悬浮提示（成功/失败都无声），且设置页「清理生成缓存」明确不碰蝴蝶，脏 pending 只能手动一条条删。**修复**：①`clearGenerationCache` 一并清除蝴蝶未归档待结算快照（失败/残留/全部 runId 的 pending；已归档记录不受影响），返回值与设置页确认/结果文案同步（新增 `butterflyPendingCleared` 计数，`views` 加 timeline）；②`butterflyController.retry` 与正文渲染提交同款反馈——成功点亮 `butterfly_ready`，失败把原因写回 pending.failure 并点亮 `butterfly_pending`（带原因）；③entry.`retryButterfly` 成功后 publishDataChanged(timeline) 刷新时空页。全量 513/513（+1）、typecheck 与生产构建通过；internal.81 v18 已归档，同版本覆盖打包 internal.81（1,024,119 字节）。
- **internal.81 v20（蝴蝶面板 MVU 前置，2026-09-03，阿瞳）**：驾驶员确认面板位置需求——蝴蝶面板与穿越 RuinTrace 同款楼层契约：正文之后、MVU 变量面板（`<UpdateVariable>`）之前，MVU 固定最尾。修复：`tavernHost.appendButterflyPanel` 重写——恰一份且为本请求上次自加的面板时先剥离再按同一规则重插（历史尾置面板在重试时自动归位）；0 份时插到 `<UpdateVariable>` 之前（楼内无 MVU 才文末追加，不丢面板）；恰一份且非本请求的保守原位替换；多份仍拒绝；同请求重复提交幂等。渲染/schema/时序/校验均不动。全量 515/515（+2：MVU 前置插入、尾置自加面板归位且幂等）、typecheck 与生产构建通过；internal.81 v19 已归档，同版本覆盖打包 internal.81（1,024,417 字节）。
- **internal.81 v21（正文重掷自动补面板 + 删楼回滚自动重新结算，2026-09-03，阿瞳）**：驾驶员确认**删楼重 roll 是玩家常态操作**，系统必须自洽。两处缺口：①正文重掷（regenerate）后新变体楼没有面板——已归档结算不再重入账，但 `workflow.settle` 的 committed 早退分支现会按宿主 v20 规则**补插一次面板**（幂等；失败只降级日志；Canon/镜像不动）；②删楼回滚后同轮重发「遣返」仍复用旧文本 → 档案永远指向已被回滚的 Canon，形成「待人工判断」死结——修复：`workflow.prepare` 对 `canonStatus='reverted'` 的同轮记录**不再复用**，重新生成并用 `updateRecord` 同 key 覆盖新版（旧文本不留底，只存于 Canon 版本历史）；`controller.prepareText` 的已归档重建分支对 reverted 记录跳过（fallthrough 走全新冻结）。**仅 reverted 自动；orphaned（上游连带失效）保持人工判断不擅自改写。** 全量 517/517（+2 并改写 1 条全链断言集）、typecheck 与生产构建通过；internal.81 v20 已归档，同版本覆盖打包 internal.81（1,024,793 字节）。
- **internal.81 v22（同楼跨 run 版本回滚收口，2026-09-03，阿瞳）**：真机病历——同一栋 AI 楼被多次重结算复用（regenerate/删楼重来保持 message_id），**不同 runId 的 delta 并存 active**（run A 与 run B 同绑楼 52）；旧实现删楼回滚只 retire「最新一条」，旧 run 的 active delta 成为永远无法回滚的**孤儿**，artifact 评估只能悬成 uncertain（状态页 3 条「待人工判断」）。修复：`applyRollback` 改为回滚**该楼（assistantMessageId）的全部 active revision（跨 run）**，head 重算与后继孤儿化语义不变，receipt 记录全部 revertedDeltaIds——删除一栋楼 = 该楼承载的全部蝴蝶/穿越版本进入历史。全量 518/518（+1）、typecheck 与生产构建通过；internal.81 v21 已归档，同版本覆盖打包 internal.81（1,024,827 字节）。**真机已验证（2026-09-03，驾驶员）：导入 v22 后删复用楼 52 → R2（node-2-3-run）与 R6（Ruin-Node-Yuna-001）同一回滚回执全部作废；重走全链路形成 R7 唯一 active，uncertain 归零。**
- **P2-B/C 真机验收进展（2026-09-03，DSH 新会话）**：剧本见 `docs/P2-BC与v22真机验收清单-交接文档-20260903.md`；记录见 `docs/P2-BC真机验收记录-交接文档-20260903.md`。**场景 1 PASS**（无关 revision R8 与 R7 并存、43 单位全 current）；**场景 2 暴露 F-01**（见下 internal.82）——蝴蝶干涉实体命名空间与史料实体空间脱节，干涉从不进入后续生成视图（P1-1「严格版」第一份真机实证）。场景 3–5 正确暂停，待 internal.82 真机复验后重跑。
- **internal.82（F-01 蝴蝶干涉实体归并，2026-09-03，阿瞳）**：方案 `docs/F01-蝴蝶干涉实体归并方案-20260903.md`。**根因**：蝴蝶结算 `subjectEntityId` 恒为 `entity:generated:<模型命名>`（workflows/butterfly.ts），与检索侧稳定 catalog 实体 id 分属两个命名空间；`canonResolver.deltaMatchesQuery` 实体维度精确求交恒空 → delta 恒判 outside → `<CANON_CURRENT_VIEW>` 恒为空（此亦解释真机评估恒 43 current / 0 partial）。**修复**：①freeze 时从检索 Bundle（castManifest.entries + personCanonViews）抽取有界（≤200）实体名→id 映射 `linkingIndex`，随 pending 持久化（可选字段，旧记录缺省零迁移）；②结算提交前 `linkCarrier` 保守归并（归一化相等或 ≥2 字双向包含；重名/多候选**不猜**→维持 generated 兜底），cascadeScope 与 operations 同源；console 留痕 mapped/fallback；③测试：linkCarrier 单测 6 项 + settle 集成 2 项（命中稳定实体 factKey 归并 / 旧 pending 全 generated 兼容）。全量 526/526（+8）、typecheck 与生产构建通过；internal.81 v22 已按原 SHA-256 归档，internal.82 新包 1,026,244 字节已生成并反向验证。**真机待办：跑一轮命中稳定实体的干涉 → 导出核对 factKey 不带 `entity:generated` → 复刻 320–350 尤娜窗口生成，候选应体现干涉（不再「尤娜活到 350」）→ 重跑 P2-B/C 场景 1–5。**
- **internal.82 F-02 覆盖（干涉时空投递，2026-09-03，阿瞳）**：方案 `docs/F02-干涉时空投递-档位2方案-20260903.md`。真机实证：F-01 对原创叙事线（尤娜/黄昏花室，世界书 0 命中、结算检索无 cast → `index=0`）够不着——generated 实体被实体闸一票否决，地点/时间闸轮不到。**修复（受控单向放宽）**：`deltaMatchesQuery` 只对纯 generated 实体豁免实体闸（档案稳定实体保持 P1-1 精确匹配），改走叙事通道（地点 locationOverlaps 或名称 subjectNames×names 任一命中 + 时间不冲突才 inside）；蝴蝶 cascadeScope 补 time（ruinEntry→ruinExit）与 subjectNames；查询侧 scope 补 names；`<CANON_CURRENT_VIEW>` 对 generated 事实附演绎层注记。旧数据自动受益（无 time/names 时地点命中即投递）。canon +5 用例、RC-01~07 无损，全量 531/531、打包 1,027,878 字节（82-v3 已归档）。**真机待办：重走一轮尤娜线干涉 → 生成 320–350 黄昏花室候选应体现干涉；场景 1（金谷 vs 黄昏花室不串）复测。**
- **internal.82 F-02 v5 覆盖（干涉行动断言注入，2026-09-03，阿瞳）**：真机病历——投递已通（`canon view: applied=2 activeNewFacts=5`）但候选仍写尤娜活着：R7 的死亡描述在 actionRecord，视图只注入 stage 事实卡（主语是"破碎的捕光琉璃/高塔工程"，不点名尤娜）→ 模型把"321 年事故"圆成"失明存活"，不矛盾故不采用。修复：视图新增 `<INTERVENTION_ACTIONS_READ_ONLY>`——把命中干涉的 actionRecord（谁/何时/何地/做了什么）注入并声明"所涉事件确已发生，后续叙事不得与断言矛盾"。**真机已验证（驾驶员，2026-09-03）**：三候选明确体现 R7——「扼喉之蚀」完整重演 321 年 1 月 5 日海因里希扼杀尤娜 + 铅云固化；「铅封的记忆」写成官方定性渎职/瓦拉姆抹除历史（余波链）。**F-02 全链闭环 PASS：干涉 → 地点投递 → 行动断言 → 后续生成体现。**
- **internal.83（F-03 Canon 孤儿清扫，2026-09-03，阿瞳）**：方案 `docs/F03-孤儿清扫方案-20260903.md`。真机病历——酒馆不支持单删楼层，「删除到第 47 楼」批量截断只给部分消息派发 messageDeleted：绑 52/58 的 revision（R7/R8）收不到事件，成为删不掉的孤儿 active（永远当正史投递）。修复：`runtime/canonOrphanReconcile`——①孤儿判定（绑定楼经宿主明确不存在才判；查询异常跳过，宁漏勿错）；②降序复用 `rollbackByMessageId`（同款语义+审计，降序防同批孤儿被误判 orphaned）；③双入口：每次 messageDeleted 后（X）+ 工作台就绪后（Y）；④存在性探测适配（宿主不可用视为存在防误杀）。测试 +5，全量 536/536、打包 1,030,282 字节（82 系列终包已归档 82-v6）。**真机已验证（r0 导出，2026-09-04）：R7/R8 孤儿被自动回滚，head=0、10 条全历史、manualReview=0，零误杀。**
- **internal.84（墟境轮次规范化，2026-09-17，阿瞳）**：驾驶员悬项（9/3 提出"『墟境轮次』里面的内容没有规范，每次都不一样"）落地。**根因**：MVU `/墟境系统/运行状态/墟境轮次` 由模型自由发挥——注入规则该字段示例值仅写「本轮唯一新轮次，禁止沿用旧轮次」，而同段其余十个字段都要求逐字复制；而脚本的 runId 恰是读这个字段（`tavernHost` L443/`ruinTimeKernel` L551），导致同一聊天内轮次风格混用（账本并存 `node-2-3-run-4881017064600` 与 `Ruin-Node-Yuna-001`）、轮次隔离与蝴蝶 runId 关联全依赖模型现编。**修复**：①`buildRuinRunId(requestId, nodeId)` 确定性生成统一格式（`Ruin-<nodeId>-<requestId 清洗前 8 位>`，同输入同值/不同轮次不同值/非法字符清洗）；②进入契约新增「本轮轮次标识：…」行；③变量更新规则该字段改用确切值 + 说明句改「逐字复制上方「本轮轮次标识」，禁止自造、改写或沿用旧轮次」——与其余字段同源。内核白名单与契约路径不变，旧轮次值不受影响。测试 +1（确定性单测）+ 契约断言；顺带修复 tests/canon-orphan-reconcile.test.ts 的 `CanonFact` 类型 import 遗漏（9/4 遗留：node --test 不查类型）。全量 537/537、typecheck 与生产构建通过；internal.83 已归档（83-v1），internal.84 新包 1,030,585 字节。**真机已验证（驾驶员，2026-09-17）**：进入第三个墟境后 MVU `墟境轮次` = `Ruin-node-3-e1034379`——与契约「本轮轮次标识」逐字一致、格式统一（`Ruin-<节点>-<轮次码>`），不再出现模型自造句；蝴蝶 runId 将随该轮遣返沿用同一值。
- **internal.85（蝴蝶内容趣味性契约收口，2026-09-17，阿瞳）**：蓝图 §7 七条逐项核对——**①示踪样文、②写作手法级要求、③短字段具体化、⑥尺度自适应篇幅、⑦角色使用边界** 已在 rules/15 §十一/§十三 与 `prompts/butterfly.ts` `<BUTTERFLY_HISTORICAL_EVOLUTION_STYLE>` 落地（§7.1 诊断基于 8/30 旧文本，已过时）；本次补齐两处缺口：**④文风对齐**（rules §十三 增"与伊雍正史叙述腔调一致：客观、克制、有史料感；不条目式罗列、不抒情玄虚"）、**⑤关键词质量**（rules §十四 新增"关键词质量"段：必须是能区分本条目的专名；禁泛词与抽象名词；同义别名可并列；只用于搜索的词不得加入——§6.5.5 提示词侧；脚本侧泛词表+特异性评分属 §6 注入通道，未做）；另补 rules §十 现世落点具体化句。新增 `tests/butterfly-rules-contract.test.ts`（2 用例）锁定 rules/15 与 prompts 的趣味性要素防漂移（rules 经 `?raw` 嵌入 dist，改文本必须重打包）。全量 539/539（+2）、typecheck 与生产构建通过；internal.84 已归档（84-v1），internal.85 新包 1,031,668 字节已反向验证。**真机待办：跑一轮蝴蝶结算，观察历史演变文风（正史腔调/每段具体动作/一次翻转代价）与关键词是否纯专名（无泛词）。**
- **internal.86（蓝图 §6 步 A：蝴蝶记忆注入通道，2026-09-17，阿瞳）**：把「当前分支仍有效的改写历史」从**只在生成任务内可见**（`<CANON_CURRENT_VIEW>`）扩为**普通正文可见的独立注入通道**。新增 `src/runtime/canonMemoryChannel.ts`：①有效性判定与 P2-B 评估同源（记录级 + delta 级确定性子集，不依赖检索 Bundle）；②分层注入——常驻（当前有效序列最近 1~2 条）+ 触发式（更早仍有效者按关键词匹配），总预算 2400 字、单条摘要 320 字；③关键词——硬词（有效 operation/cascadeScope 专名，命中 ≥1 即触发）+ 软词（模型 `historicalKeywords`，≥2 或 1 稀有词才触发），泛词停用表 `CANON_MEMORY_STOPWORDS`（§6.5.5 脚本侧兜底随本通道交付）；④ST `setExtensionPrompt`（key `eyon_canon_memory`、in_chat、depth 0、system），块体 `<CANON_MEMORY branch revision>`，含「正文自然体现/禁复述标签/禁恢复 inactive 旧史」框定；⑤刷新时机——生成前（`generationAfterCommands`）/ 切聊天 / AI 楼渲染后（结算即入通道）/ 删楼 / 手动重算，dispose 清空；匹配源=最近 8 楼可见正文 + 玩家当前输入，读取失败降级为空匹配不阻断生成。工作台「数据管理 → 蝴蝶记忆注入」诊断面板（`inspectCanonMemory`/`refreshCanonMemory` + reason `canon-memory-refreshed`）：状态徽章（注入中 N 条 / 未注入）、revision+触发时机+时间戳、计数（总/常驻/触发/未命中/被过滤）、失败行、注入全文折叠、逐条判定（硬/软关键词、命中词、入选原因）、重新计算 / 导出诊断 JSON。测试 +7（`tests/canon-memory.test.ts`：有效性判定、硬词触发、软词阈值、稀有度、失效隔离、预算截断、空串清除）。全量 546/546、typecheck 与生产构建通过；internal.85 已归档（85-v1，原 SHA-256 `A559AB26…`），internal.86 新包 1,043,351 字节、SHA-256 `C38CAC1FA361B81ED34B63319629FA8A0E2AB57AFD3CEC6069B83F0802780EEC`，12 项 marker 反向验证全 HIT。**真机待办：①普通正文自然体现改写后历史；②无关话题零注入（面板显示「未注入」且正文无 `<CANON_MEMORY>` 痕迹）；③D2 使 D1 失效后 D1 不再触发、回滚 D2 后自动恢复；④删楼回退后注入同步收缩。** 步 B（世界书镜像退役）与 §6.5 传记 digest 双源未做。
  **真机首份证据（2026-09-17，驾驶员导出 `eyon-canon-memory-r12-20260917.json`）**：通道跑通——`trigger=manual`、`injectedText` 855 字符（预算 2400 内）、常驻层正确选中 R12（`resident:recent-effective`）、digest 393 字含「现世落点 + 可核查证物」；`runId=Ruin-node-3-e1034379` 与 internal.84 真机验证的墟境轮次同一值（蝴蝶账本与墟境轮次同源）；模型关键词 7 个全为专名、零泛词（internal.85 的 rules §十四 提示词侧真机生效）。同时暴露两项待改偏差（硬词池长串、模型关键词并入硬词池）与一项设计边界（删档 ≠ 回滚，仍 active 的干涉无简报）——见 §3 G-09/G-10。**口径修正**：因 `RESIDENT_LIMIT=2`，最近 1~2 条恒为常驻注入，故"零注入"应理解为**旧档案不因无关话题被拉入**（面板「未注入」只在无任何有效档案时出现），而非整块不注入。
  **真机第二·三楼观察（2026-09-17）**：后续两楼把 R12 的改写历史当**既定事实**继续外扩（造出"麦穗盲目者／粮秤行善会／磨坊暗龛／盐水麻绳私刑"等新细节），并命中注入独有词「兄弟会」「铁律」——**信号正面但无法归因**：镜像世界书仍在同步注入同一份完整档案（同样含"秘密兄弟会"），且这两个词已被写进正文、永久留在上下文，作废为判据。**归因实验（待驾驶员执行）**：临时取消挂载 `伊雍-蝴蝶效应锚定-<chatId>`（不删书）后，改考**因果**而非词——问"当年那场神罚最早是怎么起来的"；注入块的起源是"**玩家的厉喝**被醉酒巡夜管事误认为金谷圣灵当场显圣、两个雇工是后果"，而可见正文讲的是"两个雇工私通被撞见→庄园主宣称神罚"（起源不同）；答出前者即证明通道生效。并行路径：酒馆提示词分解里核对取消挂载后 `<CANON_MEMORY>` 是否仍在请求中（直接证据）。
  **归因修正（2026-09-17，驾驶员补充关键条件）**：该楼实际是在**镜像世界书已取消挂载**的窗口内生出的 ⇒ ST 的世界书注入路径关闭；普通聊天没有其它 canon 注入通道（`<CANON_CURRENT_VIEW>`／`<INTERVENTION_ACTIONS_READ_ONLY>` 只进四个任务，`getButterflySources()` 只供四个任务检索）⇒ 唯一来源是 `<CANON_MEMORY>`；而该楼命中的注入独有词「兄弟会」「铁律」在遣返楼正文、前两楼正文与面板保留行中均不存在（已逐词 diff）。**故 §6 步 A 第 1 问「正文自然体现改写后历史」归因成立、判 PASS**（待两项确认：该窗口内未再点遣返致 `ensureReady()` 自动挂回镜像；面板「现世落点／可感知证据／墟境行动记录」三行不含该两词）。该结果同时构成 **§6 步 B 的准入证据之一**——正文可见性可不依赖镜像；但步 B 仍需 Q3/Q4（删楼回退后注入收缩、档案失效隔离）与镜像退役后的回归复验。**同时注意判据消耗**：「兄弟会」「铁律」已被写进正文、永久留在上下文，后续验证须改用其余注入独有词（厉喝／神圣化／惊动神明／行业契约／装饰艺术／奸淫者／严苛的道德准则）或改考因果（注入块的起源是"玩家的厉喝被误认为圣灵显圣"，可见正文讲的是"两个雇工私通被撞见"）。
  **真机复验结果（2026-09-17，三项 PASS）**：①**正文自然体现** —— 上述镜像未挂载窗口内的归因成立；②**档案失效隔离** —— `eyon-canon-memory-r0-20260917.json`：删楼回退后 head 12→0、记录 `status:filtered`、`injectedText` 为空、`counts.filtered=1`；③**删楼回退同步收缩** —— 同份导出即证（注入块整块消失、常驻/触发归零），且面板数据源就是该快照。另有"旧史不越界"（需 ≥3 条有效档案同时存在才能观察"未命中"档）记为**当前不可测边界**，与 P2-B/PC-03 同款处理。**结论：建议判 internal.86 = ACCEPTED（当前可测试边界），待驾驶员确认。** 复验同时产出待修项 G-10（关键词口径三处）与 **G-12（F-03 清扫路径不标记蝴蝶记录 `canonStatus`，使 v21"reverted 重新生成"闸在清扫路径下失效）**。
- **internal.87（修复包：G-10 关键词口径 / G-11 注入框定 / G-12 记录状态对账，2026-09-17，阿瞳）**：真机复验暴露的三处缺口一次修完。**①G-10① 硬词池只留专名形态**：`causalStages[].carrier` 描述句（"第三麦庄巡夜管事及其口述报告"）与整条地点链（"奥古斯提姆帝国-东部金谷城外郊-第三麦庄草料库"）不再入池；地点按层级拆分，拆分实现下沉 `src/core/placeFragments.ts`（与 ruin 疆域引用同源）；新增专名判定（标点／连接结构／长度 >12 剔除，取舍：含"与/和/及"的合法专名一并放弃，宁漏勿错）。**②G-10② 模型 `historicalKeywords` 退回软词池**（不再并入硬词池），恢复 §6.5.1 分层——模型关键词不再"命中即触发"。**③G-10③ 提示词侧** rules/15 §十四 新增"必须写成本文里会真实出现的字面写法"与"禁止描述句与短语堆叠"（脚本侧别名与形态扩展仍属 §6.5.3 未做）。**④G-11 注入框定句加强**：新增"人物关系、事件结局与专名以本简报为准，不得改写其因果"＋"这只是背景设定，不是本回合的行动指令"（病历：简报经正文转述漂移，"私通"→"私奔"、"嵌顿无法分开"→"当场嵌死"）。**⑤G-12 新增 `src/runtime/canonRecordStatus.ts`**：按当前分支状态对账每条蝴蝶记录的 `canonStatus`（幂等、自愈、可附带回滚回执留痕），接入 `messageDeleted` 与 F-03 孤儿清扫两个入口——病历（`eyon-canon-memory-r0-20260917.json`）里删楼回退后 `reasons` 是 `delta-status:reverted` 而非 `record-canon-status:reverted`，证明记录字段未被标记，使 **v21"reverted→重新生成"闸误判为未回滚而复用旧文本**。测试：`canon-memory` +2（专名形态／软硬分层）、新增 `canon-record-status` 4 项、`butterfly-rules-contract` +3 断言。**全量 552/552（+6）**、typecheck 与生产构建通过；internal.86 已归档（86-v1，原 SHA-256 `C38CAC1F…`），internal.87 新包 **1,044,887 bytes**、SHA-256 `6BA9A8DBA8C49844C96D5474E2CAF6CEF5BFBA523D77D0613948E2792D10404E`，marker 反向验证 HIT。**真机待办：①跑一轮新遣返核对关键词是否纯专名且为字面形态；②删楼后重roll 预期重新生成（控制台出现"伊雍正在校订历史余波"）而非复用旧文本；③无关话题下旧档案仍应显示"未命中"。**
- **internal.88（蓝图 §6 步 B：世界书镜像退役，2026-09-17，阿瞳）**：镜像链路整体退场。**①检索源改由本地记录供给**：新增 `src/runtime/butterflySources.ts`——`loadCurrentButterflySources` 取本地 `ButterflyRecord`（`committed` 且有 `deltaRef`），并**先经 `resolveCanon(branch, headRevision, scope)` 投影**为当前有效片段（§6.2 禁止把记录原稿当候选池）；作用域用"本聊天全部分支 delta 的 `cascadeScope` 并集"构造（每个 delta 用自己的实体/地点/名称自证在界内，只让版本与依赖决定去留），时间闸留空交任务侧检索。**顺带修掉旧行为**：镜像时代以"条目启用"当有效性，已回滚档案照样进候选池。**②删除镜像写入与可见性切换**：`ArchiveAdapter` 从 `mirrorButterflyRecord`/`activateNamespace` 缩为 `retireLegacyMirrors`；`ButterflyWorkflow` 去掉 archive 依赖、不再写 `worldbookName/worldbookUid`、删除 `archiveTitle` 与 `butterflyArchiveKeywords`；`TavernButterflyArchiveAdapter` → `TavernButterflyMirrorRetirement`（只做存量清理：摘掉 `伊雍-蝴蝶效应锚定-*` 的全局绑定 + 删除这些书里 `extra.source=eyon_butterfly_anchor` 的条目，**不删除世界书文件本身**）；`ButterflyController.activateCurrentNamespace` 与 entry 的聊天切换重挂一并删除。**③工作台**「数据管理 → 世界书注入镜像」改为"已退役"说明 + 「清理镜像」按钮（confirm 明示不删世界书文件、不动本地档案与 Canon），facade 新增 `retireButterflyMirrors()`。**④残留防护**：检索语料仍把 `eyon_butterfly_anchor` 条目判 `routed-generated` 排除（清理前也不会回流）。测试：新增 `tests/butterfly-sources.test.ts`（3 项）、host.test 镜像删除用例改为退役清理用例（断言不碰用户世界书）、butterfly.test 4 处移除 archive 依赖。**全量 555/555（51 文件）**、typecheck 与生产构建通过；internal.87 已归档（87-v1），internal.88 新包 **1,043,288 bytes**、SHA-256 `EB44EEE99D56C39B30C94AB4818CC0CB8634FD62B504B6BAC2CE88EF838A2E46`，11 项 marker 反向验证 HIT，`mirrorButterflyRecord` 在包内已消失。**真机待办：①点「清理镜像」确认旧锚定书摘除绑定且条目清空；②跑一次蝴蝶遣返 + 一次传记或墟境生成，确认四模块检索仍有蝴蝶史料、时间线档案与注入面板正常；③确认不再自动挂载新锚定世界书。** 复验清单：`docs/internal87-88真机复验清单-交接文档-20260917.md`。
  **internal.88 v2（镜像写入面彻底拆除，2026-09-17）**：反查发现 `globalBindings.ts` 的 `createWorldbook`／`createWorldbookEntries`／`updateWorldbookWith` 走 `requireFunction`——**宿主不提供即抛错、整脚本加载失败**，而它们在镜像退役后已无任何调用方；本次一并移除（连同 `TavernDataBindings` 声明），脚本不再要求宿主提供世界书写接口，只保留清理与语料排除所需的世界书读取/绑定接口。**包内反查（v2）**：`createWorldbookEntries`／`updateWorldbookWith`／`createWorldbook`／`mirrorButterflyRecord`／`archiveWorldbookName`／`boundWorldbookNames`／`butterflyArchiveKeywords`／`defaultArchiveStrategy` 全部 GONE；`eyon_butterfly_anchor` 仅剩语料排除与清理谓词两处、`伊雍-蝴蝶效应锚定-` 仅作清理前缀识别、`worldbookName/worldbookUid` 仅为旧记录读取兼容。全量 555/555、typecheck 与构建通过；v1 已归档（`88-v1`，原 SHA-256 `EB44EEE9…`），v2 包 **1,042,976 bytes**、SHA-256 `3B18139ECEDE0FCA4EA8A4A98E6ADF1399614477EDE095F4466D476BB696CE6F`。
  **internal.88 v3（边界验证 + 复验诊断行，2026-09-17）**：①确认"全部回退、head=0"（驾驶员当前聊天状态）下检索源投影返回空**且不抛错**（`applyRollback` 把 head 重算为最大 active revision，无 active 则 0，故 `resolveCanon(branch,0,scope)` 合法；否则四模块检索会因异常整段降级为空源），并锁定 `partially-active` 不进候选（唯一当前视图只应用 active+verified）——测试 +1；②新增诊断行 `butterfly sources: records=N committed=M effective=K revision=R`，供真机复验第 6 项一眼判定"蝴蝶史料供料是否成立"；无候选时连分支都不读。全量 **556/556**；v2 已归档（`88-v2`，原 SHA-256 `3B18139E…`），**v3 为当前包：1,043,124 bytes、SHA-256 `2ED7B1EBFFB58F18B8BA2D1B4DCC4AB875F5576D2E3F98B1D8B7E317C534402C`**。
  **internal.87/88 交付前自验补充（2026-09-17，仅测试与文档，包未变）**：①**G-12 覆盖审计**——全仓 `rollbackByMessageId` 调用点共三处：`canonOrphanReconcile`（X/Y 入口，已接对账）、`entry.onMessageDeleted`（已接对账）、`butterfly.settle` 的 needsRebind 路径（回滚后立即重置并重提交记录 Canon 字段，状态自然收敛）⇒ **无漏同步入口**；facade/UI 未暴露任何回滚入口。②**G-12 端到端测试**（`tests/butterfly.test.ts`）：完整走"正常结算 → 清扫回滚（复现漏洞现场：记录仍 `active`）→ 对账标记 `reverted` → `prepare()` 必须重新请求模型"，把 v21 闸的输入与放行一次钉死。③复验清单第 2 项加入**指纹判据**：删楼后导出 JSON 中该条 `reasons` 应为 `record-canon-status:reverted`（旧病历是 `delta-status:reverted`）。全量 **557/557**。
  **降级路径补测（2026-09-17，仅测试与文档，包未变）**：`retireLegacyMirrors` 的两个宿主相关分支补了测试——①宿主无 `deleteWorldbookEntries`（旧版酒馆助手）时**仍摘全局绑定**、如实报 `removedEntries=0` 且不抛错；②宿主无 `rebindGlobalWorldbooks` 时**条目删除照做**、不抛错；③**单本删除失败不阻断其余**（按本记 `mirror cleanup failed`、条数如实统计、绑定结果不受影响）。复验清单第 5 项据此拆成**必过项**（摘绑定 + 日志行）与**尽力而为项**（条目清空，取决于宿主能力，`removedEntries=0` 不算 FAIL）。全量 **559/559**。
- **软硬边界契约已固化**（Codex 六条反思 → docs/01 第 15 节项目红线）：责任分配（检索供料/模型理解/校验器只拦明确矛盾）、硬锁清单五类、禁止回潮清单、理解层合同警惕（taskInterpretation 不许膨胀成新语义编译层）、验收视角（「格式正确但历史变笨」为最高优先级故障信号）。
- **P1 连续状态附录已冻结（文档限定，未实施）**：主蓝图 6.6 将“发生事实、持续状态、状态转移”分层；结构只持有 branch/revision/entityId、作用域、来源、区间与依赖，玩家原句完整交给模型理解。玩家明确要求越狱、获释、复职、治愈、迁徙等变化时，应作为建立在当前 Canon 上的候选转移；除非明确 retcon 并形成 verified delta，不得无声抹除监禁、流放、任职、伤病等前史。CS-01—CS-07 留给 P2/P3 接续验收，不扩张 P1-1 为模型协调器。
- **internal.77 运行时短验收（2026-08-28）**：真实酒馆中 loader/runtime/instance 同为 `0.10.0-internal.77`；iframe/overlay/launcher/workbench 各一实例；工作台显示运行正常、当前聊天资料已同步，读取 573 条世界书；`inspectCurrentCanon`、`listPromptDiagnostics`、`listRetrievalShadowObservations`、`getRuinRuntimeSnapshot` 均存在；控制台无 warn/error。本轮未触发生成，因此这是 P0 运行时装载与只读诊断短验收，不是 accepted release。
- 当前 internal.75 检查点包：929,895 bytes，SHA-256 `3d631df3f01abf5bc00643f8f081f5469d1cc6b22cd1f8436d04a2891dabef63`；已归档。internal.76 新包 923,704 bytes 已生成并反向校验。
- 上述证据不是 P0-A/P0-B、Qualified Evidence 或新墟境链路的真实酒馆驾驶员接受。

## 3. 当前已知缺口

### G-08 · 传记记忆注入（并入蝴蝶 §6 通道，双源）— P1/P2 待办，**步 A（蝴蝶源）已实施**

> **2026-09-27 internal.118 更新**：源 B 已按 [`docs/G-08普通正文传记冲突感知合同.md`](docs/G-08普通正文传记冲突感知合同.md) 实施。相关 P4-C 关系至多成簇投递一组，Canon 源 A 永远优先，人物只在自身认知范围内产生疑惑；解释与反应方式不设固定类型。自动化完成、真实酒馆待验，不计入 P4 完成分母。

> **2026-09-17 更新（internal.86）**：§6 通道**步 A（源 A 蝴蝶）已实施**——`src/runtime/canonMemoryChannel.ts` 落地常驻/触发分层注入、硬软关键词打分、泛词兜底、失效隔离、生成前刷新与空串清除，工作台新增「数据管理 → 蝴蝶记忆注入」诊断面板。**源 B（传记 digest）仍未做**，排期在步 A 真机通过之后（同一通道，仅加第二数据源）。

- 愿景（驾驶员 2026-08-30）：让**传记**像蝴蝶日志一样被普通正文召回——几十楼后本角色出场时自然携带传记经历（时间线/物件/寻亲目标）；蓝图 `人物在场引擎与墟境缺席叙事蓝图.md` §6 新增「6.5 双源扩展」计划批注；
- 通道规则全部复用蝴蝶 §6（常驻最近 1~2 项有效内容、更早按关键词触发、失效/被覆盖隔离、正文生成前刷新、注入空串清除）；仅新增源 B：传记 digest（本角色最近一篇 digest v2.1 ≈600 字常驻，更早按关键词触发，新版本覆盖时旧 digest 隔离）；
- 排期：P1-1 三条真机验收（RC-02/06/07）通过之后；不阻塞 P1-1。
- **当前可验证边界（2026-09-27）**：蝴蝶源 A 已由 internal.86 落地，传记源 B 已由 internal.118 接入同一普通正文生命周期；P2-A 仍只负责既有 action/delta/operation 绑定与只读诊断，G-08 不会把普通正文猜测写回 Canon。

### G-07 · 传记 passage.sourceRefs 迁移 S 句柄 — **IMPLEMENTED / AUTOMATED / DRIVER-PENDING**

- 当前源码审计确认规划与单块/批量扩写提示只允许复制 `TASK_CITATION_CONTRACT_V2.allowedSourceRefs` 中的 S 句柄；Active Evidence 与二次补充来源使用同一任务注册表，模型边界会把 passage、snapshot、source 与 fact 内部主键屏蔽为 P/F/E/S；
- 规划与正文返回先通过 `TaskCitationRegistry` 把 S 句柄解析回内部 sourceId，再用 `knownSources` 校验；旧存档和旧模型遗留的内部引用只在脚本兼容边界读取，不再作为新提示契约；
- schema repair 与普通 repair 都明确要求 S 句柄；legacy `worldbook:书名:数字` 错误文本继续由 `sanitizeRepairErrorText` 消毒，避免把内部长 ID 回显给模型形成自激循环；
- 2026-09-27 聚焦回归 `citations + biography passage/plan/workflow` 共 95/95 通过；旧账本中“仍是 legacy、待迁移”的描述已被本节取代；
- 仍缺一条专项真实宿主证据：新生成一篇实际引用世界书的传记，再生成相关墟境，确认无 `Passage unknown source reference`、无内部 `worldbook:…:数字` 回显且下游正常召回。完成前不标记 `DRIVER ACCEPTED`。

### G-01A · 可逆状态被误判为绝对缺席 — **internal.120 已收口 / 待真机复验**

internal.119 已将墟境提示合同校正为：

- 未出生、已故：硬时间门；
- 失踪、失能、囚禁、放逐、异界、除名：受限在场，validator 不作绝对退场硬拦。

实现只修改提示合同与回归夹具：未出生/已故继续由既有 validator 硬拦；可逆或受限状态由模型结合当前有效 Canon 与自然语言证据表现其具体限制。玩家明确提出越狱、获释、回归、复职、治愈、迁徙等变化时，可作为任务候选中的局部转移，但不得抹去前史，候选本身不自动成为 Canon。未新增状态枚举、关键词编译器、存储、模型调用或 validator 硬门。

internal.120 根据真实“玲山出生前墟境”失败完成优先级收口：检索层仍可因玩家点名把玲山列为 required，但候选时段已由人物时间轴坐实在其出生前/死亡后时，硬缺席只在本轮墟境覆盖 required 出场要求。脚本会从 sharedCast、候选 cast 与节点参与者统一剔除该人物，并在 CastManifest 校验时豁免本轮到场；人物身份、世界书与 Canon 不变。正常年代的 required 仍须在场；没有 required 冲突时，模型擅自让未出生/已故人物出场仍会触发 `CHARACTER_ABSENT_WINDOW`。自动化已补真实 CastManifest 冲突夹具，真机待用复兴纪元 450 年场景复验。

internal.121 进一步把工作台勾选与实际演员权力拆开：人物/传记选择区保留并改称“重点参考”，只提高召回与提示注意力；勾选姓名及其人物卡内关系不再自动升级 required，也不再由 validator 塞进 sharedCast、candidate.cast 或节点。补充方向明确要求某人亲自行动时仍建立 required；模型若确实让重点参考人物出场，规范身份与人物时间锚仍照常锁定。实际演员表因此只陈列候选内真实参与者，各分支没有共同演员时保持各自演员，不再复制第一支线演员制造假共享。

internal.122 将谱系节点现有的结构化生卒接入与世界书、MVU、Canon 相同的 `personTimeline`：本轮自动召回史料或演员名册中的已知人物无需手选，也会由脚本按墟境跨度计算明确事件年年龄，并要求提纲、扩写中的职位、权限、独立行动与生命阶段相符；特殊种族和既有社会设定优先。局部历史空白仍允许大胆补充家族惯例与持久制度，只限制无依据的无关世界级改写。工作台同时删除重点参考人物与传记标题下的冗长说明，不新增 schema、存储或模型调用。

### G-01B · 连续状态跨时段投影 — 0.14 本地实现 / 真实酒馆待验收

主蓝图 6.6 已把后续边界扩展为通用连续状态：死亡只是一个确定性终止例，监禁、失踪、流放、任职、关系、伤病、迁徙和持有等变化均应以“发生事实 + 状态区间 + 状态转移”解析。结构不替模型拆解玩家句子；模型可以实现玩家明确提出的新变化，但不得无 verified retcon 抹除前史。internal.119 不实现状态区间推导、跨时段查询或 CS-05—CS-07，只修复模型把受限状态误当作人物不存在的问题。

0.14 已增加当前有效 Canon 的区间投影、冻结时间查询和因果回滚；自动化覆盖监禁/越狱/赦免及删除上游的状态重算。旧叙事保留为证据，不强制迁移成结构化状态；CS-01—CS-07 的真实生成表现仍由驾驶员复验，不以提示合同或自动化替代验收。

### G-02 · Qualified Evidence 版本资格是过渡实现

P1 前把未仲裁生成产物标为 `unresolved` 可以防污染；P1 后必须由 CanonResolvedView 唯一决定版本有效性，qualification 只决定叙事用途。

### G-03 · 蝴蝶世界书镜像退役 — **ACCEPTED（internal.90 累计验收）**

internal.88 已删除镜像写入、可见性切换与加载期世界书写接口硬依赖；检索源改由 `runtime/butterflySources.ts` 从本地记录经 `resolveCanon` 投影，`ArchiveAdapter` 只保留存量镜像清理。internal.90 累计真机验收确认：清理后可正常遣返、写入 Canon、生成 `CANON_MEMORY` 并供后续正文使用，且不再自动挂载新锚定世界书。旧机制病历保留在 `docs/交接文档-GPT-internal86-88与6步AB-20260917.md`，不再作为当前操作指引。

### G-12 · F-03 清扫路径不标记蝴蝶记录状态（状态脱节）— internal.86 发现 / **internal.87 已修**

> **修复（internal.87）**：新增 `src/runtime/canonRecordStatus.ts` → 按当前分支状态对账每条记录的 `canonStatus`（幂等自愈，可附带回执留痕），接入 `messageDeleted` 与 F-03 孤儿清扫两入口；`canon-record-status` 4 项测试锁定"清扫路径回滚后记录必须变 `reverted`，v21 闸应放行"。以下为发现时的病历原文。

**真机证据（2026-09-17，`eyon-canon-memory-r0-20260917.json`）**：删楼回退后 head 12→0、记录 `status: filtered`、`injectedText` 为空（回滚与注入收缩均正确），但 `reasons` 是 **`delta-status:reverted`** 而不是 `record-canon-status:reverted` ⇒ 证明**记录的 `canonStatus` 字段没被标记**（仍是旧值 `committed`）。

**根因**：`canonOrphanReconcile.reconcileCanonOrphans()`（F-03 X/Y 入口）只做 `rollbackByMessageId`，**不标记记录**；而 `messageDeleted` 处理器里的标记被 `if (!rollback) return;` 保护——一旦这次回滚不是它执行的（清扫先跑、或删除发生在脚本未加载时由 Y 入口补清），就**整段跳过标记**。

**影响面**：①面板 reason 语义不精确（过滤结果仍正确，因 `assessRecordEffectiveness` 同时检查 delta 状态）；②**功能闸误判**——`workflows/butterfly.ts` L137 `if (existing && existing.canonStatus !== 'reverted') return existing;` 与 `butterflyController.ts` L120 `triggerRecord.canonStatus !== 'reverted'` 是 internal.81 v21「reverted 记录重新生成」的判据；`canonStatus` 停在 `committed` 会让"重新遣返同一楼"**复用旧文本、不重新生成**，即 v21 修复在清扫路径下静默失效（回到"档案永远指向已被回滚的 Canon"死结）。

**修法候选（机制级，待驾驶员批）**：把"标记受影响记录"抽成独立函数并让**两个入口都调用**；标记判据不依赖"本次 receipt"而是**按当前分支状态重算每条记录的 `deltaRef` 状态**（幂等自愈，任何来源的回滚都能跟上）；`messageDeleted` 处理器去掉早退保护。需补测试：清扫路径回滚后记录 `canonStatus` 必须变成 `reverted`，且 `prepare()` 会重新生成而非复用。

### G-04 · 固定词法资格污染局部证据

真实宿主复测曾表明，旧资格链会依赖名称后缀、固定关系/事件正则和 SourceSnapshot 级实体集合，把“同一来源别处出现过某实体”误投射到当前 passage。梵尼亚地理误判只是已观察样本；人物、组织、事件和时代存在同一根因风险。

P0-D 根修已经进入源码：语义编译层已整体撤销（internal.71），检索资格改为纯确定性共证门（internal.72）——固定词法与语义 relevance 只负责候选/阅读建议，不能删除证据；最终强结论必须绑定 passageId/source span 并通过明确时空、版本与 Qualified Evidence 边界。该缺口现在是“自动化已闭合、真实宿主待复测”，不是已被驾驶员接受。

### G-05 · 模型证据引用边界混合内部主键

根因不是某一种 ID 少了兼容，而是模型同时看见多种内部主键并被要求逐字复制。Citation Contract v2 已统一四模块的 P/F/E/S 表、空表语义、跨阶段编号和解析边界；旧 snapshotId/截短 passageId alias 补丁已删除。自动化边界已闭合，剩余工作是真实宿主验证模型是否严格使用实际 allowed 列表，以及墟境丢弃坏句柄后正文是否完整保留。

### G-09 · 档案删除后仍 active 的干涉没有正文简报（删档 ≠ 回滚）— internal.118 已实施 / internal.126 DRIVER ACCEPTED

工作台「时间线 → 删除档案」只删本地 `ButterflyRecord`（**internal.88 起镜像世界书已退役，不再联动**），**正史 revision 不回滚**（按钮确认框已明示"已写入正文和正史的内容不会因此回滚"）；而记忆通道（§6 步 A）的简报文字来自档案 ⇒ 被删档案的干涉若仍 `active`，会继续通过 `<CANON_CURRENT_VIEW>` / 检索影响事实，却不再有可读的改写历史注入正文——正文"事实变了但没有来龙去脉"。

真机样本（2026-09-17，驾驶员）：该聊天 `headRevision=12`，本地档案仅剩 1 条（R12 `Ruin-node-3-e1034379`）；其余 11 条为**驾驶员测试期主动删档**（已排除记录丢失：`清理缓存` 只清未归档待结算快照、不删已归档档案；删楼/回退只把记录标 `reverted/orphaned` 不删记录；唯一删除入口是时间线页删除档案）。

**已冻结处置**：不改删除语义、不回滚 Canon，也不暗藏整份档案。删除时只为仍 active 的干涉写入独立紧凑记忆残片；正文按当前 Canon operation 重新投影“仍有效结果”，回滚/取代后自动收缩。IndexedDB v8 新增独立仓，资料导出与诊断可见计数，时间线不可浏览原档。自动化已覆盖 active 保留与 reverted 退出。2026-09-27 真机导出的删除前状态、删除后记忆与删除返回楼层后的记忆依次确认：active 干涉保留紧凑因果，删除正文回到 R0 后注入为空；G-09 已通过驾驶员验收。

### G-10 · 记忆通道关键词口径两处偏差 — internal.86 发现 / **internal.87 已修**

**① 硬词池混入非专名长串**（真机样本 R12 的 4/12 条）：`causalStages[].carrier` 描述短语 3 条（如"第三麦庄巡夜管事及其口述报告"）+ `locationChain` 整链拼串 1 条（"奥古斯提姆帝国-东部金谷城外郊-第三麦庄草料库"）。这些几乎不可能被正文逐字命中（死词），且违反 §6.5.2"只保留专名形态"。改法：地点链复用既有 `territorialFragments` 拆分、载体长句过滤（或只取其中可归并的专名）。

**② 偏离 §6.5.1**：`extractHardKeywords()` 把模型 `historicalKeywords` 也并入硬词池（真机导出中 `soft ⊂ hard` 可证），使其单条命中即触发（硬词权重 3、≥1 即过），比蓝图"硬词仅从有效 delta 提取、模型关键词只作软词加分（≥2 或 1 个稀有词）"明显激进，存在过度注入风险。

处置：驾驶员决定**先跑完 §6 步 A 真机四问**（当前包正好用于观察是否真出现过度注入），之后一并修复并打包。

**③ 关键词可匹配性缺口（§6.5.3 未做）**：真机正文里的实际字面是"麦堆里的第三只眼"，而模型给的关键词是概括短语"麦堆禁忌"——逐字 `includes` 匹配命中不了；同一批关键词里的"监察者神位""纠缠的惩戒""第三麦庄"则**是**正文会出现的字面形态（后续楼逐字命中）。即模型关键词**混有"摘要"与"字面形态"两类**，rules/15 §十四 只要求"专名"，没要求"必须是正文里会真实出现的字面形态"。修法候选：提示词加"关键词须能逐字出现在正文/史料中"、别名与形态扩展（§6.5.3）、或从 digest/落点字段抽候选词。

### G-11 · 记忆简报经正文转述会漂移（叙事层 vs 事实层分歧）— 观察项（internal.87 已加框定句）

真机病历（2026-09-17，R12 后续楼）：注入块原文写"托马斯与贝瑟那因惊吓而**锁合在一起、无法分离**的肉体……随后被**强行分开并变卖至南方的石矿场**"，后续正文转述成"**私奔**的男女在麦垛里被**当场嵌死**、变卖为奴"——两处都偏（私通→私奔、嵌顿无法分离→嵌死）。

成因：注入块是**叙事简报**（320 字摘要），正文模型按其自身语感复述，多次转述后细节漂移；Canon 事实层不变，于是出现"叙事层与事实层分歧"。风险：漂移版本再被写进新档案/新干涉时，误差累积成二次事实。

处置候选（未定，与 G-10 一并处理）：①注入框定句加强（"人物关系与结局以本简报为准，不得改写"）；②digest 改结构化短句（人物／事件／后果分列）降低转述歧义；③接受叙事弹性，档案保留原稿（现状）。

**判别实验的附带教训（验收方法）**：靠"后续正文是否延续改写历史"**无法**判别注入是否生效——改写内容一旦被正文复述，就永久留在聊天上下文里，成为独立载体。因此：①第一版实验（只删面板 `[历史演变]`/`[历史关键词]` 两行）不充分，因为上一楼已用正文复述过整套细节（"监察者神位""麦堆里的第三只眼""击掌报备""石碑《纠缠的惩戒》"全在）；②可靠判据应改用**只在注入块里出现过的词**（R12 经 diff：`秘密兄弟会`、`神圣化`、`铁律`、`惊动神明`、`行业契约`、`装饰艺术`、`奸淫者`、`严苛的道德准则`；注意 `赤裸者`/`神明锁定` 也在面板「可感知证据」行里，不算独有）。

## 4. 当前验收门

### A · P0-A 人物事实

用长人物条目复测传记和墟境，确认：

- 后部经历、亲属身份、分别事件、现状装备进入模型可见事实；
- plan 与 expansion 使用相同 factIds；
- 不把暧昧关系或推断晋升为 explicit；
- 自动时间范围不把人物放到出生前。

### B · P0-B 持久化回滚

完成一次“进入墟境 → 遣返 → 形成 canonRevision → 删除遣返助手楼”，检查：

- branch/revision/action/delta/receipt 正确落库；
- 删除后 head 回父 revision；
- 旧行动原稿仍可审计；
- 后继效果不会在前提消失后继续 active。

### C · Qualified Evidence 与地理舞台

复测“英雄纪元 / 奥古斯提姆帝国 / 第二次位面入侵时帝国军方英雄群像”，回传：

- `listRetrievalShadowObservations()` 的 qualification details；
- `listPromptDiagnostics()` 字符诊断；
- 全部候选及史稿；
- 外部地点是否只作参照，没有偷换本轮舞台。

### D · 墟境先审后选与进入

确认全部史稿在选择前自动完成、加载圈正常、失败项可重试、切换与进入不请求模型、非 ready 不可进入、进入只建立一轮玩家楼和助手楼。

### E · P0-C 证据解释与部分顺序

用玲山长条目分别复测传记与墟境，确认：

- “离开梵尼亚、抵达帝国、梅薇娜赠书”等事实被完整读到，但资料排列没有被直接当成年代顺序；
- 明确关系和当前“琉璃塔信报社社长/报业从业者”状态成为推理前提；
- 对赠书日期可形成一个合理解释，也允许另一种同样有据的解释；
- 同一“铃羽被选中/梅薇娜赠书”事件不会在多个独立墟境候选中仅换年份重复发生；
- `reported` 的“官方说法”没有被无提示改写成唯一客观真相。

### F · P0-D 确定性主路径 + 共证门（保留的回归清单）

用地点、人物、组织、事件和时代各至少一组异构世界书条目复测，确认：

- 全部开启、非空、未排除来源都出现在 CompactKnowledgeDirectory，但没有整本注入；
- 名称后缀、词表、正则和整来源共现只产生候选，不直接生成 passage 级硬资格；
- 实体绑定、关系、事件簇和时空解释都能回指真实 passage；
- 模型可从分散条目提出多个可成立解释，明确区分 explicit/structural/reported/contested/inferred/unknown；
- 同一冻结证据被传记、谱系、墟境和蝴蝶共享，计划、扩写与 repair 不重新选源；
- 共证门拦截同形泛词污染：补充方向「英雄史诗」不召入装备品质/技能规则条目（单弱词无佐证不开门、括号「(类别/品质)」标注不拆别名）；「史诗品质装备」照常召回装备规则（多弱词互证/字段实体）；「荷马史诗」「翼民」「玲山·哈姆斯沃思」专名照常独证；
- 骰表、基调和文风不打开世界书来源；
- 不启用 embedding 或向量服务仍能通过典型样本；召回遗漏、词法误判和 Canon 冲突能在回执中分开定位。

以上真实酒馆门由用户执行；自动化不能代替驾驶员判断。

## 5. 唯一下一道门

> **2026-09-20 状态更新：P3-A、P3-B、P3-C 真机门均已通过，P3-D 文档收口完成。** P3-C 只在确定性重基线无法机械表达局部新方向时进入，一次请求、至多一次 repair；内部稳定 ID 不交给模型，坏提案逐项丢弃，失败局部 uncertain 且不截断遣返。R5—R7 已在真实酒馆证明确定性零调用、局部新方向单次协调、坏项隔离、direct 根保护、无关事实保留与删楼回滚恢复。专项 6/6、P3/P2/Canon 联合 122/122、全量 597/597、typecheck、三份本地正则契约与生产 build 均通过。详见 `docs/04-P3确定因果冲突与局部重基线蓝图.md`、`docs/P3-B真机验收清单-20260919.md` 与 `docs/P3-C真机验收清单-20260920.md`。

> **2026-09-22 状态更新：P4-0 总合同已经冻结，P4-A internal.98 已实施并等待真机验收。** 详细合同与实施回执见 `docs/05-P4跨产物连续性蓝图.md`。它把生成连续性限定为低权、同分支、同 revision、可撤销的自然语言事件锚；不把模型原创升级成 Canon，不扫描旧正文，不因锚错误阻断生成，并将 P4-A—D 拆成四道独立验收门。

当前下一道门是 **在真实酒馆验收 G-08 相关普通正文能自然感知《暮潮手札》双版本、无关话题零注入；并用新生成传记完成 G-07 的 S 句柄端到端验收**。G-09 已于 internal.126 通过驾驶员验收。P4-C2 已由驾驶员选择在当前结果处收口；P4-A2 的其他连续性场景与时间原点补丁仍须分别验收。

历史 P0-D 已实现范围固定为：

1. CompactKnowledgeDirectory：列出全部开启合格来源及其结构、实体线索、短代表片段和可打开范围；
2. CandidatePassagePool：本地宽召回，固定规则只当提示；
3. 共证门确定性资格（internal.72）：括号别名校验、强词（≥3 字或索引实体）独证、2 字非实体弱词共证（强词/正文佐证或 ≥2 弱词互证）、`title-exact`/`indexed-term`/`matchedEntities` 匹配面统一到查询片段集合；
4. 引用、预算、缓存、硬事实和失败路径的确定性校验；
5. 四模块共用入口；墟境 plan/全部 expansion/repair/retry 持久化复用同一 frozenContext。

TaskCitationRegistry 的四模块迁移已经完成；真实宿主门现在只验证短句柄解析、未知句柄降级和同一冻结证据跨阶段复用，不再新增引用兼容补丁。

P0-D 不包含向量索引、embedding、外部向量库、版本仲裁、产物失效或镜像退役。P1-0 与 P1-1 文档合同保持冻结：权威结构由脚本持有；模型脚手架、自然语言解释和诊断不得自动写入 Canon 或成为正文硬门。internal.78 已完成以下 P1-1 范围：

1. BaseCanon 与有效 delta 生成唯一 CanonResolvedView；
2. 版本化人物 lifespan、关系和事件；
3. 生成 CanonPassageView，事实级遮蔽失效世界书 span；
4. 四模块、人物在场、角色编排、qualification、prompt 和 validator 固定同一 revision；
5. 注入 `<CANON_CURRENT_VIEW>`；
6. 自动化完成“世界书 470 年死亡、干涉改为 458 年、回滚后恢复原值”的确定性夹具；RC-02/RC-06/RC-07 的真实酒馆档案替换、事实遮蔽与分支隔离已由驾驶员验收。

P1-1 的冻结验收矩阵为 RC-01—RC-07：BaseCanon 等价、明确事实覆盖/回滚、非冲突事实共存、局部作用域覆盖、坏 delta 局部跳过、混合 passage 事实级遮蔽、分支隔离与四模块同视图。`resolveCanon` 第一版不得调用模型、网络或修改检索提示词。

P1-1 不包含：产物局部失效、交叉重基线、模型 canon-reconcile、世界书镜像物理删除。这些分别属于 P2、P3 和后续记忆替代门。

## 6. 当前范围锁

- 不恢复 `CharacterFactLedger / TimelineRevisionStore / applyTimelineRevisions`。
- 不使用固定模块权威排序。
- 不为单一人物、地点或纪元增加补丁。
- 不让四模块自行仲裁版本或重新选源。
- 不把来源顺序当时间线，不用脚本替模型冻结无证据的唯一解释。
- 不用地点后缀、人物称谓、固定关系词或整来源共现替代语义理解。
- 不在 P0-D 首版引入向量依赖；也不以“无向量”为由扩大到整本注入或无限补检。
- 不跨过真实酒馆门宣称 P0、Qualified Evidence 或进入链路 accepted。
- 不自动安装、Git、发布、物理删除用户历史产物或修改世界书。

## 7. 文档治理记录

- 第一轮建立四份现行权威文档，将 18 份历史蓝图和交接资料移入 `docs/archive/`。
- 第二轮把旧 BP01—BP05、旧总设计/索引和五份已实施模块任务书移入可恢复隔离备份 `_backup_blueprints_20260823/`；关键设计原稿、迁移交接和风险审计继续留在 `docs/archive/`。
- 本文件只保留当前事实、证据、缺口和下一道门；精简前的完整时间线保存在历史快照中。

## 2026-11-18 事相博物馆施工：第一段（清点与骨架）真实进度

- 已读 `docs/DS-因果炼金与事相博物馆施工手册.md` 全文；核对 `prototype/alchemy-shixiang/index.html` 的 `#hand`、`#forge`、`#museum-tabs`、`[data-exhibit]` 入口；核对 `坩埚美化包.json` 为 14 条日历/手账/开局正则，未导入、未执行；核对 `replaceMessageVariables` 仍为可选宿主能力，未有真实酒馆结算证据。
- 新增 `src/alchemy/shixiangRecipe.ts`：八类形态、七类映射、三档 FP（100/300/900）、层级 1—7、普通档偏移与唯一混入同一张可见分布、形态 80/20、抽取与唯一 `powerGrade` 映射。
- 新增 `tests/shixiang-recipe.test.ts`：8 项测试覆盖 2+2+1+1、全物件、第一/第四/第六/第七层、唯一混表、边界随机数、手牌上下限与中文层级解析。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1421 通过、0 失败（含既有回归）。
- 未完成：八类 dossier schema、§6 生成提示与修复、事相/操作持久化、归一之台投放框、博物馆真实展柜、墟境参考、真实宿主与真实 FP。未运行生产构建、打包、安装、上传或 Git 操作；没有用户验收。
- 下一道门：第二段——八类输出合同、卡作用对应、来源与时地核查、假生成器与模拟支付闭环。

### 2026-11-18 事相施工：第二段（生成合同与离线骨架）

- 新增 `src/alchemy/shixiangModel.ts`：八类 dossier 独立 schema、公共契约、年表 ID/钩子引用/fusion 卡 ID 校验，控制字段 `form/quality/powerGrade/price` 只能由程序提供。
- 新增 `src/alchemy/shixiangPrompts.ts`：§6.2 总提示、§6.3 八段分支、§6.5 修复段、按 form 选择 schema 的 `buildShixiangPrompt`；卡片与世界书摘录分节序列化。
- 新增 `src/alchemy/shixiangSettlement.ts`：先成品后钱包、回执优先、余额不足不动钱、回执不明进入待核验且不自动重扣；内存钱包。
- 新增 `src/alchemy/shixiangRepository.ts`：`shixiang` 与 `shixiang-operation` 两种独立记录，IndexedDB 与内存实现；未接入工作台 API/UI。
- 新增 `tests/shixiang-model.test.ts`：八类 schema、钩子/年表校验、提示拼装、模拟结算四条路径。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1423 通过，仅热检索性能预算抖动失败（既有问题）。
- 未完成：controller/API 编排、真实模型调用与修复轮、归一之台投放框、博物馆展柜与八类阅读页、墟境参考、真实宿主与真实 FP。未构建、未打包、未安装、未上传、未 Git 操作。

### 2026-11-18 事相施工：第二段（服务闭环）

- 新增 `src/alchemy/shixiangService.ts`：报价（真实卡 + 层级 + 余额）、operationId 冻结、同炉读回不重抽、生成、八类 schema 解析、一次 repair、fusion 每卡校验、待结算展品、可选钱包结算与付款后入馆。
- 新增 `tests/shixiang-service.test.ts`：报价拒绝重复/跨聊天卡、生成冻结、付款后读回不重抽重扣、缺卡作用失败不扣费。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1427 通过，仅热检索性能预算抖动失败。
- 未完成：AlchemyWorkbenchApi 接线、真实宿主钱包适配、归一之台投放框、博物馆、墟境参考；未构建/打包/安装/上传/Git。

### 2026-11-18 事相施工：第三段（API 与界面骨架）

- `AlchemyWorkbenchApi` 新增 `quoteShixiang/forgeShixiang/listShixiangExhibits/deleteShixiangExhibit`；`AlchemyController` 用同一生成器与绑定层构造 `ShixiangService`；`entry.ts` 注入 `IndexedDbShixiangRepository`。
- 归一之台新增本炉事相面板：投入档 100/300/900、至少 2 张校验、炼成按钮；生成后提示标题/价格/形态/待结算状态。
- 事相博物馆改为读取真实 `shixiang` 记录，只显示 `paid` 藏品；品质边框按 §8 六档色与唯一试行色。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1427 通过，仅热检索性能预算抖动失败。
- 未完成：报价与概率摘要未常显（仅生成时取报价）；真实钱包适配未接，因此无付款回执的藏品保持待结算、不入馆；八类阅读页/年表/线索、墟境参考未接；未真实宿主验证、未构建/打包/Git。

### 2026-11-18 事相施工：第四段（报价与阅读页）

- 归一之台常显报价：生命层级、价格、余额、前三形态概率，展开后显示八类分布与品质概率；手牌/档位变化重新取报价。
- 博物馆展柜改为真实已付款藏品；点击打开阅读页，包含标题/大类/子类/品质/简介、历史正文、年表、主线索、档案字段、卡片作用与世界设定依据。
- 品质边框沿用 §8 六档色与唯一双线色。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1427 通过，仅热检索性能预算抖动失败。
- 未完成：付款回执/真实钱包仍未接，藏品保持待结算；八类专属构图未分别实现（当前为同一阅读骨架）；墟境参考未接；未真实宿主、截图、构建/打包/Git。

### 2026-11-18 事相施工：第五段（墟境参考存储）

- `src/storage/ruinReferences.ts` 新增独立 `RuinShixiangReference` 与 `readShixiang/writeShixiang`；人物、传记、事相三组选择分开存储，任一写入保留其余两组；旧记录缺字段读空。
- 去重键为 `exhibitId:nodeId`，缺失节点不写入；内存与 IndexedDB 实现同合同。
- `tests/shixiang-reference.test.ts`：2 项通过，验证互不清除与去重。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1429 通过，仅热检索性能预算抖动失败。
- 未完成：博物馆「作为墟境参考」按钮、入口串行、生成时读取参考摘要、`RuinGenerationInput` 冻结字段与提示注入均未接；真实宿主未验证。

### 2026-11-18 事相施工：第六段（博物馆到墟境参考）

- `AlchemyWorkbenchApi` 新增 `listShixiangReferences/selectShixiangReference/removeShixiangReference`；控制器校验藏品必须已付款入馆，按 `exhibitId + 钩子节点` 生成参考，写入既有 `ruinReferences` 记录并保留人物/传记字段。
- 博物馆阅读页新增「作为墟境参考／移出墟境参考」；选择状态读取真实存储，不发送生成、不扣 FP。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1429 通过，仅热检索性能预算抖动失败。
- 未完成：墟境生成请求尚未读取该参考，`RuinGenerationInput`、冻结快照、检索与提示注入均未接；墟境参考区 UI 未显示事相行；无真实宿主证据。

### 2026-11-18 事相施工：第七段（参考进入生成输入）

- `RuinGenerationInputSchema` 新增可选 `selectedShixiang`（最多 3 条）；入口 `generateRuin` 从 `ruinReferences.readShixiang` 读取并由 `generateFromPanel` 一并冻结。
- `buildRuinTaskSpine` 增加 `selectedShixiang` 的标题/大类/子类/节点/纪元/地点/钩子；规划与展开共用同一输入。
- 博物馆阅读页新增参考选择/移出，状态写真实 `ruinReferences`。
- 修正 `ruin-panel-access` 测试桩，补参考仓库与命名空间；全量回归恢复。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1430 通过、0 失败。
- 未完成：墟境参考区 UI 未列事相行；参考摘要尚未单独成段注入提示；真实宿主、真实钱包、八类专属版式、截图与验收未做。

### 2026-11-18 事相施工：第八段（参考提示独立成段与收口）

- `src/prompts/ruin.ts` 新增 `<SELECTED_SHIXIANG_REFERENCE>`：只在玩家已选且发起本次墟境生成时出现，明确参考不是世界书事实、不是已发生剧情，冲突时说明并收窄，不自动给予藏品/属性/收益/契约。
- 该段接入 planning 与 expansion 两个提示，`selectedShixiang` 同时保留在 task spine。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1429 通过、1 失败（既有热检索性能预算抖动，非本次改动）。
- 仍未完成：墟境参考区未列事相行；真实钱包/付款回执未接，藏品只待结算；八类专属版式未分别实现；真实酒馆、真实模型、真实 FP、截图、验收未做；未构建/打包/安装/上传/Git。

### 2026-11-18 事相施工：第九段（墟境参考区 UI）

- `facade/workbenchClient/entry` 新增 `listRuinShixiangReferences/removeRuinShixiangReference`；删除沿用既有参考串行边界，通知炼金与墟境视图。
- 墟境编辑器新增「重点参考事相（可选）」token 行：显示藏品名、钩子 title、可移除；旧客户端缺少新方法时按空列表兼容，不打断旧参考刷新。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1429 通过，仅既有热检索性能预算抖动失败。
- 未完成：真实钱包/付款回执、八类专属阅读版式、真实宿主/模型/FP/截图/验收；未构建/打包/安装/上传/Git。

### 2026-11-18 事相施工：第十段（八类档案阅读结构）

- 阅读页新增按 `form` 分支的档案结构：人物身份/片刻/关系/能力/装备/行踪；物品形制/用途/效果/版本/流通；民俗做法/参与者/时机/变体；仪式目的/器具/消耗/有序步骤/失败；信仰信条/实践/分派/争议；俗语原句/含义/对象/语气/用法；生物辨认/栖息/行为/种群/危险；地点地理/进入/区段/政体/残存区。
- 八类使用不同 CSS 网格：人物/信仰/生物/地点双列，物品/仪式/俗语单列，窄屏单列；俗语原句独立大字。
- 年表、钩子、来由与世界设定依据仍统一保留。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1429 通过，仅热检索性能预算抖动失败。
- 未完成：真实钱包/回执、真实宿主/模型/FP、截图与验收；未构建/打包/Git。

### 2026-11-18 事相施工：第十一段（真实钱包能力门）

- 新增 `src/alchemy/shixiangWalletBoundary.ts`：检查指定楼层变量写/读与回执、互斥能力；当前结论为**不可用**，原因是缺少可验证回执与跨窗口互斥，正式装配不注入钱包，藏品保持待结算。
- `UnavailableShixiangWallet` 拒绝真实读写并给出具体原因；`SimulatedShixiangWallet` 只用于隔离测试，重复 debit 返回同一回执。
- `tests/shixiang-wallet-boundary.test.ts`：2 项通过，覆盖能力门与模拟幂等。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1431 通过，仅热检索性能预算抖动失败。
- 未完成：真实宿主回执/回滚/分支/并发验证；未经隔离验收不启用真实 FP；未构建/打包/Git。

### 2026-11-18 事相施工：第十二段（参考链验证）

- 入口测试补断言：`generateRuin` 确实把 `ruinReferences.readShixiang` 的结果放进 `generateFromPanel` 输入，非空引用不会在入口被丢掉。
- 新增提示测试：`<SELECTED_SHIXIANG_REFERENCE>` 在规划与扩写各出现一次，含标题、钩子与“不得自动给予藏品”边界；无选择时该段不出现。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1432 通过，仅热检索性能预算抖动失败。
- 未完成：真实宿主/钱包/回执/截图/用户验收；未构建/打包/Git。

### 2026-11-18 事相施工：第十三段（藏品删除与参考清理）

- `deleteShixiangExhibit` 在删除已入馆藏品后，同步移除 `ruinReferences` 中同一藏品的墟境参考，避免留下失效选择。
- 博物馆阅读页新增「删除藏品」，确认后调用删除 API，并刷新展柜与参考状态。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1432 通过，仅热检索性能预算抖动失败。
- 未完成：真实宿主/钱包/回执/截图/验收；未构建/打包/Git。

### 2026-11-18 事相施工：第十四段（同炉重试与失效参考）

- 归一之台把手牌/档位绑定到稳定 `operationId`：同炉失败重试沿用已冻结抽取，付款成功后才换下一炉；手牌或档位变化才重置。
- 本炉面板显示待结算件；没有真实钱包时不伪装入馆。
- `listShixiangReferences` 校验藏品仍为 paid 且节点存在，失效参考自动清理后再返回。
- 新增测试：同 operationId 首次失败、第二次成功时 draw 完全一致，不重抽。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1433 通过，仅热检索性能预算抖动失败。
- 未完成：真实宿主/钱包/回执/截图/验收；未构建/打包/Git。

### 2026-11-18 事相施工：第十五段（fusion 缺失走一次修复）

- 生成结果校验改为“解析 + 每卡 fusion”同一轮；缺卡作用不再直接失败，而是进入一次受限 repair，仍缺才失败且不扣费。
- 测试从“缺卡直接失败”更新为“一次 repair 修好后正常付款”，并在无钱包路径保持待结算。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1433 通过，仅热检索性能预算抖动失败。
- 未完成：真实宿主/钱包/回执/截图/验收；未构建/打包/Git。

### 2026-11-18 事相施工：第十六段（博物馆八类筛选）

- 事相博物馆新增“全部 + 八类”筛选，保留真实 `paid` 藏品计数；筛选只改变展柜，不删数据、不改参考、不触发模型。
- 切换筛选时关闭当前阅读页，避免旧详情与新列表错位；空分类显示明确空态。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1434 通过、0 失败（本次热检索性能测试未抖动）。
- 未完成：真实宿主/钱包/回执/截图/验收；未构建/打包/Git。

### 2026-11-18 事相施工：第十七段（本地收口审计）

- 全量回归：`pnpm typecheck` 通过；`pnpm test` **1434 通过、0 失败**。
- 本地交付模块：`shixiangRecipe/Model/Prompts/Settlement/Repository/Service/WalletBoundary` 与 5 个专项测试文件。
- 本地已验证：三档与唯一混表、八类 schema、每卡 fusion 一次修复、同炉重试不重抽、内存/IndexedDB 参考隔离、参考进入生成输入与提示段、博物馆八类筛选、删除藏品清理参考。
- 明确未验证：真实酒馆事件、真实模型产出质量、真实 FP 扣费/回执/回滚/并发、真实 iframe 响应式与截图、用户审美验收。
- 明确未授权执行：生产构建、打包、安装、上载、Git 操作、真实钱包启用；真实 FP 保持关闭。
- 目标仍 active；不把本地测试写成真机或用户验收。

### 2026-11-18 事相施工：第十八段（上限与参考数量收口）

- 归一之台在 UI 层执行 8 张上限：满 8 张时未投入卡禁用并给出原因，拖入同样拒绝；不再只靠后端报价报错。
- 墟境参考最多 3 条：新增选择超过 3 条时拒绝并提示；读取时对旧数据截到 3 条并写回，避免生成 schema 校验才失败。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1434 通过、0 失败。
- 未完成：真实宿主/钱包/回执/截图/验收；未构建/打包/Git。

### 2026-11-18 事相施工：第十九段（阅读页来由完整化）

- 阅读页来由区补 `uncertainties` 与可选 `extraSections`；补充档案按 `details` 折叠，不占据首屏。
- 阅读外壳继承品质框色（六档 + 唯一双线），与展柜保持一致。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1434 通过、0 失败。
- 未完成：真实宿主/钱包/回执/截图/验收；未构建/打包/Git。

### 2026-11-18 事相施工：第二十段（阅读页键盘与焦点）

- 打开藏品记录开卡按钮，焦点进入阅读页关闭按钮；Escape 与关闭按钮均关闭并回到原触发控件。
- 删除藏品时清空当前阅读与触发引用，不把焦点还给已移除节点。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1434 通过、0 失败。
- 未完成：真实宿主/钱包/回执/截图/验收；未构建/打包/Git。

### 2026-11-18 事相施工：第二十一段（八类提示分支回归）

- 新增测试逐个构造八类 `buildShixiangPrompt`：只出现当前大类分支，其他七类不装配；统一包含 dossier 形状与当前卡。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1434 通过，仅热检索性能预算抖动失败。
- 未完成：真实宿主/钱包/回执/截图/验收；未构建/打包/Git。

### 2026-11-18 事相施工：第二十二段（最终本地审计）

- `pnpm typecheck` 通过。
- `pnpm test`：1434 个功能测试通过；既有“合成规模冷索引/热检索性能预算”测试在本机连续失败（p95 超 100ms），单跑同样失败，不属于本次事相改动路径。
- 事相本地范围（配方/报价、生成合同、存储、服务、投放框、博物馆、八类阅读、墟境参考、上限、删除/失效清理）已完成并记录。
- 未验证：真实酒馆、真实模型、真实 FP/回执/回滚/并发、真实截图与用户验收；未构建/打包/安装/上传/Git。
- 由于既有性能门未过、真实宿主未验，本轮不把目标标为 complete。

### 2026-11-18 事相施工：第二十三段（回归收口）

- 并行全量时既有热检索性能测试会因负载抖动超 100ms；单项重跑通过。
- 为取得稳定证据，使用串行测试：`node --import ./tests/webp-register.mjs --test --test-concurrency=1 tests/*.test.ts`。
- 结果：`tests 1435 / pass 1435 / fail 0`；`pnpm typecheck` 通过。
- 本地目标范围（配方报价、生成合同/服务、独立存储、模拟结算、钱包能力边界、投放框、博物馆八类阅读、墟境参考、上限与失效清理、回归）已完成。
- 仍不宣称：真实酒馆、真实模型、真实 FP/回执/回滚/并发、真实截图与用户验收；未构建/打包/安装/上传/Git。

### 2026-11-18 事相施工：第二十四段（点击分发修复）

- 现象：归一之台低/中/高 FP 按钮点击无反应。
- 原因：`data-forge-price` 未进入根点击分发；同一批漏掉的还有博物馆大类筛选、藏品打开/关闭、参考选择/移除、删除藏品。
- 修复：在根 click 分发中补齐 `forgePrice/museumForm/shixiangOpen/shixiangClose/shixiangReference/shixiangDelete` 六类入口，空值属性用 `hasAttribute`。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1434 通过，仅热检索性能预算抖动失败。
- 未完成：真实宿主/钱包/截图/验收；未构建打包前未宣称修复已实机验证。

### 2026-11-18 事相施工：第二十五段（状态灯与提示类型）

- `forgeShixiang` 改为走 `exclusive('炼成事相')`：开始发 running，成功发 success，失败/异常发 error；悬浮球不再卡在运行态。
- 修复 dossier 形状提示：此前所有字段都写成字符串占位，`effects/steps/versions/habitats` 等数组字段会诱导模型输出错误类型；现按字段输出数组/对象/字符串真实占位。
- 新增测试：物品 effects、仪式 steps、生物 habitats、人物 relationships 的 JSON 形状提示类型正确。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1435 通过，仅热检索性能预算抖动失败。
- 未完成：真实宿主/模型/钱包/截图/验收；未构建后实机验证。

### 2026-11-19 事相施工：第二十六段（取消事相 FP）

- 事相生成改为免费：移除价格档 UI、报价中的价格/余额展示、钱包、待结算、付款回执链路；`shixiangSettlement.ts` 与 `shixiangWalletBoundary.ts` 及其测试已删除。
- 保留形态/品质抽取与八类阅读；品质使用固定 mid 档分布作为免费基线；藏品状态改为 `ready`，博物馆与墟境参考接受 `ready|paid`。
- 归一之台只显示“第 X 层 · 不消耗 FP”、形态/品质概率和“炼成事相（免费）”。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1433 通过、0 失败；已打包。
- 旧事件链/怪物生成源码已核对存在（controller `craft`、event/monster prompts、死 UI `renderCraft/renderArchive`），本轮未删除业务；删除会同时影响旧卷宗入口与大量契约/测试，需单独迁移。未真实宿主/截图/验收。

### 2026-11-19 修复：遣返演员污染与自动纪元地点冲突

- 新增 `narrativeOnly`：构造蝴蝶 `castRequirementQuery` 与检索 actionQuery 前剥离 `<UpdateVariable>`、`<StatusPlaceHolderImpl/>`、`summary/options/appendix/tp`、HTML 注释；新闻/变量更新里的势力名不再进入演员识别。
- 保留“玩家直接点名的组织 required”的既有行为，未全局降级非人物演员；避免破坏组织入戏测试。
- 自动纪元提示新增：地点只作范围参考；地点在该纪元尚未建立时，按人物/事件选纪元，把地点视为前身/所在地区/后来名称，不因此返回 error。
- 新增测试：`narrativeOnly` 清洗变量更新、状态栏、摘要、选项与注释。
- 证据：`pnpm typecheck` 通过；`pnpm test` 1433 通过，仅既有热检索性能预算抖动失败。
- 未完成：自动纪元 `error` 的一次无地点重试尚未实现；真实酒馆未验证；未打包。

### 2026-11-20 事相施工：第二十七段（总体修正 + 人物）

- 博物馆展柜移除 `intro` 长简介；卡片改为「短类别 + 人物 120×120 线描图标 + 名称 + 品质」，长名换行、品质固定底部；其他七类暂用统一工程占位图形。
- 点开展柜不再把详情接在网格下方，改为独立 `sx-reader-screen`：返回展柜、纹章、类别/子类、姓名、品质、身份、主时地、档案/年表切换；Escape、返回和删除均回收焦点。
- 人物档案按 01 文档排：展签、生平主栏；初见、性格与习惯、短资料、关键关系、行踪、能力/物件侧栏；角色资料折叠并以 `textContent` 呈现、可复制；归档依据折叠。
- 人物年表改为「时间｜地点｜变化」三列表格，窄屏转带标签的纵向条目；探索线索与「作为墟境参考」紧随年表。
- 对象字段不再 `JSON.stringify`：效果、版本、仪式步骤等数组对象逐字段显示名称/触发/作用/限制等；人物 profile 逐项显示。
- 人物 schema 新增 `dossier.anchorId`、`disposition`、`profile{species,ageAtAnchor,lifeTier}`；新写入校验 anchorId 必须指向年表、annals 必须有 era/start/place、change≤48、identity≤48、encounter≤90、disposition≤80、intro≤52、history≤420。
- `SHIXIANG_FORM_PROMPTS.人物` 按 01 §6 原文替换；`schemaHint` 增加人物字段与 annals 时地，并附人物专项限额。
- 免费品质表新增 `buildFreeQualityDistribution`：第六层 0.5%、第七层 1% 唯一，不再固定中档导致唯一为零。
- 顺手接了两个既有缺口：`readWorldBrief` 用本轮卡名/作用/标签走现有 `context` 检索；墟境参考补充 `start/change/action`，并进入生成提示与自动纪元输入。
- 世界书来源白名单：从 `readWorldBrief` 的入选史料回执取 sourceId，worldClaims 引用未提供 ID 时拒绝并走一次修复。
- 证据：`pnpm typecheck` 通过；串行全量 1437 通过、0 失败；已重建本地 v0.14.50 包，SHA-256 `86E61E3386CD369888412DD6C969205BA8764E9CF2F70BAAC0DA9E663CDCC848`。
- 未完成：七类专属图标/版式、阅读器内独立字号控件、真实酒馆截图与模型样本验收。

### 2026-11-25 事相施工：第二十八段（人物提示词与世界书上下文重构）

- 上下文降噪与种族恢复（`src/alchemy/context.ts`）：用缩进区块提取 `summarizeRaceContent` 替代死板字段白名单，恢复世界书「翼民/精灵/矮人/兽族/血族」等完整种族设定；`trimPersonRuleContent` 裁掉技能/装备/数值/辅助/品质规则中与人物事相无关的战阵人数、位移格子、召唤物公式、资产面积与生产加减成段落；1–3 层级不再注入《登神长阶》。
- 开放舞台与生活节律（`src/alchemy/context.ts`）：按本炉冻结 `random` 种子与 `selectRelevantContextSources` 关键词扫描，允许在不提及异族或外地的因果卡下开放 1 个世界书种族及关联风物进入 `入选史料`，并把世界书主干政体前两层放行至 `事相时地核验.places`；新增确定性 `PERSON_LIFE_RHYTHMS` 生活节律提示，避免生平单调复读。
- 服务接线透传（`src/alchemy/shixiangService.ts`、`src/alchemy/controller.ts`、`src/entry.ts`）：`readWorldBrief` 与 `context` 透传可选 `shixiangDraw`（含 `characterTier`、`quality`、`random`），保证同炉重试时舞台与裁剪一致。
- 人物提示词与 `schemaHint` 分层（`src/alchemy/shixiangPrompts.ts`）：
  - 总提示明确“档案非玩家获得物（仅作墟境参考）”、禁止生涩照搬卡名/现代词（先翻译成当地生活意象，因果卡只占 1–2 个切面）、唯一品质（含第一层）必须极度特殊；
  - 人物提示按 `characterTier` 动态装配（1–3 层不带登神长阶与 `stats` 模板诱导；4–6 层按对应层级写积累与代价；7 层区分新晋神明与巅峰神国），融入世界书《角色命名指导》与反套路多截面长传节奏（700–1100 字）；移除过时的 `"price":0` 与非唯一 `uniqueReason` 占位。
- 文档口径对齐（`docs/DS-事相博物馆/01-人物.md`）：统一 §5、§6 早期残余的 180–320/420 字口径到 700–1100 字（上限 1400 字）。
- 验证：`pnpm typecheck` 通过；串行全量 `node --import ./tests/webp-register.mjs --test --test-concurrency=1 tests/*.test.ts` **1447 通过、0 失败**（含新增种族缩进提取、规则裁剪、开放政体、层级/唯一提示词与 `readWorldBrief` 透传测试）。
- 未完成：本轮尚未重新打包（`pnpm package:release`）；真实酒馆与真实模型的人物生成质量（生平多样性、去照搬与翼民/古领地表现）仍待实机实测。
