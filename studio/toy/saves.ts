// studio/toy/saves.ts · 이전 그림 보존, 탭 간 충돌, 저장 공간 부족 처리
import { createFamily, decodeStoredFamily, encodeFamily, FAMILY_KEY, incompleteMember, validateFamily } from './family.js';
import type { Family, Member } from './family.js';
import { priorStrokes } from './drawing-history.js';
import { decode, STORAGE_KEY } from './model.js';
import { DamagedBookError, indexedFamilyStore, newRevision, TOY_DB_MARKER_KEY } from './persistence.js';
import type { FamilyStore, StoredFamily, RemovedFriend } from './persistence.js';
import { OpenInterrupted } from './open-database.js';
import { StorageWaitInterrupted, withStorageLock } from '../storage-lock.js';

export { readPersistedFamily, TOY_DB_NAME, TOY_DB_MARKER_KEY } from './persistence.js';

export type SaveIssue = 'conflict' | 'unreadable' | 'unavailable' | null;

export function openBook(storage: () => Storage, notice: (issue: SaveIssue) => void) {
  let known: string | null = null;
  let legacy: string | null = null;
  let locked = false;
  let initial: Family;
  let previous: Family | undefined;
  let slots: string[] = [];
  let removed: { id: number; ink: Family['friends'][number]['ink']; origin: string } | undefined;

  function save(next: Family, undo = false): boolean {
    if (locked) return false;
    try {
      const local = storage();
      // Re-check before writing, including when two tabs both opened an empty book.
      if (local.getItem(TOY_DB_MARKER_KEY) !== null || local.getItem(FAMILY_KEY) !== known ||
          (known === null && local.getItem(STORAGE_KEY) !== legacy)) {
        locked = true;
        notice('conflict');
        return false;
      }
      const family = validateFamily(next);
      const updated = [...slots];
      let prior = removed;
      // Change the generation even when two tabs recreate exactly the same
      // picture in the same slot. Do so atomically with the deletion.
      for (const old of previous?.friends ?? []) {
        if (family.friends.some(friend => friend.id === old.id)) continue;
        prior = { id: old.id, ink: old.ink, origin: slots[old.id] ?? '' };
        while (updated.length <= old.id) updated.push('');
        updated[old.id] = newRevision();
      }
      if (prior && family.friends.some(friend => friend.id === prior!.id)) {
        if (undo && family.friends.some(friend => friend.ink === prior!.ink)) updated[prior.id] = prior.origin;
        prior = undefined;
      }
      const data = encodeFamily(family);
      const text = updated.length ? data.slice(0, -1) + ',"slots":' + JSON.stringify(updated) + '}' : data;
      local.setItem(FAMILY_KEY, text);
      previous = family;
      slots = updated;
      removed = prior;
      known = text;
      notice(null);
      return true;
    } catch {
      notice('unavailable');
      return false;
    }
  }

  try {
    const local = storage();
    // A newer book may exist in IndexedDB. Its old local backup must not
    // become a new writable book if the database is unavailable.
    if (local.getItem(TOY_DB_MARKER_KEY) !== null) throw new Error('책 저장소를 확인하세요.');
    known = local.getItem(FAMILY_KEY);
    if (known !== null) {
      ({ family: initial, slots } = decodeStoredFamily(known));
      if (initial.friends.some(incompleteMember)) {
        locked = true;
        notice('unreadable');
      }
    }
    else {
      legacy = local.getItem(STORAGE_KEY);
      initial = createFamily(legacy === null ? undefined : decode(legacy));
      // Keep the old key untouched even if the browser quota prevents migration.
      if (legacy !== null) save(initial);
    }
  } catch {
    locked = true;
    initial = createFamily();
    notice('unreadable');
  }
  previous = initial;
  return { initial, save, readOnly: locked, origin: (id: number) => slots[id] ?? '' };
}

export type PersistentBook = {
  initial: Family;
  readOnly?: boolean;
  save(next: Family, restore?: boolean): Promise<boolean>;
  removed?: () => RemovedFriend | undefined;
  previousDrawing?: (member: Member) => Member['ink'] | undefined;
  origin?: (id: number) => string | undefined;
};

type Legacy = {
  family: Family;
  origins: ReadonlyMap<number, string>;
  v2: string | null;
  v1: string | null;
};

function readLegacy(local: Storage): Legacy {
  const v2 = local.getItem(FAMILY_KEY);
  const v1 = v2 === null ? local.getItem(STORAGE_KEY) : null;
  const { family, slots } = v2 === null
    ? { family: createFamily(v1 === null ? undefined : decode(v1)), slots: [] }
    : decodeStoredFamily(v2);
  const origins = new Map(family.friends.map(friend => [friend.id, slots[friend.id] ?? '']));
  return { family, origins, v2, v1 };
}

// The fallback writer and the first database migration share one critical
// section. Once the database exists, its transactions coordinate all writes.
async function withLegacyLock<T>(work: () => T | Promise<T>): Promise<T> {
  return withStorageLock(globalThis.navigator?.locks, FAMILY_KEY, work);
}

function legacyUnchanged(storage: () => Storage, legacy: Legacy): boolean {
  const local = storage();
  return local.getItem(FAMILY_KEY) === legacy.v2 &&
    (legacy.v2 !== null || local.getItem(STORAGE_KEY) === legacy.v1);
}

function rememberDatabase(storage: () => Storage): void {
  // The data is already committed in IndexedDB. If the old storage is full
  // its original contents still stay untouched.
  try {
    const local = storage();
    if (local.getItem(TOY_DB_MARKER_KEY) === null) local.setItem(TOY_DB_MARKER_KEY, 'indexeddb');
  } catch {
    // A successful database transaction does not depend on localStorage.
  }
}

