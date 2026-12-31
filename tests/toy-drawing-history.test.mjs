import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const build = process.env.LUDUS_TS_OUT ?? 'target/ts';
const { readDrawingRevision, priorStrokes } =
  await import(pathToFileURL(build + '/studio/toy/drawing-history.js'));
const before = JSON.stringify([['#563422', 300, [0, 0, 150, 39100]]]);
const after = JSON.stringify([['#123456', 330, [39999, 40000]]]);
const record = { version: 1, id: 100, origin: 'a'.repeat(32), before, after };

function read(patch = {}, origin = record.origin, drawing = after) {
  const raw = JSON.stringify({ ...record, ...patch });
  return readDrawingRevision(raw, id => id === 100 ? { origin, drawing } : undefined);
}

test('같은 번호, 세대와 현재 그림을 확인하고 편집할 때 별도 복사한다', () => {
  const parsed = read();
  assert.deepEqual(parsed, record);
  assert.ok(Object.isFrozen(parsed));
  const ink = priorStrokes(parsed);
  assert.deepEqual(ink[0].points, [{ x: 0, y: 0 }, { x: 1.5, y: 391 }]);
  ink[0].points[0].x = 999;
  assert.equal(priorStrokes(parsed)[0].points[0].x, 0);
  assert.deepEqual(read({origin: ''}, ''), {...record,origin: ''});
  assert.equal(read({}, 'b'.repeat(32)), undefined);
  assert.equal(read({}, record.origin, before), undefined);
});

test('새 판본, 다른 친구, 잘린 자료, 빈 그림을 편집기로 보내지 않는다', () => {
  for (const patch of [
    {version: 2}, {id: 0}, {id: 1}, {id: 101}, {id: '100'}, {origin: null}, {origin: 'abc'},
    {more: true}, {before: undefined}, {before: null}, {before: after}, {before: '[]'},
    {before: '[["#aabbcc",500,[1,2,3]]]'}, {before: '[["#aabbcc",500,[40001,2]]]'},
    {before: '[["#aabbcc",0,[1,2]]]'}, {before: '[["black",500,[1,2]]]'},
    {before: before + ' '}, {after: null}, {after: before},
  ]) assert.equal(read(patch), undefined);
  for (const raw of ['{', 'null', [], {}, null, ' '.repeat(1_302_000)]) {
    assert.equal(readDrawingRevision(raw, () => undefined), undefined);
  }
});
