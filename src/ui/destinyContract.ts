import type {
  DestinyContractSnapshot,
  DestinyRelationSnapshot,
} from '../adapters/host.ts';

export const CONTRACT_BASE_FP: Record<number, number | null> = {
  1: 200,
  2: 500,
  3: 2500,
  4: 5000,
  5: 50000,
  6: 150000,
  7: null,
};

export const REDEMPTION_REBOUND_FP: Record<number, number> = {
  1: 100,
  2: 250,
  3: 1250,
  4: 2500,
  5: 25000,
  6: 75000,
  7: 100000,
};

export interface AttitudePreset {
  id: string;
  label: string;
  percent: number;
}

export const ATTITUDE_PRESETS: readonly AttitudePreset[] = [
  { id: 'hostile-high', label: '敌意 (+100%)', percent: 100 },
  { id: 'hostile-low', label: '厌恶 (+50%)', percent: 50 },
  { id: 'neutral', label: '中立 (0%)', percent: 0 },
  { id: 'favor-low', label: '初好感 (-10%)', percent: -10 },
  { id: 'favor-mid', label: '深好感 (-30%)', percent: -30 },
  { id: 'favor-max', label: '满好感 (-50%)', percent: -50 },
];

export interface RuinExtractionCalculation {
  tier: number;
  baseFp: number | null;
  modifierPercent: number;
  contractCost: number | null;
  redemptionFp: number;
  netCost: number | null;
  freeExtraction: boolean;
  balanceStatus: 'unknown' | 'special' | 'enough' | 'short';
  remainingAfterContract: number | null;
  remainingAfterReturn: number | null;
  shortfall: number | null;
}

const CN_DIGIT_TO_TIER: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
};

function scalarValue(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

function finiteNumber(value: unknown): number | null {
  const raw = scalarValue(value);
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[^\d.-]/gu, '');
    if (!cleaned || cleaned === '-' || cleaned === '.') return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function boolFlag(value: unknown): boolean {
  const raw = scalarValue(value);
  if (raw === true) return true;
  if (typeof raw === 'string') return raw.trim().toLowerCase() === 'true';
  return false;
}

export function parseLifeTier(value: unknown): number | null {
  const raw = scalarValue(value);
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const rounded = Math.trunc(raw);
    return rounded >= 1 && rounded <= 7 ? rounded : null;
  }
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const digitMatch = text.match(/[1-7]/u);
  if (digitMatch) return Number(digitMatch[0]);
  const cnMatch = text.match(/[一二三四五六七]/u);
  if (cnMatch) return CN_DIGIT_TO_TIER[cnMatch[0]] ?? null;
  return null;
}

export function formatTierLabel(tier: number | null, fallback = ''): string {
  if (tier && tier >= 1 && tier <= 7) return `第${tier}层`;
  return fallback || '未明层级';
}

export function readDestinyContractSnapshot(
  stat: Record<string, unknown>,
): DestinyContractSnapshot {
  const player = isRecord(stat.主角) ? stat.主角 : {};
  const fpValue = finiteNumber(stat.命运点数 ?? player.命运点数);
  const fp = fpValue === null ? null : Math.max(0, Math.trunc(fpValue));

  const rawRelations = isRecord(stat.关系列表) ? stat.关系列表 : {};
  const relations: DestinyRelationSnapshot[] = Object.entries(rawRelations)
    .filter(([name, value]) => name.trim() && isRecord(value))
    .map(([name, value]) => {
      const record = value as Record<string, unknown>;
      const rawTier = scalarValue(record.生命层级);
      const tierLabel = typeof rawTier === 'string' ? rawTier.trim() : '';
      const tier = parseLifeTier(rawTier);
      const favor = finiteNumber(record.好感度 ?? record.好感);
      return {
        name: name.trim(),
        tier,
        tierLabel,
        contracted: boolFlag(record.命定契约),
        favor: favor === null ? null : Math.trunc(favor),
        present: boolFlag(record.在场),
      };
    });

  return { fp, relations };
}

