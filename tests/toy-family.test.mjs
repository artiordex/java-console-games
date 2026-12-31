// 파일명: toy-family.test.mjs
// 목적: 여러 친구의 독립된 기억, 돌봄, 저장 판본과 용량을 검증함
// 작성일: 2026-12-27

import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, danceFrom, initial, MAX_INK_POINTS, MAX_STROKE_POINTS } from '../target/ts/studio/toy/model.js';
import {
  createFamily, current, change, replayFamily, encodeFamily, decodeFamily, growth,
  encodeDrawingRecord, encodeMemberMetadata, decodeMemberParts, encodeMemberRecord, decodeMemberRecord,
  FAMILY_KEY, LIMIT, GROUP_SIZE, groupOf, normalizeName, MAX_FAMILY_SAVE_LENGTH, MAX_MEMBER_SAVE_LENGTH,
} from '../target/ts/studio/toy/family.js';

function picture(color = '#8541ad') {
  return [{
    color,
    width: 12.37,
    points: [{ x: 10.24, y: 10 }, { x: 200, y: 388.77 }, { x: 400, y: 0 }],
  }];
}

function learned(dx = 45) {
  return danceFrom([
    { x: 500, y: 400, ms: 0 },
    { x: 500 + dx, y: 320, ms: 160 },
    { x: 500, y: 400, ms: 320 },
  ]);
}

function friend(family, id) {
  return family.friends.find(member => member.id === id);
}

function care(family, kinds) {
  for (const kind of kinds) family = change(family, { type: 'care', kind });
  return family;
}

test('기본 귤이 하나로 시작하고 이전 판본의 몸짓과 그림을 그대로 이어감', () => {
  assert.equal(FAMILY_KEY, 'ludus.toy.v2');
  const base = createFamily();
  assert.equal(base.version, 2);
  assert.equal(base.active, 0);
  assert.equal(base.friends.length, 1);
  assert.deepEqual(current(base), initial());
  assert.deepEqual(friend(base, 0).care, []);

  let old = apply(initial(), { type: 'teach', dance: learned(-70) });
  old = apply(old, { type: 'move', position: { x: 888.77, y: 522.35 } });
  old = apply(old, { type: 'turn' });
  const orangeOnly = createFamily(old);
  assert.equal(orangeOnly.active, 0);
  assert.deepEqual(current(orangeOnly), old);
  old = apply(old, { type: 'draw', ink: picture() });
  const migrated = createFamily(old);
  assert.equal(migrated.active, 1);
  assert.deepEqual(migrated.friends.map(member => member.id), [0, 1]);
  assert.deepEqual(current(migrated), old);
  assert.deepEqual(friend(migrated, 0).position, apply(initial(), { type: 'turn' }).position);
  assert.deepEqual(friend(migrated, 0).dance, initial().dance);
  assert.deepEqual(friend(migrated, 0).ink, []);
  assert.deepEqual(friend(migrated, 1).care, []);
});

test('처음 그린 친구는 귤이의 위치와 춤을 이어받고 두 친구의 기억은 독립적으로 변함', () => {
  const prepared = care(replayFamily([
    { type: 'teach', dance: learned(-90) },
    { type: 'move', position: { x: 780, y: 510 } },
  ]), ['snack', 'hug']);
  const original = friend(prepared, 0);
  const added = change(prepared, { type: 'add', ink: picture() });
  assert.equal(added.active, 1);
  assert.deepEqual(friend(added, 0), original);
  assert.deepEqual(current(added).position, original.position);
  assert.deepEqual(current(added).dance, original.dance);
  assert.deepEqual(friend(added, 1).care, []);

  const taught = care(change(added, { type: 'teach', dance: learned(70) }), ['play', 'hug']);
  const moved = change(taught, { type: 'move', position: { x: 290, y: 360 } });
  const edited = change(moved, { type: 'draw', ink: picture('#e0ac16') });
  assert.deepEqual(friend(edited, 0), original);
  assert.deepEqual(friend(edited, 1).care, ['play', 'hug']);
  assert.deepEqual(friend(edited, 1).dance, learned(70));
  assert.deepEqual(friend(edited, 1).position, { x: 290, y: 360 });
  const selected = change(edited, { type: 'select', id: 0 });
  assert.deepEqual(current(selected), current(prepared));
  assert.deepEqual(friend(selected, 1), friend(edited, 1));
});

