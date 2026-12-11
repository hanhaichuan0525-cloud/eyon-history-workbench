import type { WorkbenchNamespace } from '../core/namespace.ts';
import { namespaceKey, recordKey } from '../core/namespace.ts';
import {
  RuinSelectedCharacterSchema,
  type RuinGenerationInput,
} from '../schemas/ruin.ts';
import {
  historyDatabase,
  requestResult,
  RUIN_REFERENCE_STORE,
  transactionComplete,
} from './database.ts';

export type RuinSelectedCharacter = RuinGenerationInput['selectedCharacters'][number];

export interface RuinBiographyReference {
  referenceId: string;
  recordKey: string;
  biographyId: string;
  title: string;
  span: string;
  summary: string;
}

export interface RuinShixiangAnnalSummary {
  id: string;
  stage?: string;
  era: string;
  start?: string;
  end?: string;
  place: string;
  title?: string;
  change: string;
  people?: string[];
}

export interface RuinShixiangReference {
  referenceId: string;
  exhibitId: string;
  title: string;
  form: string;
  subtypes: string[];
  nodeId: string;
  era: string;
  start?: string;
  place: string;
  change?: string;
  action?: string;
  hook: string;
  /** 事相整体一句话概述；墟境据此把参考视为整件事相而非单节点切片。 */
  intro?: string;
  /** 事相本体特征（如身份/材质/核心效用）与完整沿革精华。 */
  summary?: string;
  /** 事相完整年表，供墟境自动对比玩家输入的时间/地点处于何处或是否缺席。 */
  annals?: RuinShixiangAnnalSummary[];
}

export interface WorldSettingGenealogyRef {
  referenceId: string;
  recordKey: string;
  nodeId: string;
  name: string;
  requestId?: string;
}

export interface WorldSettingGenealogyTreeRef {
  referenceId: string;
  recordKey: string;
  focusName: string;
  requestId?: string;
}

export type MemoryLampMode = 'blue' | 'green' | 'red';

export function resolveExplicitLampMode(
  modes: Readonly<Record<string, MemoryLampMode>> | undefined,
  key: string,
): MemoryLampMode | null {
  if (!modes || !Object.hasOwn(modes, key)) return null;
  const value = modes[key];
  return value === 'blue' || value === 'green' || value === 'red' ? value : null;
}

export interface RuinCharacterReferenceRecord {
  key: string;
  namespace: WorkbenchNamespace;
  selectedCharacters: RuinSelectedCharacter[];
  selectedBiographies?: RuinBiographyReference[];
  selectedShixiang?: RuinShixiangReference[];
  worldSettingShixiangIds?: string[];
  worldSettingBiographyIds?: string[];
  worldSettingGenealogyNodes?: WorldSettingGenealogyRef[];
  worldSettingGenealogyTrees?: WorldSettingGenealogyTreeRef[];
  mutedShixiangIds?: string[];
  mutedBiographyIds?: string[];
  mutedButterflyRunIds?: string[];
  memoryKeywordOverrides?: Record<string, string[]>;
  memoryLampModes?: Record<string, MemoryLampMode>;
  updatedAt: number;
}

