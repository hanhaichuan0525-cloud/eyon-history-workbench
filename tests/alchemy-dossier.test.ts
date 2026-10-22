import assert from 'node:assert/strict';
import test from 'node:test';
import { hasStructuredDossier, reviewMonsterDossier } from '../src/alchemy/dossierReview.ts';
import { parseAlchemyDocument } from '../src/alchemy/model.ts';
import { renderHuntDossier } from '../src/ui/alchemyDossier.ts';

/**
 * 这一组测试只守两件事：
 * 1. 新增的历史债／收束抉择是「增量」，旧卷宗必须照常可读，内容不因字段缺失被拒收；
 * 2. 软自检只提示、不抛错，且能把「通用兽」特征说出来。
 * 它们都不验证文本是否好看——那需要真实模型与玩家判断。
 */

function baseMonster(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: 'monster',
    title: '擦拭者',
    hook: '雪夜里有人在擦瓷像，第二天瓷像换了个朝向',
    tier: 3,
    era: '复兴纪元',
    time: '复兴纪元488年-12月-03日',
    location: '阿斯塔利亚大陆-雾晶港-旧城区-废弃工坊',
    historyFit: '雾晶港旧城区本就多废弃工坊，学徒的事在当地只是一段没人验证的传闻。',
    profile: {
      species: '瓷造残响',
      identity: '旧城区工坊的守夜者',
      temperament: '只在无人时活动，听见火声会犹豫',
      background: '学徒在窑前失手之后，一直在擦同一批瓷像',
      signs: '雪地里的擦拭声；瓷像朝向会变；猫绕开那面墙',
      weakness: '看见真正烧成的瓷器会停手',
    },
    appearance: '一位半成瓷的少年，指节是釉面，动作停在半途。',
    behavior: '无人时擦拭瓷像，听见火声会停下。',
    abilities: [{ name: '停手', effect: '被注视时动作停止，附近火焰变冷', counterplay: '让它看见一件真正烧成的瓷器' }],
    equipment: [],
    rewards: [{ name: '半成瓷', quality: '稀有', condition: '替它完成一次擦拭', description: '一件没有烧完的瓷器，遇火会轻轻发烫。' }],
    objective: '弄清它在擦什么，以及它想留住谁',
    victoryCondition: '实际追问到它的名字并让它停手',
    defeatConsequence: '被当作素材收进瓷柜，暂时无法离开旧城区',
    ...overrides,
  };
}

test('档案 v2 字段可选：传闻、阵营、余波、能力来源可解析，旧卷宗照读', () => {
  const v2 = parseAlchemyDocument(baseMonster({
    dossierVersion: 2,
    omen: '码头的老雅各说，那阵子雪停得不对；他见过一双停在半空的脚，靴底是干的。',
    faction: '守序中立',
    aftermath: '它停手之后，旧城区的瓷柜不再自己换朝向。',
    abilities: [{ name: '停手', kind: '传承', effect: '被注视时动作停止', counterplay: '让它看见一件真正烧成的瓷器' }],
  }));
  assert.equal(v2.kind, 'monster');
  if (v2.kind !== 'monster') return;
  assert.equal(v2.dossierVersion, 2);
  assert.match(v2.omen ?? '', /雪停得不对/);
  assert.equal(v2.faction, '守序中立');
  assert.equal(v2.abilities[0]!.kind, '传承');
  assert.equal((parseAlchemyDocument(baseMonster()).kind), 'monster');
  assert.throws(() => parseAlchemyDocument(baseMonster({ faction: '噬魂者' })));
});

test('旧版怪物卷宗没有 debt／closure 时照常解析', () => {
  const document = parseAlchemyDocument(baseMonster());
  assert.equal(document.kind, 'monster');
  assert.equal(hasStructuredDossier(document), false);
});

test('含历史债与收束抉择的卷宗可解析，且收束条目允许为空', () => {
  const withFields = parseAlchemyDocument(baseMonster({
    debt: '它欠老师一个毕业作品，欠同学一句道歉',
    closure: {
      question: '这些东西该被保存，还是该被放过',
      options: [
        { name: '打破瓷像', choice: '一件件敲开', cost: '它再也见不到他们', outcome: '旧城区的瓷柜空了，学徒的名字重新出现在名册上' },
        { name: '替它烧完', choice: '点一次窑火', cost: '你要留在这里一夜', outcome: '它终于停手，工坊的灯灭了' },
      ],
    },
    rewards: [
      { name: '半成瓷', category: '物', quality: '稀有', condition: '替它完成一次擦拭', description: '遇火发烫' },
      { name: '工坊通行许可', category: '权', quality: '普通', condition: '向旧城区公会出示瓷柜钥匙', description: '可在旧城区工坊自由出入' },
    ],
  }));
  assert.equal(withFields.kind, 'monster');
  if (withFields.kind !== 'monster') return;
  assert.equal(withFields.closure?.options.length, 2);
  assert.equal(hasStructuredDossier(withFields), true);

  const emptyClosure = parseAlchemyDocument(baseMonster({ debt: '它欠世界一个名字', closure: { options: [] } }));
  assert.equal(emptyClosure.kind, 'monster');
});

