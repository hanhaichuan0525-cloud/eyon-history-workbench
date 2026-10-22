import type { AlchemyMonsterDocument } from './model.ts';

const ERA_TOKEN = /[\u4e00-\u9fa5]{2,8}纪元/u;
const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase('zh-CN').replace(/\s+/gu, '');
const splitLocation = (location: string) => location.split(/[-—–/／·、>＞]+/u).map(part => part.trim()).filter(Boolean);

/** 需要逐字落地的层级数：至少「大陆＋地区」两段，最后一段现场留给现场描述。 */
function requiredAnchors(count: number): number {
  return Math.max(1, Math.min(2, count - 1));
}

/**
 * 落点核对：纪元与地点的大层必须能从本次材料（或玩家写的历史偏好）里逐字找到。
 *
 * 四条刻意的宽松约定（改这里前先读）：
 * 1. 材料里没有任何「××纪元」时只查格式——没有可核对的东西，就不假装核对过；
 * 2. 地点只核对前两段（大陆／地区），最后一段与中间现场允许新造：世界书往往只给到「珍珠湾」这一级，
 *    逼模型把四层全写成真名只会让它编，反而丢掉落点的可信度；
 * 3. 玩家在历史偏好里写明的时地也算材料；
 * 4. 只在这个边界拒绝，不做自动重试、不裁剪、不改写文档。
 */
export function assertMonsterAnchoring(
  document: AlchemyMonsterDocument,
  material: string,
  preference = '',
): void {
  const era = document.era.trim();
  const time = document.time.trim();
  if (!time.startsWith(era)) throw new Error('时间必须以纪元名开头，例如「复兴纪元 488 年 冬」；档案未保存');
  if (!ERA_TOKEN.test(`${material}\n${preference}`)) return;
  const source = normalize(`${material}\n${preference}`);
  if (!source.includes(normalize(era))) {
    throw new Error(`纪元「${era}」不在本次史料或历史偏好里；档案不能自造纪元，请重新凝成`);
  }
  const segments = splitLocation(document.location);
  if (segments.length < 3) {
    throw new Error('地点至少要写到「大陆-地区-现场」三层；档案未保存');
  }
  const required = requiredAnchors(segments.length);
  const missing = segments.slice(0, required).filter(segment => !source.includes(normalize(segment)));
  if (missing.length) {
    throw new Error(`地点里的「${missing.join('、')}」不在本次史料里；大陆与地区要逐字取自材料，往下的现场可以自己写`);
  }
}
