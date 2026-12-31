import assert from 'node:assert/strict';
import test from 'node:test';
import {
  change, createFamily, decodeFamily, encodeFamily, validateFamily,
} from '../target/ts/studio/toy/family.js';
import { planMerge, applyMerge } from '../target/ts/studio/toy/merge.js';
import { danceFrom } from '../target/ts/studio/toy/model.js';
import { emptyJourneyProgress } from '../target/ts/studio/toy/progress.js';
import { editPage, newTale, setDuet } from '../target/ts/studio/toy/my-tale.js';
import { encodeInk } from '../target/ts/studio/toy/ink-codec.js';

function drawing(color = '#9352ad') {
  return [{ color, width: 10, points: [{ x: 30, y: 80 }, { x: 200, y: 330 }] }];
}

function learned(dx = 40) {
  return danceFrom([
    { x: 500, y: 400, ms: 0 },
    { x: 500 + dx, y: 320, ms: 160 },
    { x: 500, y: 400, ms: 320 },
  ]);
}

function addFriend(family, color = '#9352ad') {
  return change(family, { type: 'add', ink: drawing(color) });
}

function selectAnd(family, id, action) {
  return change(change(family, { type: 'select', id }), action);
}

function friend(family, id = family.active) {
  return family.friends.find(member => member.id === id);
}

function completeBase() {
  let family = addFriend(createFamily());
  family = addFriend(family, '#2aaf81');
  family = selectAnd(family, 1, { type: 'name', name: '하늘별' });
  family = change(family, { type: 'teach', dance: learned() });
  family = change(family, { type: 'care', kind: 'snack' });
  family = change(family, { type: 'progress', progress: emptyJourneyProgress() });
  family = change(family, { type: 'tale', tale: newTale() });
  family = change(family, { type: 'trail', trail: { version: 1, goal: 6, rocks: [1, 3] } });
  return family;
}

function without(family, id, field) {
  return validateFamily({
    ...family,
    friends: family.friends.map(member => {
      if (member.id !== id) return member;
      const copy = { ...member };
      delete copy[field];
      return copy;
    }),
  });
}

function origins(id) { return 'slot-' + id; }

test('선택만 바뀐 상태와 추가·삭제·방 이동·위치 이동은 계획하지 않는다', () => {
  const base = addFriend(addFriend(createFamily(), '#3389bf'), '#9e643c');
  assert.equal(planMerge(base, base), null);
  assert.equal(planMerge(base, change(base, { type: 'select', id: 1 })), null);
  assert.equal(planMerge(base, addFriend(base, '#b04a61')), null);
  assert.equal(planMerge(base, change(base, { type: 'remove', id: 1 })), null);
  assert.equal(planMerge(base, change(base, { type: 'turn' })), null);
  assert.equal(planMerge(base, selectAnd(base, 1, { type: 'move', position: { x: 800, y: 450 } })), null);
});

test('각 친구별 변경 필드를 한국어 label로 고정 순서에 계획한다', () => {
  const base = completeBase();
  let mine = selectAnd(base, 1, { type: 'draw', ink: drawing('#db7b25') });
  mine = change(mine, { type: 'name', name: '' });
  mine = change(mine, { type: 'teach', dance: learned(70) });
  mine = change(mine, { type: 'care', kind: 'hug' });
  mine = change(mine, { type: 'progress', progress: {
    version: 1,
    story: { book: 'little-star-1', choices: [], endings: [] },
    path: { rules: 'star-trail-v1', level: 0, moves: ['right'], solved: [], settled: false },
  } });
  const companion = { version: 1, drawing: encodeInk(drawing('#215eac')) };
  const tale = editPage(setDuet(newTale(), 1, 'meet', companion), 1, { line: '같이 걸어가자' });
  mine = change(mine, { type: 'tale', tale });
  mine = change(mine, { type: 'trail', trail: { version: 1, goal: 7, rocks: [1, 3] } });

  const first = planMerge(base, mine);
  const second = planMerge(base, mine);
  assert.deepEqual(first, second);
  assert.deepEqual(first.ids, [1]);
  assert.deepEqual(first.labels, [
    '1번 친구의 그림', '1번 친구의 이름', '1번 친구의 춤', '1번 친구의 돌봄',
    '1번 친구의 모험 기록', '1번 친구의 동화', '1번 친구의 길',
  ]);
  assert.ok(Object.isFrozen(first));
  assert.ok(Object.isFrozen(first.ids));
  assert.ok(Object.isFrozen(first.labels));
});

