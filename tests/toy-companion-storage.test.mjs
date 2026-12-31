import assert from 'node:assert/strict';
import test from 'node:test';
import { webcrypto } from 'node:crypto';
import {
  change, createFamily, decodeFamily, decodeMemberParts, decodeMemberRecord, encodeDrawingRecord, encodeFamily,
  encodeMemberMetadata, encodeMemberRecord, incompleteMember,
} from '../target/ts/studio/toy/family.js';
import {
  indexedFamilyStore, TOY_DB_NAME, DamagedBookError,
} from '../target/ts/studio/toy/persistence.js';
import { encodeInk } from '../target/ts/studio/toy/ink-codec.js';
import { newTale, editPage, readCompanion, setDuet } from '../target/ts/studio/toy/my-tale.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

class MemoryDatabase {
  values = new Map();
  puts = new Map();
  objectStoreNames = { contains: name => name === 'book' };
  onversionchange;

  createObjectStore() { return {}; }
  close() {}

  transaction(_name, mode) {
    const database = this;
    const tx = {
      mode,
      pending: 0,
      overlay: new Map(),
      oncomplete: null,
      onabort: null,
      aborted: false,
      done: false,
      abort() {
        if (this.done) throw new Error('finished');
        this.aborted = true;
        setTimeout(() => this.onabort?.(), 0);
      },
      objectStore() {
        const request = action => {
          const result = { onsuccess: null, onerror: null, result: undefined, error: null };
          tx.pending++;
          setTimeout(() => {
            if (tx.aborted) return;
            try {
              result.result = action();
              result.onsuccess?.();
            } catch (error) {
              result.error = error;
              result.onerror?.();
              tx.aborted = true;
              setTimeout(() => tx.onabort?.(), 0);
            }
            tx.pending--;
            if (tx.pending === 0) setTimeout(() => {
              if (tx.aborted || tx.done || tx.pending !== 0) return;
              tx.done = true;
              if (mode === 'readwrite') {
                for (const [key, value] of tx.overlay) {
                  if (value === MemoryDatabase.deleted) database.values.delete(key);
                  else {
                    database.values.set(key, value);
                    if (typeof key === 'string') database.puts.set(key, (database.puts.get(key) ?? 0) + 1);
                  }
                }
              }
              tx.oncomplete?.();
            }, 0);
          }, 0);
          return result;
        };
        return {
          get: key => request(() => tx.overlay.has(key)
            ? (tx.overlay.get(key) === MemoryDatabase.deleted ? undefined : tx.overlay.get(key))
            : database.values.get(key)),
          getAllKeys: () => request(() => {
            const keys = new Set(database.values.keys());
            for (const [key, value] of tx.overlay) {
              if (value === MemoryDatabase.deleted) keys.delete(key);
              else keys.add(key);
            }
            return [...keys];
          }),
          put: (value, key) => {
            tx.overlay.set(key, value);
            return request(() => undefined);
          },
          delete: key => {
            tx.overlay.set(key, MemoryDatabase.deleted);
            return request(() => undefined);
          },
        };
      },
    };
    return tx;
  }
}
MemoryDatabase.deleted = Symbol('deleted');

