// 파일명: toy-saves.test.mjs
// 목적: 저장 실패, 이전 판본 이행과 탭 간 충돌에서 기억 보존을 검증함
// 작성일: 2026-12-27

import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, danceFrom, encode, initial, STORAGE_KEY } from '../target/ts/studio/toy/model.js';
import {
  change, createFamily, current, decodeFamily, encodeFamily, FAMILY_KEY,
} from '../target/ts/studio/toy/family.js';
import {
  openBook, openStoreBook, openPersistentBook, TOY_DB_MARKER_KEY,
} from '../target/ts/studio/toy/saves.js';
import { DamagedBookError } from '../target/ts/studio/toy/persistence.js';
import { OpenInterrupted } from '../target/ts/studio/toy/open-database.js';

class StorageFake {
  entries;
  blocked = false;
  readBlocked = false;
  quotaExceeded = false;
  writes = [];

  constructor(entries = []) {
    this.entries = new Map(entries);
  }

  access = () => {
    if (this.blocked) throw new DOMException('저장소 접근 제한', 'SecurityError');
    return this;
  };

  getItem(key) {
    if (this.readBlocked) throw new DOMException('기억 읽기 제한', 'SecurityError');
    return this.entries.get(key) ?? null;
  }

  setItem(key, value) {
    if (this.quotaExceeded) throw new DOMException('저장소 공간 부족', 'QuotaExceededError');
    this.writes.push([key, value]);
    this.entries.set(key, value);
  }

  externalWrite(key, value) {
    this.entries.set(key, value);
  }

  externalRemove(key) {
    this.entries.delete(key);
  }
}

function open(storage) {
  const notices = [];
  const book = openBook(storage.access, issue => notices.push(issue));
  return { ...book, notices };
}

function picture(color = '#a9427b') {
  return [{
    color, width: 12,
    points: [{ x: 42, y: 80 }, { x: 200, y: 300 }, { x: 365, y: 76 }],
  }];
}

function olderFriend() {
  return [
    { type: 'draw', ink: picture() },
    { type: 'move', position: { x: 780.32, y: 440.12 } },
    { type: 'teach', dance: danceFrom([
      { x: 500, y: 400, ms: 0 },
      { x: 550, y: 320, ms: 300 },
      { x: 500, y: 400, ms: 600 },
    ]) },
    { type: 'turn' },
  ].reduce(apply, initial());
}

function addFriend(family, color) {
  return change(family, { type: 'add', ink: picture(color) });
}

test('새 책은 처음 놀아 저장하기 전까지 저장소를 바꾸지 않고 이후 같은 기억을 엶', () => {
  const storage = new StorageFake([['other-app', '기존 기록']]);
  const book = open(storage);
  assert.deepEqual(book.initial, createFamily());
  assert.equal(storage.getItem(FAMILY_KEY), null);
  assert.deepEqual(book.notices, []);
  assert.deepEqual(storage.writes, []);

  const family = change(addFriend(book.initial), { type: 'care', kind: 'hug' });
  assert.equal(book.save(family), true);
  assert.deepEqual(book.notices, [null]);
  assert.equal(storage.getItem(FAMILY_KEY), encodeFamily(family));
  assert.equal(storage.getItem('other-app'), '기존 기록');

  const reopened = open(storage);
  assert.deepEqual(reopened.initial, family);
  assert.deepEqual(reopened.notices, []);
  assert.equal(storage.writes.length, 1);
});

test('v1의 그림·몸짓·방을 v2로 이행하고 원본 저장 문자열을 보존함', () => {
  const legacy = olderFriend();
  const original = encode(legacy);
  const storage = new StorageFake([[STORAGE_KEY, original], ['other-app', '기존 기록']]);
  const book = open(storage);

  assert.equal(book.initial.version, 2);
  assert.equal(book.initial.active, 1);
  assert.deepEqual(current(book.initial), legacy);
  assert.deepEqual(book.notices, [null]);
  assert.equal(storage.getItem(FAMILY_KEY), encodeFamily(book.initial));
  assert.equal(storage.getItem(STORAGE_KEY), original);
  assert.equal(storage.getItem('other-app'), '기존 기록');
  assert.deepEqual(storage.writes.map(([key]) => key), [FAMILY_KEY]);

  const changed = change(book.initial, { type: 'care', kind: 'play' });
  assert.equal(book.save(changed), true);
  assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), changed);
  assert.equal(storage.getItem(STORAGE_KEY), original);
  assert.deepEqual(open(storage).initial, changed);
});