export interface RuinCharacterReferenceRepository {
  read(namespace: WorkbenchNamespace): Promise<RuinSelectedCharacter[]>;
  write(
    namespace: WorkbenchNamespace,
    selectedCharacters: RuinSelectedCharacter[],
  ): Promise<RuinSelectedCharacter[]>;
  readBiographies(namespace: WorkbenchNamespace): Promise<RuinBiographyReference[]>;
  writeBiographies(
    namespace: WorkbenchNamespace,
    biographies: RuinBiographyReference[],
  ): Promise<RuinBiographyReference[]>;
  readShixiang(namespace: WorkbenchNamespace): Promise<RuinShixiangReference[]>;
  writeShixiang(
    namespace: WorkbenchNamespace,
    references: RuinShixiangReference[],
  ): Promise<RuinShixiangReference[]>;
  readWorldSettingShixiangIds?(namespace: WorkbenchNamespace): Promise<string[]>;
  writeWorldSettingShixiangIds?(
    namespace: WorkbenchNamespace,
    exhibitIds: string[],
  ): Promise<string[]>;
  readWorldSettingBiographyIds?(namespace: WorkbenchNamespace): Promise<string[]>;
  writeWorldSettingBiographyIds?(
    namespace: WorkbenchNamespace,
    biographyIds: string[],
  ): Promise<string[]>;
  readWorldSettingGenealogyNodes?(namespace: WorkbenchNamespace): Promise<WorldSettingGenealogyRef[]>;
  writeWorldSettingGenealogyNodes?(
    namespace: WorkbenchNamespace,
    refs: WorldSettingGenealogyRef[],
  ): Promise<WorldSettingGenealogyRef[]>;
  readWorldSettingGenealogyTrees?(namespace: WorkbenchNamespace): Promise<WorldSettingGenealogyTreeRef[]>;
  writeWorldSettingGenealogyTrees?(
    namespace: WorkbenchNamespace,
    refs: WorldSettingGenealogyTreeRef[],
  ): Promise<WorldSettingGenealogyTreeRef[]>;
  readMutedShixiangIds?(namespace: WorkbenchNamespace): Promise<string[]>;
  writeMutedShixiangIds?(
    namespace: WorkbenchNamespace,
    exhibitIds: string[],
  ): Promise<string[]>;
  readMutedBiographyIds?(namespace: WorkbenchNamespace): Promise<string[]>;
  writeMutedBiographyIds?(
    namespace: WorkbenchNamespace,
    biographyIds: string[],
  ): Promise<string[]>;
  readMutedButterflyRunIds?(namespace: WorkbenchNamespace): Promise<string[]>;
  writeMutedButterflyRunIds?(
    namespace: WorkbenchNamespace,
    runIds: string[],
  ): Promise<string[]>;
  readMemoryKeywordOverrides?(
    namespace: WorkbenchNamespace,
  ): Promise<Record<string, string[]>>;
  writeMemoryKeywordOverrides?(
    namespace: WorkbenchNamespace,
    overrides: Record<string, string[]>,
  ): Promise<Record<string, string[]>>;
  readMemoryLampModes?(
    namespace: WorkbenchNamespace,
  ): Promise<Record<string, MemoryLampMode>>;
  writeMemoryLampModes?(
    namespace: WorkbenchNamespace,
    modes: Record<string, MemoryLampMode>,
  ): Promise<Record<string, MemoryLampMode>>;
}

export function ruinCharacterReferenceKey(
  namespace: WorkbenchNamespace,
): string {
  return recordKey(namespace, 'ruinCharacterReferences', 'current');
}

