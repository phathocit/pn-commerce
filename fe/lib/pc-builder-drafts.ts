import type { PcPartKey } from './pc-builder-compatibility';

export const PC_BUILDER_DRAFTS_KEY = 'pntech:pc-builder:drafts:v1';
export const MAX_PC_BUILDER_DRAFTS = 3;

export type PcBuilderDraft = {
  id: string;
  name: string;
  savedAt: string;
  parts: Partial<Record<PcPartKey, { slug: string; variantId: string }>>;
};

const PART_KEYS: PcPartKey[] = ['cpu', 'mainboard', 'ram', 'ssd', 'hdd', 'case', 'psu', 'gpu', 'cooler', 'monitor', 'keyboardMouse', 'windows'];

export function parsePcBuilderDrafts(value: string | null): PcBuilderDraft[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item): PcBuilderDraft[] => {
      if (!item || typeof item !== 'object') return [];
      const draft = item as Record<string, unknown>;
      if (typeof draft.id !== 'string' || typeof draft.name !== 'string' || typeof draft.savedAt !== 'string' || !Number.isFinite(Date.parse(draft.savedAt)) || !draft.parts || typeof draft.parts !== 'object') return [];
      const sourceParts = draft.parts as Record<string, unknown>;
      const parts: PcBuilderDraft['parts'] = {};
      for (const key of PART_KEYS) {
        const part = sourceParts[key];
        if (part && typeof part === 'object') {
          const selection = part as Record<string, unknown>;
          if (typeof selection.slug === 'string' && typeof selection.variantId === 'string') parts[key] = { slug: selection.slug, variantId: selection.variantId };
        }
      }
      if (!draft.id || !draft.name.trim() || !Object.keys(parts).length) return [];
      return [{ id: draft.id, name: draft.name.trim(), savedAt: draft.savedAt, parts }];
    }).slice(0, MAX_PC_BUILDER_DRAFTS);
  } catch {
    return [];
  }
}