test('두 판본이 함께 있으면 정상 v2를 사용하고 이전 v1을 다시 이행하지 않음', () => {
  const legacy = encode(olderFriend());
  const newest = change(addFriend(createFamily(), '#249d8a'), { type: 'care', kind: 'snack' });
  const latest = encodeFamily(newest);
  const storage = new StorageFake([[STORAGE_KEY, legacy], [FAMILY_KEY, latest]]);
  const book = open(storage);
  assert.deepEqual(book.initial, newest);
  assert.deepEqual(book.notices, []);
  assert.deepEqual(storage.writes, []);
  assert.equal(book.save(change(book.initial, { type: 'turn' })), true);
  assert.equal(storage.getItem(STORAGE_KEY), legacy);
});

test('손상된 v2가 정상 v1과 함께 있으면 두 저장본을 모두 유지하고 해당 창에서 저장을 중지함', () => {
  const legacy = encode(olderFriend());
  const damaged = '{"version":2,"friends":[';
  const storage = new StorageFake([[STORAGE_KEY, legacy], [FAMILY_KEY, damaged]]);
  const book = open(storage);
  assert.deepEqual(book.initial, createFamily());
  assert.deepEqual(book.notices, ['unreadable']);

  const drawing = addFriend(book.initial, '#dc6031');
  assert.equal(book.save(drawing), false);
  assert.equal(book.save(change(drawing, { type: 'turn' })), false);
  assert.deepEqual(book.notices, ['unreadable']);
  assert.deepEqual(storage.writes, []);
  assert.equal(storage.getItem(FAMILY_KEY), damaged);
  assert.equal(storage.getItem(STORAGE_KEY), legacy);
});

test('손상된 이전 판본만 있으면 원본을 그대로 보존하고 새 판본을 덮어 만들어 저장하지 않음', () => {
  const invalid = JSON.stringify({ version: 1, room: 'unknown' });
  const storage = new StorageFake([[STORAGE_KEY, invalid]]);
  const book = open(storage);
  assert.deepEqual(book.notices, ['unreadable']);
  assert.equal(book.save(addFriend(book.initial)), false);
  assert.deepEqual(storage.writes, []);
  assert.equal(storage.getItem(FAMILY_KEY), null);
  assert.equal(storage.getItem(STORAGE_KEY), invalid);
});

test('처음부터 접근 또는 읽기가 차단된 경우 원본을 읽을 수 있게 다시 열 때까지 저장을 막음', () => {
  const saved = addFriend(createFamily());
  for (const denied of ['blocked', 'readBlocked']) {
    const raw = encodeFamily(saved);
    const storage = new StorageFake([[FAMILY_KEY, raw]]);
    storage[denied] = true;
    const book = open(storage);
    assert.deepEqual(book.initial, createFamily());
    assert.deepEqual(book.notices, ['unreadable']);

    storage[denied] = false;
    assert.equal(book.save(addFriend(book.initial, '#df442e')), false);
    assert.equal(storage.getItem(FAMILY_KEY), raw);
    assert.deepEqual(storage.writes, []);

    const reopened = open(storage);
    assert.deepEqual(reopened.initial, saved);
    assert.equal(reopened.save(change(reopened.initial, { type: 'turn' })), true);
  }
});

test('정상적으로 연 뒤 접근이 제한되면 저장 경고를 내고 접근 회복 후 다시 저장함', () => {
  for (const denied of ['blocked', 'readBlocked']) {
    const saved = addFriend(createFamily());
    const original = encodeFamily(saved);
    const storage = new StorageFake([[FAMILY_KEY, original]]);
    const book = open(storage);
    const next = change(book.initial, { type: 'care', kind: 'snack' });

    storage[denied] = true;
    assert.equal(book.save(next), false);
    assert.deepEqual(book.notices, ['unavailable']);
    assert.equal(storage.entries.get(FAMILY_KEY), original);
    assert.deepEqual(storage.writes, []);

    storage[denied] = false;
    assert.equal(book.save(next), true);
    assert.deepEqual(book.notices, ['unavailable', null]);
    assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), next);
  }
});

