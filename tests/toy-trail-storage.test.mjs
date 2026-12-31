import assert from 'node:assert/strict';
import test from 'node:test';
import {
  change, createFamily, decodeFamily, encodeFamily, decodeMemberParts, encodeDrawingRecord, encodeMemberMetadata,
  incompleteMember,
} from '../target/ts/studio/toy/family.js';
import { visitingFamily, restoreFriend, changedDrawings } from '../target/ts/studio/toy/rescue.js';
import { emptyJourneyProgress } from '../target/ts/studio/toy/progress.js';
import { newTale, readTale, setPageTrail, appendPage, playTale } from '../target/ts/studio/toy/my-tale.js';

const ink = [{ color: '#30c490', width: 8, points: [{x: 20, y: 35}] }];
const add = { type: 'add', ink };
const draft = change(change(change(createFamily(), add), { type: 'tale', tale: newTale() }),
  { type: 'progress', progress: emptyJourneyProgress() });
const trail = { version: 1, goal: 6, rocks: [1, 3] };
const authored = change(draft, { type: 'trail', trail });

test('직접 만든 길은 결정적인 정렬과 불변 복사로 다른 모험과 함께 저장된다', () => {
  const edit = structuredClone({ ...trail, rocks: [3, 1] });
  const copy = change(draft, { type: 'trail', trail: edit });
  edit.rocks.pop();
  assert.deepEqual(copy, authored);
  assert.throws(() => copy.friends[1].trail.rocks.pop());
  assert.equal(change(authored, { type: 'trail', trail }), authored);
  assert.deepEqual(changedDrawings(draft, copy), [copy.friends[1]]);
  const family = change(change(copy, { type: 'name', name: '하늘' }), { type: 'turn' });
  const who = family.friends[1];
  assert.deepEqual(who.tale, newTale());
  assert.deepEqual(who.progress, emptyJourneyProgress());
  assert.deepEqual(who.trail, trail);
  assert.deepEqual(decodeFamily(encodeFamily(family)), family);
  assert.deepEqual(decodeMemberParts(encodeMemberMetadata(who), encodeDrawingRecord(who), family.room), who);
});

test('다른 판본이나 닿을 수 없는 길은 쓰기 금지, 저장본은 그림을 살리고 손상 여부를 표시한다', () => {
  for (const bad of [{...trail, version: 2}, {...trail, rocks:[4,9]}, {...trail, rocks:[6]}, null]) {
    assert.throws(() => change(authored, { type: 'trail', trail: bad }));
    const raw = JSON.parse(encodeFamily(authored));
    raw.friends[1].trail = bad;
    const restored = decodeFamily(JSON.stringify(raw)).friends[1];
    assert.equal(incompleteMember(restored), true);
    assert.equal(restored.trail, undefined);
    assert.deepEqual(restored.ink, ink);
    assert.deepEqual(restored.tale, newTale());
  }
});

test('손님에게는 골라 준 한 작품만 넘기며, 같은 번호를 쓰는 새 친구와 복구한 친구를 구별한다', () => {
  for (const shared of [undefined, 'tale', 'trail']) {
    const friend = visitingFamily(authored, shared).friends[1];
    assert.deepEqual(friend.tale, shared === 'tale' ? newTale() : undefined);
    assert.deepEqual(friend.trail, shared === 'trail' ? trail : undefined);
    assert.equal(friend.progress, undefined);
  }
  const reused = change(change(authored, { type: 'remove', id: 1 }), add);
  const recovered = restoreFriend(reused, { room: authored.room, member: authored.friends[1] });
  assert.equal(recovered.friends[1].trail, undefined);
  assert.deepEqual(recovered.friends[2].trail, trail);
});

test('동화 속 길은 그 쪽의 원본을 보존하고 다른 쪽과 나중에 고친 길을 섞지 않는다', () => {
  const left = appendPage(newTale(), 1, 'moon').tale;
  const two = appendPage(left, 1, 'home').tale;
  const template = structuredClone(trail);
  const printed = setPageTrail(two, 2, template);
  template.rocks.pop();
  assert.deepEqual(printed.pages[1].trail, trail);
  assert.throws(() => printed.pages[1].trail.rocks.pop());
  assert.deepEqual(setPageTrail(printed, 2), two);
  assert.equal(setPageTrail(printed, 3), printed);
  assert.throws(() => setPageTrail(printed, 5, trail));
  assert.deepEqual(playTale(printed, [3]), playTale(two, [3]));
  const original = change(authored, { type: 'tale', tale: printed });
  const edited = change(original, { type: 'trail', trail: { ...trail, goal: 7 } });
  const family = decodeFamily(encodeFamily(edited));
  assert.equal(family.friends[1].trail.goal, 7);
  assert.equal(family.friends[1].tale.pages[1].trail.goal, 6);
  const visitor = visitingFamily(family, 'tale').friends[1];
  assert.equal(visitor.trail, undefined);
  assert.deepEqual(visitor.tale, printed);
  assert.equal(visitingFamily(family, 'trail').friends[1].tale, undefined);
  assert.deepEqual(family, edited);
});

test('풀리지 않거나 다른 규칙의 길이 붙은 원고는 쓰기를 멈춘다', () => {
  for (const board of [null, undefined, { ...trail, rocks: [4, 9] }, { ...trail, version: 2 }]) {
    const tale = structuredClone(newTale());
    tale.pages[0].trail = board;
    assert.throws(() => readTale(tale));
    if (board === undefined) continue;
    const data = JSON.parse(encodeFamily(authored));
    data.friends[1].tale = tale;
    const member = decodeFamily(JSON.stringify(data)).friends[1];
    assert.ok(incompleteMember(member));
    assert.equal(member.tale, undefined);
    assert.deepEqual(member.trail, trail);
  }
});
