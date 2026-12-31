// studio/toy/persistence.ts · IndexedDB의 친구별 원본과 놀이 기억
import {
  LIMIT, MAX_MEMBER_SAVE_LENGTH, createFamily, validateFamily, incompleteMember, decodeMemberParts,
  encodeMemberRecord, decodeMemberRecord, encodeDrawingRecord, encodeMemberMetadata, metadataUsesCompanionReference,
} from './family.js';
import type { Family, Member } from './family.js';
import type { Room } from './model.js';
import { openToyDatabase } from './open-database.js';
import { readDrawingRevision } from './drawing-history.js';
import type { DrawingRevision } from './drawing-history.js';

export const TOY_DB_NAME = 'ludus.toy.v2.books';
export const TOY_DB_MARKER_KEY = 'ludus.toy.v2.store';

const SCHEMA_VERSION = 1;
const STORE = 'book';
const HEADER_KEY = 'header';
const REMOVED_KEY = 'last-removed';
const DRAWING_KEY = 'last-ink';

type Header = {
  version: 2;
  revision: string;
  room: Room;
  active: number;
  ids: number[];
  companionIds?: number[];
  origins?: string[];
};

export type RemovedFriend = { member: Member; room: Room; origin?: string };
export type StoredFamily = {
  family: Family; revision: string; removed?: RemovedFriend; origins?: string[];
  drawing?: DrawingRevision;
};

// Keep the bytes actually read, including pre-migration field order. Comparing
// them inside the write transaction also catches damaged values with intact keys.
const originals = new WeakMap<StoredFamily, Map<string, string>>();

/** null means another window changed the book before this transaction. */
export interface FamilyStore {
  read(): Promise<StoredFamily | null>;
  recover?(): Promise<Family | null>;
  write(expected: StoredFamily | null, next: Family, restore?: boolean,
    migration?: ReadonlyMap<number, string>): Promise<StoredFamily | null>;
}

export class DamagedBookError extends Error {
  constructor() {
    super('저장된 친구 목록 또는 그림을 읽을 수 없습니다.');
    this.name = 'DamagedBookError';
  }
}

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new DamagedBookError();
}

const memberKey = (id: number) => 'member:' + id;
const inkKey = (id: number) => 'ink:' + id;
const companionKey = (id: number) => 'companion:' + id;

function headerOf(value: unknown): Header {
  requireValid(value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype);
  const data = value as Record<string, unknown>;
  const fields = ['version', 'revision', 'room', 'active', 'ids'];
  if (Object.hasOwn(data, 'companionIds')) fields.push('companionIds');
  if (Object.hasOwn(data, 'origins')) fields.push('origins');
  requireValid(Reflect.ownKeys(data).length === fields.length && fields.every(key => Object.hasOwn(data, key)) &&
    Reflect.ownKeys(data).every(key => {
      const descriptor = Object.getOwnPropertyDescriptor(data, key);
      return typeof key === 'string' && fields.includes(key) && descriptor?.enumerable && 'value' in descriptor;
    }));
  requireValid(data.version === 2 && typeof data.revision === 'string' && /^[0-9a-f]{32}$/.test(data.revision));
  requireValid(data.room === 'bedroom' || data.room === 'garden');
  requireValid(Array.isArray(data.ids) && data.ids.length >= 1 && data.ids.length <= LIMIT + 1);
  const ids: number[] = [];
  for (const id of data.ids as unknown[]) {
    requireValid(typeof id === 'number' && Number.isInteger(id) && id >= 0 && id <= LIMIT &&
      (ids.length === 0 || id > ids.at(-1)!));
    ids.push(id);
  }
  requireValid(ids[0] === 0 && typeof data.active === 'number' && ids.includes(data.active));
  const header: Header = { version: 2, revision: data.revision, room: data.room, active: data.active, ids };
  if (Object.hasOwn(data, 'companionIds')) {
    requireValid(Array.isArray(data.companionIds) && data.companionIds.length >= 1 &&
      Reflect.ownKeys(data.companionIds).length === data.companionIds.length + 1 &&
      data.companionIds.length <= ids.length);
    const companionIds: number[] = [];
    for (let index = 0; index < data.companionIds.length; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(data.companionIds, String(index));
      requireValid(descriptor?.enumerable && 'value' in descriptor);
      const id: unknown = descriptor.value;
      requireValid(typeof id === 'number' && Number.isInteger(id) && ids.includes(id) &&
        (companionIds.length === 0 || id > companionIds.at(-1)!));
      companionIds.push(id);
    }
    header.companionIds = companionIds;
  }
  if (Object.hasOwn(data, 'origins')) {
    requireValid(Array.isArray(data.origins) && data.origins.length === ids.length);
    const origins: string[] = [];
    for (const origin of data.origins) {
      requireValid(typeof origin === 'string' && (origin === '' || /^[0-9a-f]{32}$/.test(origin)));
      origins.push(origin);
    }
    header.origins = origins;
  }
  return header;
}

