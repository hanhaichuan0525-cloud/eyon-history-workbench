import type { AlchemyCollection } from '../alchemy/contracts.ts';
import { escapeAlchemyText as e } from './alchemyEscape.ts';

/**
 * 影子之树：把原型里的图版几何搬成字符串渲染。
 *
 * 三条不变的约定（改这里前先读）：
 * 1. 果实的选中仍是真 <input type="checkbox" data-chain>，键盘可用，不换成 div；
 * 2. 链详情仍是 <details class="chain-detail" data-chain-detail>，工作台靠它记开合；
 * 3. 颜色只走 --shadow-* / --archive-* 令牌，不在代码里写死纸面墨色。
 */

const INK = 'var(--shadow-ink, #3d4055)';
const INK_MID = 'rgba(61,64,85,.46)';
const INK_LO = 'rgba(61,64,85,.22)';
const PAPER_LIGHT = 'rgba(255,252,240,.36)';
const GOLD = 'var(--shadow-gold, #c9a05a)';
const GOLD_DIM = 'var(--shadow-gold-dim, #e0d2b0)';
const GOLD_WORN = 'var(--shadow-gold-worn, #a98a58)';
const CRIMSON = 'var(--shadow-crimson, #9a6672)';

const fx = (n: number) => Math.round(n * 10) / 10;
type Pt = [number, number];

const qb = (p0: Pt, p1: Pt, bend: number): [Pt, Pt, Pt] => {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
  const L = Math.hypot(dx, dy) || 1;
  return [p0, [(p0[0] + p1[0]) / 2 - dy / L * bend, (p0[1] + p1[1]) / 2 + dx / L * bend], p1];
};
const cubicPts = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
};
const quadPts = (P: [Pt, Pt, Pt], n: number): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([
      u * u * P[0][0] + 2 * u * t * P[1][0] + t * t * P[2][0],
      u * u * P[0][1] + 2 * u * t * P[1][1] + t * t * P[2][1],
    ]);
  }
  return out;
};
const ribbon = (pts: Pt[], hw: (t: number) => number): string => {
  const L: Pt[] = [], R: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const w = hw(i / (pts.length - 1));
    L.push([pts[i]![0] - dy / len * w, pts[i]![1] + dx / len * w]);
    R.push([pts[i]![0] + dy / len * w, pts[i]![1] - dx / len * w]);
  }
  return 'M ' + L.map(p => `${fx(p[0])} ${fx(p[1])}`).join(' L ') +
    ' L ' + R.reverse().map(p => `${fx(p[0])} ${fx(p[1])}`).join(' L') + ' Z';
};

interface Tip { x: number; y: number; side: number; above?: boolean; sx?: number; sy?: number }

