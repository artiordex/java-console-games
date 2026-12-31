import assert from 'node:assert/strict';
import test from 'node:test';
import { taleDrafts } from '../target/ts/studio/toy/tale-draft.js';
import { change, createFamily, encodeMemberRecord, validateFamily } from '../target/ts/studio/toy/family.js';
import { encodeVolume } from '../target/ts/studio/toy/tale-store.js';
import { editPage, newTale, setDuet } from '../target/ts/studio/toy/my-tale.js';
import { encodeInk } from '../target/ts/studio/toy/ink-codec.js';

const PREFIX = 'ludus.toy.tale.draft.v1:';

class StorageFake {
  entries = new Map();
  reads = [];
  writes = [];
  removals = [];
  blocked = false;
  valueLimit = Infinity;
  failedGetKey;
  afterRead;

  getItem(key) {
    this.reads.push(key);
    if (this.blocked || key === this.failedGetKey) throw new Error('storage blocked');
    const value = this.entries.get(key) ?? null;
    const afterRead = this.afterRead;
    if (afterRead) {
      this.afterRead = undefined;
      afterRead(key);
    }
    return value;
  }

  setItem(key, value) {
    if (this.blocked) throw new Error('storage blocked');
    if (value.length > this.valueLimit) throw new Error('quota exceeded');
    this.entries.set(key, String(value));
    this.writes.push([key, String(value)]);
  }

  removeItem(key) {
    if (this.blocked) throw new Error('storage blocked');
    this.entries.delete(key);
    this.removals.push(key);
  }
}

function smallInk(color = '#348aad') {
  return [{ color, width: 9, points: [{ x: 40, y: 60 }, { x: 230, y: 320 }] }];
}

function tale(line = '우리 이야기를 기억해') {
  return editPage(newTale(), 1, { line });
}

function member(id = 1, story = tale(), color = '#348aad') {
  if (id === 0) return change(createFamily(), { type: 'tale', tale: story }).friends[0];
  let family = change(createFamily(), { type: 'add', ink: smallInk(color) });
  family = change(family, { type: 'tale', tale: story });
  const source = family.friends.find(friend => friend.id === 1);
  if (id === 1) return source;
  const shell = createFamily();
  return validateFamily({
    version: 2, room: shell.room, active: id,
    friends: [shell.friends[0], { ...source, id }],
  }).friends.find(friend => friend.id === id);
}

function bigTale() {
  const strokes = [];
  for (let offset = 0; offset < 20_000; offset += 4096) {
    const count = Math.min(4096, 20_000 - offset);
    strokes.push({
      color: '#9c49db', width: 18,
      points: Array.from({ length: count }, (_, index) => {
        const point = offset + index;
        return { x: point % 2 ? 399.99 : 399.98, y: point % 3 ? 399.97 : 399.96 };
      }),
    });
  }
  const drawing = encodeInk(strokes);
  assert.ok(drawing.length <= 250_000);
  return setDuet(newTale(), 1, 'meet', { version: 1, drawing });
}

test('0·1·100번 동화를 canonical key에 저장하고 큰 짝꿍 그림과 깊은 불변본을 읽는다', () => {
  const storage = new StorageFake();
  storage.entries.set('unrelated-app-record', 'keep me');
  const drafts = taleDrafts(() => storage);
  const zero = member(0, tale('귤이 이야기'));
  const one = member(1, bigTale());
  const hundred = member(100, tale('백 번째 이야기'), '#da8b27');

  assert.equal(drafts.keep([zero, one, hundred]), true);
  assert.equal(storage.entries.get(PREFIX + '0'), encodeVolume(zero));
  assert.equal(storage.entries.get(PREFIX + '1'), encodeVolume(one));
  assert.equal(storage.entries.get(PREFIX + '100'), encodeVolume(hundred));
  assert.equal(storage.entries.get('unrelated-app-record'), 'keep me');
  assert.equal(storage.reads.includes('unrelated-app-record'), false);

  const found = drafts.read();
  assert.deepEqual(found.map(item => item.hero.id), [0, 1, 100]);
  assert.deepEqual(found.map(item => item.raw), [encodeVolume(zero), encodeVolume(one), encodeVolume(hundred)]);
  assert.deepEqual(found[1].hero.tale.companion, one.tale.companion);
  assert.ok(Object.isFrozen(found));
  for (const item of found) {
    assert.ok(Object.isFrozen(item));
    assert.ok(Object.isFrozen(item.hero));
    assert.ok(Object.isFrozen(item.hero.ink));
    assert.ok(Object.isFrozen(item.hero.dance));
    assert.ok(Object.isFrozen(item.hero.tale));
    assert.ok(Object.isFrozen(item.hero.tale.pages));
  }
});