function verifyKeys(header: Header | null, keys: readonly IDBValidKey[]): void {
  const expected = new Set<string>();
  if (header) {
    expected.add(HEADER_KEY);
    if (keys.includes(REMOVED_KEY)) expected.add(REMOVED_KEY);
    if (keys.includes(DRAWING_KEY)) expected.add(DRAWING_KEY);
    for (const id of header.ids) {
      expected.add(memberKey(id));
      expected.add(inkKey(id));
    }
    for (const id of header.companionIds ?? []) expected.add(companionKey(id));
  }
  requireValid(keys.length === expected.size && keys.every(key => typeof key === 'string' && expected.has(key)));
}

// The revision only detects concurrent writes. It is not part of play state.
export function newRevision(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
}

async function withDatabase<T>(
  factory: () => IDBFactory, run: (database: IDBDatabase) => Promise<T>,
): Promise<T> {
  const database = await openToyDatabase(factory(), TOY_DB_NAME, SCHEMA_VERSION, db => {
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
  });
  try {
    return await run(database);
  } finally {
    database.close();
  }
}

type Complete<T> = (value: T) => void;
type Fail = (error: unknown) => void;

function transact<T>(
  database: IDBDatabase, mode: IDBTransactionMode,
  work: (store: IDBObjectStore, finish: Complete<T>, fail: Fail) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    let finished = false;
    let result: T;
    let failure: unknown;
    const finish: Complete<T> = value => {
      result = value;
      finished = true;
    };
    const fail: Fail = error => {
      failure = error;
      try {
        transaction.abort();
      } catch {
        reject(error);
      }
    };
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('책 저장 작업이 취소됐습니다.'));
    // The default error handling aborts the transaction, including any records
    // already written. Never report a successful individual request as a save.
    transaction.oncomplete = () => {
      if (finished) resolve(result);
      else reject(new Error('책 저장 작업이 끝나지 않았습니다.'));
    };
    try {
      work(transaction.objectStore(STORE), finish, fail);
    } catch (error) {
      fail(error);
    }
  });
}

function onResult<T>(request: IDBRequest<T>, consume: (value: T) => void, fail: Fail): void {
  request.onsuccess = () => {
    try {
      consume(request.result);
    } catch (error) {
      fail(error);
    }
  };
}

