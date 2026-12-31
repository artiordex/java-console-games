// 친구를 빌려주거나 되살릴 때 원본의 위치, 이름, 진행 기록과 그림을 보호한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  change, createFamily, encodeFamily, decodeFamily, encodeMemberRecord, decodeMemberRecord, replayFamily,
} from '../target/ts/studio/toy/family.js';
import { ROOM_WIDTH, STORAGE_KEY, initial, encode } from '../target/ts/studio/toy/model.js';
import { newTale, setPageTrail, setDuet, setPageReply, setPageLook } from '../target/ts/studio/toy/my-tale.js';
import { encodeInk } from '../target/ts/studio/toy/ink-codec.js';
import { openBook } from '../target/ts/studio/toy/saves.js';
import { visitingFamily, visitingTale, restoreFriend, changedDrawings, copyIntoFreeSlots } from '../target/ts/studio/toy/rescue.js';

const add = n => ({ type: 'add', ink: [{ color: '#634eab', width: 5, points: [{ x: n, y: n }] }] });
const path = [
  add(1), add(2), { type: 'name', name: '둘리비' }, { type: 'care', kind: 'snack' },
  { type: 'progress', progress: {
    version: 1,
    story: { book: 'little-star-1', choices: [4, 12], endings: [12] },
    path: { rules: 'star-trail-v1', level: 0, moves: ['right'], solved: [], settled: false },
  } },
];
const family = replayFamily(path);
const slot = { member: family.friends[2], room: family.room };
const removed = change(family, { type: 'remove', id: 2 });

test('빌려주기는 고른 친구의 놀이 사본만 만들고 원본과 이름, 진도, 다른 친구를 분리한다', () => {
  const guest = visitingFamily(family);
  assert.equal(guest.active, 1);
  assert.equal(guest.friends.length, 2);
  const copy = guest.friends[1];
  assert.equal(copy.name, undefined);
  assert.equal(copy.progress, undefined);
  assert.deepEqual(copy.ink, slot.member.ink);
  assert.notEqual(copy.ink, slot.member.ink);
  assert.throws(() => { copy.ink[0].points[0].x = 17; }, TypeError);
  change(guest, { type: 'care', kind: 'play' });
  assert.deepEqual(family, replayFamily(path));
  assert.equal(visitingFamily(createFamily()).friends.length, 1);
});

test('책장 대여는 원고에 붙인 길과 짝꿍만 보내고 예전 친구의 다른 기록을 분리한다', () => {
  const inside = { version: 1, goal: 6, rocks: [1, 3] };
  const outside = { version: 1, goal: 7, rocks: [2] };
  const companion = { version: 1, drawing: encodeInk(add(3).ink) };
  let tale = setPageTrail(newTale(), 1, inside);
  tale = setDuet(tale, 1, 'flip', companion);
  tale = setPageReply(tale, 1, '이건 우리 이야기야.');
  tale = setPageLook(tale, 1, 'play');
  const original = replayFamily([...path, { type: 'trail', trail: outside }, { type: 'tale', tale },
    { type: 'turn' }, { type: 'move', position: { x: 280, y: 380 } }]);
  const source = original.friends[2];
  const raw = encodeFamily(original);
  const guest = visitingTale(source);
  const copy = guest.friends[1];
  assert.equal(guest.room, createFamily().room);
  assert.equal(guest.active, 1);
  assert.equal(guest.friends.length, 2);
  assert.deepEqual(copy, {
    id: 1, position: createFamily().friends[0].position, ink: source.ink,
    dance: source.dance, care: source.care, tale,
  });
  assert.notEqual(copy.ink, source.ink);
  assert.throws(() => { copy.care[0] = 'hug'; }, TypeError);
  assert.throws(() => { copy.tale.pages[0].reply = ''; }, TypeError);
  assert.deepEqual(guest, visitingTale(decodeFamily(raw).friends[2]));
  assert.equal(encodeFamily(original), raw);
  assert.throws(() => visitingTale(family.friends[2]));
});

test('보관한 귤이 동화의 손님 방에는 다른 친구가 없다', () => {
  const guest = visitingTale({ ...createFamily().friends[0], tale: newTale() });
  assert.equal(guest.active, 0);
  assert.equal(guest.friends.length, 1);
  assert.deepEqual(guest.friends[0].tale, newTale());
});

