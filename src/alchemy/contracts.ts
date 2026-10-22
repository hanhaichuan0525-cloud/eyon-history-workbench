import type { WorkbenchNamespace } from '../core/namespace.ts';
import type { AlchemySourceBinding, AlchemyCausalChain, AlchemyDocument } from './model.ts';
import type { AlchemyProvenance } from './provenance.ts';

export interface AlchemyCollection {
  key: string;
  namespace: WorkbenchNamespace;
  id: string;
  title: string;
  source: AlchemySourceBinding;
  sourceText: string;
  chains: AlchemyCausalChain[];
  createdAt: number;
}

/** Transient action feedback, not another persisted recipe or game state. */
export interface AlchemyExtractionResult extends AlchemyCollection {
  extraction?: { updated: boolean; message: string };
}

export interface AlchemyArtifact {
  key: string;
  namespace: WorkbenchNamespace;
  id: string;
  requestId: string;
  collectionKey: string;
  chainIds: string[];
  /** Freeze the actual recipe; re-extracting its collection must not rewrite this. */
  selectedChains?: AlchemyCausalChain[];
  provenance?: AlchemyProvenance;
  document: AlchemyDocument;
  ejs: string;
  price: number;
  pricingRevision: string;
  createdAt: number;
  /** Current authority is the current floor's receipt, never this cached status. */
  paidAt?: number;
  paymentFloor?: number;
  runId?: string;
  /** Append-only visit identities, not progress. MVU on the selected floor owns
   * encounter/end state; revisiting must not hide an older legitimate run. */
  visitRunIds?: string[];
  /** Player confirmation only; never a wallet or proof that正文/MVU settled. */
  startIntent?: { messageId: number; swipeId: number | null; textHash: string };
}

export interface AlchemyPrices {
  event: number;
  monster: [number, number, number, number, number, number];
}

export interface AlchemySourceOption {
  kind: 'chat' | 'biography';
  id: string;
  title: string;
  preview: string;
  hash: string;
}

export interface AlchemyArtifactView extends AlchemyArtifact {
  state: 'unpaid' | 'ready' | 'pending' | 'active' | 'completed' | 'failed' | 'abandoned' | 'outside-history' | 'invalid';
  settlement?: 'quoted' | 'pending' | 'confirmed' | 'unverified';
  currentPrompt: string;
}

export interface AlchemySnapshot {
  balance: number | null;
  prices: AlchemyPrices;
  collections: Array<AlchemyCollection & { sourceChanged: boolean; provenance?: AlchemyProvenance }>;
  artifacts: AlchemyArtifactView[];
  busy: boolean;
  canEnterHistory: boolean;
  injectionStatus: 'clear' | 'active' | 'unverified';
}

export interface AlchemyCraftRequest {
  collectionKey: string;
  chainIds: string[];
  kind: 'event' | 'monster';
  tier?: number;
  historicalPreference?: string;
  /** Exact displayed quote; backend rejects a changed price. */
  expectedPrice: number;
}

export interface AlchemyWorkbenchApi {
  snapshot(): Promise<AlchemySnapshot>;
  listSources(kind: 'chat' | 'biography', offset?: number): Promise<AlchemySourceOption[]>;
  collect(source: { kind: 'chat' | 'biography'; id: string; hash: string }): Promise<AlchemyCollection>;
  extract(collectionKey: string): Promise<AlchemyExtractionResult>;
  craft(request: AlchemyCraftRequest): Promise<AlchemyArtifact>;
  pay(artifactKey: string, expectedPrice: number): Promise<void>;
  activate(artifactKey: string): Promise<void>;
  abandon(artifactKey: string): Promise<void>;
  removeArtifact(artifactKey: string): Promise<void>;
  enterHistory(artifactKey: string): Promise<void>;
  updateEvent(artifactKey: string, source: string, expectedSource: string): Promise<AlchemyArtifact>;
  updatePrices(prices: AlchemyPrices): Promise<AlchemyPrices>;
  cancel(): void;
}
