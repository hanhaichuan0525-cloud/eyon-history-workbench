import { namespaceKey, type WorkbenchNamespace } from '../core/namespace.ts';
import { assessArtifactCanonBindingsSafely } from '../core/artifactCanonAssessment.ts';
import { currentArtifactCanonAssessmentTarget } from '../core/artifactCanonConsumption.ts';
import type { ArtifactCanonBinding, CanonBranch } from '../retrieval/contracts.ts';
import { ALCHEMY_STORE, historyDatabase, requestResult, transactionComplete } from '../storage/database.ts';
import type { ShixiangControl, ShixiangDocument } from './shixiangModel.ts';
import type { ShixiangDraw, ShixiangQuote } from './shixiangRecipe.ts';

export type ShixiangExhibitStatus = 'ready' | 'pending' | 'paid' | 'unverified';
export type ShixiangCanonValidityStatus = 'current' | 'stale' | 'unbound';

export interface ShixiangExhibit {
  id: string;
  namespace: WorkbenchNamespace;
  operationId: string;
  status: ShixiangExhibitStatus;
  control: ShixiangControl;
  document: ShixiangDocument;
  quote: ShixiangQuote;
  draw: ShixiangDraw;
  cardsSnapshot: unknown[];
  canonBindings?: ArtifactCanonBinding[];
  createdAt: number;
}

/** 根据当前聊天 Canon 分支判定事相藏品的史实有效性；无绑定的旧藏品保持 unbound 兼容。 */
export function assessShixiangExhibitCanon(
  exhibit: ShixiangExhibit,
  branch?: CanonBranch | null,
): ShixiangCanonValidityStatus {
  const bindings = exhibit.canonBindings ?? [];
  if (!bindings.length || !branch) return 'unbound';
  if (bindings.some(binding => binding.branchId !== branch.branchId)) return 'stale';
  const view = currentArtifactCanonAssessmentTarget({ bindings, branch });
  const { assessments, failures } = assessArtifactCanonBindingsSafely({ bindings, view, branch });
  if (failures.length > 0) return 'stale';
  if (assessments.some(item => item.status === 'stale' || item.status === 'partially-stale' || item.status === 'orphaned')) {
    return 'stale';
  }
  if (assessments.some(item => item.status === 'uncertain')) return 'unbound';
  return 'current';
}
export interface ShixiangOperationRecord {
  id: string;
  namespace: WorkbenchNamespace;
  status: 'quoted' | 'generated' | 'ready' | 'paid' | 'pending' | 'pending-verification';
  quote: ShixiangQuote;
  draw: ShixiangDraw;
  cardsSnapshot: unknown[];
  exhibitId?: string;
  createdAt: number;
}

export interface ShixiangRepository {
  exhibits(namespace: WorkbenchNamespace): Promise<ShixiangExhibit[]>;
  operations(namespace: WorkbenchNamespace): Promise<ShixiangOperationRecord[]>;
  saveExhibit(value: ShixiangExhibit): Promise<void>;
  saveOperation(value: ShixiangOperationRecord): Promise<void>;
  deleteExhibit(namespace: WorkbenchNamespace, id: string): Promise<void>;
  clear(namespace: WorkbenchNamespace): Promise<number>;
}

type Stored = { key: string; namespaceKey: string; kind: 'shixiang' | 'shixiang-operation'; value: ShixiangExhibit | ShixiangOperationRecord };

export class IndexedDbShixiangRepository implements ShixiangRepository {
  private async list<T>(namespace: WorkbenchNamespace, kind: Stored['kind']): Promise<T[]> {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readonly');
    const done = transactionComplete(tx);
    const records = await requestResult<Stored[]>(tx.objectStore(ALCHEMY_STORE).index('namespace').getAll(namespaceKey(namespace)));
    await done;
    return records.filter(item => item.kind === kind).map(item => item.value as T);
  }
  async exhibits(namespace: WorkbenchNamespace) { return this.list<ShixiangExhibit>(namespace, 'shixiang'); }
  async operations(namespace: WorkbenchNamespace) { return this.list<ShixiangOperationRecord>(namespace, 'shixiang-operation'); }
  async saveExhibit(value: ShixiangExhibit) {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    tx.objectStore(ALCHEMY_STORE).put({ key: `${namespaceKey(value.namespace)}::shixiang::${value.id}`, namespaceKey: namespaceKey(value.namespace), kind: 'shixiang', value: structuredClone(value) });
    await done;
  }
  async saveOperation(value: ShixiangOperationRecord) {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    tx.objectStore(ALCHEMY_STORE).put({ key: `${namespaceKey(value.namespace)}::shixiang-operation::${value.id}`, namespaceKey: namespaceKey(value.namespace), kind: 'shixiang-operation', value: structuredClone(value) });
    await done;
  }
  async deleteExhibit(namespace: WorkbenchNamespace, id: string) {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    tx.objectStore(ALCHEMY_STORE).delete(`${namespaceKey(namespace)}::shixiang::${id}`);
    await done;
  }
  async clear(namespace: WorkbenchNamespace): Promise<number> {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    const store = tx.objectStore(ALCHEMY_STORE);
    const records = await requestResult<Stored[]>(store.index('namespace').getAll(namespaceKey(namespace)));
    let cleared = 0;
    for (const record of records) {
      if (record.kind === 'shixiang') {
        store.delete(record.key);
        cleared += 1;
      } else if (record.kind === 'shixiang-operation') {
        store.delete(record.key);
      }
    }
    await done;
    return cleared;
  }
}

export class MemoryShixiangRepository implements ShixiangRepository {
  private readonly exhibitsById = new Map<string, ShixiangExhibit>();
  private readonly operationsById = new Map<string, ShixiangOperationRecord>();
  private key(namespace: WorkbenchNamespace, id: string) { return `${namespaceKey(namespace)}::${id}`; }
  async exhibits(namespace: WorkbenchNamespace) {
    return [...this.exhibitsById.entries()].filter(([key]) => key.startsWith(`${namespaceKey(namespace)}::`)).map(([, value]) => structuredClone(value));
  }
  async operations(namespace: WorkbenchNamespace) {
    return [...this.operationsById.entries()].filter(([key]) => key.startsWith(`${namespaceKey(namespace)}::`)).map(([, value]) => structuredClone(value));
  }
  async saveExhibit(value: ShixiangExhibit) { this.exhibitsById.set(this.key(value.namespace, value.id), structuredClone(value)); }
  async saveOperation(value: ShixiangOperationRecord) { this.operationsById.set(this.key(value.namespace, value.id), structuredClone(value)); }
  async deleteExhibit(namespace: WorkbenchNamespace, id: string) { this.exhibitsById.delete(this.key(namespace, id)); }
  async clear(namespace: WorkbenchNamespace): Promise<number> {
    const prefix = `${namespaceKey(namespace)}::`;
    const exhibitKeys = [...this.exhibitsById.keys()].filter(key => key.startsWith(prefix));
    exhibitKeys.forEach(key => this.exhibitsById.delete(key));
    const operationKeys = [...this.operationsById.keys()].filter(key => key.startsWith(prefix));
    operationKeys.forEach(key => this.operationsById.delete(key));
    return exhibitKeys.length;
  }
}