test('100명의 손그림 친구를 다섯 명씩 묶어 고정 슬롯과 초기 위치를 추천함', () => {
  const actions = Array.from({ length: LIMIT }, () => ({ type: 'add', ink: picture() }));
  const family = replayFamily(actions);
  assert.equal(LIMIT, 100);
  assert.equal(GROUP_SIZE, 5);
  assert.equal(family.active, 100);
  assert.deepEqual(family.friends.map(member => member.id), Array.from({ length: LIMIT + 1 }, (_, id) => id));
  assert.deepEqual(friend(family, 0), friend(createFamily(), 0));
  assert.deepEqual([0, 1, 5, 6, 10, 11, 100].map(groupOf), [0, 0, 0, 1, 1, 2, 19]);
  for (const id of [-1, 1.5, 101, NaN]) assert.throws(() => groupOf(id));
  for (let group = 0; group < LIMIT / GROUP_SIZE; group++) {
    const own = family.friends.filter(member => member.id > 0 && groupOf(member.id) === group);
    assert.equal(own.length, GROUP_SIZE);
    assert.equal(new Set(own.map(member => JSON.stringify(member.position))).size, GROUP_SIZE);
    for (let i = 0; i < own.length; i++) {
      for (let j = i + 1; j < own.length; j++) {
        assert.ok(Math.hypot(
          own[i].position.x - own[j].position.x,
          own[i].position.y - own[j].position.y,
        ) >= 150);
      }
    }
  }
  assert.throws(() => change(family, { type: 'add', ink: picture() }));
  assert.deepEqual(replayFamily(actions), family);

  let learnedFirst = replayFamily([
    { type: 'add', ink: picture() },
    { type: 'teach', dance: learned(-60) },
  ]);
  learnedFirst = change(learnedFirst, { type: 'add', ink: picture('#e0ac16') });
  assert.deepEqual(friend(learnedFirst, 1).dance, learned(-60));
  assert.deepEqual(friend(learnedFirst, 2).dance, initial().dance);
});

test('삭제하면 빈 슬롯이 생기고 활성 친구를 지우면 남은 친구를 선택함', () => {
  let family = replayFamily(Array.from({ length: GROUP_SIZE }, () => ({ type: 'add', ink: picture() })));
  family = change(family, { type: 'select', id: 2 });
  family = care(family, ['snack', 'hug', 'play']);
  family = change(family, { type: 'teach', dance: learned(90) });
  family = change(family, { type: 'remove', id: 2 });
  assert.equal(family.active, 1);
  assert.deepEqual(family.friends.map(member => member.id), [0, 1, 3, 4, 5]);
  family = change(family, { type: 'add', ink: picture('#e0ac16') });
  assert.equal(family.active, 2);
  assert.deepEqual(friend(family, 2).care, []);
  assert.deepEqual(friend(family, 2).dance, initial().dance);
  assert.deepEqual(friend(family, 2).ink, picture('#e0ac16'));

  const inactive = change(family, { type: 'remove', id: 4 });
  assert.equal(inactive.active, 2);
  for (const id of [1, 2, 3, 5]) {
    family = change(family, { type: 'remove', id });
  }
  family = change(family, { type: 'remove', id: 4 });
  assert.equal(family.active, 0);
  assert.deepEqual(family.friends.map(member => member.id), [0]);
  assert.throws(() => change(family, { type: 'remove', id: 0 }));
  assert.throws(() => change(family, { type: 'remove', id: 1 }));
});