test('충돌 없는 변경을 최신 친구첩에 합치고 최신 방·위치·선택·다른 친구를 보존한다', () => {
  const base = completeBase();
  let mine = selectAnd(base, 1, { type: 'draw', ink: drawing('#db7b25') });
  mine = change(mine, { type: 'name', name: '' });
  mine = change(mine, { type: 'teach', dance: learned(70) });
  mine = change(mine, { type: 'care', kind: 'hug' });
  mine = change(mine, { type: 'progress', progress: {
    version: 1,
    story: { book: 'little-star-1', choices: [], endings: [] },
    path: { rules: 'star-trail-v1', level: 0, moves: ['right'], solved: [], settled: false },
  } });
  const tale = editPage(setDuet(newTale(), 1, 'meet', {
    version: 1, drawing: encodeInk(drawing('#215eac')),
  }), 1, { line: '같이 걸어가자' });
  mine = change(mine, { type: 'tale', tale });
  mine = change(mine, { type: 'trail', trail: { version: 1, goal: 7, rocks: [1, 3] } });

  let latest = selectAnd(base, 2, { type: 'name', name: '달빛' });
  latest = change(latest, { type: 'move', position: { x: 820, y: 470 } });
  latest = change(latest, { type: 'turn' });
  const other = friend(latest, 2);
  const latestPosition = friend(latest, 1).position;
  const beforeRaw = encodeFamily(base);
  const mineRaw = encodeFamily(mine);
  const latestRaw = encodeFamily(latest);
  const plan = planMerge(base, mine);

  const merged = applyMerge(plan, latest, origins, origins);
  assert.equal(merged.room, latest.room);
  assert.equal(merged.active, latest.active);
  assert.deepEqual(friend(merged, 1).position, latestPosition);
  assert.strictEqual(friend(merged, 2), other);
  assert.equal(friend(merged, 2).name, '달빛');
  assert.deepEqual(friend(merged, 1).ink, friend(mine, 1).ink);
  assert.equal(friend(merged, 1).name, undefined);
  assert.deepEqual(friend(merged, 1).dance, friend(mine, 1).dance);
  assert.deepEqual(friend(merged, 1).care, ['snack', 'hug']);
  assert.deepEqual(friend(merged, 1).progress, friend(mine, 1).progress);
  assert.deepEqual(friend(merged, 1).tale, friend(mine, 1).tale);
  assert.deepEqual(friend(merged, 1).tale.companion, tale.companion);
  assert.deepEqual(friend(merged, 1).trail, friend(mine, 1).trail);
  assert.equal(encodeFamily(base), beforeRaw);
  assert.equal(encodeFamily(mine), mineRaw);
  assert.equal(encodeFamily(latest), latestRaw);
});

test('빈 이름과 optional 진행·동화·길 삭제를 최신 값에 반영한다', () => {
  const base = completeBase();
  let mine = selectAnd(base, 1, { type: 'name', name: '' });
  mine = without(mine, 1, 'progress');
  mine = without(mine, 1, 'tale');
  mine = without(mine, 1, 'trail');
  const plan = planMerge(base, mine);
  assert.deepEqual(plan.labels, [
    '1번 친구의 이름', '1번 친구의 모험 기록', '1번 친구의 동화', '1번 친구의 길',
  ]);
  const merged = applyMerge(plan, base, () => '', () => '');
  assert.equal(friend(merged, 1).name, undefined);
  assert.equal(friend(merged, 1).progress, undefined);
  assert.equal(friend(merged, 1).tale, undefined);
  assert.equal(friend(merged, 1).trail, undefined);
});

test('같은 필드의 같은 새 값은 이미 적용된 것으로 보고 latest를 그대로 돌려준다', () => {
  const base = addFriend(createFamily());
  const mine = change(base, { type: 'name', name: '새벽별' });
  const plan = planMerge(base, mine);
  const latest = change(base, { type: 'name', name: '새벽별' });
  assert.strictEqual(applyMerge(plan, latest, origins, origins), latest);
});

test('같은 친구의 다른 필드에서 최신 창이 고친 내용은 함께 남긴다', () => {
  const base = addFriend(createFamily());
  const mine = change(base, { type: 'name', name: '새벽별' });
  const latest = change(base, { type: 'care', kind: 'hug' });
  const merged = applyMerge(planMerge(base, mine), latest, origins, origins);
  assert.equal(friend(merged, 1).name, '새벽별');
  assert.deepEqual(friend(merged, 1).care, ['hug']);
});

