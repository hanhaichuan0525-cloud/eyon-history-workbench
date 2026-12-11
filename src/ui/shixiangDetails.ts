import { normalizeCustomCadence, SHIXIANG_CUSTOM_CADENCES } from '../alchemy/shixiangAxes.ts';
import type { ShixiangCreatureDossier, ShixiangCustomDossier, ShixiangDocument, ShixiangFaithDossier, ShixiangItemSpecs, ShixiangOrganizationDossier, ShixiangPersonProfile, ShixiangPlaceDossier, ShixiangPlaceTenure, ShixiangRitualSpecs } from '../alchemy/shixiangModel.ts';
import { SHIXIANG_QUALITY_LABELS, type ShixiangDisplayQuality } from '../alchemy/shixiangRecipe.ts';
import type { ShixiangExhibit } from '../alchemy/shixiangRepository.ts';
import { compareRedemptionTimes } from '../core/historicalRedemption.ts';
import { parseWorldTime } from '../retrieval/temporal.ts';
import { escapeAlchemyText as e } from './alchemyEscape.ts';

/** 格式化事相分类角标，民俗固定呈现「民俗 · 内容大类 · 性质」并兼容旧档。 */
export function shixiangClassification(item: ShixiangExhibit, limit?: number): string {
  const form = item.control.form;
  const subtypes = item.document.subtypes.slice(0, limit);
  if (form === '民俗') {
    const cadence = normalizeCustomCadence(item.draw?.custom?.cadence)
      ?? item.document.subtypes.map(normalizeCustomCadence).find(Boolean);
    const category = item.draw?.custom?.category?.trim()
      || item.document.subtypes
        .map(entry => normalizeCustomCadence(entry) ?? entry.trim())
        .find(entry => Boolean(entry) && entry !== form && entry !== cadence && !SHIXIANG_CUSTOM_CADENCES.some(cad => cad === entry));
    const tail = [...(category ? [category] : []), ...(cadence ? [cadence] : [])];
    return [form, ...(limit !== undefined ? tail.slice(0, limit) : tail)].join(' · ');
  }
  return [form, ...subtypes].join(' · ');
}

export interface LedgerFactItem {
  label: string;
  value: string;
  tone?: 'seal' | 'grey';
}

export interface ParsedVersionRole {
  role: 'original' | 'variant' | 'fake' | 'uncertain' | 'node';
  badge: string;
}

export interface AppraisalComparison {
  genuine: string[];
  counterfeit: string[];
  notes: string[];
}

export interface ParsedRelationshipCard {
  name: string;
  role: string;
  tone: 'kin' | 'ally' | 'rival' | 'patron' | 'neutral';
  detail: string;
}

export const DOSSIER_KEY_LABELS: Record<string, string> = {
  name: '名称',
  trigger: '触发条件',
  effect: '作用',
  limit: '限制',
  title: '标题',
  actor: '行动者',
  action: '动作',
  condition: '条件',
  species: '种族',
  gender: '性别',
  ageAtAnchor: '年龄',
  lifeTier: '生命层级',
  detail: '差异',
};

/** 递归将任意档案值转为可阅读文本，用于缺省字段与列表项回落显示。 */
export function dossierText(value: unknown): string {
  if (value == null || value === '') return '';
  if (Array.isArray(value)) return value.map(dossierText).filter(Boolean).join('；');
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => {
        const text = dossierText(item);
        return text ? `${DOSSIER_KEY_LABELS[key] ?? key}：${text}` : '';
      })
      .filter(Boolean)
      .join('；');
  }
  return String(value);
}

function formatDisplayFactValue(label: string, raw: string): string {
  if (label === '参考估值') {
    return raw.replace(/\b(\d{5,})(?=\s*Z\b)/gu, (_, digits: string) => Number(digits).toLocaleString('en-US'));
  }
  return raw;
}

/** 渲染双栏细线账簿事实格，短项成对并排、长项自动通栏。 */
export function renderLedgerFacts(items: LedgerFactItem[], extraClass = ''): string {
  if (!items.length) return '';
  const prepared = items.map(item => {
    const value = formatDisplayFactValue(item.label, item.value.trim());
    const wide = [...value].length > 20 || /[；;\n]/u.test(value);
    return { ...item, value, wide };
  });
  let compactRun = 0;
  for (let i = 0; i < prepared.length; i++) {
    if (!prepared[i]!.wide) {
      compactRun++;
    } else {
      if (compactRun % 2 === 1) prepared[i - 1]!.wide = true;
      compactRun = 0;
    }
  }
  if (compactRun % 2 === 1) prepared[prepared.length - 1]!.wide = true;
  const rows = prepared.map(item => {
    const classes = [
      item.wide ? 'is-wide' : 'is-compact',
      item.tone === 'seal' ? 'sx-item-fact--seal' : item.tone === 'grey' ? 'sx-item-fact--grey' : '',
    ].filter(Boolean).join(' ');
    return `<div class="${classes}"><dt>${e(item.label)}</dt><dd>${e(item.value)}</dd></div>`;
  }).join('');
  return `<dl class="sx-person-facts${extraClass ? ` ${extraClass}` : ''}">${rows}</dl>`;
}

function customHistorySpan(annals: ShixiangExhibit['document']['annals']): string {
  const records = annals.filter(node => node.stage !== 'legacy');
  const origin = records.find(node => node.stage === 'origin') ?? records[0];
  const terminal = [...records].reverse().find(node => node.stage === 'end' || node.stage === 'last-record') ?? records.at(-1);
  const start = origin?.start || origin?.period;
  const end = terminal?.end || terminal?.start || terminal?.period;
  if (!start || !end) return '待考';
  if (start === end) return start;
  const from = parseWorldTime(start);
  const to = parseWorldTime(end);
  const years = from.era === to.era && from.era && from.year !== null && to.year !== null ? to.year - from.year : 0;
  return `${start} 至 ${end}${years > 0 ? ` · 约 ${years} 年` : ''}`;
}