class MemoryFactory {
  database = new MemoryDatabase();
  open(name) {
    assert.equal(name, TOY_DB_NAME);
    const request = { result: this.database, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    setTimeout(() => {
      request.onupgradeneeded?.();
      request.onsuccess?.();
    }, 0);
    return request;
  }
  rawPut(key, value) { this.database.values.set(key, value); }
  rawDelete(key) { this.database.values.delete(key); }
}

function smallInk(color = '#30a985') {
  return [{ color, width: 8, points: [{ x: 20, y: 35 }, { x: 80, y: 120 }] }];
}

function companionInk(points = 20_000) {
  const result = [];
  for (let offset = 0; offset < points; offset += 4096) {
    const count = Math.min(4096, points - offset);
    result.push({
      color: '#8734c1', width: 14,
      points: Array.from({ length: count }, (_, index) => {
        const point = offset + index;
        return { x: point % 2 ? 399.99 : 399.98, y: point % 3 ? 399.97 : 399.96 };
      }),
    });
  }
  return result;
}

function oneFriendWithTale(companion, color = '#30a985') {
  const base = change(createFamily(), { type: 'add', ink: smallInk(color) });
  const tale = setDuet(newTale(), 1, 'meet', companion);
  return change(base, { type: 'tale', tale });
}

async function saved(factory, family) {
  const store = indexedFamilyStore(() => factory);
  const result = await store.write(null, family);
  assert.ok(result);
  return { store, result };
}

test('20,000점 짝꿍 그림은 100명 목록에서 분리 보관되고 그대로 다시 읽힌다', async () => {
  const drawing = encodeInk(companionInk());
  assert.ok(drawing.length <= 250_000);
  const companion = { version: 1, drawing };
  let family = change(oneFriendWithTale(companion), { type: 'draw', ink: companionInk() });
  const originalMember = family.friends.find(friend => friend.id === 1);
  assert.deepEqual(decodeMemberRecord(encodeMemberRecord(originalMember), family.room), originalMember);
  assert.deepEqual(decodeMemberParts(
    encodeMemberMetadata(originalMember), encodeDrawingRecord(originalMember), family.room,
  ), originalMember);
  assert.deepEqual(decodeFamily(encodeFamily(family)), family);
  for (let id = 2; id <= 100; id++) {
    family = change(family, { type: 'add', ink: smallInk(id % 2 ? '#30a985' : '#d08425') });
  }
  family = change(family, { type: 'select', id: 1 });
  const factory = new MemoryFactory();
  const { store, result } = await saved(factory, family);
  const keys = [...factory.database.values.keys()];
  assert.ok(keys.includes('companion:1'));
  assert.equal(keys.filter(key => String(key).startsWith('companion:')).length, 1);
  assert.deepEqual(factory.database.values.get('companion:1'), drawing);
  const header = factory.database.values.get('header');
  assert.deepEqual(header.companionIds, [1]);
  const metadata = JSON.parse(factory.database.values.get('member:1'));
  assert.match(metadata.tale.companion.checksum, /^[0-9a-f]{16}$/);
  assert.deepEqual(metadata.tale.companion, {
    version: 1,
    length: drawing.length,
    checksum: metadata.tale.companion.checksum,
  });
  const reopened = await store.read();
  assert.deepEqual(reopened.family, family);
  assert.deepEqual(reopened.family.friends.find(friend => friend.id === 1).tale.companion, companion);
  assert.ok(result);
});

test('책장 넘김과 말풍선 수정은 그대로인 짝꿍 레코드를 다시 쓰지 않는다', async () => {
  const drawing = encodeInk(companionInk(300));
  const family = oneFriendWithTale({ version: 1, drawing });
  const factory = new MemoryFactory();
  const { store, result } = await saved(factory, family);
  const before = factory.database.puts.get('companion:1');
  const turned = change(result.family, { type: 'move', position: { x: 740, y: 450 } });
  const afterTurn = await store.write(result, turned);
  assert.ok(afterTurn);
  assert.equal(factory.database.puts.get('companion:1'), before);
  const editedTale = editPage(turned.friends.find(friend => friend.id === 1).tale, 1, { line: '같이 걸어가자' });
  const edited = change(turned, { type: 'tale', tale: editedTale });
  const afterEdit = await store.write(afterTurn, edited);
  assert.ok(afterEdit);
  assert.equal(factory.database.puts.get('companion:1'), before);
  assert.deepEqual((await store.read()).family, edited);
});

test('100명 모두 같은 20,000점 짝꿍 그림일 때 방을 바꿔도 원본 레코드를 다시 쓰지 않는다', async () => {
  const shared = readCompanion({ version: 1, drawing: encodeInk(companionInk()) });
  let family = createFamily();
  for (let id = 1; id <= 100; id++) {
    family = change(family, { type: 'add', ink: smallInk(id % 2 ? '#30a985' : '#d08425') });
  }
  for (let id = 1; id <= 100; id++) {
    family = change(family, { type: 'select', id });
    family = change(family, { type: 'tale', tale: setDuet(newTale(), 1, 'meet', shared) });
  }
  const factory = new MemoryFactory();
  const { store, result } = await saved(factory, family);
  assert.deepEqual(factory.database.values.get('header').companionIds,
    Array.from({ length: 100 }, (_, index) => index + 1));
  const writes = Array.from({ length: 100 }, (_, index) => factory.database.puts.get(`companion:${index + 1}`));
  assert.deepEqual(writes, Array(100).fill(1));
  const turned = change(result.family, { type: 'turn' });
  const savedTurn = await store.write(result, turned);
  assert.ok(savedTurn);
  assert.deepEqual(Array.from({ length: 100 }, (_, index) => factory.database.puts.get(`companion:${index + 1}`)), writes);
});

test('이전 inline 동화는 읽히고 다음 저장 때 분리되며 원고는 그대로다', async () => {
  const drawing = encodeInk(companionInk(450));
  const family = oneFriendWithTale({ version: 1, drawing });
  const friend = family.friends.find(member => member.id === 1);
  const factory = new MemoryFactory();
  factory.rawPut('header', {
    version: 2, revision: 'a'.repeat(32), room: family.room, active: family.active, ids: [0, 1],
  });
  for (const member of family.friends) {
    factory.rawPut(`member:${member.id}`, encodeMemberMetadata(member));
    factory.rawPut(`ink:${member.id}`, encodeDrawingRecord(member));
  }
  const store = indexedFamilyStore(() => factory);
  const opened = await store.read();
  assert.deepEqual(opened.family.friends.find(member => member.id === 1).tale, friend.tale);
  assert.equal(factory.database.values.has('companion:1'), false);
  const moved = change(opened.family, { type: 'move', position: { x: 750, y: 460 } });
  const migrated = await store.write(opened, moved);
  assert.ok(migrated);
  assert.equal(factory.database.values.get('companion:1'), drawing);
  assert.deepEqual(JSON.parse(factory.database.values.get('member:1')).tale.companion.length, drawing.length);
  assert.deepEqual((await store.read()).family, moved);
});

test('잘못된 길이·checksum이나 사라진 원본은 일반 열기를 막고 복구에서는 나머지 기억을 살린다', async () => {
  const drawing = encodeInk(companionInk(500));
  const family = change(oneFriendWithTale({ version: 1, drawing }), { type: 'care', kind: 'hug' });
  const factory = new MemoryFactory();
  const { store } = await saved(factory, family);
  const originalCompanion = factory.database.values.get('companion:1');
  const other = encodeInk([{ color: '#a52324', width: 14, points: companionInk(500)[0].points }]);
  assert.equal(other.length, drawing.length);
  factory.rawPut('companion:1', other);
  await assert.rejects(store.read(), DamagedBookError);
  const rescued = await store.recover();
  const damaged = rescued.friends.find(friend => friend.id === 1);
  assert.equal(damaged.tale, undefined);
  assert.equal(incompleteMember(damaged), true);
  assert.deepEqual(damaged.care, ['hug']);
  assert.deepEqual(damaged.ink, family.friends.find(friend => friend.id === 1).ink);
  assert.equal(factory.database.values.get('companion:1'), other);

  factory.rawPut('companion:1', originalCompanion);
  const metadata = JSON.parse(factory.database.values.get('member:1'));
  metadata.tale.companion.length++;
  factory.rawPut('member:1', JSON.stringify(metadata));
  await assert.rejects(store.read(), DamagedBookError);
  const recoveredAfterReferenceDamage = await store.recover();
  assert.equal(recoveredAfterReferenceDamage.friends.find(friend => friend.id === 1).tale, undefined);

  factory.rawPut('member:1', encodeMemberMetadata(family.friends.find(friend => friend.id === 1), 'reference'));
  factory.rawDelete('companion:1');
  await assert.rejects(store.read(), DamagedBookError);
  const recoveredMissing = await store.recover();
  assert.equal(recoveredMissing.friends.find(friend => friend.id === 1).tale, undefined);
});

test('삭제한 친구의 동화는 inline 복구본에 남고 복원 시 companion 레코드로 돌아온다', async () => {
  const drawing = encodeInk(companionInk(700));
  const family = oneFriendWithTale({ version: 1, drawing });
  const factory = new MemoryFactory();
  const { store, result } = await saved(factory, family);
  const removed = change(result.family, { type: 'remove', id: 1 });
  const afterRemoval = await store.write(result, removed);
  assert.ok(afterRemoval);
  assert.equal(factory.database.values.has('companion:1'), false);
  assert.deepEqual(afterRemoval.removed.member.tale.companion, { version: 1, drawing });
  assert.equal(JSON.parse(factory.database.values.get('last-removed').slice(1)).tale.companion.drawing, drawing);

  let restored = change(removed, { type: 'add', ink: family.friends.find(member => member.id === 1).ink });
  restored = change(restored, { type: 'tale', tale: afterRemoval.removed.member.tale });
  const afterRestore = await store.write(afterRemoval, restored, true);
  assert.ok(afterRestore);
  assert.equal(factory.database.values.get('companion:1'), drawing);
  assert.deepEqual((await store.read()).family.friends.find(member => member.id === 1).tale.companion, { version: 1, drawing });
  assert.equal(factory.database.values.has('last-removed'), false);
});

test('header companion 목록과 실제 키가 다르면 덮어쓰지 않고, 모르는 키도 일반 열기를 막는다', async () => {
  const drawing = encodeInk(companionInk(250));
  const family = oneFriendWithTale({ version: 1, drawing });
  const factory = new MemoryFactory();
  const { store } = await saved(factory, family);
  const before = new Map(factory.database.values);
  factory.rawPut('companion:2', drawing);
  await assert.rejects(store.read(), DamagedBookError);
  const stale = await indexedFamilyStore(() => factory).write(await store.read().catch(() => null), family);
  assert.equal(stale, null);
  assert.equal(factory.database.values.has('companion:1'), true);
  assert.equal(factory.database.values.has('companion:2'), true);
  for (const [key, value] of before) assert.deepEqual(factory.database.values.get(key), value);
});
