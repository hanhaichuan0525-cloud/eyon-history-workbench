import { z } from 'zod';

z.config({ jitless: true });

export const DEFAULT_PROSE_TRANSLATION_ENABLED = true;
export const PROSE_TRANSLATION_MODULES = [
  'ruin', 'ruin-task', 'biography', 'butterfly', 'genealogy', 'causal-cards', 'shixiang',
] as const;
export type ProseTranslationModule = typeof PROSE_TRANSLATION_MODULES[number];

export const DEFAULT_DISABLED_PROSE_TRANSLATION_MODULES: ReadonlySet<ProseTranslationModule> = new Set([
  'ruin-task', 'causal-cards',
]);

export function isProseTranslationModuleDefaultEnabled(module: ProseTranslationModule): boolean {
  return !DEFAULT_DISABLED_PROSE_TRANSLATION_MODULES.has(module);
}

export const ProseTranslationSettingsSchema = z.object({
  enabled: z.boolean().default(DEFAULT_PROSE_TRANSLATION_ENABLED),
  modules: z.partialRecord(z.enum(PROSE_TRANSLATION_MODULES), z.boolean()).optional(),
});

export const BUILTIN_PROSE_STYLE = {
  glossary: '書斎→书房\n執務机→办公桌\n旦那様→按关系用大人或先生',
  chineseStyle: '用自然的现代简体中文写西方奇幻。沿革先说清谁做了什么，民俗像介绍当地人的日子，物品说明讲清怎么用。对白随身份自然开口。古装腔、公文套话和日文语尾改成明白的现代说法，保留事实、语气与叙述节奏。',
};