export function renderCustomSnapshotHtml(item: ShixiangExhibit): string {
  const { intro, annals, subtypes } = item.document;
  const dossier = item.document.dossier as ShixiangCustomDossier;
  const cadence = normalizeCustomCadence(item.draw?.custom?.cadence) ?? subtypes.map(normalizeCustomCadence).find(Boolean);
  const facts = renderLedgerFacts([
    { label: '存续方式', value: cadence ?? '待考' },
    { label: '流传状态', value: dossier.circulationStatus ?? '待考' },
    { label: '实行人群', value: dossierText(dossier.participants).trim() || '待考' },
    { label: '流传范围', value: dossierText(dossier.placeScope).trim() || '待考' },
    { label: '实行时机', value: dossierText(dossier.occasion).trim() || '待考' },
    { label: '历史跨度', value: customHistorySpan(annals) },
  ], 'sx-custom-facts');
  const gathering = dossier.gathering;
  const gatheringFacts = gathering ? [
    { label: '聚集人数', value: gathering.attendance },
    { label: '聚集地点', value: gathering.location },
    { label: '单次时长', value: gathering.duration },
  ].flatMap(({ label, value }) => value ? [{ label, value }] : []) : [];
  return `<section class="sx-person-snapshot sx-person-snapshot--header sx-custom-snapshot" aria-label="习俗性质">
    <div class="sx-snapshot-head"><h2>习俗性质</h2></div>
    ${intro.trim() ? `<p class="sx-custom-intro">${e(intro)}</p>` : ''}
    ${facts}
    ${gatheringFacts.length ? `<div class="sx-custom-gathering"><h3>聚集活动</h3><dl class="sx-person-facts sx-custom-gathering-facts">${gatheringFacts.map(({ label, value }) =>
      `<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl></div>` : ''}
  </section>`;
}

export function renderCustomDimensionsHtml(item: ShixiangExhibit): string {
  const dossier = item.document.dossier as ShixiangCustomDossier;
  const icons: Record<'impact' | 'shaping' | 'opportunity', string> = {
    impact: '<svg class="sx-inline-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="2" fill="currentColor"/><circle cx="8" cy="8" r="5" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2 1.8"/></svg>',
    shaping: '<svg class="sx-inline-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="5.5" cy="6.2" r="2" stroke="currentColor" stroke-width="1.15"/><circle cx="10.5" cy="6.2" r="2" stroke="currentColor" stroke-width="1.15"/><path d="M2.8 12.5c.5-1.8 2-2.6 3.7-2.6m6.7 2.6c-.5-1.8-2-2.6-3.7-2.6" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/></svg>',
    opportunity: '<svg class="sx-inline-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2.2 9.4 6.6 13.8 8 9.4 9.4 8 13.8 6.6 9.4 2.2 8 6.6 6.6Z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>',
  };
  const rows = ([
    ['impact', '影响范围', dossier.impactScale],
    ['shaping', '群体变化', dossier.groupShaping],
    ['opportunity', '可探索', dossier.userOpportunities],
  ] as const).flatMap(([key, label, list]) => {
    if (!Array.isArray(list)) return [];
    const phrases = [...new Set(list.map(entry => dossierText(entry).trim()).filter(Boolean))].slice(0, 4);
    if (!phrases.length) return [];
    return `<div class="sx-custom-dim-row" data-dim="${key}"><dt>${icons[key]}${e(label)}</dt><dd>${e(phrases.join(' · '))}</dd></div>`;
  });
  if (!rows.length) return '';
  return `<section class="sx-person-module sx-custom-dimensions"><h2>影响与契机</h2><dl class="sx-custom-dim-list">${rows.join('')}</dl></section>`;
}

export function renderCustomBenefitHtml(item: ShixiangExhibit): string {
  const { groupBenefit } = item.document.dossier as ShixiangCustomDossier;
  if (!groupBenefit) return '';
  const status = groupBenefit.kind === 'status';
  const fields: LedgerFactItem[] = [
    { label: '受益对象', value: groupBenefit.recipients },
    { label: '触发条件', value: groupBenefit.trigger },
  ];
  if (status) {
    fields.push({ label: '持续时间', value: groupBenefit.duration });
    if (groupBenefit.stacks !== undefined) fields.push({ label: '层数', value: String(groupBenefit.stacks) });
  }
  if (groupBenefit.limit) fields.push({ label: '限制', value: groupBenefit.limit });
  return `<section class="sx-person-module sx-custom-benefit"><h2>群体增益</h2>
    <div class="sx-person-entry sx-person-entry--gear sx-item-feature-card" data-quality="${e(item.control.quality)}">
      <h3><span>${e(groupBenefit.name)}</span><small class="sx-entry-quality">${status ? '状态增益' : '情境效果'}</small></h3>
      <p>${e(groupBenefit.effect)}</p>
      ${renderLedgerFacts(fields, 'sx-custom-facts sx-detail-ledger')}
    </div>
  </section>`;
}

export function renderCustomLegacyNotes(item: ShixiangExhibit): string {
  const { dossier } = item.document;
  const lastRecord = dossierText(dossier.currentPractice).trim();
  const oldNotes = ([
    ['不同做法', dossier.variants],
    ['破例条件', dossier.exceptions],
  ] as const).map(([label, value]) => {
    if (!Array.isArray(value)) return '';
    const entries = value.map(entry => dossierText(entry).trim()).filter(Boolean);
    if (!entries.length) return '';
    return `<h4>${label}</h4><ul>${entries.map(entry => `<li>${e(entry)}</li>`).join('')}</ul>`;
  }).join('');
  return `${lastRecord ? `<h4>最后确证</h4><p>${e(lastRecord)}</p>` : ''}${oldNotes}`;
}

export function renderRitualSnapshotHtml(item: ShixiangExhibit): string {
  const intro = item.document.intro.trim();
  const purpose = dossierText(item.document.dossier.purpose).trim();
  if (!intro && !purpose) return '';
  return `<section class="sx-person-snapshot sx-person-snapshot--header sx-ritual-snapshot" aria-label="仪式概述">
    <div class="sx-snapshot-head"><h2>仪式概述</h2></div>
    <p class="sx-ritual-copy">${e(intro || purpose)}</p>
    ${intro && purpose && purpose !== intro ? renderLedgerFacts([{ label: '仪式目的', value: purpose }]) : ''}
  </section>`;
}

type RitualSpecKey = Exclude<keyof ShixiangRitualSpecs, 'reductions'>;

const RITUAL_SPEC_ROWS: readonly [RitualSpecKey, string, RegExp][] = [
  ['tier', '效果档位', /^(?:(?:效果档位|档位)\s*(?:[:：为]\s*)?|(?=(?:[IV]{1,4}|[ⅠⅡⅢⅣⅤⅥⅦ])\s*(?:普通|优良|稀有|史诗|传说|神话|神祇)))/u],
  ['baseDC', '基准检定', /^(?:基础检定|基准检定|基础(?=\s*DC)|检定\s*[:：])\s*(?:[:：为]\s*)?/u],
  ['resourceCost', '资源需求', /^(?:资源需求|总需求|总消耗|(?=(?:非战斗)?基础需求))\s*(?:[:：为]\s*)?/u],
  ['range', '作用范围', /^(?:作用范围|范围)\s*(?:[:：为]\s*)?/u],
  ['duration', '有效时长', /^(?:持续时间|持续时长|有效时长|持续)\s*(?:[:：为]\s*)?/u],
  ['complexity', '结构复杂度', /^(?:结构复杂度|复杂度|(?=C[0-3]\s))\s*(?:[:：为]\s*)?/u],
  ['coreAttr', '核心属性', /^核心属性\s*(?:[:：为]\s*)?/u],
  ['prepTime', '准备耗时', /^准备(?:耗时|时间)?\s*(?:[:：为]\s*)?/u],
];

function readLegacyRitualSpecs(requirements: string): { requirements: string; specs: ShixiangRitualSpecs } {
  const marker = /(^|[。；;\n])\s*(?:仪式)?规格\s*(?:为|[:：])\s*/u.exec(requirements);
  const specs: ShixiangRitualSpecs = {};
  if (!marker) return { requirements, specs };

  const before = requirements.slice(0, marker.index + marker[1]!.length).trim();
  const remainder = requirements.slice(marker.index + marker[0].length);
  const clauses: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < remainder.length; index++) {
    const character = remainder[index]!;
    if ('（('.includes(character)) depth++;
    if ('）)'.includes(character)) depth = Math.max(0, depth - 1);
    if (!depth && '，,、；;。\n'.includes(character)) {
      clauses.push(remainder.slice(start, index));
      start = index + 1;
    }
  }
  clauses.push(remainder.slice(start));
  const notes: string[] = [];
  for (const raw of clauses) {
    const clause = raw.trim();
    if (!clause) continue;
    const row = RITUAL_SPEC_ROWS.find(([, , prefix]) => prefix.test(clause));
    if (row && !specs[row[0]]) specs[row[0]] = clause.replace(row[2], '').trim();
    else notes.push(clause);
  }
  return Object.values(specs).some(Boolean) ? { specs, requirements: [before, notes.join('，')].filter(Boolean).join('\n') } : { requirements, specs };
}

function renderRitualSupplyList(label: string, raw: unknown, consumed = false): string {
  const entries = (Array.isArray(raw) ? raw : [raw]).flatMap(entry => {
    const supply: Record<string, unknown> = entry && typeof entry === 'object' && !Array.isArray(entry)
      ? entry as Record<string, unknown> : { name: entry };
    const name = dossierText(supply.name).trim();
    if (!name) return [];
    const quantity = dossierText(supply.quantity).trim();
    const valuation = dossierText(supply.valuation).trim();
    const quality = supply.quality as ShixiangDisplayQuality;
    const grade = Object.hasOwn(SHIXIANG_QUALITY_LABELS, quality) ? SHIXIANG_QUALITY_LABELS[quality] : '';
    return [`<li${grade ? ` data-quality="${e(quality)}"` : ''}>
      <div><span class="sx-ritual-supply-name">${e(name)}</span>${quantity ? `<span class="sx-ritual-supply-quantity">${e(quantity)}</span>` : ''}</div>
      ${grade || valuation ? `<div class="sx-ritual-supply-meta">${grade ? `<span class="sx-ritual-supply-grade">${e(grade)}</span>` : ''}${valuation ? `<span class="sx-ritual-supply-value">估价 ${e(valuation)}</span>` : ''}</div>` : ''}
    </li>`];
  });
  return entries.length ? `<section class="sx-ritual-kit${consumed ? ' is-consumed' : ''}"><h3>${e(label)}</h3><ul class="sx-ritual-inventory" role="list">${entries.join('')}</ul></section>` : '';
}

export function renderRitualModulesHtml(item: ShixiangExhibit): string {
  const { dossier } = item.document;
  const { requirements, specs: legacySpecs } = readLegacyRitualSpecs(dossierText(dossier.requirements).trim());
  const specs = (dossier.specs ?? {}) as ShixiangRitualSpecs;
  const specRows = RITUAL_SPEC_ROWS.flatMap(([key, label], index) => {
    const stored = dossierText(specs[key]).trim() || legacySpecs[key];
    const value = key === 'baseDC' ? stored?.replace(/(\bDC\s*\d+)\s*(?:（[^（）]*）|\([^()]*\))/giu, '$1') : stored;
    if (!value) return [];
    const parts = value.split(/(\bDC\s*\d+|\d[\d,.，]*\s*(?:HP|MP|SP)\b)/iu);
    return [`<div class="sx-ritual-spec${index < 3 ? ' is-key' : ''}"><dt>${e(label)}</dt><dd>${parts.map((part, i) => i % 2 ? `<strong>${e(part)}</strong>` : e(part)).join('')}</dd></div>`];
  }).join('');
  const supplies = [
    renderRitualSupplyList('专用器具', dossier.tools),
    renderRitualSupplyList('消耗材料', dossier.consumed, true),
  ].join('');
  const reductions = (Array.isArray(specs.reductions) ? specs.reductions : [specs.reductions])
    .map(entry => dossierText(entry).trim()).filter(Boolean);
  const preparation = detailSection('施行准备', [
    specRows ? `<dl class="sx-ritual-specs" aria-label="仪式规格">${specRows}</dl>` : '',
    requirements ? `<div class="sx-ritual-prerequisite"><h3>施行前提</h3><p class="sx-ritual-copy">${e(requirements)}</p></div>` : '',
    supplies ? `<div class="sx-ritual-preparation">${supplies}</div>` : '',
    reductions.length ? `<div class="sx-ritual-kit is-reduction"><h3>可用减负</h3><ul class="sx-ritual-supplies" role="list">${reductions.map(entry => `<li class="sx-tag-pill">${e(entry)}</li>`).join('')}</ul></div>` : '',
  ]);

  const steps = (Array.isArray(dossier.steps) ? dossier.steps : []).map(raw => {
    const step: Record<string, unknown> = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : { action: raw };
    return {
      title: dossierText(step.title).trim(), actor: dossierText(step.actor).trim(),
      action: dossierText(step.action).trim(), condition: dossierText(step.condition).trim(),
    };
  }).filter(step => step.title || step.actor || step.action || step.condition);
  const flow = steps.map(({ title, actor, action, condition }, index) => `<li class="sx-ritual-step">
    <div class="sx-ritual-rail" aria-hidden="true"><span class="sx-ritual-ring">${String(index + 1).padStart(2, '0')}</span>${index < steps.length - 1 ? '<span class="sx-ritual-arrow"></span>' : ''}</div>
    <div class="sx-ritual-step-card">
      <div class="sx-ritual-step-heading"><h3>${e(title || `第 ${index + 1} 步`)}</h3>${actor ? `<span class="sx-tag-pill sx-ritual-actor">${e(actor)}</span>` : ''}</div>
      ${action ? `<p class="sx-ritual-copy">${e(action)}</p>` : ''}
      ${condition ? `<p class="sx-ritual-condition"><strong>成立条件</strong>${e(condition)}</p>` : ''}
    </div>
  </li>`).join('');

  const result = dossierText(dossier.result).trim();
  const risks = [
    { key: 'failure', label: '失败后果', value: dossierText(dossier.failure).trim() },
    { key: 'interruption', label: '中途打断', value: dossierText(dossier.interruption).trim() },
    { key: 'witness', label: '见证与留痕', value: dossierText(dossier.witnessRules).trim() },
  ].filter(({ value }) => value).map(({ key, label, value }) =>
    `<div class="sx-ritual-risk" data-risk="${key}"><dt>${label}</dt><dd class="sx-ritual-copy">${e(value)}</dd></div>`).join('');
  const outcome = detailSection('结果与风险', [
    result ? `<div class="sx-ritual-result"><h3>施行效果</h3><p class="sx-ritual-copy">${e(result)}</p></div>` : '',
    risks ? `<dl class="sx-ritual-risks">${risks}</dl>` : '',
  ]);
  return `${preparation}${flow ? detailSection('施行步骤', [`<ol class="sx-ritual-flow" role="list">${flow}</ol>`]) : ''}${outcome}`;
}

export function renderFaithSnapshotHtml(item: ShixiangExhibit): string {
  const intro = item.document.intro.trim();
  if (!intro) return '';
  return `<section class="sx-person-snapshot sx-person-snapshot--header sx-faith-snapshot" aria-label="信仰概览"><div class="sx-snapshot-head"><h2>信仰概览</h2></div><p class="sx-ritual-copy">${e(intro)}</p></section>`;
}

export function renderFaithOverviewHtml(item: ShixiangExhibit): string {
  const dossier = item.document.dossier as ShixiangFaithDossier;
  const beliefs = (Array.isArray(dossier.centralBelief) ? dossier.centralBelief : [dossier.centralBelief])
    .map(value => dossierText(value).trim()).filter(Boolean);
  const doctrineBody = beliefs.length === 1
    ? `<p class="sx-faith-doctrine">${e(beliefs[0])}</p>`
    : beliefs.length
      ? `<ul class="sx-faith-doctrine" role="list">${beliefs.map(belief => `<li>${e(belief)}</li>`).join('')}</ul>`
      : '';
  const doctrine = detailSection('核心教义', [
    doctrineBody ? `<div class="sx-faith-plaque">${doctrineBody}</div>` : '',
  ]);
  const profile = dossier.objectProfile;
  const objectName = profile?.name || dossier.objectOfFaith;
  const objectIcon = '<svg class="sx-org-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2v2.4M8 11.6V14M2 8h2.4M11.6 8H14M8 5.2 10.8 8 8 10.8 5.2 8Z" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/></svg>';
  const object = detailSection('信奉对象', [
    objectName ? `<p class="sx-faith-object-title">${objectIcon}<strong>${e(objectName)}</strong>${profile?.category ? `<span>${e(profile.category)}</span>` : ''}</p>` : '',
    renderLedgerFacts((profile?.facts ?? []).map(({ label, value }) => ({ label, value })), 'sx-faith-facts'),
  ]);
  const hasHolySite = Boolean(dossier.holySite?.location?.trim());
  const siteGlyph = hasHolySite
    ? '<div class="sx-faith-site-bar"><span class="sx-faith-site-kicker">圣地辐射 · 信众脉络</span><svg class="sx-faith-site-glyph" viewBox="0 0 72 28" fill="none" aria-hidden="true"><circle cx="36" cy="14" r="3" fill="currentColor"/><circle cx="36" cy="14" r="8" stroke="currentColor" stroke-width="1" stroke-dasharray="2 2"/><circle cx="36" cy="14" r="13" stroke="currentColor" stroke-width="0.9" opacity="0.55"/><path d="M8 14h13M51 14h13" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2 2" opacity="0.6"/></svg></div>'
    : '';
  const setting = detailSection(hasHolySite ? '信众与圣地' : '信众与规模', [
    siteGlyph,
    renderLedgerFacts([
      { label: '信众', value: dossier.congregation?.audience ?? '' },
      { label: '规模', value: dossier.congregation?.scale ?? '' },
      { label: '分布', value: dossier.congregation?.distribution || dossier.spread || '' },
      { label: '圣地位置', value: dossier.holySite?.location ?? '' },
      { label: '圣地意义', value: dossier.holySite?.significance ?? '' },
      { label: '信奉方式', value: dossier.practice ?? '' },
    ].filter(({ value }) => value.trim()), 'sx-faith-facts'),
  ]);
  return `${doctrine || object ? `<div class="sx-faith-overview">${doctrine}${object}</div>` : ''}${setting}`;
}

export function renderFaithLegacyNotes(item: ShixiangExhibit): string {
  const { authority, dailyLife, branches, disputes } = item.document.dossier as ShixiangFaithDossier;
  const legacy = [authority, ...(branches ?? []), ...(disputes ?? []), dailyLife]
    .map(value => dossierText(value).trim()).filter(Boolean);
  return legacy.length ? `<details class="sx-person-module sx-faith-legacy"><summary>旧档补记</summary><ul>${legacy.map(value => `<li>${e(value)}</li>`).join('')}</ul></details>` : '';
}

export function renderOrganizationSnapshotHtml(item: ShixiangExhibit): string {
  const dossier = item.document.dossier as ShixiangOrganizationDossier;
  const origin = item.document.annals.find(node => node.stage === 'origin') ?? item.document.annals[0];
  const facts = [
    { label: '成立时地', value: [origin?.start || origin?.period, origin?.place].filter(Boolean).join(' · ') },
    { label: '组织规模', value: dossier.scale },
    { label: '存续状态', value: dossier.currentStatus },
  ].flatMap(({ label, value }) => value?.trim() ? [{ label, value }] : []);
  return `<section class="sx-person-snapshot sx-person-snapshot--header sx-organization-snapshot" aria-label="组织概览">
    <div class="sx-snapshot-head"><h2>组织概览</h2></div>
    <p class="sx-organization-purpose">${e(dossier.purpose)}</p>
    ${renderLedgerFacts(facts)}
  </section>`;
}

function splitNamedClause(raw: string): { name: string; detail: string } | null {
  const match = raw.match(/^([^:：\n]{1,22})\s*[:：]\s*(.+)$/u);
  if (!match) return null;
  const name = match[1]!.trim();
  const detail = match[2]!.trim();
  return name && detail ? { name, detail } : null;
}

type OrgRelationTone = 'ally' | 'mixed' | 'wary' | 'hostile' | 'neutral';

function classifyOrgRelation(text: string): { tone: OrgRelationTone; label: string } {
  if (/敌对|宿敌|仇敌|死敌|清剿|围剿|讨伐|追杀|通缉|水火不容|交战|势不两立/u.test(text)) {
    return { tone: 'hostile', label: '敌对' };
  }
  const hasAlly = /敬重|庇护|盟友|同盟|伙伴|协助|支持|信赖|合作|友好|亲近|互助|贸易/u.test(text);
  const hasWary = /戒备|警惕|提防|摩擦|试探|冷淡|疏远|保留|分歧|观望|猜忌/u.test(text);
  if (hasAlly && hasWary) return { tone: 'mixed', label: '竞合' };
  if (hasWary) return { tone: 'wary', label: '戒备' };
  if (hasAlly) return { tone: 'ally', label: '交好' };
  return { tone: 'neutral', label: '往来' };
}

function renderOrgRelationGlyph(tones: readonly OrgRelationTone[]): string {
  const count = Math.min(tones.length, 6);
  if (count < 2) return '';
  const cx = 44;
  const cy = 24;
  const rx = 31;
  const ry = 17;
  const spokes = tones.slice(0, count).map((tone, index) => {
    const angle = (-Math.PI / 2) + (index * Math.PI * 2) / count;
    const x = +(cx + Math.cos(angle) * rx).toFixed(1);
    const y = +(cy + Math.sin(angle) * ry).toFixed(1);
    const dash = tone === 'wary' || tone === 'mixed' ? ' stroke-dasharray="2.4 2"' : tone === 'neutral' ? ' stroke-dasharray="1.2 2"' : '';
    return `<line class="sx-org-spoke is-${tone}" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"${dash}/><circle class="sx-org-node is-${tone}" cx="${x}" cy="${y}" r="3"/>`;
  }).join('');
  return `<svg class="sx-org-rel-glyph" viewBox="0 0 88 48" fill="none" aria-hidden="true">${spokes}<circle class="sx-org-hub" cx="${cx}" cy="${cy}" r="5.5"/><circle class="sx-org-hub-core" cx="${cx}" cy="${cy}" r="2"/></svg>`;
}