function mergeReferenceRecord(
  namespace: WorkbenchNamespace,
  existing: RuinCharacterReferenceRecord | undefined,
  patch: Partial<Pick<
    RuinCharacterReferenceRecord,
    'selectedCharacters'
    | 'selectedBiographies'
    | 'selectedShixiang'
    | 'worldSettingShixiangIds'
    | 'worldSettingBiographyIds'
    | 'worldSettingGenealogyNodes'
    | 'worldSettingGenealogyTrees'
    | 'mutedShixiangIds'
    | 'mutedBiographyIds'
    | 'mutedButterflyRunIds'
    | 'memoryKeywordOverrides'
    | 'memoryLampModes'
  >>,
): RuinCharacterReferenceRecord {
  return {
    key: ruinCharacterReferenceKey(namespace),
    namespace: structuredClone(namespace),
    selectedCharacters: structuredClone(patch.selectedCharacters ?? existing?.selectedCharacters ?? []),
    selectedBiographies: structuredClone(patch.selectedBiographies ?? existing?.selectedBiographies ?? []),
    selectedShixiang: structuredClone(patch.selectedShixiang ?? existing?.selectedShixiang ?? []),
    worldSettingShixiangIds: structuredClone(patch.worldSettingShixiangIds ?? existing?.worldSettingShixiangIds ?? []),
    worldSettingBiographyIds: structuredClone(patch.worldSettingBiographyIds ?? existing?.worldSettingBiographyIds ?? []),
    worldSettingGenealogyNodes: structuredClone(patch.worldSettingGenealogyNodes ?? existing?.worldSettingGenealogyNodes ?? []),
    worldSettingGenealogyTrees: structuredClone(patch.worldSettingGenealogyTrees ?? existing?.worldSettingGenealogyTrees ?? []),
    mutedShixiangIds: structuredClone(patch.mutedShixiangIds ?? existing?.mutedShixiangIds ?? []),
    mutedBiographyIds: structuredClone(patch.mutedBiographyIds ?? existing?.mutedBiographyIds ?? []),
    mutedButterflyRunIds: structuredClone(patch.mutedButterflyRunIds ?? existing?.mutedButterflyRunIds ?? []),
    memoryKeywordOverrides: structuredClone(patch.memoryKeywordOverrides ?? existing?.memoryKeywordOverrides ?? {}),
    memoryLampModes: structuredClone(patch.memoryLampModes ?? existing?.memoryLampModes ?? {}),
    updatedAt: Date.now(),
  };
}