test('높은 번호 친구를 지우면 같은 그룹을 유지하고 빈 번호를 다시 사용함', () => {
  let family = replayFamily(Array.from({ length: LIMIT }, () => ({ type: 'add', ink: picture() })));
  family = change(family, { type: 'select', id: 99 });
  family = change(family, { type: 'name', name: '별 99' });
  family = care(family, ['hug', 'snack']);
  family = change(family, { type: 'remove', id: 99 });
  assert.equal(family.active, 96);
  const before = family.friends.slice();
  family = change(family, { type: 'add', ink: picture('#ed7310') });
  assert.equal(family.active, 99);
  assert.equal(friend(family, 99).name, undefined);
  assert.deepEqual(friend(family, 99).care, []);
  for (const member of before) assert.strictEqual(friend(family, member.id), member);
});

test('이름은 선택 친구의 원본·춤·돌봄과 함께 저장되고 지우면 이전 형식 그대로임', () => {
  const unnamed = replayFamily([{ type: 'add', ink: picture() }, { type: 'care', kind: 'snack' }]);
  const named = change(unnamed, { type: 'name', name: '별 2' });
  const compact = JSON.parse(encodeFamily(named));
  assert.equal(compact.friends[1].name, '별 2');
  assert.equal(Object.hasOwn(compact.friends[0], 'name'), false);
  assert.deepEqual(friend(named, 1), { ...friend(unnamed, 1), name: '별 2' });
  assert.strictEqual(friend(named, 1).ink, friend(unnamed, 1).ink);
  assert.deepEqual(decodeFamily(encodeFamily(named)), named);
  const withNewDrawing = change(named, { type: 'draw', ink: picture('#123abc') });
  const withNewDance = change(withNewDrawing, { type: 'teach', dance: learned() });
  assert.equal(friend(withNewDance, 1).name, '별 2');
  assert.deepEqual(friend(withNewDance, 1).care, ['snack']);
  assert.equal(encodeFamily(change(named, { type: 'name', name: '' })), encodeFamily(unnamed));
  assert.equal(normalizeName('e\u0301'), 'é');
  assert.equal(normalizeName('𐐀'.repeat(8)), '𐐀'.repeat(8));
  for (const name of [' ', ' 별', '별 ', '별  2', '별\t2', '별\n2', '<별>', '귤🍊', '\u0000', '123456789', 1]) {
    assert.throws(() => change(named, { type: 'name', name }));
  }
  assert.throws(() => change(createFamily(), { type: 'name', name: '별' }));
  const malformed = JSON.parse(encodeFamily(named));
  malformed.friends[0].name = '별';
  assert.throws(() => decodeFamily(JSON.stringify(malformed)));
});

test('모든 친구가 같은 방을 넘으며 각자의 좌우 위치만 뒤집음', () => {
  let family = replayFamily([
    { type: 'move', position: { x: 1090.44, y: 540.56 } },
    { type: 'add', ink: picture() },
    { type: 'move', position: { x: 300.25, y: 225.18 } },
    { type: 'teach', dance: learned(-36) },
    { type: 'care', kind: 'play' },
    { type: 'add', ink: picture('#ed7310') },
    { type: 'care', kind: 'hug' },
  ]);
  const garden = change(family, { type: 'turn' });
  assert.equal(garden.room, 'garden');
  assert.equal(garden.active, family.active);
  for (const member of garden.friends) {
    const before = friend(family, member.id);
    assert.equal(Math.round((member.position.x + before.position.x) * 100), 120000);
    assert.equal(member.position.y, before.position.y);
    assert.strictEqual(member.ink, before.ink);
    assert.strictEqual(member.dance, before.dance);
    assert.strictEqual(member.care, before.care);
  }
  assert.deepEqual(change(garden, { type: 'turn' }), family);
  family = change(garden, { type: 'select', id: 1 });
  assert.equal(current(family).room, 'garden');
  assert.deepEqual(current(family).dance, learned(-36));
});