function renderOrganizationFeaturesHtml(dossier: ShixiangOrganizationDossier): string {
  const resources = (dossier.resources ?? []).map(value => value.trim()).filter(Boolean);
  const codes = (dossier.codes ?? []).map(value => value.trim()).filter(Boolean);
  const relations = (dossier.relations ?? []).map(value => value.trim()).filter(Boolean);
  const factions = (dossier.factions ?? []).map(value => value.trim()).filter(Boolean);
  const admission = dossierText(dossier.admission).trim();

  const resourcesHtml = resources.length
    ? `<section class="sx-org-panel is-resources"><div class="sx-org-panel-head"><h3><svg class="sx-org-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2.2" y="3.2" width="11.6" height="9.6" rx="1.6" stroke="currentColor" stroke-width="1.2"/><path d="M2.2 6.4h11.6M6 9.4h4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>组织资源</h3><span class="sx-org-count">${resources.length} 项</span></div><ol class="sx-org-inventory" role="list">${resources.map((value, index) => `<li><span class="sx-archive-index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><span>${e(value)}</span></li>`).join('')}</ol></section>`
    : '';

  const roman = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'];
  const codesHtml = codes.length
    ? `<section class="sx-org-panel is-codes"><div class="sx-org-panel-head"><h3><svg class="sx-org-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 2.5h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.2"/><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>成员约定</h3><span class="sx-org-count">${codes.length} 条</span></div><ol class="sx-org-codes" role="list">${codes.map((value, index) => {
      const forbid = /不可|严禁|不得|禁止|切忌|绝不|不准/u.test(value);
      const mandate = !forbid && /必须|一律|凡|须|务必|皆须|应当/u.test(value);
      const rule = forbid ? 'forbid' : mandate ? 'mandate' : 'clause';
      const badge = forbid ? '禁' : mandate ? '约' : (roman[index] ?? String(index + 1));
      return `<li data-rule="${rule}"><span class="sx-org-rule-stamp" aria-hidden="true">${badge}</span><span>${e(value)}</span></li>`;
    }).join('')}</ol></section>`
    : '';

  const parsedFactions = factions.map(raw => splitNamedClause(raw));
  const allFactionsNamed = factions.length >= 2 && parsedFactions.every(Boolean);
  const factionsHtml = factions.length
    ? `<section class="sx-org-panel is-factions"><div class="sx-org-panel-head"><h3><svg class="sx-org-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2.5v3.2M8 5.7 4 9.5v4M8 5.7l4 3.8v4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="4" cy="13.5" r="1.2" fill="currentColor"/><circle cx="12" cy="13.5" r="1.2" stroke="currentColor" stroke-width="1.1"/></svg>内部派系与关系</h3><span class="sx-org-count">${factions.length} 支</span></div>${allFactionsNamed && factions.length === 2
      ? `<div class="sx-org-factions-split"><article class="sx-org-faction is-primary"><h4><span class="sx-org-faction-mark" aria-hidden="true"></span>${e(parsedFactions[0]!.name)}</h4><p class="sx-ritual-copy">${e(parsedFactions[0]!.detail)}</p></article><div class="sx-org-faction-axis" aria-hidden="true"><span></span><svg viewBox="0 0 14 14" fill="none"><path d="M7 1.5 12.5 7 7 12.5 1.5 7Z" stroke="currentColor" stroke-width="1.1"/></svg><span></span></div><article class="sx-org-faction is-secondary"><h4><span class="sx-org-faction-mark" aria-hidden="true"></span>${e(parsedFactions[1]!.name)}</h4><p class="sx-ritual-copy">${e(parsedFactions[1]!.detail)}</p></article></div>`
      : allFactionsNamed
        ? `<div class="sx-org-factions-grid">${parsedFactions.map((entry, idx) => `<article class="sx-org-faction"><span class="sx-org-faction-num" aria-hidden="true">${String(idx + 1).padStart(2, '0')}</span><h4>${e(entry!.name)}</h4><p class="sx-ritual-copy">${e(entry!.detail)}</p></article>`).join('')}</div>`
        : `<ul class="sx-org-plain-list" role="list">${factions.map(value => `<li>${e(value)}</li>`).join('')}</ul>`
    }</section>`
    : '';

  const parsedRelations = relations.map(raw => {
    const named = splitNamedClause(raw);
    const toneInfo = classifyOrgRelation(named ? named.detail : raw);
    return { name: named?.name ?? '', detail: named?.detail ?? raw, ...toneInfo };
  });
  const toneSummary = (['ally', 'mixed', 'wary', 'hostile', 'neutral'] as const)
    .map(tone => {
      const count = parsedRelations.filter(item => item.tone === tone).length;
      if (!count) return '';
      const label = { ally: '交好', mixed: '竞合', wary: '戒备', hostile: '敌对', neutral: '往来' }[tone];
      return `<span class="sx-org-legend-item is-${tone}">${label} ${count}</span>`;
    }).filter(Boolean).join('');
  const relationsHtml = relations.length
    ? `<section class="sx-org-panel is-relations"><div class="sx-org-panel-head"><div class="sx-org-rel-title-wrap"><h3><svg class="sx-org-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="2.2" stroke="currentColor" stroke-width="1.2"/><circle cx="3" cy="4" r="1.3" stroke="currentColor" stroke-width="1.1"/><circle cx="13" cy="4" r="1.3" stroke="currentColor" stroke-width="1.1"/><circle cx="8" cy="13.5" r="1.3" stroke="currentColor" stroke-width="1.1"/><path d="M6.2 6.6 4.1 4.9M9.8 6.6l2.1-1.7M8 10.2v2" stroke="currentColor" stroke-width="1.1"/></svg>外部关系</h3>${toneSummary ? `<div class="sx-org-legend">${toneSummary}</div>` : ''}</div>${renderOrgRelationGlyph(parsedRelations.map(item => item.tone))}</div><ul class="sx-org-relations" role="list">${parsedRelations.map(item => `<li class="sx-org-relation-card" data-tone="${item.tone}">${item.name ? `<div class="sx-org-relation-head"><strong>${e(item.name)}</strong><span class="sx-org-relation-badge" data-tone="${item.tone}">${e(item.label)}</span></div>` : ''}<p class="sx-ritual-copy">${e(item.detail)}</p></li>`).join('')}</ul></section>`
    : '';

  const admissionHtml = admission
    ? `<div class="sx-org-admission"><div class="sx-org-admission-label"><svg class="sx-org-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="6.5" r="3.4" stroke="currentColor" stroke-width="1.2"/><path d="M6 9.5 5 13.8l3-1.4 3 1.4-1-4.3" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/></svg><span>加入方式</span><small>准入凭证</small></div><p class="sx-ritual-copy">${e(admission)}</p></div>`
    : '';

  const topPair = resourcesHtml || codesHtml ? `<div class="sx-org-top-pair">${resourcesHtml}${codesHtml}</div>` : '';
  return detailSection('组织特征', [topPair, factionsHtml, relationsHtml, admissionHtml]);
}