export class MemoryRuinCharacterReferenceRepository
implements RuinCharacterReferenceRepository {
  private readonly records = new Map<string, RuinCharacterReferenceRecord>();

  async read(namespace: WorkbenchNamespace): Promise<RuinSelectedCharacter[]> {
    return structuredClone(
      this.records.get(ruinCharacterReferenceKey(namespace))?.selectedCharacters
      ?? [],
    );
  }

  async write(
    namespace: WorkbenchNamespace,
    selectedCharacters: RuinSelectedCharacter[],
  ): Promise<RuinSelectedCharacter[]> {
    const parsed = parseCharacters(selectedCharacters);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { selectedCharacters: parsed }));
    return structuredClone(parsed);
  }

  async readBiographies(namespace: WorkbenchNamespace): Promise<RuinBiographyReference[]> {
    return structuredClone(
      this.records.get(ruinCharacterReferenceKey(namespace))?.selectedBiographies ?? [],
    );
  }

  async writeBiographies(
    namespace: WorkbenchNamespace,
    biographies: RuinBiographyReference[],
  ): Promise<RuinBiographyReference[]> {
    const key = ruinCharacterReferenceKey(namespace);
    const parsed = parseBiographies(biographies);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { selectedBiographies: parsed }));
    return structuredClone(parsed);
  }

  async readShixiang(namespace: WorkbenchNamespace): Promise<RuinShixiangReference[]> {
    return structuredClone(this.records.get(ruinCharacterReferenceKey(namespace))?.selectedShixiang ?? []);
  }

  async writeShixiang(namespace: WorkbenchNamespace, references: RuinShixiangReference[]): Promise<RuinShixiangReference[]> {
    const key = ruinCharacterReferenceKey(namespace);
    const parsed = parseShixiang(references);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { selectedShixiang: parsed }));
    return structuredClone(parsed);
  }

  async readWorldSettingShixiangIds(namespace: WorkbenchNamespace): Promise<string[]> {
    return parseWorldSettingIds(this.records.get(ruinCharacterReferenceKey(namespace))?.worldSettingShixiangIds ?? []);
  }

  async writeWorldSettingShixiangIds(namespace: WorkbenchNamespace, exhibitIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(exhibitIds);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { worldSettingShixiangIds: parsed }));
    return structuredClone(parsed);
  }

  async readWorldSettingBiographyIds(namespace: WorkbenchNamespace): Promise<string[]> {
    return parseWorldSettingIds(this.records.get(ruinCharacterReferenceKey(namespace))?.worldSettingBiographyIds ?? []);
  }

  async writeWorldSettingBiographyIds(namespace: WorkbenchNamespace, biographyIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(biographyIds);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { worldSettingBiographyIds: parsed }));
    return structuredClone(parsed);
  }

  async readWorldSettingGenealogyNodes(namespace: WorkbenchNamespace): Promise<WorldSettingGenealogyRef[]> {
    return parseWorldSettingGenealogyRefs(
      this.records.get(ruinCharacterReferenceKey(namespace))?.worldSettingGenealogyNodes ?? [],
    );
  }

  async writeWorldSettingGenealogyNodes(
    namespace: WorkbenchNamespace,
    refs: WorldSettingGenealogyRef[],
  ): Promise<WorldSettingGenealogyRef[]> {
    const parsed = parseWorldSettingGenealogyRefs(refs);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { worldSettingGenealogyNodes: parsed }));
    return structuredClone(parsed);
  }

  async readWorldSettingGenealogyTrees(namespace: WorkbenchNamespace): Promise<WorldSettingGenealogyTreeRef[]> {
    return parseWorldSettingGenealogyTreeRefs(
      this.records.get(ruinCharacterReferenceKey(namespace))?.worldSettingGenealogyTrees ?? [],
    );
  }

  async writeWorldSettingGenealogyTrees(
    namespace: WorkbenchNamespace,
    refs: WorldSettingGenealogyTreeRef[],
  ): Promise<WorldSettingGenealogyTreeRef[]> {
    const parsed = parseWorldSettingGenealogyTreeRefs(refs);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { worldSettingGenealogyTrees: parsed }));
    return structuredClone(parsed);
  }

  async readMutedShixiangIds(namespace: WorkbenchNamespace): Promise<string[]> {
    return parseWorldSettingIds(this.records.get(ruinCharacterReferenceKey(namespace))?.mutedShixiangIds ?? []);
  }

  async writeMutedShixiangIds(namespace: WorkbenchNamespace, exhibitIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(exhibitIds);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { mutedShixiangIds: parsed }));
    return structuredClone(parsed);
  }

  async readMutedBiographyIds(namespace: WorkbenchNamespace): Promise<string[]> {
    return parseWorldSettingIds(this.records.get(ruinCharacterReferenceKey(namespace))?.mutedBiographyIds ?? []);
  }

  async writeMutedBiographyIds(namespace: WorkbenchNamespace, biographyIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(biographyIds);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { mutedBiographyIds: parsed }));
    return structuredClone(parsed);
  }

  async readMutedButterflyRunIds(namespace: WorkbenchNamespace): Promise<string[]> {
    return parseWorldSettingIds(this.records.get(ruinCharacterReferenceKey(namespace))?.mutedButterflyRunIds ?? []);
  }

  async writeMutedButterflyRunIds(namespace: WorkbenchNamespace, runIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(runIds);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { mutedButterflyRunIds: parsed }));
    return structuredClone(parsed);
  }

  async readMemoryKeywordOverrides(namespace: WorkbenchNamespace): Promise<Record<string, string[]>> {
    return parseMemoryKeywordOverrides(
      this.records.get(ruinCharacterReferenceKey(namespace))?.memoryKeywordOverrides,
    );
  }

  async writeMemoryKeywordOverrides(
    namespace: WorkbenchNamespace,
    overrides: Record<string, string[]>,
  ): Promise<Record<string, string[]>> {
    const parsed = parseMemoryKeywordOverrides(overrides);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { memoryKeywordOverrides: parsed }));
    return structuredClone(parsed);
  }

  async readMemoryLampModes(namespace: WorkbenchNamespace): Promise<Record<string, MemoryLampMode>> {
    return parseMemoryLampModes(
      this.records.get(ruinCharacterReferenceKey(namespace))?.memoryLampModes,
    );
  }

  async writeMemoryLampModes(
    namespace: WorkbenchNamespace,
    modes: Record<string, MemoryLampMode>,
  ): Promise<Record<string, MemoryLampMode>> {
    const parsed = parseMemoryLampModes(modes);
    const key = ruinCharacterReferenceKey(namespace);
    this.records.set(key, mergeReferenceRecord(namespace, this.records.get(key), { memoryLampModes: parsed }));
    return structuredClone(parsed);
  }
}

