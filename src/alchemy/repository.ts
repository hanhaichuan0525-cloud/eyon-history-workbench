import { namespaceKey, type WorkbenchNamespace } from '../core/namespace.ts';
import { ALCHEMY_STORE, historyDatabase, requestResult, transactionComplete } from '../storage/database.ts';
import type { AlchemyCollection, AlchemyArtifact } from './contracts.ts';

export interface AlchemyRepository {
  collections(namespace: WorkbenchNamespace): Promise<AlchemyCollection[]>;
  artifacts(namespace: WorkbenchNamespace): Promise<AlchemyArtifact[]>;
  saveCollection(value: AlchemyCollection): Promise<void>;
  saveArtifact(value: AlchemyArtifact, expectedEjs?: string): Promise<void>;
  deleteArtifact(key: string): Promise<void>;
}
type Stored = { key: string; namespaceKey: string; kind: 'collection' | 'artifact'; value: AlchemyCollection | AlchemyArtifact };
export class IndexedDbAlchemyRepository implements AlchemyRepository {
  private async list(namespace: WorkbenchNamespace, kind: Stored['kind']): Promise<Stored[]> {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readonly');
    const done = transactionComplete(tx);
    const records = await requestResult<Stored[]>(tx.objectStore(ALCHEMY_STORE).index('namespace').getAll(namespaceKey(namespace)));
    await done;
    return records.filter(item => item.kind === kind);
  }
  async collections(namespace: WorkbenchNamespace) { return (await this.list(namespace, 'collection')).map(item => item.value as AlchemyCollection); }
  async artifacts(namespace: WorkbenchNamespace) { return (await this.list(namespace, 'artifact')).map(item => item.value as AlchemyArtifact); }
  private async save(value: AlchemyCollection | AlchemyArtifact, kind: Stored['kind']) {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    tx.objectStore(ALCHEMY_STORE).put({ key: value.key, namespaceKey: namespaceKey(value.namespace), kind, value: structuredClone(value) });
    await done;
  }
  saveCollection(value: AlchemyCollection) { return this.save(value, 'collection'); }
  async deleteArtifact(key: string) {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    const store = tx.objectStore(ALCHEMY_STORE);
    const stored = await requestResult<Stored | undefined>(store.get(key));
    if (stored?.kind === 'artifact') store.delete(key);
    await done;
  }
  async saveArtifact(value: AlchemyArtifact, expectedEjs?: string) {
    if (expectedEjs === undefined) return this.save(value, 'artifact');
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    const store = tx.objectStore(ALCHEMY_STORE);
    const stored = await requestResult<Stored | undefined>(store.get(value.key));
    if (!stored || stored.kind !== 'artifact' || stored.namespaceKey !== namespaceKey(value.namespace) || (stored.value as AlchemyArtifact).ejs !== expectedEjs) {
      await done; throw new Error('卷宗已有新修改，未覆盖；请核对最新原稿，当前输入仍保留');
    }
    // Keep payment caches and any unrelated/forward-compatible fields from the
    // latest record, not a snapshot read before this transaction.
    store.put({ ...stored, value: { ...stored.value, document: value.document, ejs: value.ejs } });
    await done;
  }
}
export class MemoryAlchemyRepository implements AlchemyRepository {
  private materials = new Map<string, AlchemyCollection>();
  private results = new Map<string, AlchemyArtifact>();
  async collections(namespace: WorkbenchNamespace) { return [...this.materials.values()].filter(v => namespaceKey(v.namespace) === namespaceKey(namespace)).map(v => structuredClone(v)); }
  async artifacts(namespace: WorkbenchNamespace) { return [...this.results.values()].filter(v => namespaceKey(v.namespace) === namespaceKey(namespace)).map(v => structuredClone(v)); }
  async saveCollection(value: AlchemyCollection) { this.materials.set(value.key, structuredClone(value)); }
  async deleteArtifact(key: string) { this.results.delete(key); }
  async saveArtifact(value: AlchemyArtifact, expectedEjs?: string) {
    if (expectedEjs === undefined) { this.results.set(value.key, structuredClone(value)); return; }
    const current = this.results.get(value.key);
    if (!current || current.ejs !== expectedEjs || namespaceKey(current.namespace) !== namespaceKey(value.namespace)) throw new Error('卷宗已有新修改，未覆盖；请核对最新原稿，当前输入仍保留');
    this.results.set(value.key, structuredClone({ ...current, document: value.document, ejs: value.ejs }));
  }
}