test('저장 공간이 부족하면 이전 저장본을 유지하고 공간 확보 후 최신 놀이를 저장할 수 있음', () => {
  const saved = addFriend(createFamily());
  const original = encodeFamily(saved);
  const storage = new StorageFake([[FAMILY_KEY, original]]);
  const book = open(storage);
  const firstChange = change(book.initial, { type: 'care', kind: 'hug' });
  const laterChange = change(firstChange, { type: 'care', kind: 'play' });
  storage.quotaExceeded = true;
  assert.equal(book.save(firstChange), false);
  assert.equal(book.save(laterChange), false);
  assert.deepEqual(book.notices, ['unavailable', 'unavailable']);
  assert.equal(storage.getItem(FAMILY_KEY), original);
  assert.deepEqual(storage.writes, []);

  storage.quotaExceeded = false;
  assert.equal(book.save(laterChange), true);
  assert.deepEqual(book.notices, ['unavailable', 'unavailable', null]);
  assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), laterChange);
  assert.deepEqual(open(storage).initial, laterChange);
});

test('v1 이행 중 저장 공간 부족이 생겨도 아이가 이어 놀고 나중에 v2 저장까지 진행할 수 있음', () => {
  const legacy = olderFriend();
  const original = encode(legacy);
  const storage = new StorageFake([[STORAGE_KEY, original]]);
  storage.quotaExceeded = true;
  const book = open(storage);
  assert.deepEqual(current(book.initial), legacy);
  assert.deepEqual(book.notices, ['unavailable']);
  assert.equal(storage.getItem(FAMILY_KEY), null);
  assert.equal(storage.getItem(STORAGE_KEY), original);
  assert.deepEqual(storage.writes, []);

  const later = change(book.initial, { type: 'care', kind: 'snack' });
  storage.quotaExceeded = false;
  assert.equal(book.save(later), true);
  assert.deepEqual(book.notices, ['unavailable', null]);
  assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), later);
  assert.equal(storage.getItem(STORAGE_KEY), original);
  assert.deepEqual(open(storage).initial, later);
});

test('두 창이 빈 책을 먼저 연 경우에도 먼저 저장한 그림을 두 번째 창이 덮어쓰지 못함', () => {
  const storage = new StorageFake();
  const first = open(storage);
  const second = open(storage);
  const newest = addFriend(first.initial, '#249d8a');
  assert.equal(first.save(newest), true);
  assert.equal(second.save(addFriend(second.initial, '#de442b')), false);
  assert.deepEqual(second.notices, ['conflict']);
  assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), newest);
  assert.equal(storage.writes.length, 1);

  // 충돌을 발견한 창은 새로 열 때까지 저장을 계속 막음.
  storage.externalRemove(FAMILY_KEY);
  assert.equal(second.save(addFriend(second.initial)), false);
  assert.equal(storage.getItem(FAMILY_KEY), null);
  assert.deepEqual(second.notices, ['conflict']);
  assert.equal(storage.writes.length, 1);
});

test('기존 그림을 연 두 창에서 최신 그림의 다른 편집을 보존하고 다시 열면 정상 저장함', () => {
  const saved = addFriend(createFamily());
  const storage = new StorageFake([[FAMILY_KEY, encodeFamily(saved)]]);
  const first = open(storage);
  const second = open(storage);
  const edited = change(first.initial, { type: 'draw', ink: picture('#249d8a') });
  assert.equal(first.save(edited), true);
  assert.equal(second.save(change(second.initial, { type: 'turn' })), false);
  assert.deepEqual(second.notices, ['conflict']);
  assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), edited);

  const reopened = open(storage);
  assert.deepEqual(reopened.initial, edited);
  const changed = change(reopened.initial, { type: 'turn' });
  assert.equal(reopened.save(changed), true);
  assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), changed);
  assert.deepEqual(reopened.notices, [null]);
});

test('다른 창이 저장 공간 부족 후 재시도 사이에 기록을 바꾸면 오래된 기억의 저장을 거부함', () => {
  const original = encodeFamily(createFamily());
  const storage = new StorageFake([[FAMILY_KEY, original]]);
  const first = open(storage);
  const second = open(storage);
  storage.quotaExceeded = true;
  const stale = addFriend(first.initial, '#9a4dcd');
  assert.equal(first.save(stale), false);

  storage.quotaExceeded = false;
  const winner = addFriend(second.initial, '#f08036');
  assert.equal(second.save(winner), true);
  assert.equal(first.save(stale), false);
  assert.deepEqual(first.notices, ['unavailable', 'conflict']);
  assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), winner);
  assert.equal(storage.writes.length, 1);
});