export class IndexedDbRuinCharacterReferenceRepository
implements RuinCharacterReferenceRepository {
  private async readRecord(namespace: WorkbenchNamespace): Promise<RuinCharacterReferenceRecord | undefined> {
    const database = await historyDatabase();
    const transaction = database.transaction(RUIN_REFERENCE_STORE, 'readonly');
    const record = await requestResult<
      (RuinCharacterReferenceRecord & { namespaceKey: string }) | undefined
    >(transaction.objectStore(RUIN_REFERENCE_STORE).get(ruinCharacterReferenceKey(namespace)));
    await transactionComplete(transaction);
    return record;
  }

  private async patchRecord(
    namespace: WorkbenchNamespace,
    patch: Parameters<typeof mergeReferenceRecord>[2],
  ): Promise<void> {
    const database = await historyDatabase();
    const transaction = database.transaction(RUIN_REFERENCE_STORE, 'readwrite');
    const store = transaction.objectStore(RUIN_REFERENCE_STORE);
    const key = ruinCharacterReferenceKey(namespace);
    const existing = await requestResult<RuinCharacterReferenceRecord | undefined>(store.get(key));
    store.put({
      ...mergeReferenceRecord(namespace, existing, patch),
      namespaceKey: namespaceKey(namespace),
    });
    await transactionComplete(transaction);
  }

  async read(namespace: WorkbenchNamespace): Promise<RuinSelectedCharacter[]> {
    const record = await this.readRecord(namespace);
    return record ? parseCharacters(record.selectedCharacters) : [];
  }

  async write(
    namespace: WorkbenchNamespace,
    selectedCharacters: RuinSelectedCharacter[],
  ): Promise<RuinSelectedCharacter[]> {
    const parsed = parseCharacters(selectedCharacters);
    await this.patchRecord(namespace, { selectedCharacters: parsed });
    return structuredClone(parsed);
  }

  async readBiographies(namespace: WorkbenchNamespace): Promise<RuinBiographyReference[]> {
    const record = await this.readRecord(namespace);
    return parseBiographies(record?.selectedBiographies ?? []);
  }

  async writeBiographies(
    namespace: WorkbenchNamespace,
    biographies: RuinBiographyReference[],
  ): Promise<RuinBiographyReference[]> {
    const parsed = parseBiographies(biographies);
    await this.patchRecord(namespace, { selectedBiographies: parsed });
    return structuredClone(parsed);
  }

  async readShixiang(namespace: WorkbenchNamespace): Promise<RuinShixiangReference[]> {
    const record = await this.readRecord(namespace);
    return parseShixiang(record?.selectedShixiang ?? []);
  }

  async writeShixiang(namespace: WorkbenchNamespace, references: RuinShixiangReference[]): Promise<RuinShixiangReference[]> {
    const parsed = parseShixiang(references);
    await this.patchRecord(namespace, { selectedShixiang: parsed });
    return structuredClone(parsed);
  }

  async readWorldSettingShixiangIds(namespace: WorkbenchNamespace): Promise<string[]> {
    const record = await this.readRecord(namespace);
    return parseWorldSettingIds(record?.worldSettingShixiangIds ?? []);
  }

  async writeWorldSettingShixiangIds(namespace: WorkbenchNamespace, exhibitIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(exhibitIds);
    await this.patchRecord(namespace, { worldSettingShixiangIds: parsed });
    return structuredClone(parsed);
  }

  async readWorldSettingBiographyIds(namespace: WorkbenchNamespace): Promise<string[]> {
    const record = await this.readRecord(namespace);
    return parseWorldSettingIds(record?.worldSettingBiographyIds ?? []);
  }

  async writeWorldSettingBiographyIds(namespace: WorkbenchNamespace, biographyIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(biographyIds);
    await this.patchRecord(namespace, { worldSettingBiographyIds: parsed });
    return structuredClone(parsed);
  }

  async readWorldSettingGenealogyNodes(namespace: WorkbenchNamespace): Promise<WorldSettingGenealogyRef[]> {
    const record = await this.readRecord(namespace);
    return parseWorldSettingGenealogyRefs(record?.worldSettingGenealogyNodes ?? []);
  }

  async writeWorldSettingGenealogyNodes(
    namespace: WorkbenchNamespace,
    refs: WorldSettingGenealogyRef[],
  ): Promise<WorldSettingGenealogyRef[]> {
    const parsed = parseWorldSettingGenealogyRefs(refs);
    await this.patchRecord(namespace, { worldSettingGenealogyNodes: parsed });
    return structuredClone(parsed);
  }

  async readWorldSettingGenealogyTrees(namespace: WorkbenchNamespace): Promise<WorldSettingGenealogyTreeRef[]> {
    const record = await this.readRecord(namespace);
    return parseWorldSettingGenealogyTreeRefs(record?.worldSettingGenealogyTrees ?? []);
  }

  async writeWorldSettingGenealogyTrees(
    namespace: WorkbenchNamespace,
    refs: WorldSettingGenealogyTreeRef[],
  ): Promise<WorldSettingGenealogyTreeRef[]> {
    const parsed = parseWorldSettingGenealogyTreeRefs(refs);
    await this.patchRecord(namespace, { worldSettingGenealogyTrees: parsed });
    return structuredClone(parsed);
  }

  async readMutedShixiangIds(namespace: WorkbenchNamespace): Promise<string[]> {
    const record = await this.readRecord(namespace);
    return parseWorldSettingIds(record?.mutedShixiangIds ?? []);
  }

  async writeMutedShixiangIds(namespace: WorkbenchNamespace, exhibitIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(exhibitIds);
    await this.patchRecord(namespace, { mutedShixiangIds: parsed });
    return structuredClone(parsed);
  }

  async readMutedBiographyIds(namespace: WorkbenchNamespace): Promise<string[]> {
    const record = await this.readRecord(namespace);
    return parseWorldSettingIds(record?.mutedBiographyIds ?? []);
  }

  async writeMutedBiographyIds(namespace: WorkbenchNamespace, biographyIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(biographyIds);
    await this.patchRecord(namespace, { mutedBiographyIds: parsed });
    return structuredClone(parsed);
  }

  async readMutedButterflyRunIds(namespace: WorkbenchNamespace): Promise<string[]> {
    const record = await this.readRecord(namespace);
    return parseWorldSettingIds(record?.mutedButterflyRunIds ?? []);
  }

  async writeMutedButterflyRunIds(namespace: WorkbenchNamespace, runIds: string[]): Promise<string[]> {
    const parsed = parseWorldSettingIds(runIds);
    await this.patchRecord(namespace, { mutedButterflyRunIds: parsed });
    return structuredClone(parsed);
  }

  async readMemoryKeywordOverrides(namespace: WorkbenchNamespace): Promise<Record<string, string[]>> {
    const record = await this.readRecord(namespace);
    return parseMemoryKeywordOverrides(record?.memoryKeywordOverrides);
  }

  async writeMemoryKeywordOverrides(
    namespace: WorkbenchNamespace,
    overrides: Record<string, string[]>,
  ): Promise<Record<string, string[]>> {
    const parsed = parseMemoryKeywordOverrides(overrides);
    await this.patchRecord(namespace, { memoryKeywordOverrides: parsed });
    return structuredClone(parsed);
  }

  async readMemoryLampModes(namespace: WorkbenchNamespace): Promise<Record<string, MemoryLampMode>> {
    const record = await this.readRecord(namespace);
    return parseMemoryLampModes(record?.memoryLampModes);
  }

  async writeMemoryLampModes(
    namespace: WorkbenchNamespace,
    modes: Record<string, MemoryLampMode>,
  ): Promise<Record<string, MemoryLampMode>> {
    const parsed = parseMemoryLampModes(modes);
    await this.patchRecord(namespace, { memoryLampModes: parsed });
    return structuredClone(parsed);
  }
}

