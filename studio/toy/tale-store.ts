// 책장에 꽂은 판본은 친구첩에서 이름이나 그림이 바뀌어도 그대로 남는다.
import { decodeMemberRecord, encodeMemberRecord, incompleteMember } from './family.js';
import type { Member } from './family.js';
import { openToyDatabase } from './open-database.js';
import { prepareShelfFilter, shelfSearchFields } from './tale-search.js';
import type { ShelfFilter } from './tale-search.js';

export type { ShelfFilter } from './tale-search.js';

const DATABASE = 'ludus.toy.tales.v1';
const DATABASE_VERSION = 2;
const STORE = 'volumes';
const REMOVED_STORE = 'removed';
export const VOLUMES_PER_PAGE = 5;
export type Volume = { key: number; raw: string; hero: Member };
export type Receipt = Pick<Volume, 'key' | 'raw'> & { existing?: true };
export type ShelfPage = { offset: number; total: number; items: (Volume | null)[] };
export type RemovedReceipt = { token: number; key: number; raw: string };
export type RemovedTale = { receipt: RemovedReceipt; volume: Volume };
export type RemovedTaleRead =
  | { state: 'missing' }
  | { state: 'available'; value: RemovedTale }
  | { state: 'unsupported' };
export type RestoreResult = 'restored' | 'missing' | 'changed' | 'occupied' | 'unsupported';
export type RemoveResult = 'removed' | 'changed' | 'recovery-protected';

type RemovedRecord = { key: number; raw: string };

export function encodeVolume(hero: Member): string {
  if (!hero.tale || incompleteMember(hero)) throw new Error('아직 보관할 수 없는 동화야.');
  // Keep only the public performance of this tale, not progress in other books.
  return encodeMemberRecord({
    id: hero.id, care: hero.care, position: { x: 530, y: 445 }, ink: hero.ink,
    ...(hero.name ? { name: hero.name } : {}), dance: hero.dance, tale: hero.tale,
  });
}