// The same compare-and-swap contract as the browser transaction, with
// controllable errors and a serial revision in these deterministic unit tests.
class MemoryFamilyStore {
  snapshot = null;
  readError = null;
  writeError = null;
  attempts = 0;
  writes = [];

  async read() {
    if (this.readError) throw this.readError;
    return this.snapshot;
  }

  async write(expected, family) {
    this.attempts++;
    await Promise.resolve();
    if (this.writeError) throw this.writeError;
    if ((expected?.revision ?? null) !== (this.snapshot?.revision ?? null)) return null;
    const snapshot = { revision: String(this.attempts), family };
    this.snapshot = snapshot;
    this.writes.push(snapshot);
    return snapshot;
  }
}

async function openIndexed(storage, store) {
  const notices = [];
  const book = await openStoreBook(storage.access, store, issue => notices.push(issue));
  return { ...book, notices };
}

test('연결이 멎으면 기다리는 입력 전부를 한 번에 풀고 마지막 원고만 다시 저장한다', async () => {
  const storage = new StorageFake();
  const store = new MemoryFamilyStore();
  const book = await openIndexed(storage, store);
  const one = addFriend(book.initial);
  const two = change(one, { type: 'name', name: '보리' });
  const latest = change(two, { type: 'care', kind: 'hug' });
  store.writeError = new OpenInterrupted();
  assert.deepEqual(await Promise.all([one, two, latest].map(snapshot => book.save(snapshot))), [false, false, false]);
  assert.equal(store.attempts, 1);
  assert.deepEqual(book.notices, ['unavailable']);
  assert.equal(storage.getItem(TOY_DB_MARKER_KEY), null);
  assert.equal(store.snapshot, null);
  store.writeError = null;
  assert.ok(await book.save(latest));
  assert.deepEqual(store.writes.map(item => item.family), [latest]);
  assert.deepEqual(book.notices, ['unavailable', null]);
});

test('연결이 멎은 사이 다른 창이 저장하면 다시 저장해도 이전 내용으로 덮어쓰지 않는다', async () => {
  const storage = new StorageFake();
  const store = new MemoryFamilyStore();
  const left = await openIndexed(storage, store);
  const initial = addFriend(left.initial);
  assert.ok(await left.save(initial));
  const right = await openIndexed(storage, store);
  const changed = change(initial, { type: 'name', name: '별' });
  const newer = change(initial, { type: 'name', name: '달' });
  store.writeError = new OpenInterrupted();
  assert.equal(await left.save(changed), false);
  store.writeError = null;
  assert.ok(await right.save(newer));
  assert.equal(await left.save(changed), false);
  assert.deepEqual(left.notices, [null, 'unavailable', 'conflict']);
  assert.deepEqual(store.snapshot.family, newer);
});

test('비동기 책은 첫 저장까지 빈 상태이며 연속 놀이 저장은 순서대로 완료됨', async () => {
  const storage = new StorageFake([['other-app', '기존 기록']]);
  const store = new MemoryFamilyStore();
  const book = await openIndexed(storage, store);
  assert.deepEqual(book.initial, createFamily());
  assert.equal(store.snapshot, null);
  assert.deepEqual(storage.writes, []);
  const one = addFriend(book.initial);
  const two = change(one, { type: 'name', name: '내 친구' });
  const three = change(two, { type: 'care', kind: 'snack' });
  assert.deepEqual(await Promise.all([book.save(one), book.save(two), book.save(three)]), [true, true, true]);
  assert.deepEqual(store.writes.map(write => write.family), [one, two, three]);
  assert.deepEqual(book.notices, [null, null, null]);
  assert.deepEqual((await openIndexed(storage, store)).initial, three);
  assert.equal(storage.getItem(TOY_DB_MARKER_KEY), 'indexeddb');
  assert.equal(storage.getItem(FAMILY_KEY), null);
  assert.equal(storage.getItem('other-app'), '기존 기록');
});

test('v1 또는 v2를 데이터베이스로 이행한 이후 이전 원문을 보존하고 최신 책만 다시 엶', async () => {
  const old = olderFriend();
  const oldV1 = encode(old);
  const oldV2 = change(createFamily(old), { type: 'name', name: '낙서 2' });
  for (const [sourceKey, raw, expected] of [
    [STORAGE_KEY, oldV1, createFamily(old)],
    [FAMILY_KEY, encodeFamily(oldV2), oldV2],
  ]) {
    const storage = new StorageFake([[sourceKey, raw]]);
    const store = new MemoryFamilyStore();
    const book = await openIndexed(storage, store);
    assert.deepEqual(book.initial, expected);
    assert.equal(storage.getItem(sourceKey), raw);
    assert.deepEqual(book.notices, [null]);
    assert.equal(store.writes.length, 1);
    const latest = change(book.initial, { type: 'care', kind: 'hug' });
    assert.equal(await book.save(latest), true);
    assert.deepEqual((await openIndexed(storage, store)).initial, latest);
    assert.equal(storage.getItem(sourceKey), raw);
    assert.deepEqual(storage.writes.map(([key]) => key), [TOY_DB_MARKER_KEY]);
  }
});