export function renderOrganizationModulesHtml(item: ShixiangExhibit): string {
  const dossier = item.document.dossier as ShixiangOrganizationDossier;
  const { membership, leadership } = dossier;
  const renderMetricStrip = (rows: Array<[string, unknown, string]>, kind: 'scale' | 'lineage') => {
    const entries = rows.flatMap(([label, raw, sub]) => {
      const value = dossierText(raw).trim();
      if (!value) return [];
      const wide = [...value].length > 18;
      return [`<div class="sx-org-metric${wide ? ' is-wide' : ''}"><dt>${e(label)}<span>${e(sub)}</span></dt><dd>${e(value)}</dd></div>`];
    });
    return entries.length ? `<dl class="sx-org-metrics is-${kind}">${entries.join('')}</dl>` : '';
  };
  const renderIconCards = (rows: Array<[string, unknown, string, boolean?]>) => {
    const entries = rows.flatMap(([label, raw, icon, anchor]) => {
      const value = dossierText(raw).trim();
      if (!value) return [];
      return [`<article class="sx-org-info-card${anchor ? ' is-anchor' : ''}"><h3>${icon}${e(label)}</h3><p class="sx-ritual-copy">${e(value)}</p></article>`];
    });
    return entries.length ? `<div class="sx-org-info-grid">${entries.join('')}</div>` : '';
  };
  const icon = (path: string) => `<svg class="sx-org-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">${path}</svg>`;
  const count = (amount: number | undefined, unit: string) => amount === undefined ? '' : `${amount} ${unit}`;

  const members = detailSection('成员与分工', [
    renderMetricStrip([
      ['成立时', membership?.foundingSize, '初建'],
      ['最大规模', membership?.peakSize, '极盛'],
      ['最后记录', membership?.latestSize, '末档'],
    ], 'scale'),
    renderIconCards([
      ['成员构成', membership?.composition, icon('<circle cx="6" cy="5.5" r="2" stroke="currentColor" stroke-width="1.2"/><circle cx="11" cy="6.2" r="1.6" stroke="currentColor" stroke-width="1.1"/><path d="M2.8 12.8c.5-2 2-3 3.8-3s3.2 1 3.7 3M10.5 9.8c1.2.2 2.2 1 2.7 2.4" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/>')],
      ['内部分工', dossier.structure, icon('<rect x="5.8" y="2.2" width="4.4" height="3" rx="0.8" stroke="currentColor" stroke-width="1.15"/><rect x="2" y="10.4" width="4" height="3" rx="0.8" stroke="currentColor" stroke-width="1.15"/><rect x="10" y="10.4" width="4" height="3" rx="0.8" stroke="currentColor" stroke-width="1.15"/><path d="M8 5.2v2.4M4 10.4V7.6h8v2.8" stroke="currentColor" stroke-width="1.15"/>')],
    ]),
  ]);

  const operations = detailSection('活动方式与据点', [renderIconCards([
    ['活动中心', dossier.headquarters, icon('<path d="M8 13.8s4.2-3.4 4.2-7a4.2 4.2 0 1 0-8.4 0c0 3.6 4.2 7 4.2 7Z" stroke="currentColor" stroke-width="1.2"/><circle cx="8" cy="6.8" r="1.4" fill="currentColor"/>'), true],
    ['活动范围', dossier.operatingArea, icon('<circle cx="8" cy="8" r="5.5" stroke="currentColor" stroke-width="1.15"/><path d="M2.8 8h10.4M8 2.5c1.6 1.6 2.2 3.5 2.2 5.5S9.6 11.9 8 13.5M8 2.5C6.4 4.1 5.8 6 5.8 8s.6 3.9 2.2 5.5" stroke="currentColor" stroke-width="1.05"/>')],
    ['活动方式', dossier.activityMode, icon('<path d="M3 4.5h10M3 8h7M3 11.5h10" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><circle cx="12" cy="8" r="1.4" stroke="currentColor" stroke-width="1.15"/>')],
    ['归属', dossier.affiliation, icon('<path d="M4 2.5v11M4 3.2h8l-1.8 2.6L12 8.4H4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>')],
  ])]);

  const leaders = ([
    ['创立者', leadership?.founder, 'founder'],
    ['现任首领', leadership?.currentLeader, 'current'],
    ['最后首领', leadership?.lastLeader, 'last'],
  ] as const).flatMap(([label, raw, role]) => {
    const value = dossierText(raw).trim();
    return value ? [`<div class="sx-org-leader" data-role="${role}"><dt><span class="sx-org-leader-mark" aria-hidden="true"></span>${label}</dt><dd>${e(value)}</dd></div>`] : [];
  });
  const command = detailSection('领导与传承', [
    renderMetricStrip([
      ['历任', count(leadership?.termCount, '任'), '任期'],
      ['交接', count(leadership?.successionCount, '次'), '更迭'],
      ['传承', count(leadership?.generationCount, '代'), '世系'],
    ], 'lineage'),
    leaders.length ? `<dl class="sx-org-leaders">${leaders.join('')}</dl>` : '',
    renderIconCards([
      ['决策方式', leadership?.governance, icon('<path d="M8 2.5v11M3.5 5.5h9M4.5 5.5 3 9.2h3L4.5 5.5Zm7 0-1.5 3.7h3L11.5 5.5ZM5.5 13.5h5" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>')],
    ]),
  ]);
  const features = renderOrganizationFeaturesHtml(dossier);
  return `${members}${operations}${command}${features}`;
}