function parseMemoryLampModes(values: unknown): Record<string, MemoryLampMode> {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return {};
  const out: Record<string, MemoryLampMode> = {};
  for (const [rawKey, rawMode] of Object.entries(values as Record<string, unknown>)) {
    const key = rawKey.trim();
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (rawMode === 'blue' || rawMode === 'green' || rawMode === 'red') {
      out[key] = rawMode;
    }
  }
  return out;
}

function parseMemoryKeywordOverrides(values: unknown): Record<string, string[]> {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return {};
  const out: Record<string, string[]> = {};
  for (const [rawKey, rawList] of Object.entries(values as Record<string, unknown>)) {
    const key = rawKey.trim();
    if (!key || !Array.isArray(rawList) || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const entry of rawList) {
      if (typeof entry !== 'string') continue;
      const trimmed = entry.trim();
      const norm = trimmed.normalize('NFKC').toLocaleLowerCase('zh-CN').replace(/\s+/gu, '');
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      cleaned.push(trimmed);
    }
    // 保留空数组，显式表示该条目已手动清空绿灯触发词（不再自动触发）。
    out[key] = cleaned;
  }
  return out;
}

function parseShixiangAnnals(values: unknown): RuinShixiangAnnalSummary[] | undefined {
  if (!Array.isArray(values) || !values.length) return undefined;
  const out: RuinShixiangAnnalSummary[] = [];
  for (const raw of values) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = String(item.id ?? '').trim();
    const change = String(item.change ?? '').trim();
    if (!id || !change) continue;
    const people = Array.isArray(item.people)
      ? item.people.map(entry => String(entry ?? '').trim()).filter(Boolean)
      : undefined;
    out.push({
      id,
      ...(String(item.stage ?? '').trim() ? { stage: String(item.stage).trim() } : {}),
      era: String(item.era ?? '').trim(),
      ...(String(item.start ?? '').trim() ? { start: String(item.start).trim() } : {}),
      ...(String(item.end ?? '').trim() ? { end: String(item.end).trim() } : {}),
      place: String(item.place ?? '').trim(),
      ...(String(item.title ?? '').trim() ? { title: String(item.title).trim() } : {}),
      change,
      ...(people?.length ? { people } : {}),
    });
  }
  return out.length ? out : undefined;
}