function closedBook(notice: (issue: SaveIssue) => void, initial = createFamily()): PersistentBook {
  notice('unreadable');
  return { initial, readOnly: true, save: async () => false };
}

/**
 * Open the authoritative book, or migrate a validated localStorage snapshot
 * once. Keep the legacy strings for recovery and use the database revision
 * for all current-window conflict checks.
 */
export async function openStoreBook(
  storage: () => Storage, store: FamilyStore, notice: (issue: SaveIssue) => void,
): Promise<PersistentBook> {
  let known: StoredFamily | null;
  let legacy: Legacy | null = null;
  let generation = 0;
  let locked = false;
  let initial: Family;

  function lock(issue: 'conflict' | 'unreadable'): false {
    locked = true;
    notice(issue);
    return false;
  }

  function migrate(source: Legacy, next: Family) {
    return withLegacyLock(async () => {
      if (!legacyUnchanged(storage, source)) return null;
      const first = await store.write(null, next, false, source.origins);
      if (first) rememberDatabase(storage);
      return first;
    });
  }

  async function persist(next: Family, restore: boolean): Promise<boolean> {
    if (locked) return false;
    try {
      // If the deletion failed, its immediate undo can already match the last
      // committed snapshot. There is no new recovery slot to consume then.
      const consume = restore && !!known?.removed && known.family.friends.length + 1 === next.friends.length;
      const source = legacy;
      const saved = source ? await migrate(source, next) : await store.write(known, next, consume);
      if (saved === null) return lock('conflict');
      known = saved;
      legacy = null;
      if (!source) rememberDatabase(storage);
      notice(null);
      return true;
    } catch (error) {
      if (error instanceof DamagedBookError) return lock('unreadable');
      // A stalled open or lock can have a whole sentence queued behind it.
      // Leave it in the editor for one retry, without blocking on each letter.
      if (error instanceof OpenInterrupted || error instanceof StorageWaitInterrupted) generation++;
      notice('unavailable');
      return false;
    }
  }

  try {
    known = await store.read();
    if (!known) {
      const local = storage();
      if (local.getItem(TOY_DB_MARKER_KEY) !== null) {
        // A concurrent first migration could have finished since the read.
        known = await store.read();
        if (!known) return closedBook(notice);
      } else legacy = readLegacy(local);
    }
    if (known) {
      initial = known.family;
      rememberDatabase(storage);
    } else {
      initial = legacy!.family;
      if (initial.friends.some(incompleteMember)) return closedBook(notice, initial);
      if (legacy!.v2 !== null || legacy!.v1 !== null) {
        try {
          const migrated = await migrate(legacy!, initial);
          if (migrated) {
            known = migrated;
            legacy = null;
            notice(null);
          } else {
            // Another window completed migration. Start from its committed
            // contents, never rewrite the earlier local snapshot over it.
            known = await store.read();
            if (!known) return closedBook(notice);
            initial = known.family;
            legacy = null;
            rememberDatabase(storage);
          }
        } catch (error) {
          if (error instanceof DamagedBookError) return closedBook(notice);
          notice('unavailable');
          // Continue playing the validated legacy memory and retry later.
        }
      }
    }
  } catch (error) {
    if (error instanceof DamagedBookError && store.recover) {
      try {
        const preserved = await store.recover();
        if (preserved) return closedBook(notice, preserved);
      } catch { /* A damaged header cannot identify usable records. */ }
    }
    return closedBook(notice);
  }

  let pending = Promise.resolve();
  function save(next: Family, restore = false): Promise<boolean> {
    const queuedAt = generation;
    // Capture an immutable snapshot now, before a queued write starts.
    // Validated model states are returned unchanged by validateFamily.
    let snapshot: Family | null = null;
    try {
      snapshot = validateFamily(next);
    } catch {
      // The queued result below keeps error notices in save-request order.
    }
    const result = pending.then(() => {
      if (queuedAt !== generation) return false;
      if (snapshot) return persist(snapshot, restore);
      if (!locked) notice('unavailable');
      return false;
    });
    pending = result.then(() => undefined, () => undefined);
    return result;
  }
  return {
    initial, save, removed: () => known?.removed,
    previousDrawing: member => {
      const revision = known?.drawing;
      if (!revision || revision.id !== member.id) return;
      if (member.ink !== known?.family.friends.find(item => item.id === member.id)?.ink) return;
      return priorStrokes(revision);
    },
    origin: id => known?.origins?.[known.family.friends.findIndex(member => member.id === id)] ?? legacy?.origins.get(id),
  };
}

/**
 * Browser entry point. Modern browsers store large books in IndexedDB.
 * A browser with no IndexedDB can still use the legacy localStorage path;
 * a database access failure is not a reason to overwrite an older backup.
 */
export async function openPersistentBook(
  storage: () => Storage, factory: () => IDBFactory, notice: (issue: SaveIssue) => void,
): Promise<PersistentBook> {
  try {
    if (!factory()) {
      const book = await withLegacyLock(() => openBook(storage, notice));
      return { initial: book.initial, readOnly: book.readOnly, origin: book.origin,
        save: (next, undo) => withLegacyLock(() => book.save(next, undo)).catch(() => {
          notice('unavailable');
          return false;
        }) };
    }
    return await openStoreBook(storage, indexedFamilyStore(factory), notice);
  } catch {
    return closedBook(notice);
  }
}