/** 按句读标点提取短标签（例如人物喜好），超长整句保留原文不强拆。 */
export function extractShortChips(raw: unknown, maxChips = 8): string[] {
  const text = dossierText(raw).trim();
  if (!text) return [];
  const parts = text.split(/[、，,;；/|]+/u).map(part => part.trim().replace(/[。.]$/u, '')).filter(Boolean);
  if (parts.length < 2 || parts.some(part => [...part].length > 14)) return [];
  return parts.slice(0, maxChips);
}

/** 识别器物流变版本卡的谱系角色，用于在卡片上标记主次层级。 */
export function classifyVersionRole(name: string): ParsedVersionRole {
  const normalized = name.trim();
  if (/存疑|传闻|传说|孤说|疑/u.test(normalized)) return { role: 'uncertain', badge: '存疑 · 传闻' };
  if (/仿品|仿制|赝品|伪造|私仿|假/u.test(normalized)) return { role: 'fake', badge: '仿品 · 衍生赝作' };
  if (/改型|改制|改良|衍生|翻修|变体|现行制式/u.test(normalized)) return { role: 'variant', badge: '改型 · 衍生制式' };
  if (/原件|原型|初版|真品|本尊|初铸|初制/u.test(normalized)) return { role: 'original', badge: '原型 · 本件脉络' };
  return { role: 'node', badge: '流传版本' };
}

/** 将真伪辨识长段自动归并为「真品特征 vs 仿品破绽」对比表，无法分栏时退回清单。 */
export function splitAppraisalComparison(raw: unknown): AppraisalComparison {
  const text = dossierText(raw).trim();
  if (!text) return { genuine: [], counterfeit: [], notes: [] };
  const clauses = text.split(/[；;。\n]+/u).map(part => part.trim()).filter(Boolean);
  const genuine: string[] = [];
  const counterfeit: string[] = [];
  const notes: string[] = [];
  for (const clause of clauses) {
    const hasGen = /(?:真品|正品|真货|原件|官铸|原物)/u.test(clause);
    const hasFake = /(?:仿品|赝品|假货|伪品|私仿|次品|冒充)/u.test(clause);
    if (hasGen && hasFake) {
      const split = clause.split(/[，,]\s*(?=(?:而|但|至于|相反)?(?:市面上|大多)?(?:仿品|赝品|假货|伪品|私仿))/u);
      if (split.length >= 2) {
        genuine.push(split[0]!.trim());
        counterfeit.push(split.slice(1).join('，').trim());
        continue;
      }
      notes.push(clause);
    } else if (hasFake) {
      counterfeit.push(clause);
    } else if (hasGen) {
      genuine.push(clause);
    } else {
      notes.push(clause);
    }
  }
  return { genuine, counterfeit, notes };
}

