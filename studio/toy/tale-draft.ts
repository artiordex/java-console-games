// 저장이 끝나기 전의 동화를 친구 번호별로 이 탭에 임시 보관한다.
import { LIMIT, decodeMemberRecord, incompleteMember } from './family.js';
import type { Member } from './family.js';
import { encodeVolume } from './tale-store.js';

const PREFIX = 'ludus.toy.tale.draft.v1:';
const LAST_ID = LIMIT;

export type TaleDraft = Readonly<{
  hero: Member;
  raw: string;
}>;

export type TaleDraftStore = Readonly<{
  keep(members: readonly Member[]): boolean;
  clear(): void;
  read(): readonly TaleDraft[];
  matches(draft: TaleDraft): boolean;
  release(draft: TaleDraft): boolean;
}>;

function validId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= LAST_ID;
}

function keyFor(id: number): string {
  return PREFIX + id;
}

function canonicalHero(id: number, raw: string): Member | undefined {
  try {
    const hero = decodeMemberRecord(raw, 'bedroom');
    if (hero.id !== id || !hero.tale || incompleteMember(hero)) return undefined;
    if (encodeVolume(hero) !== raw) return undefined;
    return hero;
  } catch {
    return undefined;
  }
}

function draftIdentity(value: unknown): { id: number; raw: string } | undefined {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) return undefined;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== 2 || !keys.includes('hero') || !keys.includes('raw')) return undefined;
    const hero = Object.getOwnPropertyDescriptor(value, 'hero');
    const raw = Object.getOwnPropertyDescriptor(value, 'raw');
    if (!hero?.enumerable || !('value' in hero) || !raw?.enumerable || !('value' in raw) ||
        typeof raw.value !== 'string' || !hero.value || typeof hero.value !== 'object' || Array.isArray(hero.value) ||
        (Object.getPrototypeOf(hero.value) !== Object.prototype && Object.getPrototypeOf(hero.value) !== null)) return undefined;
    const idField = Object.getOwnPropertyDescriptor(hero.value, 'id');
    if (!idField?.enumerable || !('value' in idField)) return undefined;
    const id: unknown = idField.value;
    if (!validId(id) || !canonicalHero(id, raw.value)) return undefined;
    return { id, raw: raw.value };
  } catch {
    return undefined;
  }
}

/** Storage access is scoped by exact friend keys; unrelated app data is ignored. */
export function taleDrafts(storage: () => Storage): TaleDraftStore {
  // A draft is owned only after this instance successfully writes it. Reading
  // a previous visit never grants permission to replace or clean it up.
  const owned = new Map<number, string>();

  function keep(members: readonly Member[]): boolean {
    const desired = new Map<number, string>();
    try {
      if (!Array.isArray(members) || members.length > LAST_ID + 1) return false;
      for (const hero of members) {
        if (!hero || !hero.tale) continue;
        if (!validId(hero.id) || desired.has(hero.id)) return false;
        desired.set(hero.id, encodeVolume(hero));
      }
    } catch {
      return false;
    }
    if (!owned.size && !desired.size) return true;

    let target: Storage;
    const current = new Map<number, string | null>();
    try {
      target = storage();
      const ids = new Set([...owned.keys(), ...desired.keys()]);
      for (const id of ids) current.set(id, target.getItem(keyFor(id)));
    } catch {
      return false;
    }

    // Check every protected key before making any change. Only this instance's
    // exact previous bytes may be updated or removed.
    for (const [id] of desired) {
      const old = owned.get(id);
      const raw = current.get(id) ?? null;
      if (raw === null) {
        if (old !== undefined) return false;
      } else if (old === undefined || raw !== old) {
        return false;
      }
    }
    for (const [id, old] of owned) {
      if (desired.has(id)) continue;
      const raw = current.get(id) ?? null;
      if (raw !== null && raw !== old) return false;
    }

    try {
      for (const [id, raw] of desired) {
        const existing = current.get(id) ?? null;
        if (target.getItem(keyFor(id)) !== existing) return false;
        if (existing === raw) {
          owned.set(id, raw);
          continue;
        }
        target.setItem(keyFor(id), raw);
        owned.set(id, raw);
        if (target.getItem(keyFor(id)) !== raw) return false;
      }
      for (const [id, old] of [...owned]) {
        if (desired.has(id)) continue;
        const existing = current.get(id) ?? null;
        if (existing === null) {
          if (target.getItem(keyFor(id)) !== null) return false;
          owned.delete(id);
          continue;
        }
        if (existing !== old || target.getItem(keyFor(id)) !== old) return false;
        target.removeItem(keyFor(id));
        if (target.getItem(keyFor(id)) !== null) return false;
        owned.delete(id);
      }
      return true;
    } catch {
      return false;
    }
  }

  function read(): readonly TaleDraft[] {
    const result: TaleDraft[] = [];
    try {
      const source = storage();
      for (let id = 0; id <= LAST_ID; id++) {
        let raw: string | null;
        try {
          raw = source.getItem(keyFor(id));
        } catch {
          break;
        }
        if (raw === null) continue;
        const hero = canonicalHero(id, raw);
        if (!hero) continue;
        result.push(Object.freeze({ hero, raw }));
      }
    } catch {
      // A blocked browser storage must not prevent the story editor from opening.
    }
    return Object.freeze(result);
  }

  function matches(draft: TaleDraft): boolean {
    const identity = draftIdentity(draft);
    if (!identity) return false;
    try {
      return storage().getItem(keyFor(identity.id)) === identity.raw;
    } catch {
      return false;
    }
  }

  function release(draft: TaleDraft): boolean {
    const identity = draftIdentity(draft);
    if (!identity) return false;
    try {
      const target = storage();
      if (target.getItem(keyFor(identity.id)) !== identity.raw) return false;
      target.removeItem(keyFor(identity.id));
      if (target.getItem(keyFor(identity.id)) !== null) return false;
      if (owned.get(identity.id) === identity.raw) owned.delete(identity.id);
      return true;
    } catch {
      return false;
    }
  }

  return Object.freeze({
    keep,
    clear() { keep([]); },
    read,
    matches,
    release,
  });
}
