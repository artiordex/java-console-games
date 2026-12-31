// 아이가 친구첩에서 고른 그림 한 장으로 두 배역을 연출하고 다시 읽는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { newTale, appendPage, pageAt, playTale, readTale, removeEnding, readCompanion, setDuet,
  companionInk, recast, setPageTrail } = await toy('my-tale');
const { change, replayFamily } = await toy('family');
const { visitingFamily } = await toy('rescue');
const { encodeInk } = await toy('ink-codec');
const add = {
  type: 'add', ink: [{ color: '#225599', width: 8, points: [{ x: 50, y: 70 }, { x: 110, y: 140 }] }],
};
const drawing = encodeInk(add.ink);
const buddy = readCompanion({ version: 1, drawing });
const orange = readCompanion({ version: 1, drawing: '[]' });
const story = appendPage(appendPage(newTale(), 1, 'leaf').tale, 1, 'sky').tale;

test('짝꿍은 다른 친구의 이름·기록 없이 그림만 가져와 고정한다', () => {
  const source = { version: 1, drawing };
  const tale = setDuet(story, 2, 'meet', source);
  source.drawing = '[]';
  assert.deepEqual(tale.companion, { version: 1, drawing });
  assert.throws(() => { tale.companion.drawing = '[]'; });
  const stamp = companionInk(tale.companion);
  assert.deepEqual(stamp, add.ink);
  assert.throws(() => stamp.pop());
  assert.throws(() => { stamp[0].width = 1; });
  assert.throws(() => stamp[0].points.pop());
  assert.throws(() => { stamp[0].points[0].x = 4; });
  assert.deepEqual(companionInk(orange), []);
  const original = replayFamily([add, {type:'name', name:'달콩'}, {type:'care', kind:'play'},
    {type:'select', id:0}, {type:'tale', tale}]);
  const guest = visitingFamily(original, 'tale');
  assert.equal(guest.friends.length, 1);
  assert.deepEqual(guest.friends[0].tale, tale);
  assert.equal(JSON.stringify(guest).includes('달콩'), false);
  assert.equal(visitingFamily(original).friends[0].tale, undefined);
  const reused = change(change(original, {type:'remove', id:1}), {
    ...add, ink: [{...add.ink[0], color:'#ab4455'}],
  });
  assert.deepEqual(reused.friends[0].tale, tale);
});

test('짝꿍 쪽만 바꾸고, 마지막 한 쪽을 떼거나 지우면 그림도 원고에서 빠진다', () => {
  const left = setDuet(story, 2, 'meet', buddy);
  const both = setDuet(left, 3, 'flip');
  assert.equal(setDuet(both, 3, 'flip'), both);
  assert.equal(setDuet(both, 1, null), both);
  assert.equal(pageAt(both, 1).duet, undefined);
  assert.equal(pageAt(both, 2).duet, 'meet');
  assert.equal(pageAt(both, 3).duet, 'flip');
  const next = recast(both, orange);
  assert.deepEqual(both.pages, next.pages);
  assert.equal(both.companion, buddy);
  assert.equal(next.companion, orange);
  assert.equal(removeEnding(next, 2).companion, orange);
  assert.deepEqual(setDuet(both, 3, null), left);
  assert.deepEqual(setDuet(left, 2, null), story);
  assert.deepEqual(removeEnding(left, 2), removeEnding(story, 2));
  for (const route of [[], [2], [3]]) {
    const decoded = readTale(JSON.parse(JSON.stringify(both)));
    assert.deepEqual(playTale(decoded, route), playTale(story, route));
  }
  assert.throws(() => setDuet(story, 2, 'meet'));
  assert.throws(() => setDuet(both, 2, 'meet', orange));
  assert.throws(() => recast(story, buddy));
  assert.throws(() => setDuet(both, 4, 'flip'));
});

test('짝꿍을 고치거나 퍼즐을 떼어도 다른 쪽과 길은 유지된다', () => {
  const trail = {version:1, goal:2, rocks:[6]};
  const withPuzzle = setPageTrail(story, 2, trail);
  const together = setDuet(withPuzzle, 2, 'meet', buddy);
  assert.deepEqual(setPageTrail(together, 2), setDuet(story, 2, 'meet', buddy));
  assert.deepEqual(setDuet(together, 2, null), withPuzzle);
  assert.deepEqual(pageAt(recast(together, orange), 2).trail, trail);
});

test('그림이 없거나 쪽에 쓰이지 않거나 잘못된 짝꿍 저장본을 거절한다', () => {
  assert.throws(() => readTale({...story, companion:buddy}));
  const paired = setDuet(story, 1, 'meet', buddy);
  assert.throws(() => readTale({...story, pages:paired.pages}));
  assert.throws(() => setDuet(story, 1, 'anything', buddy));
  for (const invalid of [
    null, [], undefined, {...buddy, version:2}, {...buddy, name:'달콩'}, {...buddy, id:1},
    ...[[], 1, '{}', ' []', 'null', '[[1]]', '[["#225599",800,[1]]]',
      '[["#225599",800,[1000000,1000000]]]', ' '.repeat(250_001)].map(drawing => ({version:1,drawing})),
  ]) {
    assert.throws(() => readTale({...paired, companion:invalid}));
  }
  let calls = 0;
  assert.throws(() => readCompanion({version:1, get drawing() { calls++; return drawing; }}));
  assert.throws(() => readTale({...paired, get companion() { calls++; return buddy; }}));
  assert.throws(() => readTale({...paired, pages:[{...pageAt(paired, 1), get duet() { calls++; return 'meet'; }}]}));
  assert.equal(calls, 0);
});