test('복원은 원래 번호를 우선 사용하고 반대쪽 방에서 가로 위치를 비춘다', () => {
  assert.deepEqual(restoreFriend(removed, slot), family);
  const garden = restoreFriend(change(removed, { type: 'turn' }), slot);
  assert.equal(garden.friends[2].position.x, ROOM_WIDTH - slot.member.position.x);
  assert.deepEqual(garden, change(family, { type: 'turn' }));
  const reused = change(removed, add(3));
  const back = restoreFriend(reused, slot);
  assert.equal(back.active, 3);
  assert.equal(back.friends[2], reused.friends[2]);
  assert.deepEqual(back.friends[3].progress, slot.member.progress);
  assert.deepEqual(decodeFamily(encodeFamily(back)), back);
  assert.throws(() => restoreFriend(removed, { ...slot, member: family.friends[0] }));
});

test('동시 편집은 고친 친구만 빈자리에 복사하고 방 이동이나 삭제한 친구를 되살리지 않는다', () => {
  const original = encodeFamily(family);
  for (const action of [{ type: 'turn' }, { type: 'move', position: {x: 96, y: 170} },
    { type: 'select', id: 0 }, { type: 'remove', id: 2 }]) {
    assert.deepEqual(changedDrawings(family, change(family, action)), []);
  }
  const edits = changedDrawings(family, change(change(family, { type: 'name', name: '나중' }), add(5)));
  assert.deepEqual(edits.map(friend => friend.id), [2, 3]);
  const result = copyIntoFreeSlots(family, edits);
  assert.deepEqual(result.friends.slice(0, 3), family.friends);
  assert.equal(result.friends[3].name, '나중');
  assert.deepEqual(result.friends[3].progress, slot.member.progress);
  assert.deepEqual(result, copyIntoFreeSlots(family, edits));
  assert.equal(encodeFamily(family), original);
});

test('빈자리가 부족하면 복사·복원을 시작하지 않는다', () => {
  const full = replayFamily(Array.from({length: 100}, (_, i) => add(i+1)));
  const snapshot = encodeFamily(full);
  assert.throws(() => restoreFriend(full, slot));
  assert.throws(() => copyIntoFreeSlots(full, [slot.member]));
  assert.throws(() => copyIntoFreeSlots(removed, [family.friends[0]]));
  assert.throws(() => copyIntoFreeSlots(change(full, { type: 'remove', id: 1 }), [slot.member, slot.member]));
  assert.equal(encodeFamily(full), snapshot);
});

test('IndexedDB가 없는 기기에서 나중에 쓰인 이전 판본도 덮어쓰지 않는다', () => {
  const values = new Map();
  const notices = [];
  const storage = () => ({ getItem: key => values.get(key) ?? null, setItem: (k,v) => values.set(k,v) });
  const book = openBook(storage, issue => notices.push(issue));
  values.set(STORAGE_KEY, encode(initial()));
  assert.equal(book.save(family), false);
  assert.deepEqual(notices, ['conflict']);
  assert.equal(values.size, 1);
});

test('압축 그림의 좌표, 굵기, 색, 점 수를 검사하고 경계는 정확히 보존한다', () => {
  const packed = JSON.parse(encodeMemberRecord(slot.member));
  const read = stroke => decodeMemberRecord(JSON.stringify({ ...packed, ink: [stroke] }), family.room);
  for (const invalid of [
    ['url(abc)',100,[0,0]], ['#11aaBB',99,[1,1]], ['#11aaBB',4001,[1,1]],
    ['#11aaBB',100,[-1,2]], ['#11aaBB',100,[2,40001]], ['#11aaBB',100,[2.1,1]],
    ['#11aaBB',100,[0]], ['#11aaBB',100,[null,1]], ['#11aaBB',100,Array(8194).fill(1)],
  ]) assert.throws(() => read(invalid));
  const valid = read(['#11aaBB',4000,[0,0,40000,40000,9999,30001]]);
  assert.deepEqual(valid.ink[0].points, [{x:0,y:0},{x:400,y:400},{x:99.99,y:300.01}]);
  assert.ok(Object.isFrozen(valid.ink[0].points[2]));
});