/** Read and validate each drawing before fetching the next one. */
function readDatabase(database: IDBDatabase, rescue = false): Promise<StoredFamily | null> {
  return transact<StoredFamily | null>(database, 'readonly', (store, finish, fail) => {
    onResult(store.getAllKeys(), keys => {
      onResult(store.get(HEADER_KEY), storedHeader => {
        if (storedHeader === undefined) {
          verifyKeys(null, keys);
          finish(null);
          return;
        }
        const header = headerOf(storedHeader);
        // A second, read-only pass may skip broken pairs, but never guesses
        // the book's identity, room or slot numbers from a broken header.
        if (!rescue) verifyKeys(header, keys);
        const friends: Member[] = [];
        const raw = new Map<string, string>();
        let removed: RemovedFriend | undefined;
        let cursor = 0;

        function readNext(): void {
          if (cursor === header.ids.length) {
            if (rescue && friends[0]?.id !== 0) friends.unshift(createFamily().friends[0]!);
            const active = friends.some(member => member.id === header.active)
              ? header.active : friends[1]?.id ?? 0;
            const result: StoredFamily = {
              family: validateFamily({
                version: 2, room: header.room, active, friends,
              }),
              revision: header.revision,
              ...(header.origins ? { origins: header.origins } : {}),
              ...(removed ? { removed } : {}),
            };
            if (rescue) return finish(result);
            originals.set(result, raw);
            if (!keys.includes(DRAWING_KEY)) return finish(result);
            onResult(store.get(DRAWING_KEY), value => {
              const drawing = readDrawingRevision(value, id => {
                const index = header.ids.indexOf(id);
                if (index < 0) return;
                return { origin: header.origins?.[index] ?? '', drawing: raw.get(inkKey(id))! };
              });
              if (drawing) {
                raw.set(DRAWING_KEY, value);
                result.drawing = drawing;
              }
              finish(result);
            }, fail);
            return;
          }
          const id = header.ids[cursor++]!;
          onResult(store.get(memberKey(id)), metadata => {
            onResult(store.get(inkKey(id)), drawing => {
              const finishFriend = (companionDrawing?: unknown) => {
                try {
                  requireValid(typeof metadata === 'string' && typeof drawing === 'string');
                  let friend: Member;
                  try {
                    if (header.companionIds?.includes(id)) {
                      requireValid(typeof companionDrawing === 'string');
                      friend = decodeMemberParts(metadata, drawing, header.room, companionDrawing);
                    } else {
                      friend = decodeMemberParts(metadata, drawing, header.room);
                    }
                  } catch (error) {
                    if (!rescue || !header.companionIds?.includes(id)) throw error;
                    // Keep intact friend data in read-only rescue when the
                    // separate companion or its strict reference is damaged.
                    friend = decodeMemberParts(metadata, drawing, header.room);
                  }
                  requireValid(friend.id === id && (rescue || !incompleteMember(friend)));
                  raw.set(memberKey(id), metadata);
                  raw.set(inkKey(id), drawing);
                  if (typeof companionDrawing === 'string') raw.set(companionKey(id), companionDrawing);
                  friends.push(friend);
                } catch {
                  if (!rescue) throw new DamagedBookError();
                }
                // Queue the next request inside this event to keep the IDB
                // transaction active across every supported browser.
                readNext();
              };
              if (header.companionIds?.includes(id)) {
                onResult(store.get(companionKey(id)), finishFriend, fail);
              } else {
                finishFriend();
              }
            }, fail);
          }, fail);
        }

        if (rescue || !keys.includes(REMOVED_KEY)) return readNext();
        onResult(store.get(REMOVED_KEY), value => {
          // A damaged recovery slot must not prevent opening intact friends.
          if (typeof value === 'string' && value.length <= MAX_MEMBER_SAVE_LENGTH + 128) {
            raw.set(REMOVED_KEY, value);
            try {
              const room = value[0] === 'b' ? 'bedroom' : 'garden';
              // Old slots start with the room letter immediately followed by
              // the member. New slots also carry the original drawing identity.
              requireValid(value[0] === 'b' || value[0] === 'g');
              const { removedOrigin, ...data } = JSON.parse(value.slice(1));
              requireValid(removedOrigin === undefined || (typeof removedOrigin === 'string' &&
                (removedOrigin === '' || /^[0-9a-f]{32}$/.test(removedOrigin))));
              const member = decodeMemberRecord(JSON.stringify(data), room);
              if (member.id && !incompleteMember(member)) {
                removed = { member, room, ...(removedOrigin !== undefined ? { origin: removedOrigin } : {}) };
              }
            } catch { /* preserve the bad slot, skip offering it for restore */ }
          }
          readNext();
        }, fail);
      }, fail);
    }, fail);
  });
}

function sameMetadata(before: Member | undefined, after: Member): boolean {
  return before !== undefined && before.position === after.position && before.dance === after.dance &&
    before.care === after.care && before.name === after.name && before.progress === after.progress &&
    before.tale === after.tale && before.trail === after.trail;
}

function companionDrawing(member: Member | undefined): string | undefined {
  return member?.tale?.companion?.drawing;
}

