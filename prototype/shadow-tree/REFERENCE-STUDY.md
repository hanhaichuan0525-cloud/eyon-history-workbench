# 参考研究 · 埃莉诺手账的精细结构（源码版）

记于 2026-10-19。前一版（截图反推）已被本版取代；凡与截图推断冲突处，以本版为准。

**来源**：`坩埚美化包.json`（2 926 579 字节）＝ 14 条酒馆正则脚本。第 8 条 `[状态栏]显示埃莉诺的魔法手账` 的 `replaceString` 就是手账本体，1 364 776 字符。下面所有代码都是从这条里摘的原样片段。

## 0 修正前一版的两处错误

| 上一版说法 | 源码事实 |
|---|---|
| 「文字不要画进 SVG，参考图是 HTML 文字」 | **错**。SVG 里有 85 个 `<text>`，用 CSS 类分层（`.eyebrow/.label/.body/.fine/.hand`），字距与字号写死在 SVG 样式表里 |
| 「外框是四五条 1px 线」 | **半对**。视觉上是四道，但 DOM 只有 **2 个元素**：外层 `border` ＋ 内层 `border` ＋ 两道 `inset box-shadow` 环 |

## 1 整页只有三层

```html
<section class="eli-book">
  <div class="eli-inner-frame" aria-hidden="true"></div>
  <div class="eli-arcane-bg" aria-hidden="true"><svg viewBox="0 0 400 400">…</svg></div>
  <div class="eli-page">…</div>
</section>
```

- `eli-book`：纸面，`border:1px solid gold` ＋ `border-radius:16px 5px 16px 5px`（叶形不对称圆角）；
- `eli-inner-frame`：绝对定位 `inset:15px`，自己的 1px 边 ＋ 两道 inset 环；
- `eli-arcane-bg`：中央水印，`opacity:.105`，120 秒转一圈。

## 2 框线：两个元素做出四道线

```css
.eli-book{
  border:1px solid var(--eli-night-gold,#8d7145);
  border-radius:16px 5px 16px 5px;
  background:
    radial-gradient(circle at 12% 9%, rgba(var(--eli-night-paper-rgb,255,255,255),0.9), transparent 22%),
    repeating-linear-gradient(0deg, rgba(var(--eli-night-control-rgb,101,128,151),…));
}
.eli-inner-frame{
  position:absolute; inset:15px; border:1px solid rgba(var(--eli-night-line-rgb,96,127,105),0.34);
  box-shadow:
    inset 0 0 0 3px rgba(var(--eli-night-paper-rgb,255,250,240),0.6),
    inset 0 0 0 4px rgba(var(--eli-night-shadow-rgb,149,116,61),0.12);
  border-radius:8px 2px 8px 2px;
}
```

要点：**框线靠 inset 阴影叠环，不靠多层 div**；圆角也用叶形（`16px 5px` / `8px 2px`），这是它「古书页」手感的来源之一。

## 3 水印罗盘：6 个同心圆 ＋ 96 根旋转刻度

```html
<svg viewBox="0 0 400 400">
  <g fill="none" stroke="currentColor" stroke-width=".8">
    <circle cx="200" cy="200" r="190" stroke-width="1.8"/>
    <circle cx="200" cy="200" r="185" stroke-width="0.7"/>
    <circle cx="200" cy="200" r="174" stroke-width="0.7"/>
    <circle cx="200" cy="200" r="143" stroke-width="0.7"/>
    <circle cx="200" cy="200" r="138" stroke-width="0.7"/>
    <circle cx="200" cy="200" r="108" stroke-width="0.7"/>
    <circle cx="200" cy="200" r="104" stroke-width="0.7"/>
    <path transform="rotate(0  200 200)" d="M200 17v8"/>
    <path transform="rotate(4  200 200)" d="M200 17v3"/>
    …每 4° 一根，共 96 根…
  </g>
</svg>
```

- 圆环成对出现（190/185、143/138、108/104）——**双线圆**，这是它比单圆精致的原因；
- 刻度每 4° 一根，每 5 根加长（`v8` vs `v3`）；
- 整层 `opacity:.105` ＋ `animation: eli-arcane-turn 120s linear infinite`——慢到几乎察觉不到，但纸面是「活」的。

## 4 角饰：3 条路径 ＋ 1 颗菱，复用四次

```html
<g id="eli-approved-craft-corner" fill="none" stroke="var(--eli-night-gold,#a58a50)" stroke-width="1.2">
  <path d="M0 70V16Q0 0 16 0H70M7 56V20Q7 7 20 7H56M0 38Q29 36 38 0M12 34Q29 26 32 12M17 17Q2 25 12 34Q25 29 17 17"/>
  <path d="M41 7l5 6-5 6-5-6Z" fill="var(--eli-night-gold,#d3c292)"/>
</g>
```

一个 `d` 里塞了五段：外 L、内 L、一条大弧、一条中弧、一个小涡卷（`M17 17Q2 25 12 34Q25 29 17 17` 是闭合的卷叶）。整组用 `<use href="#…-corner">` 铺四次，不需要写四遍。

另有一版更重的角饰（`#corner`）是 6 条路径：外 L（2px）、内 L（0.8px）、长卷草（1.35）、两条小涡卷（1.2）、两片 `fill-opacity:.38` 的金叶、一颗实心菱。**同一套语法，靠叠加层数控制「重量」。**