/** 解析人物关键关系条（支持「姓名（关系）：说明」及自由散文回落）。 */
export function parsePersonRelationshipRow(raw: unknown): ParsedRelationshipCard {
  const text = dossierText(raw).trim();
  const match = text.match(/^([^（(—\-:：\n]{1,22})(?:[（(]([^）)\n]{1,18})[）)]|\s*[—\-]\s*([^:：\n]{1,18}))\s*(?:[:：,，]\s*(.*))?$/u);
  const name = match?.[1]?.trim() || '';
  const role = (match?.[2] || match?.[3] || '').trim();
  const detail = (match?.[4] ?? (match && !match[4] ? '' : text)).trim();
  const classifyRole = (hint: string): ParsedRelationshipCard['tone'] => {
    if (/仇|敌|通缉|追捕|宿敌|对头|猎杀|背叛/u.test(hint)) return 'rival';
    if (/师父|师傅|师徒|徒弟|学徒|同僚|同伴|搭档|挚友|友|伙计/u.test(hint)) return 'ally';
    if (/父|母|兄|弟|姐|妹|妻|夫|子|女|亲|叔|姑|甥|配偶|伴侣/u.test(hint)) return 'kin';
    if (/长老|主|雇主|老板|东家|上司|领主|恩主|导师|庇护/u.test(hint)) return 'patron';
    return 'neutral';
  };
  if (name && (role || detail)) {
    return { name, role, tone: classifyRole(`${role} ${detail}`), detail: detail || text };
  }
  const colonSplit = text.match(/^([^:：\n]{1,18})\s*[:：]\s*(.+)$/u);
  if (colonSplit) {
    const left = colonSplit[1]!.trim();
    const right = colonSplit[2]!.trim();
    return { name: left, role: '', tone: classifyRole(right), detail: right };
  }
  return { name: '', role: '', tone: classifyRole(text), detail: text };
}

function detailSection(title: string, parts: string[]): string {
  const body = parts.filter(Boolean).join('');
  return body ? `<section class="sx-person-module"><h2>${e(title)}</h2><div class="sx-detail-stack">${body}</div></section>` : '';
}

function naturalList(label: string, values: readonly string[] | undefined, tone: '' | 'risk' | 'use' = '', iconHtml = ''): string {
  const lines = (values ?? []).map(value => value.trim()).filter(Boolean);
  if (!lines.length) return '';
  const toneClass = tone ? ` is-${tone}` : '';
  return `<section class="sx-organization-note sx-archive-note${toneClass}"><h3>${iconHtml}${e(label)}</h3><ul role="list">${lines.map(value => `<li>${e(value)}</li>`).join('')}</ul></section>`;
}

function parseLifeTierStep(raw: string | undefined): number {
  const text = raw?.trim() ?? '';
  if (!text) return 0;
  const cnMap: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7 };
  const cn = text.match(/第?\s*([一二三四五六七])\s*(?:层级|阶|级)/u);
  if (cn) return cnMap[cn[1]!] ?? 0;
  const num = text.match(/第?\s*([1-7])\s*(?:层级|阶|级)/u);
  return num ? Number(num[1]) : 0;
}

