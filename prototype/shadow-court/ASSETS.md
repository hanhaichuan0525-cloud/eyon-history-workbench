# 影蛇王庭 · 核心贴图审阅

## 总览 v5 · 复用与组装

本轮没有绘制、裁写或覆盖任何PNG/WebP，继续使用已确认的wall-v3、floor-v3、rack-v3、folio-v2、book-spine-v2和eyon-writing-v4
柜体外缘按九宫格伸缩，中央只取安静纹理，书脊与承托层单独排版；不会把整张书柜任意拉长，也不把正文烘焙到贴图
桌面人物保持原图比例和书写姿态，只改显示尺寸与落地关系；按用户最终要求，手机完全不展示人物、桌椅、姓名或提示签牌
手机与桌面复用同一副卷宗柜，手机收窄框饰并独立重配控件尺寸；昼夜仍使用对应墙面原图
当前截图与276项检查在`evidence/checks-v5/`，旧批次素材与来源记录完整保留，未发布新媒体或包

## 当前总览人物：伊雍桌前书写 v4

- 使用内置imagegen以已确认的伊雍v3与前版总览截图为参考，重新绘制桌前姿态，不直接复制用户原图
- 当前资产：`assets/eyon-writing-v4.png`，1254×1254，RGBA，1,538,327字节，透明通道范围0–255
- 保持黑到白连续渐变直发、蛇形发梢与黑裙白外衣；低头注视书页，羽毛笔触页，悠闲微笑
- 桌椅、典籍、墨水瓶与人物组成一个自包含透明图层；桌面限制高度，手机使用contain完整显示，不承担操作文字
- 实际生成提示词与来源：`writing-v4-prompt.json`；旧人物和王座素材保留用于回退，当前页面不再加载王座图
- 独立网页通过三轮204项断言；桌面昼夜及手机截图已由主Agent查看，未实装酒馆，未取得用户审美验收

以下为历史批次记录，保留原图及来源，不代表所有素材当前都在页面中加载

本批六张独立PNG贴图，内置图像生成工具绘制，保留原始透明通道

历史批次曾按用户要求完成贴图后停止；以下六张原始素材完整保留，未覆盖
2026-10-13用户随后批准王庭总览网页，本轮仅组装觐见厅，不接入正式脚本、不打包或上传；用户审美验收仍待进行

角色以用户示意图为设定参考，重新绘制新姿态；帘幕、古匣、挂毯、典籍、回响环作为独立UI装饰载体，文字和操作未烘焙进图片

## 伊雍·王庭迎候

1037 × 1516　[原图](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/eyon-seated.png)

![伊雍·王庭迎候](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/eyon-seated.png)

## 帘幕与门楣

1536 × 1024　[原图](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/curtain-frame.png)

![帘幕与门楣](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/curtain-frame.png)

## 墟境悬浮古匣

1536 × 1024　[原图](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/ruin-coffer.png)

![墟境悬浮古匣](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/ruin-coffer.png)

## 宗族谱系挂毯

1536 × 1024　[原图](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/genealogy-tapestry.png)

![宗族谱系挂毯](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/genealogy-tapestry.png)

## 传记展开典籍

1536 × 1024　[原图](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/biography-codex.png)

![传记展开典籍](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/biography-codex.png)

## 蝴蝶回响环

1254 × 1254　[原图](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/butterfly-echo.png)

![蝴蝶回响环](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/assets/butterfly-echo.png)

## 绘制与检查记录

[完整绘制提示词](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/asset-prompts.json) · [尺寸、透明通道与SHA256记录](C:/Users/荒原上的悉达多/Desktop/酒馆相关/我的作者项目/Corrsur相关/tavern_helper_template-main/eyon-history-workbench/prototype/shadow-court/media-manifest.json)

## 王庭总览第二批分层构件

- `assets/eyon-v3.png`：主体直发，无发饰，黑到白连续渐变，弯曲发梢本身化成蛇首；保留银十字耳饰与项链
- `assets/throne-v2.png`：独立空王座，与人物分层
- `assets/curtain-left-v2.png`：独立单侧帘幕，右侧由CSS镜像，可整体开合
- `assets/folio-v2.png`：圣卷阅读载体，承载真实HTML文字与按钮
- `assets/arch-v2.png`：轻量空间边框，不烘焙家具或角色
- `assets/crest.png`与`assets/title.webp`：复用已有平面徽记与王庭字标

内置图像生成工具绘制；新增规格及伊雍实际编辑提示词见`overview-prompts.json`
独立网页已检查桌面1440px与320/375/390/414/768px重排、减弱动态与缺图回退；真实酒馆和实际手机触摸尚未验证

## 王庭总览第三版结构贴图

| 文件 | 尺寸与透明通道 | 用途 | 字节 |
|---|---|---|---:|
| `assets/wall-v3.png` | 1536×1024 RGB | 紫黑尖拱、壁龛、窗与侧幕构成浅舞台，不含正文或按钮 | 2,258,187 |
| `assets/wall-day-v3.png` | 1536×1024 RGB | 同几何灰紫日间墙面，保持同一王庭身份 | 2,563,602 |
| `assets/rack-v3.png` | 1536×1024 RGBA | 紫黑卷宗柜，空白上格承载圣卷，下格承载真实档案书脊 | 2,159,400 |
| `assets/floor-v3.png` | 2172×724 RGBA | 低视角棋盘石地、暗紫长毯与右侧王座台阶 | 1,224,004 |

以上均为内置图像生成工具的新图，原始提示词完整保存在`v3-prompts.json`；未直接复制真王或参考游戏资产
保留已确认的伊雍v3、独立王座、帘幕、平面徽记与艺术字，未重画人物或添加发饰
圣卷使用九宮格边框切片，中央真实内容随高度扩展；艺术层不盖住文字、焦点框或按钮
独立原型只加载总览素材，不加载宗族/古匣/蝴蝶控制台等未实施空间；历史六图manifest保持原批次记录，不冒充当前网页清单
新四图合计8,205,193字节；不等于一次首屏传输量，昼夜墙面按当前主题选用，真实弱网/缓存/手机内存仍待集成前测量