function buildTree(): { art: string; tips: Tip[] } {
  const art: string[] = [];
  const path = (d: string, attrs: string) => art.push(`<path d="${d}" ${attrs}/>`);
  const line = (x1: number, y1: number, x2: number, y2: number, attrs: string) => art.push(`<line x1="${fx(x1)}" y1="${fx(y1)}" x2="${fx(x2)}" y2="${fx(y2)}" ${attrs}/>`);
  const circle = (cx: number, cy: number, r: number, attrs: string) => art.push(`<circle cx="${fx(cx)}" cy="${fx(cy)}" r="${fx(r)}" ${attrs}/>`);

  /* 水印罗盘 */
  const arcane: string[] = [];
  [190, 185, 174, 143, 138, 108, 104].forEach((r, i) => {
    arcane.push(`<circle cx="360" cy="500" r="${r * 1.55}" fill="none" stroke="currentColor" stroke-width="${i === 0 ? 1.8 : 0.7}"/>`);
  });
  for (let i = 0; i < 90; i++) {
    const deg = i * 4, long = i % 5 === 0;
    arcane.push(`<path transform="rotate(${deg} 360 500)" d="M360 227v${long ? 12 : 4}" fill="none" stroke="currentColor" stroke-width=".7"/>`);
  }
  arcane.push('<circle cx="360" cy="500" r="149" fill="none" stroke="currentColor" stroke-width=".7" stroke-dasharray="2 7"/>');
  arcane.push('<circle cx="360" cy="500" r="93" fill="none" stroke="currentColor" stroke-width=".7"/>');
  art.push(`<g opacity=".09" color="#526f60">${arcane.join('')}</g>`);

  const stroke = (pts: Pt[], wf: number | ((t: number) => number), w1 = 0) => {
    const wAt = typeof wf === 'function' ? wf : (t: number) => wf + (w1 - wf) * t;
    path(ribbon(pts, wAt), `fill="${INK}"`);
    path(ribbon(pts, t => wAt(t) * 0.9), `fill="${PAPER_LIGHT}"`);
    path(ribbon(pts, t => wAt(t) * 0.8), `fill="${INK}"`);
  };
  const curl = (x: number, y: number, ang: number, r: number, turns: number, dir: number, w0 = 1.5, n = 34) => {
    const th0 = ang + Math.PI;
    const cx = x - Math.cos(th0) * r, cy = y - Math.sin(th0) * r;
    const pts: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, th = th0 + dir * turns * Math.PI * 2 * t, rr = r * (1 - 0.8 * t);
      pts.push([cx + Math.cos(th) * rr, cy + Math.sin(th) * rr]);
    }
    stroke(pts, w0, 0.35);
  };

  /* 主干 */
  const trunk = quadPts(qb([350, 710], [358, 498], 8), 30);
  const trunkW = (t: number) => 19.5 * Math.pow(1 - t, 1.45) + 4.4;
  stroke(trunk, trunkW, 0);
  for (let i = 0; i < 9; i++) {
    const t = 0.6 + i * 0.04;
    const idx = Math.min(trunk.length - 2, Math.round(t * (trunk.length - 1)));
    const pp = trunk[idx]!, nn = trunk[idx + 1]!;
    const a2 = Math.atan2(nn[1] - pp[1], nn[0] - pp[0]), w2 = trunkW(t), sd = i % 2 ? 1 : -1;
    const bx = pp[0] - Math.sin(a2) * w2 * 0.52 * sd, by = pp[1] + Math.cos(a2) * w2 * 0.52 * sd;
    const pa = a2 + Math.PI / 2;
    line(bx, by, bx + Math.cos(pa) * w2 * 0.5 * sd, by + Math.sin(pa) * w2 * 0.5 * sd, `stroke="${PAPER_LIGHT}" stroke-width="1" stroke-linecap="round"`);
  }

  const tips: Tip[] = [];
  const limb = (x0: number, y0: number, dir: number, len: number, lift: number, w0: number, w1: number, cd: number) => {
    const x1 = x0 + Math.cos(dir) * len, y1 = y0 + Math.sin(dir) * len;
    const at = (t: number): Pt => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    const p1 = at(0.32), p2 = at(0.72);
    const pts = cubicPts([x0, y0], [p1[0], p1[1] - lift], [p2[0], p2[1] - lift * 0.72], [x1, y1], 26);
    stroke(pts, w0, w1);
    const ang = Math.atan2(y1 - (p2[1] - lift * 0.72), x1 - p2[0]);
    curl(x1, y1, ang, 7 + len * 0.008, 1.1, cd, 1.4);
    tips.push({ x: x1, y: y1, side: Math.cos(dir) < 0 ? -1 : 1, sx: pts[19]?.[0], sy: pts[19]?.[1] });
    return pts;
  };
  const leader = (x0: number, y0: number, x1: number, y1: number, bend: number, w0: number, w1: number, side: number) => {
    const pts = quadPts(qb([x0, y0], [x1, y1], bend), 30);
    stroke(pts, w0, w1);
    const end = pts[30]!;
    const ang = Math.atan2(end[1] - pts[27]![1], end[0] - pts[27]![0]);
    curl(end[0], end[1], ang, 9.5, 1.1, -side, 1.5);
    tips.push({ x: end[0], y: end[1], side, sx: pts[22]?.[0], sy: pts[22]?.[1] });
    return pts;
  };

  /* 中央梢 */
  const shoot = quadPts(qb([358, 502], [360, 246], -4), 30);
  stroke(shoot, 7.2, 2.0);
  curl(360, 246, -Math.PI / 2, 10, 1.1, 1, 1.5);
  tips.push({ x: 360, y: 246, side: 0, above: true, sx: shoot[27]?.[0], sy: shoot[27]?.[1] });

  const bL = leader(355, 498, 244, 304, -9, 6.6, 1.7, -1);
  const bR = leader(361, 498, 478, 354, 20, 7.0, 1.9, 1);
  limb(bL[10]![0], bL[10]![1], -2.58, 184, 28, 2.4, 0.9, -1);
  limb(bL[20]![0], bL[20]![1], -2.0, 116, 18, 1.9, 0.8, 1);
  limb(bR[11]![0], bR[11]![1], -0.5, 132, 26, 2.6, 1.0, 1);
  limb(bR[21]![0], bR[21]![1], -1.02, 122, 14, 1.9, 0.8, -1);
  limb(348, 610, -2.64, 152, 15, 2.2, 0.9, 1);
  limb(366, 596, -0.5, 98, 9, 1.9, 0.8, -1);
  curl(350, 556, Math.PI * 0.92, 12, 1.3, 1, 1.2);
  curl(366, 402, Math.PI * 0.08, 10, 1.25, -1, 1.1);

  /* 根 */
  ([[351, 708, 298, 738, 224, 756, 5.4, -1], [352, 708, 336, 750, 308, 786, 5.0, 1],
    [360, 708, 384, 750, 412, 786, 5.0, -1], [365, 708, 420, 738, 502, 756, 5.4, 1]] as const).forEach(([x0, y0, x1, y1, x2, y2, w, cd]) => {
    const pts = quadPts([[x0, y0], [x1, y1], [x2, y2]], 18);
    stroke(pts, w, 1.1);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    curl(x2, y2, ang, 7, 1.05, cd, 1.2, 22);
  });


  /* 树冠：对称拱枝 + 刻线羽叶，全部走主干的锥形描边与卷梢 */
  const leafOutline = (x: number, y: number, ang: number, len: number) => {
    const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
    const nx = Math.cos(ang + Math.PI / 2) * len * 0.3, ny = Math.sin(ang + Math.PI / 2) * len * 0.3;
    path(`M ${fx(x)} ${fx(y)} Q ${fx(x + dx * .45 + nx)} ${fx(y + dy * .45 + ny)} ${fx(x + dx)} ${fx(y + dy)} Q ${fx(x + dx * .45 - nx)} ${fx(y + dy * .45 - ny)} ${fx(x)} ${fx(y)}`, `fill="none" stroke="${INK}" stroke-width=".8"`);
    path(`M ${fx(x)} ${fx(y)} L ${fx(x + dx * .88)} ${fx(y + dy * .88)}`, `stroke="${INK_MID}" stroke-width=".5"`);
  };
  const twig = (x0: number, y0: number, dir: number, len: number, w0: number, cd: number) => {
    const x1 = x0 + Math.cos(dir) * len, y1 = y0 + Math.sin(dir) * len;
    const P = cubicPts([x0, y0], [x0 + (x1 - x0) * .4, y0 + (y1 - y0) * .4 - 6], [x0 + (x1 - x0) * .75, y0 + (y1 - y0) * .75 - 3], [x1, y1], 18);
    stroke(P, w0, 0.8);
    const ang = Math.atan2(y1 - P[14]![1], x1 - P[14]![0]);
    curl(x1, y1, ang, 4.5, 1.1, cd, 0.85);
    for (let i = 0; i < 4; i++) {
      const idx = Math.min(16, Math.round((0.34 + 0.16 * i) * 18));
      const q = P[idx]!, q2 = P[idx + 1]!;
      const a = Math.atan2(q2[1] - q[1], q2[0] - q[0]);
      leafOutline(q[0], q[1], a + (i % 2 ? 1 : -1) * 1.0, 9 + (i % 2) * 2.5);
    }
    return P;
  };
  const crownLimb = (dir: number, len: number, lift: number, w0: number) => {
    const x1 = 358 + Math.cos(dir) * len, y1 = 500 + Math.sin(dir) * len;
    const P = cubicPts([360, 500], [360 + (x1 - 360) * .35, 500 + (y1 - 500) * .35 - lift], [360 + (x1 - 360) * .72, 500 + (y1 - 500) * .72 - lift * .6], [x1, y1], 24);
    stroke(P, w0, 0.9);
    const ang = Math.atan2(y1 - P[20]![1], x1 - P[20]![0]);
    curl(x1, y1, ang, 7, 1.05, Math.cos(dir) < 0 ? -1 : 1, 1.2);
    twig(P[11]![0], P[11]![1], ang - 0.7, 52, 1.2, 1);
    twig(P[16]![0], P[16]![1], ang + 0.55, 42, 1.0, -1);
    leafOutline(P[21]![0], P[21]![1], ang + 0.35, 15);
    return P;
  };
  const crownTo = (theta: number, radius: number, w0: number, cd: number) => {
    const x1 = 358 + Math.cos(theta) * radius, y1 = 356 + Math.sin(theta) * radius;
    const dir = Math.atan2(y1 - 500, x1 - 358), len = Math.hypot(x1 - 358, y1 - 500);
    crownLimb(dir, len, 12, w0);
    void cd;
  };
  for (let i = 0; i < 9; i += 1) {
    const t = i / 8;
    crownTo(-Math.PI * (0.945 - 0.89 * t), 186 + (i % 2) * 14, 2.6 + (i % 3) * 0.3, i % 2 ? 1 : -1);
  }
  for (let i = 0; i < 5; i += 1) {
    const t = i / 4;
    crownTo(-Math.PI * (0.84 - 0.68 * t), 132 + (i % 2) * 9, 1.8, i % 2 ? -1 : 1);
  }
  path('M360 156l6 8-6 8-6-8z', `fill="${GOLD}" stroke="${INK}" stroke-width=".8"`);
  path('m212 250 2-5 2 5 5 2-5 2-2 5-2-5-5-2zM506 244l2-5 2 5 5 2-5 2-2 5-2-5-5-2z', `fill="${GOLD}" opacity=".8"`);

  /* 地面 */
  path('M 118 710 C 220 702 300 714 380 708 C 460 702 544 714 604 706', `fill="none" stroke="rgba(61,64,85,.45)" stroke-width="1.2"`);
  ([[268, 722, 11], [284, 724, 8], [436, 720, 9], [452, 723, 7], [212, 718, 8], [512, 720, 8]] as const).forEach(([x, y, h]) => {
    path(`M ${x} ${y} q ${fx(h * .34)} ${fx(-h * .62)} ${fx(h * .06)} ${fx(-h)}`, `fill="none" stroke="rgba(61,64,85,.38)" stroke-width="1.05" stroke-linecap="round"`);
  });
  return { art: art.join(''), tips };
}

