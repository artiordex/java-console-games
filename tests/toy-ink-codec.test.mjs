import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { checkedStrokeCount, checkPackedInk, decodeInk } = await toy('ink-codec');
const { companionInk, readCompanion } = await toy('my-tale');

test('두 좌표축의 0부터 40,000까지를 최대 2만 점씩 나누어 세 경로로 읽는다', () => {
  for (let start = 0; start <= 40000; start += 20000) {
    const packed = [];
    const end = Math.min(start + 20000, 40001);
    for (let x = start; x < end;) {
      const line = [];
      while (line.length < 8000 && x < end) {
        line.push(x, 40000 - x);
        x++;
      }
      packed.push(['#438ec4', 800, line]);
    }
    assert.equal(checkedStrokeCount(packed), packed.length);
    assert.doesNotThrow(() => checkPackedInk(JSON.stringify(packed)));
    const points = decodeInk(packed).flatMap(stroke => stroke.points);
    assert.equal(points.length, end - start);
    points.forEach(({ x, y }, i) => {
      assert.equal(x, (start + i) / 100);
      assert.equal(y, (40000 - start - i) / 100);
    });
  }
});

test('잘린 선, 비정수·범위 밖 좌표, 잘못된 채널과 상한 초과를 모두 거절한다', () => {
  const invalid = [
    [['#12g456', 800, [0, 0]]],
    [['#12345', 800, [0, 0]]],
    [['#123456', 0, [0, 0]]],
    [['#123456', 800, [1.5, 0]]],
    [['#123456', 800, [-1, 0]]],
    [['#123456', 800, [0, 40001]]],
    [['#123456', 800, [1]]],
    [['#123456', 800, Array(4097 * 2).fill(0)]],
    Array.from({ length: 6 }, () => ['#123456', 800, Array(3334 * 2).fill(0)]),
    [['#123456', 800, [0, 0], 'extra']],
  ];
  for (const packed of invalid) {
    assert.throws(() => checkedStrokeCount(packed));
    assert.throws(() => decodeInk(packed));
    assert.throws(() => checkPackedInk(JSON.stringify(packed)));
  }
  assert.throws(() => checkPackedInk('[["#123456",800,[-0,0]]]'));
  assert.throws(() => checkPackedInk('[ ["#123456",800,[0,0]]]'));
});

test('짝꿍 그림은 정본을 보존하고 끝점 차이·판본·추가 필드를 구별한다', () => {
  const drawing = JSON.stringify([['#438ec4', 800, [100, 200, 300, 400]]]);
  const input = { version: 1, drawing };
  const companion = readCompanion(input);
  input.drawing = '[]';
  assert.equal(companion.drawing, drawing);
  assert.ok(Object.isFrozen(companion));
  assert.deepEqual(readCompanion({ version: 1, drawing }), companion);

  const ink = companionInk(companion);
  assert.deepEqual(ink, decodeInk(JSON.parse(drawing)));
  assert.ok(Object.isFrozen(ink));
  assert.ok(Object.isFrozen(ink[0]));
  assert.ok(Object.isFrozen(ink[0].points));
  assert.ok(Object.isFrozen(ink[0].points[0]));

  const changedDrawing = JSON.stringify([['#438ec4', 800, [100, 200, 300, 401]]]);
  const changed = readCompanion({ version: 1, drawing: changedDrawing });
  assert.notEqual(changed.drawing, companion.drawing);
  assert.notDeepEqual(companionInk(changed), ink);
  assert.equal(companionInk(changed)[0].points.at(-1).y, 4.01);
  assert.throws(() => readCompanion({ version: 2, drawing }));
  assert.throws(() => readCompanion({ version: 1, drawing, extra: true }));
  assert.throws(() => readCompanion({ version: 1, drawing: changedDrawing.slice(0, -1) }));
});
