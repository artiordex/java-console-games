// 주인공이 누를 때마다 계획한 동작을 순서대로 하고 다시 처음으로 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { newTale, appendPage, editPage, pageAt, readTale, setPageTaps, tapStep, TAP_LIMIT } = await toy('my-tale');

function taleWithPageTwo() {
  return appendPage(newTale(), 1, 'leaf').tale;
}

test('기존 motion은 펼칠 때 동작으로 유지되고 tap 목록이 없으면 매번 반복된다', () => {
  const tale = editPage(taleWithPageTwo(), 2, { motion: 'spin', line: '빙글 돌아!' });
  const page = pageAt(tale, 2);
  assert.deepEqual(page, { no: 2, place: 'leaf', motion: 'spin', line: '빙글 돌아!', sign: '' });
  for (const count of [0, 1, 2, Number.MAX_SAFE_INTEGER]) {
    assert.deepEqual(tapStep(page, count), { motion: 'spin', index: 0, length: 1 });
  }
  assert.deepEqual(readTale(JSON.parse(JSON.stringify(tale))), tale);
  assert.equal(Object.hasOwn(pageAt(readTale(JSON.parse(JSON.stringify(tale))), 2), 'taps'), false);
});

test('1~6개 tap 동작을 차례로 하고 끝나면 결정적으로 처음부터 반복한다', () => {
  assert.equal(TAP_LIMIT, 6);
  const motions = ['hop', 'spin', 'dance', 'rest', 'spin', 'hop'];
  const original = taleWithPageTwo();
  const configured = setPageTaps(original, 2, motions);
  motions[0] = 'rest';
  const page = pageAt(configured, 2);
  assert.deepEqual(page.taps, ['hop', 'spin', 'dance', 'rest', 'spin', 'hop']);
  assert.equal(page.motion, 'hop');
  assert.ok(Object.isFrozen(page));
  assert.ok(Object.isFrozen(page.taps));
  for (let count = 0; count < 18; count++) {
    const index = count % 6;
    assert.deepEqual(tapStep(page, count), {
      motion: ['hop', 'spin', 'dance', 'rest', 'spin', 'hop'][index], index, length: 6,
    });
  }
  assert.deepEqual(tapStep(page, Number.MAX_SAFE_INTEGER), {
    motion: ['hop', 'spin', 'dance', 'rest', 'spin', 'hop'][Number.MAX_SAFE_INTEGER % 6],
    index: Number.MAX_SAFE_INTEGER % 6, length: 6,
  });
  assert.equal(setPageTaps(configured, 2, ['dance']).pages[0].motion, 'hop');
  assert.deepEqual(pageAt(original, 2), { no: 2, place: 'leaf', motion: 'hop', line: '', sign: '' });
});

test('undefined만 tap 목록을 지우며 나머지 동화 필드는 유지한다', () => {
  const configured = setPageTaps(taleWithPageTwo(), 2, ['dance', 'rest']);
  const before = pageAt(configured, 2);
  const removed = setPageTaps(configured, 2, undefined);
  const after = pageAt(removed, 2);
  assert.equal(Object.hasOwn(after, 'taps'), false);
  assert.equal(after.motion, before.motion);
  assert.equal(after.line, before.line);
  assert.equal(after.place, before.place);
  assert.equal(setPageTaps(removed, 2, undefined), removed);
  assert.throws(() => setPageTaps(removed, 2, null));
});

test('빈 목록, 잘못된 동작, 과한 길이와 잘못된 배열 모양을 읽기와 저장에서 거부한다', () => {
  const tale = taleWithPageTwo();
  const page = pageAt(tale, 2);
  const sparse = Array(1);
  const extra = Object.assign(['hop'], { note: 'extra' });
  const accessor = [];
  Object.defineProperty(accessor, '0', { enumerable: true, get() { throw new Error('getter ran'); } });
  accessor.length = 1;
  const invalidLists = [
    [], ['wrong'], ['toString'], ['hop', 'spin', 'dance', 'rest', 'hop', 'spin', 'dance'],
    sparse, extra, accessor,
  ];
  for (const taps of invalidLists) {
    assert.throws(() => readTale({ ...tale, pages: [tale.pages[0], { ...page, taps }] }));
    assert.throws(() => setPageTaps(tale, 2, taps));
    assert.throws(() => tapStep({ ...page, taps }, 0));
  }
  const symbolExtra = ['hop'];
  symbolExtra[Symbol('extra')] = true;
  assert.throws(() => readTale({ ...tale, pages: [tale.pages[0], { ...page, taps: symbolExtra }] }));
  assert.throws(() => setPageTaps(tale, 2, symbolExtra));
});

test('taps 필드의 getter·추가 필드와 유효하지 않은 누른 횟수는 거절하고 getter는 실행하지 않는다', () => {
  const tale = taleWithPageTwo();
  const page = pageAt(setPageTaps(tale, 2, ['spin']), 2);
  let reads = 0;
  const getterPage = { ...page };
  Object.defineProperty(getterPage, 'taps', { enumerable: true, get() { reads++; return ['hop']; } });
  const extraPage = { ...page, extra: true };
  for (const bad of [getterPage, extraPage]) {
    assert.throws(() => readTale({ ...tale, pages: [tale.pages[0], bad] }));
    assert.throws(() => tapStep(bad, 0));
  }
  assert.equal(reads, 0);
  for (const count of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '0']) {
    assert.throws(() => tapStep(page, count));
  }
});
