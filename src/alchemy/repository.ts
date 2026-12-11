import { namespaceKey, type WorkbenchNamespace } from '../core/namespace.ts';
import { ALCHEMY_STORE, historyDatabase, requestResult, transactionComplete } from '../storage/database.ts';
import type { AlchemyCollection } from './contracts.ts';
import type { AlchemyCard } from './cards.ts';

export interface AlchemyRepository {
  collections(namespace: WorkbenchNamespace): Promise<AlchemyCollection[]>;
  cards(namespace: WorkbenchNamespace): Promise<AlchemyCard[]>;
  saveCollection(value: AlchemyCollection): Promise<void>;
  saveCards(namespace: WorkbenchNamespace, values: AlchemyCard[]): Promise<void>;
  deleteCards(namespace: WorkbenchNamespace, ids: string[]): Promise<void>;
  clear(namespace: WorkbenchNamespace): Promise<{ collectionsCleared: number; cardsCleared: number }>;
}
type Stored = { key: string; namespaceKey: string; kind: 'collection' | 'card'; value: AlchemyCollection | AlchemyCard };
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
  async cards(namespace: WorkbenchNamespace) { return (await this.list(namespace, 'card')).map(item => item.value as AlchemyCard); }
  async saveCards(namespace: WorkbenchNamespace, values: AlchemyCard[]) {
    if (!values.length) return;
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    const store = tx.objectStore(ALCHEMY_STORE);
    for (const value of values) {
      store.put({ key: `${namespaceKey(namespace)}::card::${value.id}`, namespaceKey: namespaceKey(namespace), kind: 'card' as const, value: structuredClone(value) });
    }
    await done;
  }
  async deleteCards(namespace: WorkbenchNamespace, ids: string[]) {
    if (!ids.length) return;
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    const store = tx.objectStore(ALCHEMY_STORE);
    for (const id of ids) store.delete(`${namespaceKey(namespace)}::card::${id}`);
    await done;
  }
  async saveCollection(value: AlchemyCollection) {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    tx.objectStore(ALCHEMY_STORE).put({ key: value.key, namespaceKey: namespaceKey(value.namespace), kind: 'collection' as const, value: structuredClone(value) });
    await done;
  }
  async clear(namespace: WorkbenchNamespace): Promise<{ collectionsCleared: number; cardsCleared: number }> {
    const db = await historyDatabase();
    const tx = db.transaction(ALCHEMY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    const store = tx.objectStore(ALCHEMY_STORE);
    const records = await requestResult<Stored[]>(store.index('namespace').getAll(namespaceKey(namespace)));
    let collectionsCleared = 0;
    let cardsCleared = 0;
    for (const record of records) {
      if (record.kind === 'collection') {
        store.delete(record.key);
        collectionsCleared += 1;
      } else if (record.kind === 'card') {
        store.delete(record.key);
        cardsCleared += 1;
      }
    }
    await done;
    return { collectionsCleared, cardsCleared };
  }
}
export class MemoryAlchemyRepository implements AlchemyRepository {
  private materials = new Map<string, AlchemyCollection>();
  private cardRecords = new Map<string, AlchemyCard>();
  async collections(namespace: WorkbenchNamespace) { return [...this.materials.values()].filter(v => namespaceKey(v.namespace) === namespaceKey(namespace)).map(v => structuredClone(v)); }
  async cards(namespace: WorkbenchNamespace) { return [...this.cardRecords.entries()].filter(([key]) => key.startsWith(`${namespaceKey(namespace)}::`)).map(([, v]) => structuredClone(v)); }
  async saveCards(namespace: WorkbenchNamespace, values: AlchemyCard[]) { for (const value of values) this.cardRecords.set(`${namespaceKey(namespace)}::${value.id}`, structuredClone(value)); }
  async deleteCards(namespace: WorkbenchNamespace, ids: string[]) { for (const id of ids) this.cardRecords.delete(`${namespaceKey(namespace)}::${id}`); }
  async saveCollection(value: AlchemyCollection) { this.materials.set(value.key, structuredClone(value)); }
  async clear(namespace: WorkbenchNamespace): Promise<{ collectionsCleared: number; cardsCleared: number }> {
    const nsKey = namespaceKey(namespace);
    const collectionKeys = [...this.materials.entries()]
      .filter(([, value]) => namespaceKey(value.namespace) === nsKey)
      .map(([key]) => key);
    collectionKeys.forEach(key => this.materials.delete(key));
    const cardKeys = [...this.cardRecords.keys()].filter(key => key.startsWith(`${nsKey}::`));
    cardKeys.forEach(key => this.cardRecords.delete(key));
    return { collectionsCleared: collectionKeys.length, cardsCleared: cardKeys.length };
  }
}