test('收束条目上的多余键不会让整份卷宗作废', () => {
  const document = parseAlchemyDocument(baseMonster({
    debt: '它欠世界一个名字',
    closure: { question: '要不要留下', options: [{ name: '留下', choice: '把灯点着', cost: '一夜', outcome: '工坊重新开业', note: '模型多写的一个键' }] },
  }));
  assert.equal(document.kind, 'monster');
});

test('软自检：缺历史债、缺抉择、落点脱节、战利品单一都会被说出来', () => {
  const document = parseAlchemyDocument(baseMonster({
    historyFit: '此地灵气浓郁，适合安置挑战。',
    rewards: [
      { name: '甲', quality: '普通', condition: '取得', description: '一' },
      { name: '乙', quality: '普通', condition: '取得', description: '二' },
    ],
  }));
  assert.equal(document.kind, 'monster');
  if (document.kind !== 'monster') return;
  const codes = reviewMonsterDossier(document).map(warning => warning.code);
  assert.ok(codes.includes('missing-debt'));
  assert.ok(codes.includes('missing-closure'));
  assert.ok(codes.includes('location-detached'));
  assert.ok(codes.includes('rewards-single-kind'));
});

test('软自检：多条收束结果雷同时给出提示，但不抛错', () => {
  const document = parseAlchemyDocument(baseMonster({
    debt: '它欠世界一个名字',
    closure: {
      options: [
        { name: '甲', choice: '敲开', cost: '一夜', outcome: '它停手，灯灭了' },
        { name: '乙', choice: '烧完', cost: '一件瓷器', outcome: '它停手，灯灭了' },
      ],
    },
  }));
  if (document.kind !== 'monster') throw new Error('unreachable');
  const warnings = reviewMonsterDossier(document);
  assert.ok(warnings.some(warning => warning.code === 'closure-not-distinct'));
  assert.doesNotThrow(() => reviewMonsterDossier(document));
});

test('v2 档案渲染：传闻、阵营、余波、能力来源进入卷宗，且不伪造抉择', () => {
  const document = parseAlchemyDocument(baseMonster({
    dossierVersion: 2,
    omen: '码头的老雅各说，那阵子雪停得不对；他见过 <b>一双停在半空的脚</b>，靴底是干的。',
    faction: '守序中立',
    aftermath: '它停手之后，旧城区的瓷柜不再自己换朝向。',
    abilities: [{ name: '停手', kind: '传承', effect: '被注视时动作停止', counterplay: '让它看见一件真正烧成的瓷器' }],
  }));
  if (document.kind !== 'monster') throw new Error('unreachable');
  const html = renderHuntDossier(document);
  assert.match(html, /传闻/);
  assert.match(html, /守序中立/);
  assert.match(html, /余波/);
  assert.match(html, /ability-kind/);
  assert.ok(html.includes('&lt;b&gt;'), '传闻中的尖括号必须转义');
  assert.ok(!html.includes('<b>'), '不得输出模型原始标记');
  const codes = reviewMonsterDossier(document).map(warning => warning.code);
  assert.ok(!codes.includes('missing-closure'), 'v2 档不再要求三条抉择');
  assert.ok(!codes.includes('missing-debt'), 'v2 档不再要求历史债字段');
});

test('v2 档案缺传闻或余波时只给软提示，不抛错', () => {
  const document = parseAlchemyDocument(baseMonster({ dossierVersion: 2 }));
  if (document.kind !== 'monster') throw new Error('unreachable');
  const codes = reviewMonsterDossier(document).map(warning => warning.code);
  assert.ok(codes.includes('missing-omen'));
  assert.ok(codes.includes('missing-aftermath'));
  assert.ok(codes.includes('missing-faction'));
  assert.doesNotThrow(() => renderHuntDossier(document));
});

test('三屏卷宗渲染：分段齐全，模型文本一律转义', () => {
  const document = parseAlchemyDocument(baseMonster({
    debt: '它欠老师一个 <b>毕业作品</b>',
    closure: {
      question: '该保存还是放过',
      options: [{ name: '敲开', choice: '一件件敲', cost: '再也见不到', outcome: '瓷柜空了' }],
    },
  }));
  if (document.kind !== 'monster') throw new Error('unreachable');
  const html = renderHuntDossier(document);
  assert.match(html, /class="hunt-dossier archive"/);
  assert.match(html, /archive-hero/);
  assert.match(html, /archive-facts/);
  assert.match(html, /外观/);
  assert.match(html, /习性/);
  assert.match(html, /历史债/);
  assert.match(html, /收束|敲开/);
  assert.ok(html.includes('&lt;b&gt;'), '正文中的尖括号必须转义');
  assert.ok(!html.includes('<b>'), '不得输出模型原始标记');
  assert.match(html, /条件战利品/);
});
