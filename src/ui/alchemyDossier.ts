import { reviewMonsterDossier } from '../alchemy/dossierReview.ts';
import type { AlchemyDocument } from '../alchemy/model.ts';
import { escapeAlchemyText } from './alchemyEscape.ts';
import { alchemyTierLabel, alchemyTierRank, alchemyTierSeal } from './alchemyLabels.ts';

type Monster = Extract<AlchemyDocument, { kind: 'monster' }>;

const e = escapeAlchemyText;

const card = (title: string, en: string, body: string) =>
  `<article class="archive-card"><header><h3>${e(title)}</h3><span>${e(en)}</span></header>${body}</article>`;

/** 战利品：物／权／债 各一栏，品质用色点，条件写在卡片里。 */
function lootCards(document: Monster): string {
  return document.rewards.map(reward => {
    const category = reward.category ?? '物';
    return `<div class="loot-row"><span class="loot-gem" data-quality="${e(reward.quality)}" aria-hidden="true">◆</span><div class="loot-main"><p class="loot-name">${e(reward.name)}</p><p class="loot-kind">${e(category)}</p><p class="loot-cond">${e(reward.condition)}</p></div><span class="loot-quality" data-quality="${e(reward.quality)}">${e(reward.quality)}</span></div>`;
  }).join('');
}

function abilityRows(document: Monster): string {
  return document.abilities.map((ability, index) => {
    const kind = ability.kind ? `<span class="ability-kind">${e(ability.kind)}</span>` : '';
    return `<div class="ability-row"><div class="ability-head"><span class="ability-no" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><h4>${e(ability.name)}</h4>${kind}</div><p class="ability-effect">${e(ability.effect)}</p><p class="ability-counter"><strong>应对</strong>${e(ability.counterplay)}</p></div>`;
  }).join('');
}

function warningBlock(document: Monster): string {
  const warnings = reviewMonsterDossier(document);
  if (warnings.length === 0) return '';
  return `<details class="dossier-review"><summary>自检提示 ${warnings.length} 条<span class="quiet"> · 仅供参考，不影响启用与结算</span></summary><ul>${warnings.map(warning => `<li data-code="${e(warning.code)}">${e(warning.message)}</li>`).join('')}</ul></details>`;
}

/**
 * 档案页：英雄卡（纹章／标题／层级条／火漆）＋ 六格信息条 ＋ 两栏（外观·习性·余波 ｜ 能力·战利品）。
 *
 * 字段缺失逐块跳过：旧卷宗没有 omen／faction／aftermath 时，页面不补造、不报错。
 */
export function renderHuntDossier(document: Monster): string {
  const profile = document.profile;
  const historicalTime = document.time.trim().startsWith(document.era.trim())
    ? document.time
    : `${document.era} · ${document.time}`;
  const signs = profile?.signs
    ? profile.signs.split(/[、；;，,\n]+/u).map(part => part.trim()).filter(Boolean).slice(0, 3)
    : [];
  const tier = document.tier;
  const tierBar = Array.from({ length: 6 }, (_, index) => `<i data-on="${index < tier ? '1' : '0'}"></i>`).join('');
  const facts: Array<[string, string]> = [
    ['生命层级', alchemyTierLabel(tier)],
    ['种族', profile?.species ?? '未录'],
    ['定位', profile?.identity ?? '未录'],
    ['阵营', document.faction ?? '未录'],
    ['年代', historicalTime],
    ['出没', document.location],
  ];

  const look = `<p class="archive-prose">${e(document.appearance)}</p>${signs.length ? `<div class="sign-chips">${signs.map(sign => `<span class="sign-chip">${e(sign)}</span>`).join('')}</div>` : ''}`;

  return `<div class="hunt-dossier archive" data-tier="${tier}">
  <section class="archive-hero">
    <div class="archive-seal" aria-hidden="true">${e(alchemyTierSeal(tier))}</div>
    <div class="archive-title">
      <p class="archive-kicker">历史挑战生命 · 因果炼成</p>
      <h3>${e(document.title)}</h3>
      <p class="archive-meta">${e([alchemyTierLabel(tier), alchemyTierRank(tier), document.faction].filter(Boolean).join(' · '))}</p>
      <p class="archive-tierbar" aria-label="生命层级 ${tier} / 6">${tierBar}<span>${e(alchemyTierRank(tier))}</span></p>
    </div>
    <div class="archive-stamp" aria-hidden="true"><span>因果<br>档案</span></div>
  </section>

  <dl class="archive-facts">${facts.map(([label, value]) => `<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl>

  ${document.omen ? `<section class="archive-omen"><h3>传闻</h3><p>${e(document.omen)}</p><span class="quiet">当地人怎么讲，未必是真的</span></section>` : ''}

  <div class="archive-grid">
    <div class="archive-col">
      ${card('外观', 'APPARENCE', look)}
      ${card('习性', 'HABITUDE', `<p class="archive-prose">${e(document.behavior)}</p>`)}
      ${document.aftermath ? card('余波', 'AFTERMATH', `<p class="archive-prose">${e(document.aftermath)}</p>`) : ''}
      ${document.debt ? card('历史债', 'DEBT', `<p class="archive-prose">${e(document.debt)}</p>`) : ''}
    </div>
    <div class="archive-col">
      ${card('能力与应对', 'ABILITIES', abilityRows(document))}
      ${card('条件战利品', 'LOOT', `<div class="loot-list">${lootCards(document)}</div>`)}
    </div>
  </div>

  ${(document.closure?.options.length ?? 0) ? `<section class="archive-omen"><h3>收束抉择</h3>${document.closure?.question ? `<p class="archive-prose">${e(document.closure.question)}</p>` : ''}<ul class="closure-list">${(document.closure?.options ?? []).map(option => `<li><strong>${e(option.name)}</strong>：${e(option.choice)}<span class="quiet">代价：${e(option.cost)} · 结果：${e(option.outcome)}</span></li>`).join('')}</ul></section>` : ''}

  ${warningBlock(document)}
</div>`;
}