test('돌봄을 반복해도 한 기록으로 기억하고 성장 단계와 성격은 판본 규칙으로 결정함', () => {
  let family = createFamily();
  assert.deepEqual(growth(friend(family, 0).care), { stage: 0, trait: null });
  family = care(family, ['snack']);
  assert.deepEqual(growth(friend(family, 0).care), { stage: 0, trait: null });
  assert.strictEqual(change(family, { type: 'care', kind: 'snack' }), family);
  family = care(family, ['play']);
  assert.deepEqual(growth(friend(family, 0).care), { stage: 1, trait: null });
  family = care(family, ['snack', 'hug']);
  assert.deepEqual(growth(friend(family, 0).care), { stage: 1, trait: null });
  family = care(family, ['snack']);
  assert.deepEqual(growth(friend(family, 0).care), { stage: 2, trait: 'snack' });
  assert.strictEqual(change(family, { type: 'care', kind: 'hug' }), family);
  assert.deepEqual(friend(family, 0).care, ['snack', 'play', 'snack', 'hug', 'snack']);

  // 두 종류의 빈도가 같으면 먼저 등장한 종류를 사용함.
  assert.deepEqual(growth(['play', 'hug', 'snack', 'play', 'hug']), { stage: 2, trait: 'play' });
  assert.deepEqual(growth(['snack', 'hug', 'play', 'hug', 'play']), { stage: 2, trait: 'hug' });
  family = change(family, { type: 'add', ink: picture() });
  assert.deepEqual(growth(friend(family, 1).care), { stage: 0, trait: null });
  assert.deepEqual(growth(friend(family, 0).care), { stage: 2, trait: 'snack' });
  assert.throws(() => growth(['snack', 'snack']));
  assert.throws(() => growth(['unknown']));
  assert.throws(() => growth(['snack', 'hug', 'play', 'snack', 'hug', 'play']));
});

test('같은 판본과 선택 순서의 가족 상태와 저장 문자열이 반복해서 일치함', () => {
  const actions = [
    { type: 'add', ink: picture() },
    { type: 'teach', dance: learned() },
    { type: 'care', kind: 'hug' },
    { type: 'add', ink: picture('#ed7310') },
    { type: 'select', id: 1 },
    { type: 'turn' },
    { type: 'remove', id: 2 },
    { type: 'move', position: { x: 975.32, y: 510.89 } },
    { type: 'care', kind: 'play' },
    { type: 'add', ink: picture('#4b7030') },
  ];
  const expected = actions.reduce(change, createFamily());
  const text = encodeFamily(expected);
  assert.deepEqual(decodeFamily(text), expected);
  for (let attempt = 0; attempt < 12; attempt++) {
    assert.deepEqual(replayFamily(actions), expected);
    assert.equal(encodeFamily(replayFamily(actions)), text);
  }
  const reordered = [...actions];
  [reordered[5], reordered[7]] = [reordered[7], reordered[5]];
  assert.notDeepEqual(replayFamily(reordered), expected);
});

test('큰 기존 그림을 복사하지 않도록 불변 데이터 참조를 공유함', () => {
  const input = picture();
  const before = replayFamily([{ type: 'add', ink: input }, { type: 'add', ink: picture('#ed7310') }]);
  const after = change(before, { type: 'move', position: { x: 450, y: 400 } });
  assert.strictEqual(friend(after, 0), friend(before, 0));
  assert.strictEqual(friend(after, 1), friend(before, 1));
  assert.strictEqual(friend(after, 2).ink, friend(before, 2).ink);
  assert.strictEqual(friend(after, 2).dance, friend(before, 2).dance);
  assert.strictEqual(friend(after, 2).care, friend(before, 2).care);
  assert.notStrictEqual(friend(after, 2).position, friend(before, 2).position);
  assert.notStrictEqual(before, after);
  assert.notDeepEqual(current(before).position, current(after).position);

  input[0].points[0].x = 389;
  assert.deepEqual(friend(before, 1).ink, picture());
  assert.throws(() => { friend(before, 1).ink[0].points[0].x = 42; });
  assert.throws(() => { friend(after, 2).dance.push({ x: 0, y: 0, angle: 0 }); });
  assert.throws(() => { friend(after, 2).care.push('play'); });
  assert.throws(() => { after.friends.push(friend(after, 2)); });
});

