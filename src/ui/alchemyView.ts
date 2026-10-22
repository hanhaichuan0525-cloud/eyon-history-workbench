import type { AlchemyArtifactView, AlchemyCollection, AlchemyPrices, AlchemySnapshot } from '../alchemy/contracts.ts';
import type { AlchemyDocument } from '../alchemy/model.ts';
import type { AlchemyProvenance } from '../alchemy/provenance.ts';
import { hasStructuredDossier } from '../alchemy/dossierReview.ts';
import { renderHuntDossier } from './alchemyDossier.ts';
import { renderShadowTree } from './shadowTree.ts';
import { ALCHEMY_TIER_LABELS } from './alchemyLabels.ts';

export type AlchemyTab = 'materials' | 'craft' | 'archive';
export interface AlchemyDraft {
  collectionKey: string;
  chainIds: string[];
  kind: 'event' | 'monster';
  tier: number;
  historicalPreference: string;
}

export { ALCHEMY_TIER_LABELS };
export const ALCHEMY_STATE_LABELS: Record<AlchemyArtifactView['state'], string> = {
  unpaid: '待启用', ready: '待启用', pending: '待正文确认', active: '进行中', completed: '已完成', failed: '已失败', abandoned: '已放弃', 'outside-history': '未在挑战历史中', invalid: '进程信号异常',
};
export function initialAlchemyDraft(): AlchemyDraft {
  return { collectionKey: '', chainIds: [], kind: 'event', tier: 1, historicalPreference: '' };
}
export function alchemyQuote(prices: AlchemyPrices | undefined, draft: Pick<AlchemyDraft, 'kind' | 'tier'>): number | null {
  const value = draft.kind === 'event' ? prices?.event : prices?.monster[draft.tier - 1];
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 1_000_000 ? value : null;
}
export function toggleAlchemyChain(selected: string[], id: string, checked: boolean): string[] {
  if (!checked) return selected.filter(item => item !== id);
  return selected.includes(id) || selected.length >= 3 ? selected : [...selected, id];
}
export function reconcileAlchemyDraft(draft: AlchemyDraft, collections: AlchemyCollection[]): AlchemyDraft {
  const collection = collections.find(item => item.key === draft.collectionKey);
  if (!collection) return { ...draft, collectionKey: collections[0]?.key ?? '', chainIds: [] };
  const valid = new Set(collection.chains.map(chain => chain.id));
  return { ...draft, chainIds: [...new Set(draft.chainIds)].filter(id => valid.has(id)).slice(0, 3) };
}
export function alchemyCraftBlocker(snapshot: AlchemySnapshot | null, draft: AlchemyDraft): string {
  if (!snapshot) return '炼金服务尚未就绪';
  if (snapshot.busy) return '上一项操作还在进行';
  const collection = snapshot.collections.find(item => item.key === draft.collectionKey);
  if (!collection) return '先收藏一份楼层或传记';
  if (!collection.chains.length) return '先提取这份材料中的因果链';
  if (!draft.chainIds.length || draft.chainIds.length > 3) return '选择 1—3 条因果链';
  if (draft.chainIds.some(id => !collection.chains.some(chain => chain.id === id))) return '所选因果链已经变化，请重新选择';
  const quote = alchemyQuote(snapshot.prices, draft);
  if (quote === null) return '当前报价不可用';
  return '';
}
import { escapeAlchemyText } from './alchemyEscape.ts';
export { escapeAlchemyText };
const e = escapeAlchemyText;
const paragraph = (title: string, value: string) => `<section class="reading-section"><h3>${e(title)}</h3><p class="alchemy-prose">${e(value)}</p></section>`;

export function renderAlchemyProvenance(provenance?: AlchemyProvenance): string {
  const labels = { current: '当前史料', stale: '旧史料', unbound: '未绑定' } as const;
  const status = provenance?.status ?? 'unbound';
  const refs = provenance?.refs ?? [];
  return `<details class="material-provenance"><summary>既有因果引用 ${refs.length} 条 · ${labels[status]}</summary><p class="quiet">${status === 'current' ? '引用与当前历史对应；收藏仍只是炼金材料，不会自动写成新史实' : status === 'stale' ? '部分引用已成为旧史料，仍可作为创作材料，不代表当前事实' : '没有确认到当前历史引用，仍可正常使用收藏原文进行创作'}</p>${refs.length ? `<ul>${refs.map(ref => `<li><strong>${labels[ref.status]}</strong> · ${e(ref.claim)}<small class="quiet"> · 历史修订 ${e(ref.revision)}</small></li>`).join('')}</ul>` : ''}${provenance?.warnings.map(warning => `<p class="quiet">${e(warning)}</p>`).join('') ?? ''}</details>`;
}

