import type { ExplorationClue, RuinExplorationSeed } from '../core/explorationClues.ts';

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface RenderExplorationClueOptions {
  /** 是否已被纳入墟境参考 */
  referenced?: boolean;
  /** 切换墟境参考按钮的 data 属性名与值，例如 { name: 'data-shixiang-reference', value: id } */
  referenceAttr?: { name: string; value: string };
  /** 跳转至对应年表节点（事相专用） */
  jumpAnnalId?: string;
  /** 一键带往墟境时附加的关联数据 */
  seed?: RuinExplorationSeed;
  /** 允许隐藏「加入墟境参考」按钮（例如在墟境检查器内部或谱系详情只保留直达墟境时） */
  showReferenceButton?: boolean;
  /** 是否允许一键带此线索前往墟境 */
  showEnterRuinButton?: boolean;
  /** 禁用状态（例如正在生成时） */
  disabled?: boolean;
  /** 紧凑模式（用于较窄的侧栏或摘要区） */
  compact?: boolean;
}

export function encodeExplorationSeed(seed: RuinExplorationSeed): string {
  return JSON.stringify({
    ...(seed.era ? { era: seed.era } : {}),
    ...(seed.location ? { location: seed.location } : {}),
    ...(seed.direction ? { direction: seed.direction } : {}),
    ...(seed.sourceModule ? { sourceModule: seed.sourceModule } : {}),
  });
}

/** 渲染统一的「探索线索」卡片，供事相、传记、谱系与墟境四模块复用。 */
export function renderExplorationClueCard(clue: ExplorationClue, options: RenderExplorationClueOptions = {}): string {
  const spaceTime = [clue.timeLabel || clue.era, clue.place].filter(Boolean).join(' · ');
  const disabledAttr = options.disabled ? ' disabled' : '';
  const showRefBtn = Boolean(options.referenceAttr && options.showReferenceButton !== false);
  const showEnterBtn = Boolean(options.showEnterRuinButton && options.seed);

  const stepsHtml = clue.steps.length
    ? `<div class="eyon-clue-block">
        <span class="eyon-clue-label">查证路径</span>
        <ol class="eyon-clue-steps">${clue.steps.map(step =>
          `<li><span class="eyon-clue-step-kind" data-kind="${esc(step.kind)}">${esc(step.kind)}</span><span>${esc(step.text)}</span></li>`).join('')}
        </ol>
      </div>`
    : '';

  const seedJson = options.seed ? encodeExplorationSeed(options.seed) : '';
  const actionsHtml = (showRefBtn || showEnterBtn)
    ? `<footer class="eyon-clue-actions">
        ${showRefBtn ? `<button type="button" class="${options.referenced ? 'quiet-button is-active sx-reference' : 'quiet-button sx-reference'}" ${options.referenceAttr!.name}="${esc(options.referenceAttr!.value)}" aria-pressed="${Boolean(options.referenced)}"${disabledAttr}>${options.referenced ? '移出墟境参考' : '加入墟境参考'}</button>` : ''}
        ${showEnterBtn ? `<button type="button" class="primary-button eyon-clue-enter" data-enter-clue-ruin="${esc(seedJson)}"${disabledAttr}>带此线索前往墟境</button>` : ''}
      </footer>`
    : '';

  return `<article class="eyon-clue-card${options.compact ? ' is-compact' : ''}" data-clue-source="${esc(clue.sourceModule)}">
    <header class="eyon-clue-head">
      <div class="eyon-clue-badges">
        <span class="eyon-clue-kicker">探索线索</span>
        ${clue.targetLabel ? `<span class="eyon-clue-target">${esc(clue.targetLabel)}</span>` : ''}
      </div>
      ${spaceTime ? (options.jumpAnnalId
        ? `<button type="button" class="eyon-clue-loc is-link" data-person-annal="${esc(options.jumpAnnalId)}" title="定位到关联年表节点">${esc(spaceTime)}</button>`
        : `<span class="eyon-clue-loc">${esc(spaceTime)}</span>`) : ''}
    </header>
    <h3 class="eyon-clue-title">${esc(clue.title)}</h3>
    <div class="eyon-clue-gap">
      <span class="eyon-clue-label">史料缺口</span>
      <p>${esc(clue.gap)}</p>
    </div>
    ${stepsHtml}
    ${clue.stake ? `<div class="eyon-clue-stake"><span class="eyon-clue-label">可期印证</span><p>${esc(clue.stake)}</p></div>` : ''}
    ${actionsHtml}
  </article>`;
}