async function transact<T>(
  stores: readonly string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction, done: (result: T) => void) => void,
): Promise<T> {
  const db = await openToyDatabase(indexedDB, DATABASE, DATABASE_VERSION, database => {
    if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { autoIncrement: true });
    if (!database.objectStoreNames.contains(REMOVED_STORE)) {
      database.createObjectStore(REMOVED_STORE, { autoIncrement: true });
    }
  });
  try {
    return new Promise((resolve, reject) => {
      const tx = db.transaction([...stores], mode);
      let finished = false;
      let result: T;
      tx.onabort = () => reject(tx.error ?? new Error('책장 작업이 중단됐어.'));
      tx.oncomplete = () => {
        if (finished) resolve(result);
        else reject(new Error('책장 작업을 끝내지 못했어.'));
      };
      try {
        work(tx, value => {
          result = value;
          finished = true;
        });
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally {
    // Existing transactions will finish before the connection closes.
    db.close();
  }
}

export async function archiveTales(members: readonly Member[]): Promise<Receipt[]> {
  if (!members.length) throw new Error('동화를 골라 줘.');
  const records = members.map(encodeVolume);
  return transact([STORE], 'readwrite', (tx, done) => {
    const store = tx.objectStore(STORE);
    const accepted: Receipt[] = [];
    const append = (raw: string) => {
      const request = store.add(raw);
      request.onsuccess = () => {
        if (typeof request.result !== 'number') return store.transaction.abort();
        accepted.push({ key: request.result, raw });
        if (accepted.length === records.length) done(accepted);
      };
    };
    if (records.length > 1) return records.forEach(append);
    // A reload can lose the receipt after commit. Compare the latest volume
    // inside this write transaction so concurrent retries produce one copy.
    const raw = records[0]!;
    const latest = store.openCursor(null, 'prev');
    latest.onsuccess = () => {
      const cursor = latest.result;
      if (cursor && typeof cursor.primaryKey === 'number' && Number.isSafeInteger(cursor.primaryKey) &&
          cursor.primaryKey > 0 && cursor.value === raw) {
        return done([{ key: cursor.primaryKey, raw, existing: true }]);
      }
      append(raw);
    };
  });
}

/** A second reader may have taken this volume off the shelf. */
export function stillOnShelf(receipt: Receipt): Promise<boolean> {
  return transact([STORE], 'readonly', (tx, done) => {
    const store = tx.objectStore(STORE);
    const request = store.get(receipt.key);
    request.onsuccess = () => done(request.result === receipt.raw);
  });
}

export function listTales(
  offset = 0, focusKey?: number, filter?: ShelfFilter, signal?: AbortSignal,
): Promise<ShelfPage> {
  if (!Number.isSafeInteger(offset) || offset < 0 ||
    (focusKey !== undefined && (!Number.isSafeInteger(focusKey) || focusKey < 0))) {
    throw new Error('책장 번호를 확인해 줘.');
  }
  signal?.throwIfAborted();
  const search = prepareShelfFilter(filter);
  return transact([STORE], 'readonly', (tx, done) => {
    // A closed shelf needs neither the rest of a scan nor the drawings of
    // its five matches. Stop at an active request boundary, never in a write.
    signal?.throwIfAborted();
    function read<T>(request: IDBRequest<T>, accept: (result: T) => void) {
      request.onsuccess = () => {
        if (signal?.aborted) return tx.abort();
        accept(request.result);
      };
    }
    const store = tx.objectStore(STORE);
    if (search) {
      const matches: number[] = [];
      read(store.openCursor(null, 'prev'), item => {
        if (item) {
          const key = item.primaryKey;
          if (typeof key === 'number' && Number.isSafeInteger(key)) {
            if (shelfSearchFields(item.value, search)) matches.push(key);
          }
          return item.continue();
        }

        const total = matches.length;
        const target = focusKey === undefined ? -1 : matches.indexOf(focusKey);
        const start = total
          ? Math.floor(Math.min(target < 0 ? offset : target, total - 1) / VOLUMES_PER_PAGE) * VOLUMES_PER_PAGE
          : 0;
        const keys = matches.slice(start, start + VOLUMES_PER_PAGE);
        if (!keys.length) {
          done({ total, offset: start, items: [] });
          return;
        }
        const items: ShelfPage['items'] = Array.from({ length: keys.length }, () => null);
        let remaining = keys.length;
        keys.forEach((key, index) => {
          read(store.get(key), raw => {
            items[index] = decodeVolume(key, raw);
            if (--remaining === 0) done({ total, offset: start, items });
          });
        });
      });
      return;
    }
    read(store.count(), total => {
      const listAt = (start: number) => {
        const items: ShelfPage['items'] = [];
        let skip = start;
        read(store.openCursor(null, 'prev'), cursor => {
          if (cursor && skip) {
            cursor.advance(skip);
            skip = 0;
            return;
          }
          if (cursor) {
            try {
              items.push(decodeVolume(cursor.primaryKey, cursor.value));
            } catch {
              // An unsupported edition occupies its own space and is never erased.
              items.push(null);
            }
            if (items.length < VOLUMES_PER_PAGE) return cursor.continue();
          }
          done({ total, offset: start, items });
        });
      };
      if (focusKey === undefined) {
        listAt(Math.floor(Math.min(offset, Math.max(0, total - 1)) / VOLUMES_PER_PAGE) * VOLUMES_PER_PAGE);
      } else {
        // Another reader may have removed the last book of the last page.
        read(store.count(IDBKeyRange.lowerBound(focusKey, true)), ahead => {
          listAt(Math.floor(Math.min(ahead, Math.max(0, total - 1)) / VOLUMES_PER_PAGE) * VOLUMES_PER_PAGE);
        });
      }
    });
  });
}

export function removeVolume(volume: Volume): Promise<RemoveResult> {
  return transact([STORE, REMOVED_STORE], 'readwrite', (tx, done) => {
    const store = tx.objectStore(STORE);
    const removed = tx.objectStore(REMOVED_STORE);
    const request = store.get(volume.key);
    request.onsuccess = () => {
      if (request.result !== volume.raw) return done('changed');
      const count = removed.count();
      count.onsuccess = () => {
        if (count.result > 1) return done('recovery-protected');
        const replace = () => {
          removed.clear();
          removed.add({ key: volume.key, raw: volume.raw } satisfies RemovedRecord);
          store.delete(volume.key);
          done('removed');
        };
        if (count.result === 0) {
          replace();
          return;
        }
        const previous = removed.openCursor();
        previous.onsuccess = () => {
          const cursor = previous.result;
          if (!cursor || typeof cursor.primaryKey !== 'number' || !Number.isSafeInteger(cursor.primaryKey)) {
            return done('recovery-protected');
          }
          const record = removedRecord(cursor.value);
          if (!record || !decodeVolume(record.key, record.raw)) return done('recovery-protected');
          const occupied = store.count(IDBKeyRange.only(record.key));
          occupied.onsuccess = () => {
            if (occupied.result !== 0) return done('recovery-protected');
            replace();
          };
        };
      };
    };
  });
}

function decodeVolume(key: IDBValidKey, raw: unknown): Volume | null {
  if (typeof key !== 'number' || !Number.isSafeInteger(key) || typeof raw !== 'string') return null;
  try {
    const hero = decodeMemberRecord(raw, 'bedroom');
    return hero.tale && !incompleteMember(hero) ? { key, raw, hero } : null;
  } catch {
    return null;
  }
}

function removedRecord(value: unknown): RemovedRecord | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<RemovedRecord>;
  const keys = Reflect.ownKeys(record);
  return keys.length === 2 && keys.includes('key') && keys.includes('raw') &&
    typeof record.key === 'number' && Number.isSafeInteger(record.key) && typeof record.raw === 'string'
    ? { key: record.key, raw: record.raw } : null;
}

export function readLastRemovedTale(): Promise<RemovedTaleRead> {
  return transact([REMOVED_STORE], 'readonly', (tx, done) => {
    const store = tx.objectStore(REMOVED_STORE);
    const count = store.count();
    count.onsuccess = () => {
      if (count.result === 0) return done({ state: 'missing' });
      if (count.result !== 1) return done({ state: 'unsupported' });
      const request = store.openCursor(null, 'prev');
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return done({ state: 'unsupported' });
        const token = cursor.primaryKey;
        const record = removedRecord(cursor.value);
        if (typeof token !== 'number' || !Number.isSafeInteger(token) || !record) {
          return done({ state: 'unsupported' });
        }
        const volume = decodeVolume(record.key, record.raw);
        if (!volume) return done({ state: 'unsupported' });
        done({ state: 'available', value: { receipt: { token, ...record }, volume } });
      };
    };
  });
}

export function restoreRemovedVolume(receipt: RemovedReceipt): Promise<RestoreResult> {
  if (!Number.isSafeInteger(receipt.token) || !Number.isSafeInteger(receipt.key) || typeof receipt.raw !== 'string') {
    return Promise.resolve('unsupported');
  }
  return transact([STORE, REMOVED_STORE], 'readwrite', (tx, done) => {
    const store = tx.objectStore(STORE);
    const removed = tx.objectStore(REMOVED_STORE);
    const count = removed.count();
    count.onsuccess = () => {
      if (count.result !== 1) return done(count.result === 0 ? 'missing' : 'unsupported');
      const request = removed.get(receipt.token);
      request.onsuccess = () => {
        const record = removedRecord(request.result);
        if (!record) return done(request.result === undefined ? 'changed' : 'unsupported');
        if (record.key !== receipt.key || record.raw !== receipt.raw) return done('changed');
        if (!decodeVolume(record.key, record.raw)) return done('unsupported');
        const existing = store.count(IDBKeyRange.only(record.key));
        existing.onsuccess = () => {
          if (existing.result !== 0) return done('occupied');
          store.add(record.raw, record.key);
          removed.delete(receipt.token);
          done('restored');
        };
      };
    };
  });
}