function parseShixiang(values: RuinShixiangReference[]): RuinShixiangReference[] {
  const unique = new Map<string, RuinShixiangReference>();
  for (const value of values) {
    if (!value || typeof value !== 'object') continue;
    const exhibitId = String(value.exhibitId ?? '').trim();
    const nodeId = String(value.nodeId ?? '').trim();
    if (!exhibitId || !nodeId) continue;
    const start = String(value.start ?? '').trim();
    const change = String(value.change ?? '').trim();
    const action = String(value.action ?? '').trim();
    const intro = String(value.intro ?? '').trim();
    const summary = String(value.summary ?? '').trim();
    const annals = parseShixiangAnnals(value.annals);
    unique.set(`${exhibitId}:${nodeId}`, {
      referenceId: String(value.referenceId ?? `${exhibitId}:${nodeId}`), exhibitId,
      title: String(value.title ?? '').trim(), form: String(value.form ?? '').trim(),
      subtypes: Array.isArray(value.subtypes) ? value.subtypes.map(String).slice(0, 5) : [],
      nodeId, era: String(value.era ?? '').trim(),
      ...(start ? { start } : {}),
      place: String(value.place ?? '').trim(),
      ...(change ? { change } : {}),
      ...(action ? { action } : {}),
      hook: String(value.hook ?? '').trim(),
      ...(intro ? { intro } : {}),
      ...(summary ? { summary } : {}),
      ...(annals ? { annals } : {}),
    });
  }
  return [...unique.values()];
}