test('두 창이 같은 새 그림을 골랐으면 허용하지만 서로 다른 새 그림이면 막는다', () => {
  const base = addFriend(createFamily());
  const mine = change(base, { type: 'draw', ink: drawing('#d18025') });
  const sameLatest = change(base, { type: 'draw', ink: drawing('#d18025') });
  const plan = planMerge(base, mine);
  assert.strictEqual(applyMerge(plan, sameLatest, origins, origins), sameLatest);

  const differentLatest = change(base, { type: 'draw', ink: drawing('#2586c4') });
  assert.throws(() => applyMerge(plan, differentLatest, origins, origins), /그림이 다른 창에서 바뀌었어/);
});

test('다른 창이 원본 그림을 고쳤다면 로컬 이름 변경도 그림 충돌로 멈춘다', () => {
  const base = addFriend(createFamily());
  const mine = change(base, { type: 'name', name: '새별' });
  const latest = change(base, { type: 'draw', ink: drawing('#2586c4') });
  assert.throws(() => applyMerge(planMerge(base, mine), latest, origins, origins), /그림이 다른 창에서 바뀌었어/);
});

test('같은 필드의 다른 최신 변경은 한국어 안내와 함께 전부 취소한다', () => {
  const base = addFriend(createFamily());
  const mine = change(base, { type: 'name', name: '새별' });
  const latest = change(base, { type: 'name', name: '달콩' });
  const raw = encodeFamily(latest);
  assert.throws(() => applyMerge(planMerge(base, mine), latest, origins, origins),
    /두 창에서 1번 친구의 이름을 다르게 고쳤어/);
  assert.equal(encodeFamily(latest), raw);
});

test('여러 필드 중 하나가 충돌하면 앞서 합칠 수 있던 변경도 모두 남기지 않는다', () => {
  const base = addFriend(createFamily());
  let mine = change(base, { type: 'name', name: '새별' });
  mine = change(mine, { type: 'care', kind: 'snack' });
  const latest = change(base, { type: 'care', kind: 'hug' });
  const raw = encodeFamily(latest);
  assert.throws(() => applyMerge(planMerge(base, mine), latest, origins, origins),
    /두 창에서 1번 친구의 돌봄을 다르게 고쳤어/);
  assert.equal(friend(latest, 1).name, undefined);
  assert.deepEqual(friend(latest, 1).care, ['hug']);
  assert.equal(encodeFamily(latest), raw);
});

test('비어 있거나 바뀐 원본 표식, 최신에서 사라진 친구, 재사용 슬롯을 거절한다', () => {
  const base = addFriend(createFamily());
  const mine = change(base, { type: 'name', name: '새별' });
  const plan = planMerge(base, mine);
  assert.throws(() => applyMerge(plan, base, () => undefined, origins), /친구 번호를/);
  assert.throws(() => applyMerge(plan, base, () => 'before', () => 'latest'), /다른 친구에게/);
  const missing = change(base, { type: 'remove', id: 1 });
  assert.throws(() => applyMerge(plan, missing, origins, origins), /친구 자리가 바뀌었어/);
  const reused = addFriend(change(base, { type: 'remove', id: 1 }), '#dc8624');
  assert.equal(friend(reused, 1).id, 1);
  assert.throws(() => applyMerge(plan, reused, () => 'old-slot', () => 'new-slot'), /다른 친구에게/);
});

test('최신의 친구 추가와 삭제를 유지하고 100칸에서도 빈 문자열 원본 표식을 허용한다', () => {
  const base = addFriend(createFamily());
  const mine = change(base, { type: 'name', name: '새별' });
  const withAdd = addFriend(base, '#278ab3');
  const addedResult = applyMerge(planMerge(base, mine), withAdd, origins, origins);
  assert.equal(addedResult.friends.length, 3);
  assert.equal(friend(addedResult, 2).id, 2);
  assert.equal(friend(addedResult, 1).name, '새별');

  let full = createFamily();
  for (let id = 1; id <= 100; id++) full = addFriend(full, id % 2 ? '#278ab3' : '#d17b2c');
  const local = selectAnd(full, 100, { type: 'name', name: '백번째' });
  let latest = change(full, { type: 'remove', id: 2 });
  latest = change(latest, { type: 'select', id: 1 });
  latest = change(latest, { type: 'name', name: '첫번째' });
  const merged = applyMerge(planMerge(full, local), latest,
    id => id === 100 ? '' : origins(id), id => id === 100 ? '' : origins(id));
  assert.equal(merged.friends.length, 100);
  assert.equal(friend(merged, 100).name, '백번째');
  assert.equal(friend(merged, 2), undefined);
  assert.equal(friend(merged, 1).name, '첫번째');
  assert.equal(merged.active, latest.active);
});