function writeDatabase(database: IDBDatabase, expected: StoredFamily | null, next: Family, restore: boolean,
  migration?: ReadonlyMap<number, string>): Promise<StoredFamily | null> {
  // Encode only modified records before entering the transaction. Room changes
  // and care actions do not read, concatenate or rewrite large drawing strings.
  const family = validateFamily(next);
  const previous = new Map(expected?.family.friends.map(member => [member.id, member]) ?? []);
  const ids = family.friends.map(member => member.id);
  const companionIds = family.friends.filter(member => member.tale?.companion !== undefined).map(member => member.id);
  const kept = new Set(ids);
  const removed = [...previous.keys()].filter(id => !kept.has(id));
  const oldOrigins = new Map(expected?.family.friends.map((m, i) => [m.id, expected.origins?.[i] ?? '']));
  let drawing = expected?.drawing;
  if (drawing && !kept.has(drawing.id)) drawing = undefined;
  const raw = new Map(expected ? originals.get(expected) : undefined);
  const oldCompanionIds = [...raw.keys()].flatMap(key => {
    const match = /^companion:(\d+)$/.exec(key);
    return match ? [Number(match[1])] : [];
  });
  const discardedCompanionIds = oldCompanionIds.filter(id => !companionIds.includes(id));
  const writes: [string, string][] = [];
  for (const member of family.friends) {
    const old = previous.get(member.id);
    const storedMetadata = raw.get(memberKey(member.id));
    const needsCompanionMigration = member.tale?.companion !== undefined &&
      (!raw.has(companionKey(member.id)) || storedMetadata === undefined ||
        !metadataUsesCompanionReference(storedMetadata));
    if (!sameMetadata(old, member) || needsCompanionMigration) {
      writes.push([memberKey(member.id), encodeMemberMetadata(member, 'reference')]);
    }
    if (old?.ink !== member.ink) {
      const after = encodeDrawingRecord(member);
      if (raw.get(inkKey(member.id)) !== after) writes.push([inkKey(member.id), after]);
      if (old && member.id) {
        const before = encodeDrawingRecord(old);
        if (before !== after) drawing = Object.freeze({
          version: 1, id: member.id, origin: oldOrigins.get(member.id) ?? '', before, after,
        });
      }
    }
    const companion = companionDrawing(member);
    if (companion !== undefined && raw.get(companionKey(member.id)) !== companion) {
      writes.push([companionKey(member.id), companion]);
    }
  }
  // A restore is itself an edit, so the child can switch back. Reusing
  // a deleted number never gives the new occupant the prior drawing.
  const changeDrawing = drawing !== expected?.drawing;
  if (changeDrawing && drawing) writes.push([DRAWING_KEY, JSON.stringify(drawing)]);
  const check = new Set<string>();
  if (changeDrawing && expected?.drawing) check.add(DRAWING_KEY);
  for (const [key] of writes) if (raw.has(key)) check.add(key);
  // Single-friend edits also check the paired record. A page turn updates all
  // positions, but it must not fetch every large, untouched drawing.
  if (expected?.family.room === family.room) {
    for (const member of family.friends) {
      if (previous.get(member.id) && member !== previous.get(member.id)) {
        check.add(memberKey(member.id));
        check.add(inkKey(member.id));
        if (raw.has(companionKey(member.id)) &&
          (previous.get(member.id)?.tale?.companion || member.tale?.companion)) {
          check.add(companionKey(member.id));
        }
      }
    }
  }
  for (const id of removed) {
    check.add(memberKey(id));
    check.add(inkKey(id));
    if (oldCompanionIds.includes(id)) check.add(companionKey(id));
  }
  for (const id of discardedCompanionIds) check.add(companionKey(id));
  let slot = expected?.removed;
  if (restore) {
    requireValid(slot && !removed.length && ids.length === previous.size + 1);
    const restored = family.friends.find(member => !previous.has(member.id));
    requireValid(restored && encodeDrawingRecord(restored) === encodeDrawingRecord(slot.member));
    requireValid(companionDrawing(restored) === companionDrawing(slot.member));
    if (restored.id === slot.member.id && slot.origin !== undefined) oldOrigins.set(restored.id, slot.origin);
    slot = undefined;
    check.add(REMOVED_KEY);
  } else if (removed.length && expected) {
    // An unsupported newer recovery slot is still the child's only copy.
    requireValid(!raw.has(REMOVED_KEY) || expected.removed);
    const member = previous.get(removed.at(-1)!)!;
    const origin = oldOrigins.get(member.id) ?? '';
    slot = { member, room: expected.family.room, origin };
    if (raw.has(REMOVED_KEY)) check.add(REMOVED_KEY);
    const payload = encodeMemberRecord(member).slice(0, -1) + ',"removedOrigin":' + JSON.stringify(origin) + '}';
    writes.push([REMOVED_KEY, (slot.room === 'bedroom' ? 'b' : 'g') + payload]);
  }
  const revision = newRevision();
  // A replacement can have the very same slot and ink. Its creation revision
  // identifies the draft target across tabs without changing the play replay.
  const origins = ids.map(id => oldOrigins.get(id) ?? (!expected ? migration?.get(id) : undefined) ?? revision);
  requireValid(origins.every(value => value === '' || /^[0-9a-f]{32}$/.test(value)));
  const header: Header = {
    version: 2, revision, room: family.room, active: family.active, ids, origins,
    ...(companionIds.length ? { companionIds } : {}),
  };

  return transact<StoredFamily | null>(database, 'readwrite', (store, finish, fail) => {
    onResult(store.get(HEADER_KEY), storedHeader => {
      const actual = storedHeader === undefined ? null : headerOf(storedHeader);
      if ((actual?.revision ?? null) !== (expected?.revision ?? null)) {
        finish(null);
        return;
      }
      if (actual && expected) {
        const oldIds = expected.family.friends.map(member => member.id);
        const expectedCompanionIds = oldIds.filter(id => raw.has(companionKey(id)));
        requireValid(actual.room === expected.family.room && actual.active === expected.family.active &&
          JSON.stringify(actual.origins) === JSON.stringify(expected.origins) &&
          actual.ids.length === oldIds.length && actual.ids.every((id, index) => id === oldIds[index]) &&
          JSON.stringify(actual.companionIds ?? []) === JSON.stringify(expectedCompanionIds));
      }
      onResult(store.getAllKeys(), keys => {
        verifyKeys(actual, keys);
        if (actual && keys.includes(REMOVED_KEY) !== raw.has(REMOVED_KEY) && (restore || removed.length)) {
          throw new DamagedBookError();
        }
        // Missing, unknown and corrupt recovery records must not be overwritten.
        if (changeDrawing && keys.includes(DRAWING_KEY) !== raw.has(DRAWING_KEY)) {
          throw new DamagedBookError();
        }
        function commit() {
          if (changeDrawing && !drawing) {
            store.delete(DRAWING_KEY);
            raw.delete(DRAWING_KEY);
          }
          for (const id of removed) {
            store.delete(memberKey(id));
            store.delete(inkKey(id));
            raw.delete(memberKey(id));
            raw.delete(inkKey(id));
          }
          for (const id of discardedCompanionIds) {
            store.delete(companionKey(id));
            raw.delete(companionKey(id));
          }
          if (restore) {
            store.delete(REMOVED_KEY);
            raw.delete(REMOVED_KEY);
          }
          for (const [key, value] of writes) {
            store.put(value, key);
            raw.set(key, value);
          }
          store.put(header, HEADER_KEY);
          const result: StoredFamily = { family, revision, origins, ...(slot ? { removed: slot } : {}) };
          if (drawing) result.drawing = drawing;
          originals.set(result, raw);
          finish(result);
        }
        let remaining = check.size;
        if (!remaining) return commit();
        for (const key of check) {
          onResult(store.get(key), value => {
            requireValid(raw.has(key) && raw.get(key) === value);
            if (--remaining === 0) commit();
          }, fail);
        }
      }, fail);
    }, fail);
  });
}

export function indexedFamilyStore(factory: () => IDBFactory): FamilyStore {
  return {
    read: () => withDatabase(factory, readDatabase),
    recover: () => withDatabase(factory, async database =>
      (await readDatabase(database, true))?.family ?? null),
    write: (expected, next, restore = false, migration) => {
      const family = validateFamily(next);
      return withDatabase(factory, database => writeDatabase(database, expected, family, restore, migration));
    },
  };
}

/** Read-only access for an existing book. Legacy migration belongs to saves.ts. */
export async function readPersistedFamily(factory: () => IDBFactory): Promise<Family | null> {
  return (await indexedFamilyStore(factory).read())?.family ?? null;
}