test('compact 저장의 좌표·굵기·몸짓은 정수이고 care 없는 초안 v2도 읽음', () => {
  let family = replayFamily([
    { type: 'add', ink: picture() },
    { type: 'teach', dance: learned(-80) },
    { type: 'move', position: { x: 753.61, y: 420.45 } },
    { type: 'care', kind: 'snack' },
  ]);
  const compact = JSON.parse(encodeFamily(family));
  assert.deepEqual(compact.friends[1].ink[0], ['#8541ad', 1237, [1024, 1000, 20000, 38877, 40000, 0]]);
  assert.deepEqual(compact.friends[1].position, [75361, 42045]);
  assert.equal(compact.friends[1].dance.every(Number.isSafeInteger), true);
  assert.deepEqual(compact.friends[1].care, ['snack']);
  assert.equal(encodeFamily(decodeFamily(JSON.stringify(compact))), encodeFamily(family));

  family = change(family, { type: 'add', ink: picture('#ed7310') });
  const legacyDraft = JSON.parse(encodeFamily(family));
  for (const member of legacyDraft.friends) delete member.care;
  const restored = decodeFamily(JSON.stringify(legacyDraft));
  for (const member of restored.friends) assert.deepEqual(member.care, []);
  assert.deepEqual(current(restored), current(family));
});

test('잘못된 가족 상태, 판본과 저장 데이터의 범위를 엄격히 검사함', () => {
  const family = replayFamily([{ type: 'add', ink: picture() }, { type: 'care', kind: 'hug' }]);
  for (const mutate of [
    (data) => { data.version = 1; },
    (data) => { data.room = 'unknown'; },
    (data) => { data.active = 5; },
    (data) => { data.extra = true; },
    (data) => { data.friends.shift(); },
    (data) => { data.friends.push(data.friends[1]); },
    (data) => { data.friends[1].id = LIMIT + 1; },
    (data) => { data.friends[0].ink = picture(); },
    (data) => { data.friends[1].ink = []; },
    (data) => { data.friends[1].position.x = 9999; },
    (data) => { data.friends[1].dance[0].angle = 32; },
    (data) => { data.friends[1].care = ['hug', 'hug']; },
    (data) => { data.friends[1].care = ['nonsense']; },
    (data) => { data.friends[1].care = ['snack', 'hug', 'play', 'snack', 'hug', 'play']; },
    (data) => { data.friends[1].name = '<별>'; },
    (data) => { data.friends[1].name = ''; },
    (data) => { data.friends[1].extra = 1; },
  ]) {
    const invalid = structuredClone(family);
    mutate(invalid);
    assert.throws(() => encodeFamily(invalid));
    assert.throws(() => change(invalid, { type: 'turn' }));
    assert.throws(() => current(invalid));
  }
  for (const mutate of [
    (data) => { data.version = 1; },
    (data) => { data.active = 4; },
    (data) => { data.friends[1].id = 0; },
    (data) => { data.friends[1].ink[0][0] = 'url(foo)'; },
    (data) => { data.friends[1].ink[0][1] = 5000; },
    (data) => { data.friends[1].ink[0][2][1] = -100; },
    (data) => { data.friends[1].ink[0][2][1] = 12.2; },
    (data) => { data.friends[1].ink[0][2].pop(); },
    (data) => { data.friends[1].position.push(12); },
    (data) => { data.friends[1].dance.pop(); },
    (data) => { data.friends[1].care = ['snack', 'snack']; },
    (data) => { data.friends[1].care = null; },
    (data) => { data.friends[1].name = null; },
  ]) {
    const invalid = JSON.parse(encodeFamily(family));
    mutate(invalid);
    assert.throws(() => decodeFamily(JSON.stringify(invalid)));
  }
  for (const invalid of ['null', '[]', '{', ' '.repeat(MAX_FAMILY_SAVE_LENGTH + 1)]) {
    assert.throws(() => decodeFamily(invalid));
  }
});