const TREE = buildTree();
const VIEW = { x: 0, y: 118, w: 720, h: 702 };
const NUM = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ'];
/** 果实落点偏好顺序：顶梢 → 左下 → 右中 → 左中 → 干左 → 干右 → 右梢 → 左梢 → 右梢二 */
const FRUIT_ORDER = [0, 7, 4, 2, 6, 8, 1, 3, 5];

function fruitMarkup(tip: Tip, index: number, selected: boolean): { markup: string; x: number; y: number } {
  const r = selected ? 11.5 : 8.4;
  const cy = tip.above ? tip.y - r - 6 : (tip.sy ?? tip.y) + r + 7;
  const cx = tip.above ? tip.x : (tip.sx ?? tip.x);
  const bx = tip.above ? cx : (tip.sx ?? cx), by = tip.above ? cy + r : (tip.sy ?? cy) - r;
  const stemY = tip.above ? cy + r : cy - r;
  const parts: string[] = [];
  parts.push(`<line x1="${fx(bx)}" y1="${fx(by)}" x2="${fx(cx)}" y2="${fx(stemY)}" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"/>`);
  parts.push(`<circle cx="${fx(cx)}" cy="${fx(tip.above ? stemY + 1.2 : stemY - 1.2)}" r="1.5" fill="${INK}"/>`);
  if (selected) {
    parts.push(`<circle cx="${fx(cx)}" cy="${fx(cy)}" r="${fx(r + 5)}" fill="none" stroke="${CRIMSON}" stroke-width="1.1"/>`);
    parts.push(`<circle cx="${fx(cx)}" cy="${fx(cy)}" r="${fx(r + 9)}" fill="none" stroke="rgba(154,102,114,.38)" stroke-width=".8"/>`);
  }
  parts.push(`<circle cx="${fx(cx)}" cy="${fx(cy)}" r="${fx(r)}" fill="${selected ? GOLD : GOLD_DIM}" stroke="${INK}" stroke-width="1.3"/>`);
  parts.push(`<circle cx="${fx(cx)}" cy="${fx(cy)}" r="${fx(r * .62)}" fill="none" stroke="${INK_MID}" stroke-width=".8"/>`);
  if (!selected) parts.push(`<circle cx="${fx(cx)}" cy="${fx(cy)}" r="${fx(r * .32)}" fill="none" stroke="${INK_LO}" stroke-width=".8"/>`);
  parts.push(`<text x="${fx(cx)}" y="${fx(cy + 3.2)}" text-anchor="middle" font-family="Georgia,\"Noto Serif SC\",serif" font-size="9.5" fill="${INK}">${NUM[index] ?? index + 1}</text>`);
  const target = tip.above ? `<circle cx="${fx(cx)}" cy="${fx(cy)}" r="${fx(r + 12)}" fill="transparent" pointer-events="none"/>` : '';
  return { markup: target + parts.join(''), x: (cx - VIEW.x) / VIEW.w, y: (cy - VIEW.y) / VIEW.h };
}

