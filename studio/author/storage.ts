// 제작실 원문을 확인한 뒤에만 같은 저장본을 바꾸도록 돕는다.
import { withStorageLock } from '../storage-lock.js';
import type { StorageLockManager } from '../storage-lock.js';

export type { StorageLockManager };
export type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
export type StorageAccess = () => StoragePort;
export type ReadResult =
  | { type: 'empty' }
  | { type: 'text'; text: string }
  | { type: 'unavailable' };
export type BlockReason = 'damaged' | 'base-changed' | 'unreadable';
export type SaveGuard = {
  expected: string | null;
  state: 'ready' | 'blocked' | 'conflict';
  reason?: BlockReason;
};
export type WriteResult = 'saved' | 'blocked' | 'conflict' | 'unavailable';
export const AUTHOR_STORAGE_LOCK_PREFIX = 'ludus:learning-v1:save:';

export function readText(access: StorageAccess, key: string): ReadResult {
  try {
    const text = access().getItem(key);
    return text === null ? { type: 'empty' } : { type: 'text', text };
  } catch {
    return { type: 'unavailable' };
  }
}

export function createSaveGuard(expected: string | null): SaveGuard {
  return { expected, state: 'ready' };
}

export function blockSaves(guard: SaveGuard, reason: BlockReason): void {
  guard.state = 'blocked';
  guard.reason = reason;
}

/** Storage events and the pre-write read share the same latched conflict state. */
export function observeText(guard: SaveGuard, actual: string | null): boolean {
  if (guard.state !== 'ready' || actual === guard.expected) return false;
  guard.state = 'conflict';
  return true;
}

/** Serialize same-key read/check/write operations when Web Locks is available. */
export async function writeIfCurrent(
  access: StorageAccess,
  key: string,
  guard: SaveGuard,
  next: string,
  locks?: StorageLockManager,
): Promise<WriteResult> {
  if (guard.state === 'blocked') return 'blocked';
  if (guard.state === 'conflict') return 'conflict';
  const write = (): WriteResult => {
    if (guard.state === 'blocked') return 'blocked';
    if (guard.state === 'conflict') return 'conflict';
    try {
      const store = access();
      if (observeText(guard, store.getItem(key))) return 'conflict';
      store.setItem(key, next);
      const actual = store.getItem(key);
      if (actual !== next) {
        observeText(guard, actual);
        return 'conflict';
      }
      guard.expected = next;
      return 'saved';
    } catch {
      return 'unavailable';
    }
  };
  try {
    return await withStorageLock(locks, AUTHOR_STORAGE_LOCK_PREFIX + key, write);
  } catch {
    return 'unavailable';
  }
}