function renderLifeTierScale(raw: string | undefined): string {
  const tier = parseLifeTierStep(raw);
  if (!tier) return '';
  return `<span class="sx-tier-scale" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<i${i < tier ? ' class="is-filled"' : ''}></i>`).join('')}</span>`;
}

function renderArchiveVitals(rows: Array<[string, string | undefined, boolean?, string?]>): string {
  const items = rows.flatMap(([label, raw, isKey, extraHtml]) => {
    const value = raw?.trim();
    return value ? [{ label, value, isKey: Boolean(isKey), extraHtml: extraHtml ?? '', wide: [...value].length > 38 }] : [];
  });
  if (!items.length) return '';
  let col = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    if (item.wide) {
      col = 0;
      continue;
    }
    const next = items[i + 1];
    if (col === 0 && (!next || next.wide)) {
      item.wide = true;
      col = 0;
    } else {
      col = (col + 1) % 2;
    }
  }
  const entries = items.map(({ label, value, isKey, extraHtml, wide }) => {
    const classes = ['sx-archive-vital', isKey ? 'is-key' : '', wide ? 'is-wide' : ''].filter(Boolean).join(' ');
    return `<div class="${classes}"><dt>${e(label)}</dt><dd>${e(value)}${extraHtml}</dd></div>`;
  });
  return `<dl class="sx-archive-vitals">${entries.join('')}</dl>`;
}

function renderArchiveSpotlight(label: string, raw: string | undefined): string {
  const value = raw?.trim();
  return value ? `<div class="sx-archive-spotlight"><h3>${e(label)}</h3><p class="sx-ritual-copy">${e(value)}</p></div>` : '';
}

function renderArchiveCards(rows: Array<[string, string | undefined]>): string {
  const entries = rows.flatMap(([label, raw]) => {
    const value = raw?.trim();
    return value ? [`<article class="sx-archive-card"><h3>${e(label)}</h3><p class="sx-ritual-copy">${e(value)}</p></article>`] : [];
  });
  return entries.length ? `<div class="sx-archive-cards">${entries.join('')}</div>` : '';
}

function renderArchiveAccessGroup(rows: Array<[string, string | undefined, 'normal' | 'condition']>): string {
  const entries = rows.flatMap(([label, raw, tone]) => {
    const value = raw?.trim();
    if (!value) return [];
    return [`<div class="sx-archive-access-item" data-tone="${tone}"><dt>${e(label)}</dt><dd class="sx-ritual-copy">${e(value)}</dd></div>`];
  });
  if (!entries.length) return '';
  const routeGlyph = entries.length >= 2
    ? '<svg class="sx-archive-route-glyph" viewBox="0 0 92 18" fill="none" aria-hidden="true"><circle cx="7" cy="9" r="3" stroke="currentColor" stroke-width="1.2"/><path d="M10 9h28" stroke="currentColor" stroke-width="1.1"/><path d="M46 4.5 50.5 9 46 13.5 41.5 9Z" stroke="currentColor" stroke-width="1.1"/><path d="M51 9h27" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2.5 2"/><path d="M77 5.5 83 9l-6 3.5" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '';
  return `<div class="sx-archive-group"><div class="sx-archive-group-head"><h3 class="sx-archive-group-title">踏勘与通行</h3>${routeGlyph}</div><dl class="sx-archive-access">${entries.join('')}</dl></div>`;
}

function renderArchiveCatalogList(label: string, values: readonly string[] | undefined): string {
  const lines = (values ?? []).map(value => value.trim()).filter(Boolean);
  if (!lines.length) return '';
  return `<section class="sx-archive-relics"><h3>${e(label)}</h3><ol class="sx-archive-relic-list" role="list">${lines.map((value, index) => `<li><span class="sx-archive-index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><span>${e(value)}</span></li>`).join('')}</ol></section>`;
}

export function renderNaturalSnapshotHtml(item: ShixiangExhibit): string {
  const intro = item.document.intro.trim();
  if (!intro) return '';
  const heading = item.control.form === '生物' ? '生物概览' : '地点概览';
  return `<section class="sx-person-snapshot sx-person-snapshot--header sx-natural-snapshot" aria-label="${heading}"><div class="sx-snapshot-head"><h2>${heading}</h2></div><p class="sx-ritual-copy">${e(intro)}</p></section>`;
}

export function renderCreatureArchiveHtml(item: ShixiangExhibit, history = ''): string {
  const d = item.document.dossier as ShixiangCreatureDossier;
  const notes = {
    flora: ['生长与延续', '生长特征', '所需环境'],
    unusual: ['形成与存续', '可观测表现', '存续条件'],
    species: ['种群与生活', '生活方式', '环境依存'],
    individual: ['行踪与存续', '行迹与能力', '存续条件'],
    population: ['种群与生态', '习性', '生存条件'],
  }[d.template ?? 'population'];
  const clues = [
    naturalList('踪迹', d.signs, '', '<svg class="sx-inline-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="5.2" cy="5.5" r="1.4" fill="currentColor"/><circle cx="8.4" cy="4.2" r="1.2" fill="currentColor"/><circle cx="11.2" cy="6.2" r="1.1" fill="currentColor"/><path d="M5.5 11.2c0-1.9 1.3-3.2 2.8-3.2s2.6 1.3 2.6 3.2c0 1.2-1.1 2-2.6 2s-2.8-.8-2.8-2Z" stroke="currentColor" stroke-width="1.15"/></svg>'),
    naturalList('接近时的风险', d.hazards, 'risk', '<svg class="sx-inline-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2.5 14 13H2L8 2.5Z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M8 6.4v3.2M8 11.2v.4" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>'),
    naturalList('已知用途', d.materialUses, 'use', '<svg class="sx-inline-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 2.5h4M7 2.5v3.2L3.8 11.5a1.5 1.5 0 0 0 1.3 2.2h5.8a1.5 1.5 0 0 0 1.3-2.2L9 5.7V2.5" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
  ].filter(Boolean).join('');
  return [
    detailSection('辨认与出没', [
      renderArchiveVitals([['分类', d.taxonomy, true], ['最后确证', d.status, true], ['出没时机', d.activity]]),
      renderArchiveSpotlight('辨认特征', d.recognition),
      renderArchiveCards([['外观', d.appearance]]),
      renderArchiveCatalogList('栖息地与目击地点', d.habitats),
    ]),
    detailSection(notes[0]!, [
      renderArchiveCards([[notes[1]!, d.behavior], [notes[2]!, d.survival], ['生态关系', d.ecology]]),
      renderArchiveVitals([['生命层级', d.lifeTier, true, renderLifeTierScale(d.lifeTier)], ['已知年龄或寿命', d.ageOrLifespan], ['种群记录', d.population], ['生命阶段', d.lifecycle]]),
    ]),
    history,
    detailSection('观察线索', [clues ? `<div class="sx-archive-clues">${clues}</div>` : '']),
  ].join('');
}

function getPlaceTemplate(d: ShixiangPlaceDossier): NonNullable<ShixiangPlaceDossier['template']> {
  return d.template ?? (d.polity || d.territory ? 'domain' : d.districts?.length || d.population ? 'settlement'
    : d.remains?.length || d.previousUse ? 'ruin' : 'landscape');
}

export function renderPlaceArchiveHtml(item: ShixiangExhibit, history = ''): string {
  const d = item.document.dossier as ShixiangPlaceDossier;
  const template = getPlaceTemplate(d);
  const inhabited = template === 'domain' || template === 'settlement';
  const heading = { venue: '到访资料', route: '往来与通行', settlement: '聚落与居民', domain: '疆域与治权', landscape: '地貌与奇观', ruin: '旧貌与遗留' }[template];
  const accessRows: Array<[string, string | undefined, 'normal' | 'condition']> = [
    ['进入方式', d.access, 'normal'],
    ['进入条件', d.entryConditions, 'condition'],
    ['交通', d.transport, 'normal'],
  ];
  const landmarks = d.landmarks?.length ? `<div class="sx-organization-notes">${d.landmarks.map(({ name, detail }) => naturalList(name, [detail])).join('')}</div>` : '';
  return [
    detailSection(heading, [
      renderArchiveSpotlight('最值得一见', d.definingFeature),
      renderArchiveVitals([
        ['现状', d.status, true],
        ['规模与大小', d.size, true],
        [template === 'venue' ? '主理人' : '主事者', d.leadership],
        ['所属或宗主', d.jurisdiction],
        ['政体', d.polity],
        ['人口与构成', d.population],
      ]),
      renderArchiveCards([
        ['地理', d.geography],
        ['疆域', d.territory],
        ['先前用途', d.previousUse],
      ]),
      inhabited ? '' : renderArchiveAccessGroup(accessRows),
      renderArchiveCatalogList('遗留', d.remains),
    ]),
    history,
    detailSection(inhabited ? '分区与地标' : '可查访的地方', [landmarks, naturalList('分区', d.districts), naturalList('地方活动', d.trades)]),
    detailSection(inhabited ? '边界与来往' : '补充记载', [
      inhabited ? renderArchiveAccessGroup(accessRows) : '',
      renderArchiveCards([['边界', d.borders], ['对外关系', d.diplomacy], ['旧档财政记录', d.finance]]),
      naturalList('风险', d.dangers, 'risk'),
    ]),
  ].join('');
}

function compareKnownYears(left: string, right: string): number | null {
  return left === right ? 0 : compareRedemptionTimes(left, right);
}

export function placeAnnalTenure(terms: readonly ShixiangPlaceTenure[], node: ShixiangDocument['annals'][number]): ShixiangPlaceTenure | undefined {
  const date = node.start;
  const fits = (term: ShixiangPlaceTenure) => !date
    || ((!term.start || (compareKnownYears(date, term.start) ?? 0) >= 0)
      && (!term.end || (compareKnownYears(date, term.end) ?? 0) <= 0));
  const explicit = terms.find(term => term.id === node.tenureId && fits(term));
  if (explicit || !date) return explicit;
  const inferred = terms.filter((term, index) => {
    if (!term.start || (compareKnownYears(date, term.start) ?? -1) < 0) return false;
    if (term.end) return (compareKnownYears(date, term.end) ?? 1) <= 0;
    const laterStart = terms.slice(index + 1).find(entry => entry.start)?.start;
    return laterStart ? (compareKnownYears(date, laterStart) ?? 0) < 0 : compareKnownYears(date, term.start) === 0;
  });
  return inferred.length === 1 ? inferred[0] : undefined;
}

export function renderPlaceTenuresHtml(item: ShixiangExhibit): string {
  const d = item.document.dossier as ShixiangPlaceDossier;
  if (!d.tenures?.length) return '';
  const heading = getPlaceTemplate(d) === 'venue' ? '历任经营者' : '历任主事者';
  return detailSection(heading, [`<ol class="sx-place-tenures" role="list">${d.tenures.map((term, index) => {
    const period = [term.start, term.end].filter(Boolean).join(' 至 ');
    return `<li><div class="sx-tenure-head"><span class="sx-archive-index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><strong>${e(term.holder)}</strong>${term.role ? `<span>${e(term.role)}</span>` : ''}</div>
      <p>${e([period, term.period].filter(Boolean).join(' · ') || '任期未详')}</p>${term.note ? `<p class="sx-tenure-note">${e(term.note)}</p>` : ''}</li>`;
  }).join('')}</ol>`]);
}

function renderEncounterCallout(kicker: string, raw: unknown): string {
  const text = dossierText(raw).trim();
  return text ? `<div class="sx-encounter-callout"><span class="sx-callout-kicker">${e(kicker)}</span><p>${e(text)}</p></div>` : '';
}

function renderCraftBody(craftRaw: unknown): string {
  const text = dossierText(craftRaw).trim();
  if (!text) return '';
  const sentences = text.split(/(?<=[。；;！!])/u).map(part => part.trim()).filter(Boolean);
  const markIdx = sentences.findIndex((sentence, idx) => idx > 0 && /暗记|暗槽|刻有|落款|印记|暗纹|密记|私印/u.test(sentence));
  if (markIdx > 0) {
    return `<div class="sx-craft-card"><p>${e(sentences.slice(0, markIdx).join(''))}</p><div class="sx-craft-mark"><span><svg class="sx-inline-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4" stroke="currentColor" stroke-width="1.2"/><path d="m10.2 10.2 3.1 3.1" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>工艺暗记</span><p>${e(sentences.slice(markIdx).join(''))}</p></div></div>`;
  }
  return `<div class="sx-craft-card"><p>${e(text)}</p></div>`;
}

function renderAppraisalBody(raw: unknown): string {
  const parsed = splitAppraisalComparison(raw);
  if (parsed.genuine.length > 0 && parsed.counterfeit.length > 0) {
    return `<div class="sx-appraisal-compare">
      <div class="sx-appraisal-col is-genuine"><div class="sx-appraisal-head"><span><svg class="sx-inline-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.5" stroke="currentColor" stroke-width="1.15"/><path d="m5.5 8.1 1.7 1.7 3.4-3.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>真品特征</span></div><ul>${parsed.genuine.map(line => `<li>${e(line)}</li>`).join('')}</ul></div>
      <div class="sx-appraisal-col is-fake"><div class="sx-appraisal-head"><span><svg class="sx-inline-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.5" stroke="currentColor" stroke-width="1.15"/><path d="m6 6 4 4m0-4-4 4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>仿品破绽</span></div><ul>${parsed.counterfeit.map(line => `<li>${e(line)}</li>`).join('')}</ul></div>
    </div>${parsed.notes.length ? `<ul class="sx-appraisal-notes">${parsed.notes.map(line => `<li>${e(line)}</li>`).join('')}</ul>` : ''}`;
  }
  const all = [...parsed.genuine, ...parsed.counterfeit, ...parsed.notes];
  if (all.length > 1) return `<ol class="sx-appraisal-list">${all.map(line => `<li>${e(line)}</li>`).join('')}</ol>`;
  return all.length ? `<p class="sx-appraisal-single">${e(all[0]!)}</p>` : '';
}

function renderLabeledBar(label: string, text: string, soft = false): string {
  return text ? `<div class="sx-whereabouts-bar${soft ? ' is-soft' : ''}"><span class="sx-whereabouts-label">${e(label)}</span><p>${e(text)}</p></div>` : '';
}

function renderTraitPair(entries: Array<[string, string]>): string {
  const cards = entries.filter(([, text]) => Boolean(text))
    .map(([title, text]) => `<article class="sx-trait-card"><h3>${e(title)}</h3><p>${e(text)}</p></article>`);
  return cards.length ? `<div class="sx-person-grid-2">${cards.join('')}</div>` : '';
}

/** 渲染器物细节标签页：仅展示顶部铭牌与档案正文未包含的工艺、保存与流通信息；旧档若含流变或鉴伪仍兼容展示。 */
export function renderItemDetailsHtml(item: ShixiangExhibit): string {
  const dossier = item.document.dossier;
  const specs = (dossier.specs ?? {}) as ShixiangItemSpecs;
  const category = specs.category?.trim() ?? '';
  const formFactor = dossierText(dossier.formFactor).trim();
  const state = specs.currentState?.trim() ?? '';
  const hasEffects = Array.isArray(dossier.effects) && dossier.effects.length > 0;
  const useText = dossierText(dossier.use).trim();
  const identityText = dossierText(dossier.identity).trim();

  const certValue = specs.certification?.trim() ?? '';
  const sealCertified = /徽记/u.test(certValue) && !/无徽记|无统一|不适用/u.test(certValue);
  const marketFacts: LedgerFactItem[] = [
    ...(certValue ? [{ label: '认证凭证', value: certValue, tone: (sealCertified ? 'seal' : 'grey') as 'seal' | 'grey' }] : []),
    ...(dossierText(dossier.distribution).trim() ? [{ label: '流通去向', value: dossierText(dossier.distribution).trim() }] : []),
  ];

  const specFacts: LedgerFactItem[] = ([
    ['形制外观', category && formFactor && formFactor !== category ? formFactor : ''],
    ['材质与尺度', dossierText(specs.material).trim()],
    ['保存与磨损', dossierText(dossier.wearOrStorage).trim()],
    // 16 字以内的短状态已展示在顶部头衔栏，仅补充完整长说明避免重复。
    ['存续现状', [...state].length > 16 ? state : ''],
    // 无 effects 时「档案」页已展示用途；仅在有 effects 且与身份描述不同时补充。
    ['核心用途', hasEffects && useText && useText !== identityText ? useText : ''],
  ] as Array<[string, string]>)
    .filter(([, value]) => Boolean(value))
    .map(([label, value]) => ({ label, value }));

  const tabooText = dossierText(dossier.taboo).trim();
  const tabooHtml = tabooText
    ? `<div class="sx-taboo-callout" role="note"><span class="sx-taboo-badge">使用禁忌</span><p>${e(tabooText)}</p></div>`
    : '';

  const appraisalHtml = renderAppraisalBody(dossier.appraisal);
  const versions = Array.isArray(dossier.versions) ? (dossier.versions as Array<{ name: string; detail: string }>) : [];
  const versionsHtml = versions.length
    ? `<ul class="sx-item-versions">${versions.map(ver => {
        const meta = classifyVersionRole(ver.name);
        return `<li data-role="${e(meta.role)}"><div class="sx-version-top"><strong>${e(ver.name)}</strong><span class="sx-version-badge" data-role="${e(meta.role)}">${e(meta.badge)}</span></div><p>${e(ver.detail)}</p></li>`;
      }).join('')}</ul>`
    : '';
  const legacySections = [appraisalHtml, versionsHtml].filter(Boolean);

  return detailSection('造物工艺与现状', [
    renderEncounterCallout('现场初见', dossier.encounter),
    renderLedgerFacts([...specFacts, ...marketFacts], 'sx-detail-ledger'),
    renderCraftBody(dossier.craft),
    tabooHtml,
  ]) + (legacySections.length ? detailSection('旧档流变与鉴伪', legacySections) : '');
}

export function renderPersonGenderPill(raw: unknown): string {
  const text = dossierText(raw).trim();
  if (!text) return '';
  const female = /女|雌|♀/u.test(text);
  const male = !female && /男|雄|♂/u.test(text);
  const kind = female ? 'female' : male ? 'male' : 'other';
  const icon = female
    ? '<svg class="sx-gender-glyph" viewBox="0 0 14 14" fill="none" aria-hidden="true"><circle cx="7" cy="5.2" r="3" stroke="currentColor" stroke-width="1.2"/><path d="M7 8.2v4.3M5 10.6h4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'
    : male
      ? '<svg class="sx-gender-glyph" viewBox="0 0 14 14" fill="none" aria-hidden="true"><circle cx="5.7" cy="8.3" r="3" stroke="currentColor" stroke-width="1.2"/><path d="M8 6 11.4 2.6M8.7 2.6h2.7v2.7" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : '<svg class="sx-gender-glyph" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 2.2 11.4 7 7 11.8 2.6 7Z" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/></svg>';
  return `<span class="sx-snapshot-kicker sx-gender-pill" data-gender="${kind}">${icon}<span>${e(text)}</span></span>`;
}

export function renderPersonRadarSvg(attributes: ReadonlyArray<{ label: string; total: number }>): string {
  if (attributes.length !== 5) return '';
  const cx = 74;
  const cy = 70;
  const maxR = 44;
  const ceiling = Math.max(10, ...attributes.map(item => item.total));
  const point = (index: number, ratio: number) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / 5;
    return [+(cx + Math.cos(angle) * maxR * ratio).toFixed(1), +(cy + Math.sin(angle) * maxR * ratio).toFixed(1)] as const;
  };
  const ring = (ratio: number) => Array.from({ length: 5 }, (_, i) => point(i, ratio).join(',')).join(' ');
  const axes = Array.from({ length: 5 }, (_, i) => {
    const [x, y] = point(i, 1);
    return `<line class="sx-radar-axis" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"/>`;
  }).join('');
  const dataPoints = attributes.map((item, i) => point(i, Math.max(0.18, item.total / ceiling)));
  const poly = dataPoints.map(pt => pt.join(',')).join(' ');
  const dots = dataPoints.map(([x, y]) => `<circle class="sx-radar-dot" cx="${x}" cy="${y}" r="2.6"/>`).join('');
  const labels = attributes.map((item, i) => {
    const [x, y] = point(i, 1.28);
    return `<text class="sx-radar-label" x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central">${e(item.label.slice(0, 1))}</text>`;
  }).join('');
  return `<svg class="sx-person-radar" viewBox="0 0 148 136" fill="none" aria-hidden="true"><polygon class="sx-radar-ring" points="${ring(1)}"/><polygon class="sx-radar-ring" points="${ring(0.66)}"/><polygon class="sx-radar-ring" points="${ring(0.33)}"/>${axes}<polygon class="sx-radar-shape" points="${poly}"/>${dots}${labels}</svg>`;
}