test('동시에 구버전을 연 두 창은 최초 한 번만 이행하고 같은 기억을 읽음', async () => {
  const original = encode(olderFriend());
  const storage = new StorageFake([[STORAGE_KEY, original]]);
  const store = new MemoryFamilyStore();
  const [first, second] = await Promise.all([openIndexed(storage, store), openIndexed(storage, store)]);
  assert.equal(store.writes.length, 1);
  assert.deepEqual(first.initial, second.initial);
  assert.equal(storage.getItem(STORAGE_KEY), original);
});

test('두 비동기 창이 동시에 쓰면 먼저 저장한 책만 반영되고 재시도도 덮어쓰지 않음', async () => {
  const storage = new StorageFake();
  const store = new MemoryFamilyStore();
  const first = await openIndexed(storage, store);
  const second = await openIndexed(storage, store);
  const winner = addFriend(first.initial, '#13ac35');
  const stale = addFriend(second.initial, '#ae3455');
  assert.deepEqual(await Promise.all([first.save(winner), second.save(stale)]), [true, false]);
  assert.deepEqual(second.notices, ['conflict']);
  assert.equal(await second.save(stale), false);
  assert.deepEqual(store.snapshot.family, winner);
  const reopened = await openIndexed(storage, store);
  const next = change(reopened.initial, { type: 'turn' });
  assert.equal(await reopened.save(next), true);
  assert.deepEqual(store.snapshot.family, next);
});

test('비동기 저장 용량 실패 후 최신 내용을 다시 저장하고 다른 탭이 이기면 충돌로 보호함', async () => {
  const storage = new StorageFake();
  const store = new MemoryFamilyStore();
  const first = await openIndexed(storage, store);
  const saved = addFriend(first.initial);
  assert.equal(await first.save(saved), true);
  const second = await openIndexed(storage, store);
  const changed = change(second.initial, { type: 'turn' });
  // Use the currently stored picture for each pending change.
  const latest = change(saved, { type: 'name', name: '새 이름' });
  const later = change(latest, { type: 'care', kind: 'hug' });
  store.writeError = new DOMException('공간 부족', 'QuotaExceededError');
  assert.equal(await first.save(latest), false);
  assert.equal(await first.save(later), false);
  assert.deepEqual(store.snapshot.family, saved);
  store.writeError = null;
  assert.equal(await first.save(later), true);
  assert.deepEqual(store.snapshot.family, later);
  assert.deepEqual(first.notices, [null, 'unavailable', 'unavailable', null]);
  assert.equal(await second.save(changed), false);
  assert.deepEqual(second.notices, ['conflict']);
});

test('구버전 이행을 쓰지 못해도 원문을 보존하고 다음 저장을 재시도함', async () => {
  const old = olderFriend();
  const original = encode(old);
  const storage = new StorageFake([[STORAGE_KEY, original]]);
  const store = new MemoryFamilyStore();
  store.writeError = new DOMException('공간 부족', 'QuotaExceededError');
  const book = await openIndexed(storage, store);
  assert.deepEqual(current(book.initial), old);
  assert.equal(store.snapshot, null);
  assert.deepEqual(book.notices, ['unavailable']);
  assert.equal(storage.getItem(STORAGE_KEY), original);
  store.writeError = null;
  const later = change(book.initial, { type: 'care', kind: 'snack' });
  assert.equal(await book.save(later), true);
  assert.deepEqual(store.snapshot.family, later);
  assert.deepEqual(book.notices, ['unavailable', null]);
  assert.equal(storage.getItem(STORAGE_KEY), original);
});

