import type { WorkbenchNamespace } from '../core/namespace.ts';
import type { AlchemySourceBinding, AlchemyCausalChain } from './model.ts';
import type { AlchemyProvenance } from './provenance.ts';
import type { AlchemyCard } from './cards.ts';
import type { ShixiangForgeInput, ShixiangForgeResult, ShixiangQuoteResult } from './shixiangService.ts';
import type { ShixiangExhibit } from './shixiangRepository.ts';
import type { RuinShixiangReference } from '../storage/ruinReferences.ts';

export interface AlchemyCollection {
  key: string;
  namespace: WorkbenchNamespace;
  id: string;
  title: string;
  source: AlchemySourceBinding;
  sourceText: string;
  /** 旧档兼容字段：因果链提取已移除，读取旧收藏时仅用于关联历史卡片来源。 */
  chains?: AlchemyCausalChain[];
  createdAt: number;
}

export interface AlchemySourceOption {
  kind: 'chat' | 'biography';
  id: string;
  title: string;
  preview: string;
  hash: string;
}

export interface AlchemySnapshot {
  collections: Array<AlchemyCollection & { sourceChanged: boolean; provenance?: AlchemyProvenance }>;
  cards: AlchemyCard[];
  busy: boolean;
}

export interface AlchemyWorkbenchApi {
  snapshot(): Promise<AlchemySnapshot>;
  listSources(kind: 'chat' | 'biography', offset?: number): Promise<AlchemySourceOption[]>;
  collect(source: { kind: 'chat' | 'biography'; id: string; hash: string }): Promise<AlchemyCollection>;
  splitCards(collectionKey: string): Promise<AlchemyCard[]>;
  deleteCard(cardId: string): Promise<void>;
  quoteShixiang(cardIds: string[]): Promise<ShixiangQuoteResult>;
  forgeShixiang(input: ShixiangForgeInput): Promise<ShixiangForgeResult>;
  listShixiangExhibits(): Promise<ShixiangExhibit[]>;
  deleteShixiangExhibit(exhibitId: string): Promise<void>;
  listShixiangReferences(): Promise<RuinShixiangReference[]>;
  selectShixiangReference(exhibitId: string, nodeId?: string): Promise<RuinShixiangReference[]>;
  removeShixiangReference(exhibitId: string): Promise<RuinShixiangReference[]>;
  listWorldSettingShixiangIds?(): Promise<string[]>;
  toggleWorldSettingShixiang?(exhibitId: string): Promise<string[]>;
  listMutedShixiangIds?(): Promise<string[]>;
  toggleMutedShixiang?(exhibitId: string): Promise<string[]>;
  deleteAllCards(): Promise<void>;
  cancel(): void;
}
