import {
  apply, initial, MAX_INK_POINTS, MAX_STROKES,
} from './model.js';
import type { Stroke } from './model.js';

const KEY_PREFIX = 'ludus.toy.paint.draft.v1:';
const MAX_DRAFT_LENGTH = 1_500_000;

export type PaintDraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type PaintDraftRead =
  | { type: 'none' }
  | { type: 'draft'; ink: Stroke[] }
  | { type: 'detached'; base: Stroke[]; ink: Stroke[] }
  | { type: 'protected' }
  | { type: 'unavailable' };

type Target = number | undefined;
type RecordData = {
  version: 1;
  target: number | null;
  base: Stroke[];
  ink: Stroke[];
  origin?: string;
};

function keyFor(target: Target): string | null {
  if (target === undefined) return `${KEY_PREFIX}new`;
  return Number.isInteger(target) && target >= 1 && target <= 100
    ? `${KEY_PREFIX}friend:${target}`
    : null;
}

function checkedInk(value: unknown): Stroke[] {
  return apply(initial(), { type: 'draw', ink: value as Stroke[] }).ink;
}

function sameInk(left: readonly Stroke[], right: readonly Stroke[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}

function discardKey(storage: PaintDraftStorage, key: string): boolean {
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** A changed source can be copied to a new friend, never applied to the new occupant. */
export function readPaintDraft(
  storage: PaintDraftStorage,
  target: Target,
  baseInk: readonly Stroke[],
  origin = '',
): PaintDraftRead {
  const key = keyFor(target);
  if (!key) return { type: 'none' };
  let base: Stroke[];
  let raw: string | null;
  try {
    base = checkedInk(baseInk);
    raw = storage.getItem(key);
  } catch {
    return { type: 'unavailable' };
  }
  if (raw === null) return { type: 'none' };
  if (raw.length > MAX_DRAFT_LENGTH) return { type: 'protected' };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return discardKey(storage, key) ? { type: 'none' } : { type: 'unavailable' };
  }
  if (isRecord(value) && (value.version !== 1 || Object.keys(value).some(field =>
    !['base', 'ink', 'target', 'version', 'origin'].includes(field)))) {
    // The same tab may have been opened by a later edition of the studio.
    return { type: 'protected' };
  }
  if (!isRecord(value) || !['base,ink,target,version','base,ink,origin,target,version'].includes(Object.keys(value).sort().join(',')) ||
      (Object.hasOwn(value,'origin') && typeof value.origin !== 'string') ||
      value.version !== 1 || value.target !== (target ?? null)) {
    return discardKey(storage, key) ? { type: 'none' } : { type: 'unavailable' };
  }
  try {
    const storedBase = checkedInk(value.base);
    const ink = checkedInk(value.ink);
    if ((value.origin ?? '') !== origin || !sameInk(storedBase, base)) {
      return { type: 'detached', base: storedBase, ink };
    }
    return { type: 'draft', ink };
  } catch {
    return discardKey(storage, key) ? { type: 'none' } : { type: 'unavailable' };
  }
}

/** Store a bounded, model-validated snapshot without interrupting drawing. */
export function writePaintDraft(
  storage: PaintDraftStorage,
  target: Target,
  baseInk: readonly Stroke[],
  ink: readonly Stroke[],
  origin = '',
): boolean {
  const key = keyFor(target);
  if (!key) return false;
  try {
    const record: RecordData = {
      version: 1,
      target: target ?? null,
      ...(origin ? { origin } : {}),
      base: checkedInk(baseInk),
      ink: checkedInk(ink),
    };
    const raw = JSON.stringify(record);
    if (raw.length > MAX_DRAFT_LENGTH) return false;
    storage.setItem(key, raw);
    return true;
  } catch {
    return false;
  }
}

/** Remove one friend’s pending edit; invalid IDs are ignored. */
export function removePaintDraft(storage: PaintDraftStorage, id: number): boolean {
  const key = keyFor(id);
  return key ? discardKey(storage, key) : false;
}

/** Remove the one pending draft for a not-yet-created friend. */
export function removeNewPaintDraft(storage: PaintDraftStorage): boolean {
  return discardKey(storage, keyFor(undefined)!);
}

/** History entries share sessionStorage. A restored editor owns only the
 * bytes it opened or last wrote, even if the newer page removed the key. */
export function openPaintDraft(
  storage: () => PaintDraftStorage,
  target: Target,
  baseInk: readonly Stroke[],
  origin = '',
) {
  const key = keyFor(target);
  let expected: string | null | undefined;
  let changed = false;

  function checkedStore(name: string): PaintDraftStorage {
    const store = storage();
    if (name !== key || expected === undefined || store.getItem(name) !== expected) {
      changed = true;
      throw new Error('임시 그림이 다른 화면에서 바뀌었습니다.');
    }
    return store;
  }

  // No asynchronous work can intervene between comparison and mutation.
  const slot: PaintDraftStorage = {
    getItem(name) {
      expected = storage().getItem(name);
      return expected;
    },
    setItem(name, value) {
      const store = checkedStore(name);
      if (expected !== value) store.setItem(name, value);
      expected = value;
    },
    removeItem(name) {
      checkedStore(name).removeItem(name);
      expected = null;
    },
  };
  const loaded = readPaintDraft(slot, target, baseInk, origin);
  const writable = !!key && loaded.type !== 'protected' && loaded.type !== 'unavailable';
  return {
    loaded,
    writable,
    get changed() { return changed; },
    write(base: readonly Stroke[], ink: readonly Stroke[], owner: string) {
      return writable && writePaintDraft(slot, target, base, ink, owner);
    },
    remove() {
      return writable && (target === undefined ? removeNewPaintDraft(slot) : removePaintDraft(slot, target));
    },
  };
}

export const PAINT_DRAFT_LIMITS = {
  strokes: MAX_STROKES,
  points: MAX_INK_POINTS,
  serializedLength: MAX_DRAFT_LENGTH,
} as const;