export function estimateModifierFromFavor(
  favor: number | null,
): { percent: number; label: string } {
  if (favor === null || favor === 0) {
    return { percent: 0, label: '中立 (0%)' };
  }
  if (favor > 0) {
    const ratio = Math.min(100, favor) / 100;
    const percent = Math.max(-50, Math.min(-10, -Math.round(10 + ratio * 40)));
    return { percent, label: `好感 ${favor} (${percent}%)` };
  }
  const ratio = Math.min(100, Math.abs(favor)) / 100;
  const percent = Math.max(50, Math.min(100, Math.round(50 + ratio * 50)));
  return { percent, label: `敌意 ${favor} (+${percent}%)` };
}

export function calculateRuinExtraction(input: {
  tier: number;
  modifierPercent: number;
  currentFp: number | null;
}): RuinExtractionCalculation {
  const tier = Math.max(1, Math.min(7, Math.trunc(input.tier)));
  const modifierPercent = Math.max(-50, Math.min(100, Math.round(input.modifierPercent)));
  const baseFp = CONTRACT_BASE_FP[tier] ?? null;
  const redemptionFp = REDEMPTION_REBOUND_FP[tier] ?? 0;
  const currentFp = input.currentFp === null || !Number.isFinite(input.currentFp)
    ? null
    : Math.max(0, Math.trunc(input.currentFp));

  if (baseFp === null) {
    return {
      tier,
      baseFp: null,
      modifierPercent,
      contractCost: null,
      redemptionFp,
      netCost: null,
      freeExtraction: false,
      balanceStatus: currentFp === null ? 'unknown' : 'special',
      remainingAfterContract: currentFp,
      remainingAfterReturn: currentFp === null ? null : currentFp + redemptionFp,
      shortfall: null,
    };
  }

  const contractCost = Math.max(0, Math.round(baseFp * (1 + modifierPercent / 100)));
  const netCost = Math.max(0, contractCost - redemptionFp);
  const freeExtraction = netCost === 0;

  if (currentFp === null) {
    return {
      tier,
      baseFp,
      modifierPercent,
      contractCost,
      redemptionFp,
      netCost,
      freeExtraction,
      balanceStatus: 'unknown',
      remainingAfterContract: null,
      remainingAfterReturn: null,
      shortfall: null,
    };
  }

  if (currentFp >= contractCost) {
    return {
      tier,
      baseFp,
      modifierPercent,
      contractCost,
      redemptionFp,
      netCost,
      freeExtraction,
      balanceStatus: 'enough',
      remainingAfterContract: currentFp - contractCost,
      remainingAfterReturn: currentFp - contractCost + redemptionFp,
      shortfall: 0,
    };
  }

  return {
    tier,
    baseFp,
    modifierPercent,
    contractCost,
    redemptionFp,
    netCost,
    freeExtraction,
    balanceStatus: 'short',
    remainingAfterContract: null,
    remainingAfterReturn: null,
    shortfall: contractCost - currentFp,
  };
}

export function summarizeContractedTiers(
  relations: readonly DestinyRelationSnapshot[],
): { count: number; breakdown: string } {
  const contracted = relations.filter(item => item.contracted);
  if (!contracted.length) return { count: 0, breakdown: '暂无已缔约者' };
  const buckets = new Map<string, number>();
  for (const item of contracted) {
    const key = item.tier ? `${item.tier}层` : '未明';
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  const ordered = Array.from(buckets.entries()).sort(([a], [b]) => {
    const na = Number.parseInt(a, 10);
    const nb = Number.parseInt(b, 10);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    if (Number.isFinite(na)) return -1;
    if (Number.isFinite(nb)) return 1;
    return a.localeCompare(b, 'zh-CN');
  });
  return {
    count: contracted.length,
    breakdown: ordered.map(([label, count]) => `${label}×${count}`).join(' · '),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
