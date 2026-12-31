// 친구별 게임북과 길 찾기 진도의 판본, 재생, 저장을 검사함.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFamily, change, encodeFamily, decodeFamily,
  encodeDrawingRecord, encodeMemberMetadata, decodeMemberParts, encodeMemberRecord, decodeMemberRecord,
} from '../target/ts/studio/toy/family.js';
import {
  emptyJourneyProgress, validateJourneyProgress, restoreJourneyProgress,
} from '../target/ts/studio/toy/progress.js';
import { walk } from '../target/ts/studio/toy/adventure.js';

function drawing(color = '#9d65fe') {
  return [{ color, width: 9, points: [{ x: 50, y: 70 }, { x: 300, y: 280 }] }];
}

function friend(family, id = family.active) {
  return family.friends.find(member => member.id === id);
}

function ready() {
  let family = change(createFamily(), { type: 'add', ink: drawing() });
  family = change(family, { type: 'name', name: '별이' });
  return family;
}

const progress = {
  version: 1,
  story: { book: 'little-star-1', choices: [4, 12], endings: [12, 9] },
  path: { rules: 'star-trail-v1', level: 1, moves: ['right', 'right', 'up'], solved: [0], settled: false },
};

test('친구별 게임북 경로와 발견 결말, 길 명령을 검증하고 저장해 재생한다', () => {
  const initial = friend(ready());
  const checked = validateJourneyProgress(progress, initial);
  assert.deepEqual(checked, progress);
  assert.deepEqual(walk(checked.path.level, checked.path.moves).path, [8, 9, 10, 6]);
  assert.equal(restoreJourneyProgress(progress, initial).story.choices.join(','), '4,12');

  const family = change(ready(), { type: 'progress', progress });
  assert.deepEqual(friend(family).progress, progress);
  assert.deepEqual(decodeFamily(encodeFamily(family)), family);
  assert.deepEqual(decodeMemberRecord(encodeMemberRecord(friend(family)), 'bedroom'), friend(family));
  assert.deepEqual(
    decodeMemberParts(encodeMemberMetadata(friend(family)), encodeDrawingRecord(friend(family)), 'bedroom'),
    friend(family),
  );
  assert.strictEqual(change(family, { type: 'progress', progress }), family);
});

test('친구 이름과 그림을 바꿔도 진도가 이어지고 새 친구 번호에는 섞이지 않는다', () => {
  let family = change(ready(), { type: 'progress', progress });
  family = change(family, { type: 'name', name: '밤톨이' });
  assert.deepEqual(friend(family).progress, progress);
  family = change(family, { type: 'draw', ink: drawing('#32a5bc') });
  assert.deepEqual(friend(family).progress, progress);

  family = change(family, { type: 'remove', id: 1 });
  family = change(family, { type: 'add', ink: drawing('#db9b22') });
  assert.equal(family.active, 1);
  assert.equal(friend(family).progress, undefined);
  assert.deepEqual(friend(decodeFamily(encodeFamily(family))).progress, undefined);
});

test('손상되거나 다른 판본의 optional 진도는 원본 그림과 친구를 보존하며 버린다', () => {
  const family = change(ready(), { type: 'progress', progress });
  const source = JSON.parse(encodeFamily(family));
  for (const bad of [
    null,
    { ...progress, version: 2 },
    { ...progress, story: { ...progress.story, choices: [7, 12] } },
    { ...progress, story: { ...progress.story, endings: [77] } },
    { ...progress, path: { ...progress.path, rules: 'future-rule' } },
    { ...progress, path: { ...progress.path, level: 9 } },
    { ...progress, path: { ...progress.path, moves: ['back'] } },
    { ...progress, path: { ...progress.path, level: 2 } },
    { ...progress, extra: true },
  ]) {
    const damaged = structuredClone(source);
    damaged.friends[1].progress = bad;
    const restored = decodeFamily(JSON.stringify(damaged));
    const member = friend(restored, 1);
    assert.equal(member.progress, undefined);
    assert.deepEqual(member.ink, family.friends[1].ink);
    assert.deepEqual(member.position, family.friends[1].position);
    assert.deepEqual(member.dance, family.friends[1].dance);
    assert.equal(member.name, family.friends[1].name);
    assert.deepEqual(member.ink, family.friends[1].ink);
    assert.deepEqual(member.care, family.friends[1].care);
  }
  assert.deepEqual(restoreJourneyProgress({ ...progress, path: { ...progress.path, moves: ['back'] } }, family.friends[1]), undefined);
  assert.throws(() => change(family, { type: 'progress', progress: { ...progress, version: 0 } }));
  assert.throws(() => change(family, { type: 'progress', progress: { ...progress, story: { ...progress.story, choices: [7, 12] } } }));
  assert.throws(() => change(family, { type: 'progress', progress: {
    ...progress, path: { rules: 'star-trail-v1', level: 0, moves: ['right', 'right', 'up'], solved: [], settled: true },
  } }));
  assert.deepEqual(
    validateJourneyProgress({ ...progress, path: { ...progress.path, level: 0, moves: ['left', 'left'] } }, family.friends[1]).path.moves,
    ['left', 'left'],
  );
});

test('같은 위치 이동과 같은 친구 선택은 새 저장을 만들지 않는다', () => {
  const family = ready();
  assert.strictEqual(change(family, { type: 'select', id: family.active }), family);
  assert.strictEqual(change(family, { type: 'move', position: friend(family).position }), family);
  const stored = change(family, { type: 'progress', progress: emptyJourneyProgress() });
  assert.strictEqual(change(stored, { type: 'progress', progress: emptyJourneyProgress() }), stored);
});