## 5 分隔花饰：一条线 ＋ 两片镜像卷叶 ＋ 一颗菱

```html
<g id="eli-approved-craft-flourish" fill="none" stroke="var(--eli-night-gold,#a58a50)" stroke-width="1">
  <path d="M-92 0H-12M12 0H92M-66 0q-22-19-33-4q15 10 28 4M66 0q22-19 33-4q-15 10-28 4"/>
  <path d="M0-5L5 0 0 5-5 0Z" fill="var(--eli-night-gold,#b79b60)"/>
</g>
```

两片卷叶是**同一段 q 曲线左右镜像**（`q-22-19-33-4` 与 `q22-19 33-4`）。这就是所见即所得的「书页分隔线」，可复用在任何小标题下。

## 6 金线靠渐变，不靠纯色

```html
<linearGradient id="gold">
  <stop stop-color="#846d43"/><stop stop-color="#cfbb87"/><stop stop-color="#a58b54"/>
  <stop stop-color="#e1ce99"/><stop stop-color="#8f7748"/>
</linearGradient>
```

五段金属渐变的描边色，1px 细线也会显得「有镀金质感」。我们目前的墨线全是纯色，这是差距之一。

## 7 纸面纹理：三套 pattern，透明度极低

```html
<pattern id="paper-lines" width="40" height="36"><path d="M0 35.5H40" stroke="…" stroke-width=".65" opacity=".28"/></pattern>
<pattern id="portrait-grid" width="41" height="41"><path d="M41 0H0V41" stroke="…" stroke-width=".6" opacity=".2"/></pattern>
<pattern id="eli-approved-craft-ruled" width="40" height="32"><path d="M0 31.5H40" stroke-opacity=".07"/></pattern>
```

横线纸、方格、极淡横线——**同一种「横线」按 0.07 / 0.2 / 0.28 三档使用**。

## 8 文字分层与字体

```css
text{font-family:"Noto Serif CJK SC","Source Han Serif SC","SimSun",serif}
.eyebrow{font-family:Georgia,"Times New Roman",serif;font-size:11px;letter-spacing:2.7px}
.label{font-size:15px;letter-spacing:2px}
.body{font-size:20px}
.fine{font-size:12px;letter-spacing:1.8px}
.hand{font-family:…}
```

四档字级 ＋ 一档手写体，字距按字号反比设置（11px→2.7、12px→1.8、15px→2）。**大标距宽、小字距紧**，这是排版「有教养」的直接原因。

## 9 调色板（亮/暗双套，每色带 rgb 三元组）

```css
--eli-ink:#3d4055; --eli-muted:#77738a;
--eli-paper:#fffaf0; --eli-paper-2:#f6f0df;
--eli-gold:#b99554; --eli-leaf:#607f69; --eli-mint:#91b9a1; --eli-blue:#647fa8; --eli-flower:#b98574;
--eli-line:rgba(75,76,65,.25);
/* 暗色整套 --eli-night-*，且每个都有 -rgb 版本供 rgba(var(--x-rgb),a) 使用 */
```

两个工程细节值得抄：
1. **墨色偏蓝紫**（`#3d4055`），不是黑，也不是我们现在的紫黑；
2. 每个颜色都配一份 `-rgb` 三元组，方便在任何 alpha 下复用同一色相。

## 10 迁移清单（给影子之树用）

| # | 手法 | 我们怎么用 |
|---|---|---|
| 1 | 双线圆＋每 4° 刻度＋0.105 透明度＋120s 慢转 | 树后加罗盘水印；这是把「插图」变「图版」的关键一步 |
| 2 | 2 元素 → 4 道框线（inset 阴影叠环） | 替换现在 3 条手画 rect |
| 3 | 叶形圆角 `16px 5px` | 纸面与卡片统一用 `16 5 16 5` / `8 2 8 2` |
| 4 | 角饰 = 3 路径 ＋ 菱，`<use>` 铺四次 | 现在四条手写 path，改成一个 `<g id="corner">` |
| 5 | 五段金渐变做描边色 | 树的墨线换成金/墨两套渐变，细线才有金属感 |
| 6 | 分隔花饰（线＋镜像卷叶＋菱） | 用在 `PLATE Ⅰ` 图注与页脚之间 |
| 7 | 三档 low-opacity pattern | 纸面横线 0.07，别用渐变代替纹理 |
| 8 | 四档字级＋字距反比 | 图注、编号、旁注统一从这四档里选 |
| 9 | `-rgb` 三元组令牌 | 我们的色板也补一份，alpha 复用会省很多事 |

## 11 不照抄的部分

- **它的绿是主色**（炼金页整页绿调）；我们只借金线与墨色，绿仍留给叶与果；
- **它的密度是数据界面密度**（六张卡、八个 tab）；我们单幅插图，只借它的「层级」不借它的「数量」；
- **它的动画**只有水印慢转与页面切换；我们最多保留水印慢转，别加多余动效。

## 12 下一步（未执行）

先做一张**框层验证页**：纸面＋四道框线＋角饰复用＋罗盘水印＋分隔花饰，树原样贴进去。

目的：把「精细度」和「树的形状」两件事分开验。框立住了，再谈树要不要重画。
