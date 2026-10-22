# 王庭总览 / 历史长河：后续套用边界

本轮仅网页原型，不接酒馆、API、聊天、MVU或世界书；其他模块只保留导览入口
新布局不复用旧页面的左右卡片结构，功能来源仍是`src/ui/timelineWorkbench.ts`

## 文字与美术

墙面、地面只描述空间，均不接收点击；帘幕展开后完全退出正文区
纸页用九宫格边框围住真实HTML：边角单独伸缩，正文区域随内容增高，不把全文压到图片坐标里
柜体只伸缩边框，书脊各有独立承托层，标题直接排在柜体上梁内，不缩放整座柜子的PNG去迁就内容
桌面保留缩小的桌前伊雍；按用户最后要求，800px及以下隐藏整个人物/书写区，只留可读卷宗柜，收窄饰边并重配文字与触控尺寸
书脊是真实button，所有模型/用户数据用x-text显示，不能成为HTML或脚本
正文默认14px可调整，操作字体固定；图片失败后按钮与文字仍可用

## 双层时空阅览牌

`timeView`只控制现实/墟境两侧的展示，不写入runtime、不进入/遣返、不持久化旅程
现实待命默认现实页，按钮明确显示“墟境未进入”；墟境中默认墟境页，按钮在“查看现实锚点”和“查看墟境”之间切换
两侧预先渲染并共同决定阅览区高度，只有前侧内容可见，背侧aria-hidden与inert，切换不让柜体上下跳动
同轮刷新保留玩家选择的查看面，换轮或退出旅程重新选择当前时空；真实接入时仍由宿主快照确认状态
280ms只平移纸页，不扭曲文字；快速点击可打断过渡，减弱动态直接到位

## 当前页面与原脚本对应

| 页面部分 | 现有数据 / 动作 | 当前原型 |
|---|---|---|
| 现实锚点 | `runtime.realityTime`、`realityLocation` | 独立于墟境时空，进入后仍保留 |
| 墟境时空与状态 | `ruinTime`、`ruinLocation`、`flowState`、`runId` | 状态可预览，不改真实变量 |
| 书柜目录 | `listButterflies()`，按`updatedAt`排序 | 只显示蝴蝶档案，不混入传记或史稿 |
| 档案题签 | `archiveEntry`旧标题或`result.effect.title` | 显示短题签，原文不截断 |
| 四点穿越路径 | `request.anchors.reality/ruinEntry/ruinExit`、`effect.presentLanding` | 核对原始锚点与现世结果 |
| 行动、证据、历史演变 | `result.effect`对应三个字段 | 历史演变保持原文连续一段 |
| 待重试档案 | `validated`且待结算记录有`failure` | 展示失败，不伪装结算成功 |
| 删除 / 重新归档 | `deleteButterfly(runId)` / `retryButterfly(runId)` | 只说明操作，不执行 |

## 接入接缝

`overview-model.js`提供纯转换函数`ShadowCourtOverview.project(snapshot, failedRunReasons)`
`court.js`的`applySnapshot(snapshot, failedRunReasons)`只更新显示状态
正式迁移时由现有`WorkbenchUiClient.readSnapshot()`供数，失败原因另外从`listButterflyPending()`读取
原型不自动寻找`window.parent`、不读取凭据、不替换正式WorkbenchUiClient；样稿只来自同文件的previewSnapshot

迁移前仍需把这层投影接入正式挂载/销毁路径，并验证聊天切换、事件刷新、空档案、长原文、待归档、删除及重试
正式实现需复用`timelineView.ts`的可见档案规则和`butterflyLogTitle()`标题兼容，不另建第二套业务判断
艺术CSS迁入隔离的模块容器，而不是全局覆盖酒馆body、button或dialog
本轮未实现此迁移，也未测试真实酒馆与实际手机键盘