test('읽은 이전 접속 임시본은 이 인스턴스가 덮거나 정리하지 않는다', () => {
  const storage = new StorageFake();
  const old = member(1, tale('먼저 쓴 동화'));
  const newer = member(1, tale('다시 고친 동화'));
  const oldRaw = encodeVolume(old);
  storage.entries.set(PREFIX + '1', oldRaw);
  const drafts = taleDrafts(() => storage);

  assert.equal(drafts.read()[0].raw, oldRaw);
  assert.equal(drafts.keep([newer]), false);
  assert.equal(storage.entries.get(PREFIX + '1'), oldRaw);
  assert.deepEqual(storage.writes, []);
  assert.deepEqual(storage.removals, []);
  assert.equal(drafts.keep([]), true);
  assert.equal(storage.entries.get(PREFIX + '1'), oldRaw);
});

test('같은 인스턴스가 소유한 슬롯만 갱신·정리하고 clear는 다른 원문을 남긴다', () => {
  const storage = new StorageFake();
  const drafts = taleDrafts(() => storage);
  const first = member(1, tale('첫 원고'));
  const second = member(2, tale('둘째 원고'));
  const updated = member(1, tale('고친 첫 원고'));
  const protectedDraft = member(3, tale('이전 접속 원고'));
  const protectedRaw = encodeVolume(protectedDraft);
  storage.entries.set(PREFIX + '3', protectedRaw);

  assert.equal(drafts.keep([first, second]), true);
  assert.equal(storage.entries.get(PREFIX + '1'), encodeVolume(first));
  assert.equal(storage.entries.get(PREFIX + '2'), encodeVolume(second));
  assert.equal(storage.entries.get(PREFIX + '3'), protectedRaw);

  storage.entries.delete(PREFIX + '3');
  assert.equal(drafts.keep([first, second]), true);
  assert.equal(drafts.keep([updated]), true);
  assert.equal(storage.entries.get(PREFIX + '1'), encodeVolume(updated));
  assert.equal(storage.entries.has(PREFIX + '2'), false);
  assert.deepEqual(storage.removals, [PREFIX + '2']);

  storage.entries.set(PREFIX + '3', protectedRaw);
  drafts.clear();
  assert.equal(storage.entries.has(PREFIX + '1'), false);
  assert.equal(storage.entries.get(PREFIX + '3'), protectedRaw);
});

test('외부 변경 뒤에는 이전 임시본을 맞지 않는 것으로 보고 갱신·삭제를 멈춘다', () => {
  const storage = new StorageFake();
  const first = member(1, tale('처음 원고'));
  const external = member(1, tale('다른 창이 고친 원고'));
  const drafts = taleDrafts(() => storage);
  assert.equal(drafts.keep([first]), true);
  const oldDraft = drafts.read()[0];

  storage.entries.set(PREFIX + '1', encodeVolume(external));
  assert.equal(drafts.matches(oldDraft), false);
  assert.equal(drafts.release(oldDraft), false);
  assert.equal(drafts.keep([member(1, tale('다시 고친 원고'))]), false);
  assert.equal(drafts.keep([]), false);
  drafts.clear();
  assert.equal(storage.entries.get(PREFIX + '1'), encodeVolume(external));
});

test('두 탭은 서로 소유하지 않은 같은 번호의 임시본을 덮어쓰지 않는다', () => {
  const storage = new StorageFake();
  const firstTab = taleDrafts(() => storage);
  const secondTab = taleDrafts(() => storage);
  const first = member(10, tale('첫 번째 탭'));
  const second = member(10, tale('두 번째 탭'));

  assert.equal(firstTab.keep([first]), true);
  const original = storage.entries.get(PREFIX + '10');
  assert.equal(secondTab.keep([second]), false);
  assert.equal(storage.entries.get(PREFIX + '10'), original);
  assert.equal(secondTab.read()[0].raw, original);
  assert.equal(firstTab.keep([second]), true);
  assert.equal(storage.entries.get(PREFIX + '10'), encodeVolume(second));
  assert.equal(secondTab.keep([first]), false);
  assert.equal(storage.entries.get(PREFIX + '10'), encodeVolume(second));
});