function parseWorldSettingIds(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    const id = String(item ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function parseWorldSettingGenealogyRefs(values: unknown): WorldSettingGenealogyRef[] {
  if (!Array.isArray(values)) return [];
  const unique = new Map<string, WorldSettingGenealogyRef>();
  for (const raw of values) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const recordKeyValue = String(item.recordKey ?? '').trim();
    const nodeId = String(item.nodeId ?? '').trim();
    if (!recordKeyValue || !nodeId) continue;
    const referenceId = String(item.referenceId ?? `${recordKeyValue}::${nodeId}`).trim();
    const requestId = String(item.requestId ?? '').trim();
    unique.set(referenceId, {
      referenceId,
      recordKey: recordKeyValue,
      nodeId,
      name: String(item.name ?? '').trim(),
      ...(requestId ? { requestId } : {}),
    });
  }
  return [...unique.values()];
}

function parseWorldSettingGenealogyTreeRefs(values: unknown): WorldSettingGenealogyTreeRef[] {
  if (!Array.isArray(values)) return [];
  const unique = new Map<string, WorldSettingGenealogyTreeRef>();
  for (const raw of values) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const recordKeyValue = String(item.recordKey ?? '').trim();
    if (!recordKeyValue) continue;
    const referenceId = String(item.referenceId ?? `tree:${recordKeyValue}`).trim();
    const requestId = String(item.requestId ?? '').trim();
    unique.set(recordKeyValue, {
      referenceId,
      recordKey: recordKeyValue,
      focusName: String(item.focusName ?? '').trim(),
      ...(requestId ? { requestId } : {}),
    });
  }
  return [...unique.values()];
}

function parseBiographies(values: RuinBiographyReference[]): RuinBiographyReference[] {
  const unique = new Map<string, RuinBiographyReference>();
  for (const value of values) {
    if (!value || typeof value !== 'object') continue;
    const referenceId = String(value.referenceId ?? '').trim();
    const recordKey = String(value.recordKey ?? '').trim();
    const biographyId = String(value.biographyId ?? '').trim();
    if (!referenceId || !recordKey || !biographyId) continue;
    unique.set(referenceId, {
      referenceId,
      recordKey,
      biographyId,
      title: String(value.title ?? '').trim(),
      span: String(value.span ?? '').trim(),
      summary: String(value.summary ?? '').trim(),
    });
  }
  return [...unique.values()];
}

function parseCharacters(
  selectedCharacters: RuinSelectedCharacter[],
): RuinSelectedCharacter[] {
  const unique = new Map<string, RuinSelectedCharacter>();
  for (const value of selectedCharacters) {
    const parsed = RuinSelectedCharacterSchema.parse(value);
    unique.set(ruinCharacterReferenceIdentity(parsed), parsed);
  }
  return [...unique.values()];
}

export function ruinCharacterReferenceIdentity(
  character: RuinSelectedCharacter,
): string {
  return character.referenceId ?? character.mvuId;
}

export function pruneStaleGenealogyReferences(
  selectedCharacters: RuinSelectedCharacter[],
  staleRequestIds: ReadonlySet<string>,
  focusMvuId: string,
): RuinSelectedCharacter[] {
  return selectedCharacters.filter(character => {
    if (character.source !== 'genealogy') return true;
    if (!character.referenceId) return character.mvuId !== focusMvuId;

    for (const requestId of staleRequestIds) {
      if (character.referenceId.startsWith(`genealogy:${requestId}:`)) {
        return false;
      }
    }
    return true;
  });
}
