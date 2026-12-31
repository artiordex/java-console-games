import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { growth } = await toy('family');
const { previewCare } = await toy('care-preview');

const kinds = ['snack', 'hug', 'play'];

function histories(max = 5) {
  const found = [[]];
  for (let length = 1; length <= max; length++) {
    for (const prior of found.filter(item => item.length === length - 1)) {
      for (const kind of kinds) {
        if (prior.at(-1) !== kind) found.push([...prior, kind]);
      }
    }
  }
  return found;
}

function expectedCounts(care) {
  return Object.fromEntries(kinds.map(kind => [kind, care.filter(item => item === kind).length]));
}

function expectedLeaders(care, counts) {
  const maximum = Math.max(...Object.values(counts));
  return [...new Set(care.filter(kind => counts[kind] === maximum))];
}

test('모든 0~5회 유효 기록에서 모습은 growth 규칙을 따르고 결과는 동결된 복사다', () => {
  const all = histories();
  assert.equal(all.length, 94);
  assert.equal(all.filter(history => history.length === 5).length, 48);
  for (const history of all) {
    const before = JSON.stringify(history);
    const result = previewCare(history);
    const grown = growth(history);
    const look = grown.stage === 0 ? 'baby' : grown.stage === 1 ? 'bud' : grown.trait;
    const counts = expectedCounts(history);
    assert.deepEqual(result.care, history);
    assert.notStrictEqual(result.care, history);
    assert.equal(result.look, look);
    assert.deepEqual(result.counts, counts);
    assert.deepEqual(result.leaders, expectedLeaders(history, counts));
    assert.equal(Object.isFrozen(result), true);
    assert.equal(Object.isFrozen(result.care), true);
    assert.equal(Object.isFrozen(result.counts), true);
    assert.equal(Object.isFrozen(result.leaders), true);
    assert.equal(JSON.stringify(history), before);
    assert.equal(JSON.stringify(result), JSON.stringify(previewCare(history)));
  }
});

test('단계 경계와 동률은 원래 돌봄의 첫 등장 순으로만 보여 준다', () => {
  assert.equal(previewCare([]).look, 'baby');
  assert.equal(previewCare(['play']).look, 'baby');
  assert.equal(previewCare(['snack', 'hug']).look, 'bud');
  assert.equal(previewCare(['snack', 'hug', 'play', 'snack']).look, 'bud');

  const tied = previewCare(['snack', 'hug', 'snack', 'play', 'hug']);
  assert.equal(tied.look, growth(['snack', 'hug', 'snack', 'play', 'hug']).trait);
  assert.deepEqual(tied.counts, { snack: 2, hug: 2, play: 1 });
  assert.deepEqual(tied.leaders, ['snack', 'hug']);
  assert.deepEqual(previewCare(['play', 'hug', 'play', 'snack', 'hug']).leaders, ['play', 'hug']);
  assert.deepEqual(previewCare([]).leaders, []);
});

test('미리보기는 원본을 바꾸지 않고 원본을 나중에 고쳐도 안전 복사로 남는다', () => {
  const source = ['hug', 'play'];
  const result = previewCare(source);
  source[0] = 'snack';
  source.push('hug');
  assert.deepEqual(result.care, ['hug', 'play']);
  assert.equal(result.look, 'bud');
});

test('잘못된 값·범위·중복 돌봄·구멍·추가 키와 접근자는 growth와 함께 거절한다', () => {
  for (const invalid of [
    null,
    'snack',
    {},
    ['snack', 'snack'],
    ['unknown'],
    Array(1),
    ['snack', 'hug', 'play', 'snack', 'hug', 'play'],
  ]) {
    assert.throws(() => previewCare(invalid));
  }

  const extra = ['snack'];
  extra.future = 'hug';
  assert.throws(() => previewCare(extra));

  const symbol = ['snack'];
  symbol[Symbol('future')] = true;
  assert.throws(() => previewCare(symbol));

  let getterCalls = 0;
  const accessor = ['snack'];
  Object.defineProperty(accessor, '0', {
    enumerable: true,
    get() { getterCalls++; return 'snack'; },
  });
  assert.throws(() => previewCare(accessor));
  assert.equal(getterCalls, 0);
});