test('손상된 데이터베이스와 이전 원문이 있어도 새 그림으로 덮어쓰지 않음', async () => {
  const raw = encode(olderFriend());
  for (const [entries, error] of [
    [[[STORAGE_KEY, raw]], new DamagedBookError()],
    [[[STORAGE_KEY, raw], [TOY_DB_MARKER_KEY, 'indexeddb']], null],
    [[[STORAGE_KEY, raw], [FAMILY_KEY, '{']], null],
  ]) {
    const storage = new StorageFake(entries);
    const store = new MemoryFamilyStore();
    store.readError = error;
    const book = await openIndexed(storage, store);
    assert.deepEqual(book.initial, createFamily());
    assert.deepEqual(book.notices, ['unreadable']);
    assert.equal(await book.save(addFriend(book.initial)), false);
    assert.equal(store.attempts, 0);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
    assert.deepEqual(storage.writes, []);
  }
});

test('이미 열린 DB의 읽기 전 원문이 바뀌면 첫 저장도 충돌로 막음', async () => {
  const storage = new StorageFake();
  const store = new MemoryFamilyStore();
  const book = await openIndexed(storage, store);
  const external = encode(olderFriend());
  storage.externalWrite(STORAGE_KEY, external);
  assert.equal(await book.save(addFriend(book.initial)), false);
  assert.deepEqual(book.notices, ['conflict']);
  assert.equal(store.snapshot, null);
  assert.equal(storage.getItem(STORAGE_KEY), external);
});

test('DB가 정상 저장되면 로컬 용량 부족이나 접근 차단 때문에 그림을 잃지 않음', async () => {
  const storage = new StorageFake();
  const store = new MemoryFamilyStore();
  const book = await openIndexed(storage, store);
  storage.quotaExceeded = true;
  const saved = addFriend(book.initial);
  assert.equal(await book.save(saved), true);
  assert.deepEqual(store.snapshot.family, saved);
  assert.equal(storage.getItem(TOY_DB_MARKER_KEY), null);
  storage.blocked = true;
  const reopened = await openIndexed(storage, store);
  assert.deepEqual(reopened.initial, saved);
  assert.equal(await reopened.save(change(saved, { type: 'turn' })), true);
  assert.deepEqual(reopened.notices, [null]);
});

test('IndexedDB 미지원 브라우저는 기존 경로로 쓰되 이행 완료 마커가 있으면 옛 원문을 보호함', async () => {
  const storage = new StorageFake();
  const notices = [];
  const book = await openPersistentBook(storage.access, () => undefined, issue => notices.push(issue));
  const saved = addFriend(book.initial);
  assert.equal(await book.save(saved), true);
  assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), saved);
  storage.externalWrite(TOY_DB_MARKER_KEY, 'indexeddb');
  assert.equal(await book.save(change(saved, { type: 'turn' })), false);
  const reopened = await openPersistentBook(storage.access, () => undefined, issue => notices.push(issue));
  assert.equal(await reopened.save(addFriend(reopened.initial)), false);
  assert.deepEqual(notices, [null, 'conflict', 'unreadable']);
  assert.deepEqual(decodeFamily(storage.getItem(FAMILY_KEY)), saved);
});

test('비동기 저장 요청은 호출 시점의 검증된 그림을 잡고 외부 객체 수정과 섞이지 않음', async () => {
  const storage = new StorageFake();
  const store = new MemoryFamilyStore();
  const book = await openIndexed(storage, store);
  const next = change(addFriend(book.initial), { type: 'name', name: '원래 친구' });
  const mutable = structuredClone(next);
  const promise = book.save(mutable);
  mutable.friends[1].name = '새 이름';
  mutable.friends[1].ink[0].points[0].x = 333;
  assert.equal(await promise, true);
  assert.deepEqual(store.snapshot.family, next);
  const invalid = structuredClone(next);
  invalid.friends[1].ink = [];
  assert.equal(await book.save(invalid), false);
  assert.deepEqual(store.snapshot.family, next);
  assert.deepEqual(book.notices, [null, 'unavailable']);
});

test('저장 트랜잭션에서 손상된 레코드를 만나면 해당 창의 이후 저장을 막음', async () => {
  const storage = new StorageFake();
  const store = new MemoryFamilyStore();
  const book = await openIndexed(storage, store);
  const saved = addFriend(book.initial);
  assert.equal(await book.save(saved), true);
  store.writeError = new DamagedBookError();
  const later = change(saved, { type: 'care', kind: 'hug' });
  assert.equal(await book.save(later), false);
  store.writeError = null;
  assert.equal(await book.save(later), false);
  assert.deepEqual(store.snapshot.family, saved);
  assert.deepEqual(book.notices, [null, 'unreadable']);
});