test('없는 슬롯, 빈 그림, 잘못된 동작과 이전 기억을 거부함', () => {
  const family = createFamily();
  for (const action of [
    { type: 'draw', ink: picture() },
    { type: 'add', ink: [] },
    { type: 'select', id: 1 },
    { type: 'remove', id: 0 },
    { type: 'select', id: '0' },
    { type: 'select', id: 0, unused: true },
    { type: 'move', position: { x: NaN, y: 400 } },
    { type: 'teach', dance: [] },
    { type: 'care', kind: 'unknown' },
    { type: 'care', kind: 'snack', count: 100 },
    { type: 'turn', extra: true },
    { type: 'unknown' },
    null,
  ]) {
    assert.throws(() => change(family, action));
    assert.throws(() => replayFamily([action]));
  }
  const own = change(family, { type: 'add', ink: picture() });
  assert.throws(() => change(own, { type: 'draw', ink: [] }));
  assert.throws(() => createFamily({ ...initial(), version: 2 }));
  assert.throws(() => replayFamily(new Array(1)));
});

test('이전 다섯 친구의 최대 그림 10만 점을 2MB 이내에 저장하고 복원함', () => {
  const point = { x: 399.99, y: 399.99 };
  const stroke = { color: '#abcdef', width: 39.99, points: Array(MAX_STROKE_POINTS).fill(point) };
  const ink = Array(Math.floor(MAX_INK_POINTS / MAX_STROKE_POINTS)).fill(stroke);
  const remainder = MAX_INK_POINTS % MAX_STROKE_POINTS;
  if (remainder) ink.push({ ...stroke, points: Array(remainder).fill(point) });
  const family = replayFamily(Array.from({ length: GROUP_SIZE }, () => ({ type: 'add', ink })));
  assert.equal(family.friends.reduce((n, member) => n + member.ink.reduce(
    (total, line) => total + line.points.length, 0,
  ), 0), 100000);
  const text = encodeFamily(family);
  assert.ok(Buffer.byteLength(text, 'utf8') <= 2000000);
  assert.deepEqual(decodeFamily(text), family);
  const moved = change(family, { type: 'move', position: { x: 840, y: 490 } });
  assert.strictEqual(friend(moved, 5).ink, friend(family, 5).ink);
  assert.equal(encodeFamily(decodeFamily(encodeFamily(moved))), encodeFamily(moved));
});

test('100장 복잡한 그림을 브라우저 문자열 제한보다 큰 독립 레코드로 보관함', () => {
  const point = { x: 399.99, y: 399.99 };
  const ink = [
    { color: '#a042af', width: 17.37, points: Array(MAX_STROKE_POINTS).fill(point) },
    { color: '#65ab44', width: 22, points: Array(5000 - MAX_STROKE_POINTS).fill(point) },
  ];
  const actions = Array.from({ length: LIMIT }, () => ({ type: 'add', ink }));
  let family = replayFamily(actions);
  family = change(family, { type: 'name', name: '친구 100' });
  family = care(family, ['snack', 'hug', 'play']);
  assert.equal(family.friends.length, LIMIT + 1);
  let drawingBytes = 0;
  for (const member of family.friends) {
    const drawing = encodeDrawingRecord(member);
    const metadata = encodeMemberMetadata(member);
    drawingBytes += Buffer.byteLength(drawing, 'utf8');
    assert.ok(drawing.length < MAX_MEMBER_SAVE_LENGTH);
    assert.deepEqual(decodeMemberParts(metadata, drawing, family.room), member);
  }
  // The full document exceeds 5 MiB, while each member fits its own bound.
  const encoded = encodeFamily(family);
  assert.ok(drawingBytes > 5 * 1024 * 1024);
  assert.ok(encoded.length <= MAX_FAMILY_SAVE_LENGTH);
  const active = friend(family, 100);
  const single = encodeMemberRecord(active);
  assert.deepEqual(decodeMemberRecord(single, family.room), active);
  const turned = change(family, { type: 'turn' });
  for (const member of turned.friends) {
    const old = friend(family, member.id);
    assert.strictEqual(member.ink, old.ink);
    assert.strictEqual(member.dance, old.dance);
    assert.equal(encodeDrawingRecord(member), encodeDrawingRecord(old));
  }
  assert.equal(friend(turned, 100).name, '친구 100');
  assert.deepEqual(friend(turned, 100).care, ['snack', 'hug', 'play']);
  assert.throws(() => decodeMemberParts(encodeMemberMetadata(active), '[]', family.room));
  assert.throws(() => decodeMemberParts('{}', encodeDrawingRecord(active), family.room));
});
