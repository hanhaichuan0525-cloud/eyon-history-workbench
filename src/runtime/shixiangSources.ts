import { assessShixiangExhibitCanon, type ShixiangExhibit } from '../alchemy/shixiangRepository.ts';
import type { CanonBranch } from '../retrieval/contracts.ts';
import { extractShixiangKeywords, formatFullShixiangContent } from './canonMemoryChannel.ts';

export interface ShixiangContextSource {
  sourceId: string;
  title: string;
  content: string;
  keywords?: string[];
}

/** 把已入馆且在当前 Canon 分支未失效的事相投影为可检索档案源（按创建时间降序，去重）。 */
export function shixiangSources(
  exhibits: readonly ShixiangExhibit[],
  branch?: CanonBranch | null,
): ShixiangContextSource[] {
  const seen = new Set<string>();
  return [...exhibits]
    .filter(item => item.status === 'paid' || item.status === 'ready')
    .sort((left, right) => right.createdAt - left.createdAt)
    .flatMap(exhibit => {
      const id = exhibit.id.trim();
      const title = exhibit.document.title.trim();
      if (!id || !title || seen.has(id)) return [];
      const validity = assessShixiangExhibitCanon(exhibit, branch);
      if (validity === 'stale') return [];
      seen.add(id);
      const keywords = extractShixiangKeywords(exhibit);
      return [{
        sourceId: `shixiang:${id}`,
        title,
        content: formatFullShixiangContent(exhibit, validity, '馆藏档案'),
        ...(keywords.length ? { keywords } : {}),
      }];
    });
}