test('손상·미래·추가 필드·비정규·번호 불일치 원문은 읽지 않고 그대로 보호한다', () => {
  const storage = new StorageFake();
  const valid = member(1, tale('정상 원고'));
  const validRaw = encodeVolume(valid);
  const extra = JSON.parse(validRaw);
  extra.extra = 'unknown';
  const future = JSON.parse(validRaw);
  future.tale.version = 2;
  const ordinary = change(createFamily(), { type: 'add', ink: smallInk() }).friends[1];
  const raw = new Map([
    [PREFIX + '0', validRaw],
    [PREFIX + '1', JSON.stringify(JSON.parse(validRaw), null, 2)],
    [PREFIX + '2', JSON.stringify(extra)],
    [PREFIX + '3', JSON.stringify(future)],
    [PREFIX + '4', '{broken'],
    [PREFIX + '5', encodeMemberRecord(ordinary)],
    [PREFIX + '6', encodeVolume(member(100, tale('번호 불일치')))],
    [PREFIX + '101', validRaw],
    ['other-key', 'untouched'],
  ]);
  for (const [key, value] of raw) storage.entries.set(key, value);
  const drafts = taleDrafts(() => storage);

  assert.deepEqual(drafts.read(), []);
  assert.equal(drafts.keep([valid]), false);
  for (const [key, value] of raw) assert.equal(storage.entries.get(key), value);
  assert.deepEqual(storage.removals, []);
});

test('release는 현재 원문이 일치하는 한 건만 지우고 한 번 더 부르면 실패한다', () => {
  const storage = new StorageFake();
  const writer = taleDrafts(() => storage);
  const reader = taleDrafts(() => storage);
  const hero = member(1, tale('복구한 동화'));
  assert.equal(writer.keep([hero]), true);
  const draft = reader.read()[0];
  assert.equal(reader.matches(draft), true);
  assert.equal(reader.release(draft), true);
  assert.equal(storage.entries.has(PREFIX + '1'), false);
  assert.equal(reader.release(draft), false);
});

test('저장소 차단·쿼터 부족은 false로 알리고 read는 앱 열기를 막지 않는다', () => {
  const blocked = new StorageFake();
  blocked.blocked = true;
  const blockedDrafts = taleDrafts(() => blocked);
  const hero = member(1, tale('저장 권한 확인'));
  assert.equal(blockedDrafts.keep([hero]), false);
  assert.deepEqual(blockedDrafts.read(), []);
  assert.equal(blockedDrafts.matches({ hero, raw: encodeVolume(hero) }), false);
  assert.equal(blockedDrafts.release({ hero, raw: encodeVolume(hero) }), false);
  assert.doesNotThrow(() => blockedDrafts.clear());

  const limited = new StorageFake();
  limited.valueLimit = 100;
  const limitedDrafts = taleDrafts(() => limited);
  assert.equal(limitedDrafts.keep([hero]), false);
  assert.equal(limited.entries.has(PREFIX + '1'), false);

  let calls = 0;
  const empty = taleDrafts(() => { calls++; throw new Error('must not access'); });
  assert.equal(empty.keep([]), true);
  empty.clear();
  assert.equal(calls, 0);
});

test('목록에서 빠진 소유 슬롯 하나라도 외부에서 바뀌면 어떤 원문도 지우지 않는다', () => {
  const storage = new StorageFake();
  const drafts = taleDrafts(() => storage);
  const first = member(1, tale('첫 번째 원고'));
  const second = member(2, tale('두 번째 원고'));
  assert.equal(drafts.keep([first, second]), true);
  const protectedRaw = encodeVolume(member(2, tale('다른 탭의 두 번째 원고')));
  storage.entries.set(PREFIX + '2', protectedRaw);
  assert.equal(drafts.keep([]), false);
  assert.equal(storage.entries.get(PREFIX + '1'), encodeVolume(first));
  assert.equal(storage.entries.get(PREFIX + '2'), protectedRaw);
  assert.deepEqual(storage.removals, []);
});

test('검사 사이에 다른 창이 쓴 값은 덮거나 지우지 않는다', () => {
  const storage = new StorageFake();
  const drafts = taleDrafts(() => storage);
  const first = member(1, tale('원래 원고'));
  const external = member(1, tale('다른 탭에서 쓴 원고'));
  assert.equal(drafts.keep([first]), true);
  const externalRaw = encodeVolume(external);

  storage.afterRead = key => {
    if (key === PREFIX + '1') storage.entries.set(key, externalRaw);
  };
  assert.equal(drafts.keep([member(1, tale('새 원고'))]), false);
  assert.equal(storage.entries.get(PREFIX + '1'), externalRaw);

  storage.entries.set(PREFIX + '1', encodeVolume(first));
  storage.afterRead = key => {
    if (key === PREFIX + '1') storage.entries.set(key, externalRaw);
  };
  assert.equal(drafts.keep([]), false);
  assert.equal(storage.entries.get(PREFIX + '1'), externalRaw);
});
