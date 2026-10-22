import type { AlchemyMonsterDocument } from './model.ts';

/**
 * 卷宗软自检。
 *
 * 设计约束（不要改成硬失败）：
 * - 只产出提示，不抛错、不过滤字段、不触发重生成；
 * - 0.14.44 之前的卷宗没有 debt／closure，缺字段只提示，不视为损坏；
 * - 所有判定都在本地完成，不增加任何模型调用；
 * - 归一化后比较，避免因措辞与标点差异误报。
 *
 * 判断的目的只有一句：这份卷宗是不是「一件还没了结的事」，
 * 还是又一只「打赢就发装备」的通用怪物。
 */
export type AlchemyDossierWarningCode =
  | 'missing-debt'
  | 'missing-closure'
  | 'single-closure'
  | 'closure-not-distinct'
  | 'location-detached'
  | 'rewards-single-kind'
  | 'missing-omen'
  | 'missing-aftermath'
  | 'missing-faction';

export interface AlchemyDossierWarning {
  code: AlchemyDossierWarningCode;
  message: string;
}

const normalize = (value: string) =>
  value.normalize('NFKC').toLocaleLowerCase('zh-CN').replace(/[\s，。；：、·「」『』（）()【】\[\]—–-]+/gu, '');

const looksMeaningful = (value: string | undefined, min = 8): boolean =>
  typeof value === 'string' && normalize(value).length >= min;

/** 把 location 拆成可比较的地名片段，忽略过短的连接词。 */
function locationAnchors(location: string): string[] {
  return location
    .split(/[-—–/／·、>＞]+/u)
    .map(part => part.trim())
    .filter(part => normalize(part).length >= 2);
}

/**
 * 逐项检查，返回需要提示的项。空数组表示没有发现明显问题——
 * 不代表卷宗一定有趣，只代表没有被自动检出「通用兽」特征。
 */
export function reviewMonsterDossier(document: AlchemyMonsterDocument): AlchemyDossierWarning[] {
  const warnings: AlchemyDossierWarning[] = [];

  const v2 = document.dossierVersion === 2;
  if (v2) {
    if (!looksMeaningful(document.omen)) {
      warnings.push({ code: 'missing-omen', message: '没有写封页传闻：玩家第一眼读不到当地人怎么讲它' });
    }
    if (!looksMeaningful(document.aftermath)) {
      warnings.push({ code: 'missing-aftermath', message: '没有写余波：它被处理之后，世界不会留下任何变化' });
    }
    if (!document.faction) {
      warnings.push({ code: 'missing-faction', message: '没有写阵营：档案的基本信息缺一栏' });
    }
  } else if (!looksMeaningful(document.debt)) {
    warnings.push({
      code: 'missing-debt',
      message: '没有写历史债：这份卷宗不容易回答「它欠世界什么」，狩猎结束后世界可能不会有变化',
    });
  }

  const options = v2 ? [] : document.closure?.options ?? [];
  if (!v2 && options.length === 0) {
    warnings.push({
      code: 'missing-closure',
      message: '没有写收束抉择：玩家最后只剩「打赢／打输」，而不是「要什么、付什么」',
    });
  } else if (options.length === 1 && !options[0]!.choice.trim()) {
    warnings.push({
      code: 'single-closure',
      message: '收束只写了名字、没有写实际动作',
    });
  }

  for (const [code, field] of [
    ['choice', '实际动作'],
    ['cost', '代价'],
    ['outcome', '世界变化'],
  ] as const) {
    if (options.length === 0) break;
    if (options.every(option => !option[code].trim())) {
      warnings.push({
        code: 'single-closure',
        message: `每条收束都缺少「${field}」这一栏：抉择需要说清要做什么、要付什么或世界会变成什么样`,
      });
      break;
    }
  }

  if (options.length >= 2) {
    const outcomes = options.map(option => normalize(option.outcome));
    const duplicated =
      new Set(outcomes).size < outcomes.length
      || outcomes.some((left, index) => outcomes.some((right, other) => index !== other && left.length > 0 && right.includes(left) && left !== right));
    if (duplicated) {
      warnings.push({
        code: 'closure-not-distinct',
        message: '多条收束的世界变化过于接近：它们可能只是同一结果的不同说法',
      });
    }
  }

  const anchors = locationAnchors(document.location);
  const fitText = normalize(document.historyFit);
  if (anchors.length > 0 && !anchors.some(anchor => fitText.includes(normalize(anchor)))) {
    warnings.push({
      code: 'location-detached',
      message: '落点说明没有提到地点本身：historyFit 里最好写出它与当地环境或既有生态的关系',
    });
  }

  const categories = new Set(document.rewards.map(reward => reward.category ?? '物'));
  if (document.rewards.length >= 2 && categories.size === 1) {
    warnings.push({
      code: 'rewards-single-kind',
      message: `战利品全是「${[...categories][0]}」：也可以考虑一次可兑现的权利（权）或一份人情（债）`,
    });
  }

  return warnings;
}

/** 给界面判断是否按「三屏卷宗」渲染；旧卷宗没有结构化字段时仍走原版式。 */
export function hasStructuredDossier(document: AlchemyMonsterDocument): boolean {
  return looksMeaningful(document.debt) || (document.closure?.options.length ?? 0) > 0
    || looksMeaningful(document.omen) || looksMeaningful(document.aftermath) || Boolean(document.faction);
}
