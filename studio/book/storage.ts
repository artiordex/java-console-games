import { withStorageLock } from '../storage-lock.js';
import type { StorageLockManager } from '../storage-lock.js';

export type { StorageLockManager };
export type StoredEntry =
  | { state: 'missing'; raw: null }
  | { state: 'valid'; raw: string; value: unknown }
  | { state: 'damaged'; raw: string }
  | { state: 'unavailable' };

export type WriteResult = 'saved' | 'conflict' | 'unavailable' | 'recovery-needed';
export type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type SnapshotCheck = { key: string; raw: string | null };
export type StorageChange = SnapshotCheck & { value: unknown };

export const BOOK_STORAGE_LOCK = 'ludus:books:2:storage';

export function readEntryFrom(storage: StoragePort, key: string): StoredEntry {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return { state: 'unavailable' };
  }
  if (raw === null) return { state: 'missing', raw: null };
  try {
    return { state: 'valid', raw, value: JSON.parse(raw) as unknown };
  } catch {
    return { state: 'damaged', raw };
  }
}

export function readEntry(key: string): StoredEntry {
  try {
    return readEntryFrom(window.localStorage, key);
  } catch {
    return { state: 'unavailable' };
  }
}

function writeRaw(storage: StoragePort, key: string, raw: string | null): void {
  if (raw === null) storage.removeItem(key);
  else storage.setItem(key, raw);
}

/**
 * Compare every source snapshot before changing any key. If a later localStorage
 * operation fails, restore keys already touched while still inside the lock.
 */
export function updateEntriesIfUnchangedFrom(
  storage: StoragePort,
  locks: StorageLockManager | undefined,
  checks: readonly SnapshotCheck[],
  changes: readonly StorageChange[],
): Promise<WriteResult> {
  const update = (): WriteResult => {
    try {
      if (changes.some(change => !checks.some(check => check.key === change.key && check.raw === change.raw))) {
        return 'conflict';
      }
      const before = new Map<string, string | null>();
      for (const check of checks) {
        const current = storage.getItem(check.key);
        if (current !== check.raw) return 'conflict';
        before.set(check.key, current);
      }
      const encoded = changes.map(change => {
        if (change.value === null) return { key: change.key, raw: null };
        const raw = JSON.stringify(change.value);
        if (typeof raw !== 'string') throw new Error('저장 자료를 문자열로 만들 수 없습니다.');
        return { key: change.key, raw };
      });
      const changed: string[] = [];
      const restoreWritten = (): boolean => {
        let complete = true;
        for (const key of [...changed].reverse()) {
          try {
            const intended = encoded.find(item => item.key === key)?.raw;
            if (storage.getItem(key) === intended) writeRaw(storage, key, before.get(key) ?? null);
          } catch { complete = false; }
        }
        return complete;
      };
      try {
        for (const item of encoded) {
          writeRaw(storage, item.key, item.raw);
          changed.push(item.key);
        }
        let conflict = false;
        for (const item of encoded) {
          if (storage.getItem(item.key) !== item.raw) conflict = true;
        }
        if (conflict) {
          return restoreWritten() ? 'conflict' : 'recovery-needed';
        }
      } catch {
        return restoreWritten() ? 'unavailable' : 'recovery-needed';
      }
      return 'saved';
    } catch {
      return 'unavailable';
    }
  };
  return withStorageLock(locks, BOOK_STORAGE_LOCK, update).catch(() => 'unavailable');
}

export async function writeIfUnchangedWith(
  storage: StoragePort,
  locks: StorageLockManager | undefined,
  key: string,
  expectedRaw: string | null,
  value: unknown,
): Promise<WriteResult> {
  return updateEntriesIfUnchangedFrom(storage, locks,
    [{ key, raw: expectedRaw }], [{ key, raw: expectedRaw, value }]);
}

export async function writeBatchIfUnchangedWith(
  storage: StoragePort,
  locks: StorageLockManager | undefined,
  entries: readonly StorageChange[],
): Promise<WriteResult> {
  return updateEntriesIfUnchangedFrom(storage, locks,
    entries.map(({ key, raw }) => ({ key, raw })), entries);
}

export async function updateEntriesIfUnchanged(
  checks: readonly SnapshotCheck[],
  changes: readonly StorageChange[],
): Promise<WriteResult> {
  try {
    return await updateEntriesIfUnchangedFrom(window.localStorage, browserLocks(), checks, changes);
  } catch {
    return 'unavailable';
  }
}

function browserLocks(): StorageLockManager | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { locks?: StorageLockManager }).locks;
}

export async function writeIfUnchanged(
  key: string,
  expectedRaw: string | null,
  value: unknown,
): Promise<WriteResult> {
  try {
    return await writeIfUnchangedWith(window.localStorage, browserLocks(), key, expectedRaw, value);
  } catch {
    return 'unavailable';
  }
}

export async function writeBatchIfUnchanged(entries: readonly StorageChange[]): Promise<WriteResult> {
  return updateEntriesIfUnchanged(
    entries.map(({ key, raw }) => ({ key, raw })), entries,
  );
}