export function renderAlchemyTree(collection: AlchemyCollection, selected: string[], opened: ReadonlySet<string>, locked: boolean): string {
  return renderShadowTree(collection, selected, opened, locked);
}

/** Plain text only: model documents never become markup, templates, URLs or event handlers. */
export function renderAlchemyDocument(document: AlchemyDocument): string {
  if (document.kind === 'event') {
    return `${paragraph('故事引子', document.hook)}<h3>事件链 · ${document.nodes.length} 个关口</h3><ol class="event-path">${document.nodes.map(node => `<li><h4>${e(node.title)} <span class="quiet">${{ continue: '继续', completed: '完成', failed: '失败' }[node.outcome]}</span></h4><p class="alchemy-prose">${e(node.content)}</p><details><summary>查看触发条件</summary><p>${e(node.condition)}</p><p class="quiet">前置：${node.requires.length ? node.requires.map(e).join('、') : '无'} · 排除：${node.excludes.length ? node.excludes.map(e).join('、') : '无'}</p></details></li>`).join('')}</ol>`;
  }
  // 含历史债／收束抉择的新卷宗走三屏版式；早期卷宗保持原版式，既有存档观感不变。
  if (hasStructuredDossier(document)) return renderHuntDossier(document);
  const historicalTime = document.time.trim().startsWith(document.era.trim()) ? document.time : `${document.era} · ${document.time}`;
  const profile = document.profile;
  return `<div class="hunt-dossier" data-tier="${document.tier}"><header class="hunt-brief"><div class="hunt-seal" aria-hidden="true">${['I', 'II', 'III', 'IV', 'V', 'VI'][document.tier - 1]}</div><div><p class="hunt-rank">${e(ALCHEMY_TIER_LABELS[document.tier - 1])} · ${['普通', '中坚', '精英', '史诗', '传说', '神话'][document.tier - 1]}</p>${profile ? `<p class="hunt-species">${e(profile.species)} · ${e(profile.identity)}</p>` : ''}<p class="alchemy-prose">${e(document.hook)}</p></div></header><dl class="history-anchor"><div><dt>追索时刻</dt><dd>${e(historicalTime)}</dd></div><div><dt>出没地点</dt><dd>${e(document.location)}</dd></div></dl><section class="hunt-objective"><h3>狩猎目标</h3><p class="alchemy-prose">${e(document.objective)}</p></section><div class="hunt-grid">${profile ? paragraph('追索征兆', profile.signs) + paragraph('性情与偏好', profile.temperament) : ''}${paragraph('形貌特征', document.appearance)}${paragraph('栖息与习性', document.behavior)}${profile ? paragraph('来历', profile.background) + paragraph('破绽与准备', profile.weakness) : ''}</div><section class="hunt-abilities"><h3>能力与应对</h3>${document.abilities.map((ability, index) => `<article class="hunt-ability"><div class="ability-title"><span aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><h4>${e(ability.name)}</h4></div><p class="alchemy-prose">${e(ability.effect)}</p><div class="hunt-counter"><strong>应对窗口</strong><p class="alchemy-prose">${e(ability.counterplay)}</p></div></article>`).join('')}</section><div class="hunt-grid">${document.equipment.length ? paragraph('携带器物', document.equipment.join('\n')) : ''}${paragraph('胜败判据', `取胜：${document.victoryCondition}\n失利：${document.defeatConsequence}`)}</div><section class="hunt-rewards"><div class="section-heading"><h3>条件战利品</h3><span class="quiet">需在故事中实际取得</span></div>${document.rewards.map(reward => `<article class="hunt-reward"><div><span class="reward-quality">${e(reward.quality)}</span><h4>${e(reward.name)}</h4></div><p class="alchemy-prose">${e(reward.description)}</p><p class="reward-condition">获得条件：${e(reward.condition)}</p></article>`).join('')}</section><details class="hunt-history"><summary>历史落点说明</summary><p class="alchemy-prose">${e(document.historyFit)}</p></details></div>`;
}