/** 渲染人物细节标签页：仅展示顶部档案头与生平正文未包含的初见、性情、外貌衣饰与关系。 */
export function renderPersonDetailsHtml(item: ShixiangExhibit, headerPlace = ''): string {
  const dossier = item.document.dossier;
  const profile = (dossier.profile ?? {}) as ShixiangPersonProfile;
  const whereaboutsText = dossierText(dossier.whereabouts).trim();
  const showWhereabouts = whereaboutsText && whereaboutsText !== headerPlace.trim() ? whereaboutsText : '';

  const likeChips = extractShortChips(profile.likes);
  const likesText = dossierText(profile.likes).trim();
  const likesHtml = likeChips.length
    ? `<div class="sx-likes-cloud">${likeChips.map(chip => `<span class="sx-tag-pill">${e(chip)}</span>`).join('')}</div>`
    : renderLabeledBar('日常偏好', likesText, true);

  const relations = Array.isArray(dossier.relationships) ? dossier.relationships : [];
  const parsedRelations = relations.map(raw => parsePersonRelationshipRow(raw));
  const relationSummary = parsedRelations.length >= 2 ? (() => {
    const toneMap: Record<ParsedRelationshipCard['tone'], OrgRelationTone> = {
      ally: 'ally', kin: 'ally', patron: 'mixed', rival: 'hostile', neutral: 'neutral',
    };
    const labelMap: Record<ParsedRelationshipCard['tone'], string> = {
      ally: '同袍', kin: '亲故', patron: '尊长', rival: '敌对', neutral: '往来',
    };
    const chips = (['ally', 'kin', 'patron', 'rival', 'neutral'] as const).map(tone => {
      const n = parsedRelations.filter(entry => entry.tone === tone).length;
      return n ? `<span class="sx-org-legend-item is-${toneMap[tone]}">${labelMap[tone]} ${n}</span>` : '';
    }).filter(Boolean).join('');
    return `<div class="sx-person-rel-bar"><div class="sx-org-legend">${chips}</div>${renderOrgRelationGlyph(parsedRelations.map(entry => toneMap[entry.tone]))}</div>`;
  })() : '';
  const relationsHtml = parsedRelations.length
    ? `${relationSummary}<ul class="sx-person-relations">${parsedRelations.map(parsed => {
        if (!parsed.name) return `<li class="sx-relation-card" data-tone="${e(parsed.tone)}"><p>${e(parsed.detail)}</p></li>`;
        return `<li class="sx-relation-card" data-tone="${e(parsed.tone)}"><div class="sx-relation-head"><strong>${e(parsed.name)}</strong>${parsed.role ? `<span class="sx-relation-role" data-tone="${e(parsed.tone)}">${e(parsed.role)}</span>` : ''}</div>${parsed.detail ? `<p>${e(parsed.detail)}</p>` : ''}</li>`;
      }).join('')}</ul>`
    : '';

  return detailSection('初见与行踪', [
    renderEncounterCallout('初见印象', dossier.encounter),
    renderLabeledBar('行踪近况', showWhereabouts),
  ]) + detailSection('行事与喜好', [
    renderTraitPair([
      ['性格与习惯', dossierText(dossier.disposition).trim()],
      ['言谈举止', dossierText(profile.manner).trim()],
    ]),
    likesHtml,
  ]) + detailSection('相貌与装束', [
    renderTraitPair([
      ['外貌特质', dossierText(profile.appearance).trim()],
      ['衣物装饰', dossierText(profile.clothing).trim()],
    ]),
  ]) + detailSection('关键关系', [relationsHtml]);
}
