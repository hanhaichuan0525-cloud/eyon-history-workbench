# 王庭总览 / 历史长河：后续套用边界

本轮仅网页原型，不接酒馆、API、聊天、MVU或世界书；其他模块只保留导览入口
新布局不复用旧页面的左右卡片结构，功能来源仍是`src/ui/timelineWorkbench.ts`

## 文字与美术

墙面、王座、地面只描述空间，均不接收点击；帘幕展开后完全退出正文区
纸页用九宫格边框围住真实HTML：边角单独伸缩，正文区域随内容增高，不把全文压到图片坐标里
书脊是真实button，所有模型/用户数据用x-text显示，不能成为HTML或脚本
正文默认14px可调整，操作字体固定；图片失败后按钮与文字仍可用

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