/** 影子之树渲染：图版 + 果实复选框 + 链条详情。 */
export function renderShadowTree(collection: AlchemyCollection, selected: string[], opened: ReadonlySet<string>, locked: boolean): string {
  const labels: { chainId: string; title: string; index: number; x: number; y: number; nodes: number }[] = [];
  const fruits: string[] = [];
  collection.chains.forEach((chain, index) => {
    const tip = TREE.tips[FRUIT_ORDER[index] ?? index];
    if (!tip) return;
    const checked = selected.includes(chain.id);
    const { markup, x, y } = fruitMarkup(tip, index, checked);
    fruits.push(markup);
    labels.push({ chainId: chain.id, title: chain.title, index, x, y, nodes: chain.nodes.length });
  });

  const details = collection.chains.map(chain => {
    const key = `${collection.key}:${chain.id}`;
    return `<details class="chain-detail" data-chain-detail="${e(key)}" ${opened.has(key) ? 'open' : ''}><summary>${e(chain.title)} · 展开链条与原文依据</summary><ol class="chain-nodes">${chain.nodes.map(node => `<li><span class="chain-link" aria-hidden="true"></span><div class="chain-statement"><span class="chain-certainty" data-certainty="${node.certainty}">${{ fact: '已发生', intention: '意图', inference: '推断' }[node.certainty]}</span><p>${e(node.relation)}</p></div><details><summary>原文依据</summary><blockquote>${e(node.quote)}</blockquote></details></li>`).join('')}</ol></details>`;
  }).join('');

  return `<div class="shadow-tree causal-tree" role="group" aria-label="选择因果链">
  <div class="shadow-tree__leaf">
    <svg class="shadow-tree__art" viewBox="0 ${VIEW.y} ${VIEW.w} ${VIEW.h}" aria-hidden="true">
      <defs><linearGradient id="shadow-tree-gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#846d43"/><stop offset=".28" stop-color="#cfbb87"/>
        <stop offset=".52" stop-color="#a58b54"/><stop offset=".78" stop-color="#e1ce99"/><stop offset="1" stop-color="#8f7748"/>
      </linearGradient></defs>
      <g>${TREE.art}${fruits.join('')}</g>
    </svg>
    <div class="shadow-tree__labels">${labels.map(({ chainId, title, index, x, y, nodes }) => {
      const checked = selected.includes(chainId);
      const disabled = locked || (!checked && selected.length >= 3);
      return `<label class="shadow-fruit${checked ? ' is-on' : ''}" data-chain="${e(chainId)}" data-selected="${checked}" data-side="${x < 0.22 ? 'left' : x > 0.78 ? 'right' : 'center'}" style="left:${(x * 100).toFixed(2)}%;top:${(y * 100).toFixed(2)}%"><input type="checkbox" data-chain="${e(chainId)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="shadow-fruit__bubble"><strong>${e(title)}</strong><small>${checked ? '已摘' : '点击摘取'} · ${nodes} 个因果节点</small></span></label>`;
    }).join('')}</div>
  </div>
  <div class="shadow-tree__legend" aria-hidden="true"><span>金实 · 可摘</span><span>虚线 · 已褪</span><span>右键空痕 · 已炼过</span></div>
  <div class="shadow-tree__details">${details}</div>
</div>`;
}
