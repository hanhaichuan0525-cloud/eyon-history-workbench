import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildButterflyApiPrompt } from '../src/prompts/butterfly.ts';
import { DEFAULT_BUTTERFLY_REFERENCES } from '../src/core/creativeReferences.ts';
import { buildRuinTaskPrompt } from '../src/prompts/ruinTask.ts';
import { buildCompactRuinExpansionRecoveryPrompt } from '../src/prompts/ruin.ts';
import { RUIN_WRITING_GUIDANCE, RUIN_REVISION, RUIN_PROSE_TARGET_CHARS, RUIN_PROSE_NORMAL_MIN,
  RUIN_PROSE_NORMAL_MAX, RUIN_PROSE_ACCEPTED_MIN, ruinProseLengthInstruction,
  ruinProseExpansionGuidance } from '../src/core/ruinProseContract.ts';

const rule = (name: string) => readFileSync(new URL(`../rules/${name}`, import.meta.url), 'utf8');
const sources = [{ sourceId: 'chat:8', title: '完整行动', content: '完整开头' + '正文证据不可裁剪。'.repeat(1800) + '完整结尾' }];
function prompt() {
  return buildButterflyApiPrompt({
    request: {
      schema: 'eyon.butterfly.request.v1', requestId: 'refactor', runId: 'run-refactor',
      characterKey: '伊雍', chatId: 'chat-refactor', dice: { roll: 68, scope: '国家' },
      creativeReferences: { ...DEFAULT_BUTTERFLY_REFERENCES, absurdity: 100, mood: '幽默诙谐' },
      sourceIndex: sources, playerInterventions: sources, previousButterflyAnchors: [],
    } as never,
    rules: { sharedContext: rule('01_命定系统-伊雍-脚本上下文.txt'),
      retrievalContract: 'DEVELOPER_RETRIEVAL_SENTINEL', validationContract: 'DEVELOPER_VALIDATION_SENTINEL',
      generationContract: rule('15_蝴蝶效应生成规则-API.txt') },
  });
}
test('创作模型不接收检索/重试/持久化开发契约，完整来源仍投递一次', () => {
  const text = prompt();
  assert.doesNotMatch(text, /DEVELOPER_RETRIEVAL_SENTINEL|DEVELOPER_VALIDATION_SENTINEL|<retrieval_contract>|<validation_contract>/u);
  const request = JSON.parse(text.match(/<EYON_BUTTERFLY_REQUEST_JSON>\s*([\s\S]*?)\s*<\/EYON_BUTTERFLY_REQUEST_JSON>/u)![1]);
  assert.equal(request.sourceIndex[0].content, sources[0].content);
  assert.match(request.playerInterventions[0].content, /完整原文见 sourceIndex/u);
  assert.equal(request.creativeReferences.absurdity, 100);
  assert.match(text, /历史赎出/u); assert.match(text, /三套冻结锚点/u);
});
test('墟境旧冲突槽保留协议，不再要求两股利益摩擦或排除所有当代角色', () => {
  const rules = rule('11_墟境历史期生成规则-API.txt');
  const source = readFileSync(new URL('../src/prompts/ruin.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(rules, /中段让至少两股利益|必须把制度、资源和时代压力/u);
  assert.doesNotMatch(source, /must never adopt a contemporary person under their real name|dice only changes pressure|Dice\/material supplies pressure/u);
  assert.match(rules, /稳定期/u); assert.match(rules, /四个/u); assert.match(rules, /from\/to 可以相同/u);
  assert.match(source, /latentFault, pressuredActors, bridge, triggerImpact, forcedDecision, irreversibleTurn/u);
});
test('蝴蝶规则只规定创作和既有输出，不把生成失败说成已经遣返', () => {
  const text = rule('15_蝴蝶效应生成规则-API.txt');
  assert.doesNotMatch(text, /流程B不得阻塞流程A|世界书镜像|世界书日志继续|骰点.*决定.*规模/u);
  assert.match(text, /尚未执行的计划/u);
  assert.match(text, /qualityChecks/u); assert.match(text, /directEffects/u);
  assert.match(text, /不因超长拒收或裁剪全文/u);
  assert.match(prompt(), /先寻找能同时体现偏好的可信路径/u);
});

test('传输恢复仍保留完整资料和创作参考，不重新要求固定压力模板', () => {
  const references = sources[0].content + '\n<RUIN_CREATIVE_REFERENCES>甜蜜暧昧、多方讲述、舒缓描写</RUIN_CREATIVE_REFERENCES>';
  const original = ['<RUIN_SELECTED_CANDIDATE_EXPANSION>',
    '<MANDATORY_FINAL_OUTPUT_CONTRACT>', 'Copy these fixed fields exactly: {"schema":"eyon.ruin.expansion.v1","requestId":"refactor","candidateKey":"candidate-1"}',
    '</MANDATORY_FINAL_OUTPUT_CONTRACT>',
    '<SELECTED_OUTLINE_READ_ONLY>{"id":"candidate-1"}</SELECTED_OUTLINE_READ_ONLY>',
    '<REFERENCE_DATA_READ_ONLY>' + references + '</REFERENCE_DATA_READ_ONLY>'].join('\n');
  const recovery = buildCompactRuinExpansionRecoveryPrompt(original)!;
  assert.ok(recovery); assert.ok(recovery.includes(references));
  assert.match(recovery, /without cutting a complete passage/u);
  assert.doesNotMatch(recovery, /420-520|Use concrete actions, institutions, resources, pressures/u);
});

test('作者方法与风格是参考，原有篇幅及四节点输出契约不变', () => {
  assert.deepEqual([RUIN_PROSE_TARGET_CHARS, RUIN_PROSE_NORMAL_MIN, RUIN_PROSE_NORMAL_MAX, RUIN_PROSE_ACCEPTED_MIN], [500, 320, 650, 300]);
  assert.match(ruinProseLengthInstruction(), /not an upper-limit check or truncation instruction/u);
  assert.match(ruinProseExpansionGuidance(200), /至少 300 字/u);
  assert.match(RUIN_WRITING_GUIDANCE, /故事作者/u);
  assert.match(RUIN_WRITING_GUIDANCE, /具体处境 → 事情为何开始/u);
  assert.match(RUIN_WRITING_GUIDANCE, /四节点仍按缘起、经过、高潮、结果依序发生/u);
  assert.match(RUIN_WRITING_GUIDANCE, /不替玩家做选择/u);
  assert.match(RUIN_WRITING_GUIDANCE, /不是新增检查表、评分项或输出结构/u);
  const rules = rule('11_墟境历史期生成规则-API.txt');
  assert.match(rules, /historyProse 通常320至650字、约500字/u);
  assert.match(rules, /节点 ID、类型、时间、地点、顺序和人物身份保持不变/u);
  assert.match(rules, /每类短例只解释方法/u);
});

test('恢复保留完整作者方法与来源，去重仅作用于相同块', () => {
  const oldSource = '<CHARACTER_CARDS_FULL>区外角色资料完整尾。</CHARACTER_CARDS_FULL>';
  const nestedSource = '<CHARACTER_CARDS_FULL>区内角色资料完整尾。</CHARACTER_CARDS_FULL>';
  const style = '<RUIN_CREATIVE_REFERENCES>本轮所选释义完整尾。</RUIN_CREATIVE_REFERENCES>';
  const original = [
    '<RUIN_SELECTED_CANDIDATE_EXPANSION>',
    'Copy these fixed fields exactly: {"schema":"eyon.ruin.expansion.v1","requestId":"style-recovery","candidateKey":"candidate-1"}',
    RUIN_WRITING_GUIDANCE, style, oldSource, RUIN_REVISION,
    '<SELECTED_OUTLINE_READ_ONLY>{"id":"candidate-1"}</SELECTED_OUTLINE_READ_ONLY>',
    '<REFERENCE_DATA_READ_ONLY>' + sources[0].content + style + nestedSource + '</REFERENCE_DATA_READ_ONLY>',
  ].join('\n');
  const recovery = buildCompactRuinExpansionRecoveryPrompt(original)!;
  assert.ok(recovery.includes(RUIN_WRITING_GUIDANCE));
  assert.equal(recovery.match(/<RUIN_REVISION>([\s\S]*?)<\/RUIN_REVISION>/u)![1].trim(),
    RUIN_REVISION.match(/<RUIN_REVISION>([\s\S]*?)<\/RUIN_REVISION>/u)![1].trim());
  assert.equal(recovery.split('<RUIN_REVISION>').length - 1, 1);
  assert.doesNotMatch(RUIN_WRITING_GUIDANCE + RUIN_REVISION, /。/u);
  assert.ok(recovery.includes(sources[0].content), '原文首尾与全部正文不裁剪');
  assert.match(recovery, /<CHARACTER_CARDS_FULL>\s*区外角色资料完整尾。\s*<\/CHARACTER_CARDS_FULL>/u);
  assert.ok(recovery.includes(nestedSource), '不同版本的完整来源都保留');
  assert.equal(recovery.split(style).length - 1, 1, '嵌入完整区的相同释义去重');
  assert.doesNotMatch(recovery, /<TRANSLATION_DRAFT_PROTOCOL>/u);
  assert.match(recovery, /candidate contains exactly one field: historyProse/u);
});

test('任务有正向可玩方法，原有解释/规模/奖励协议不变', () => {
  const text = buildRuinTaskPrompt({ direction: '陪花灵玩积木', runId: 'run-refactor', ruinTime: '神明纪元早期',
    ruinLocation: '幽谷溪畔', entryHistory: null, recentNarrative: [], interpretation: '原意锁定', scale: '即时互动' });
  assert.match(text, /一次回应、试验、发现或合作/u);
  assert.match(text, /【原意锁定】/u); assert.match(text, /【即时互动】/u);
  assert.match(text, /通用价值结算/u); assert.match(text, /不得输出货币、G或EXP/u);
  assert.match(text, /eyon.ruin-task.v1/u); assert.match(text, /不增加.*字段|itemReward/u);
});

test('开发文档采用预准备返程和本地档案，不宣称继续维护镜像', () => {
  const handoff = rule('12_墟境任务规则-脚本交接.txt');
  assert.match(handoff, /准备成功后创建唯一正常玩家楼/u);
  assert.match(handoff, /正文“遣返吧”等只表达意愿/u);
  assert.doesNotMatch(handoff, /流程B不得阻塞流程A/u);
  assert.match(rule('07_蝴蝶效应与墟境状态面板读取契约.txt'), /visibleButterflyArchives/u);
  assert.doesNotMatch(rule('07_蝴蝶效应与墟境状态面板读取契约.txt'), /resolveArchiveWorldbookName|面板正文入口读取世界书镜像/u);
  assert.match(rule('04_本地资料库与命名空间契约.txt'), /镜像写入已退役/u);
});
