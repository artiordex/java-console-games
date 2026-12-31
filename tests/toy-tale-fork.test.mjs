// 파일명: toy-tale-fork.test.mjs
// 경로: tests/toy-tale-fork.test.mjs
// 목적: 두 갈래의 번호와 선택, 불변성, 잘못된 입력 거부를 확인함
// 작성자: AI전략팀
// 작성일: 2026-12-27
// 수정일: 2026-12-29

import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { appendPage, editPage, newTale, pageAt, readTale, setPageLook } = await toy('my-tale');
const { appendFork } = await toy('tale-fork');

const choice = (place, look) => look === undefined ? { place } : { place, look };
const pair = (tale, parent, left = choice('leaf'), right = choice('sky')) =>
  appendFork(tale, parent, left, right);

test('두 갈래는 고정 번호로 한 번에 만들고 몸짓을 생략하면 폴짝이 된다', () => {
  let tale = pair(newTale(), 1, choice('moon', 'baby'), choice('moon'));
  assert.deepEqual(tale.pages.map(page => page.no), [1, 2, 3]);
  assert.equal(pageAt(tale, 2).place, 'moon');
  assert.equal(pageAt(tale, 3).place, 'moon');
  assert.equal(pageAt(tale, 2).look, 'baby');
  assert.equal(Object.hasOwn(pageAt(tale, 3), 'look'), false);
  assert.equal(pageAt(tale, 2).motion, 'hop');
  assert.equal(pageAt(tale, 2).line, '');
  assert.equal(pageAt(tale, 2).sign, '');
  assert.equal(Object.isFrozen(tale), true);
  assert.equal(Object.isFrozen(tale.pages), true);
  assert.equal(Object.isFrozen(pageAt(tale, 2)), true);

  tale = pair(tale, 2, choice('dawn'), choice('home', 'play'));
  assert.deepEqual(tale.pages.map(page => page.no), [1, 2, 3, 4, 5]);
  assert.equal(pageAt(tale, 4).place, 'dawn');
  assert.equal(pageAt(tale, 5).look, 'play');
});

test('같은 장소에서 고른 왼쪽과 오른쪽 몸짓 16쌍이 같은 순서로 재생된다', () => {
  const base = editPage(newTale(), 1, { motion: 'rest' });
  const before = JSON.stringify(base);
  const actions = ['hop', 'spin', 'dance', 'rest'];
  for (const left of actions) {
    for (const right of actions) {
      const first = Object.freeze({ place: 'sky', look: 'baby', motion: left });
      const second = Object.freeze({ motion: right, place: 'sky' });
      const tale = pair(base, 1, first, second);
      assert.deepEqual(tale.pages.map(page => page.motion), ['rest', left, right]);
      assert.equal(pageAt(tale, 2).look, 'baby');
      assert.equal(Object.hasOwn(pageAt(tale, 3), 'look'), false);
      assert.equal(JSON.stringify(base), before);
      const replay = pair(JSON.parse(before), 1, first, second);
      assert.equal(JSON.stringify(replay), JSON.stringify(tale));
      assert.deepEqual(readTale(JSON.parse(JSON.stringify(tale))), tale);
    }
  }
  assert.deepEqual(pair(base, 1, { place: 'sky', motion: 'dance' }).pages.map(p => p.motion),
    ['rest', 'dance', 'hop']);
});

test('부모의 말·표지판·모습을 새 쪽에 복사하지 않고 원본은 바뀌지 않는다', () => {
  let tale = pair(newTale(), 1);
  tale = editPage(tale, 2, { line: '부모의 말', sign: '부모 표지' });
  tale = setPageLook(tale, 2, 'hug');
  const before = JSON.stringify(tale);

  const forked = pair(tale, 2, choice('leaf'), choice('sky'));
  assert.equal(JSON.stringify(tale), before);
  for (const no of [4, 5]) {
    const child = pageAt(forked, no);
    assert.equal(child.line, '');
    assert.equal(child.sign, '');
    assert.equal(child.motion, 'hop');
    assert.equal(Object.hasOwn(child, 'look'), false);
  }
});

test('미완성 말단에서만 두 빈 번호가 생기며 한쪽만 있던 자식도 거절한다', () => {
  const oneChild = appendPage(newTale(), 1, 'leaf').tale;
  const before = JSON.stringify(oneChild);
  assert.throws(() => pair(oneChild, 1));
  assert.equal(JSON.stringify(oneChild), before);
  assert.throws(() => pair(newTale(), 2));
  assert.throws(() => pair(newTale(), 0));
  assert.throws(() => pair(newTale(), 8));
  assert.throws(() => pair(newTale(), 1.5));
  assert.throws(() => pair(newTale(), NaN));
});

test('잘못된 판본과 선택은 거절하고 접근자 값을 읽지 않는다', () => {
  const base = newTale();
  const raw = JSON.stringify(base);
  for (const source of [null, { ...base, version: 2 }, { ...base, future: true }]) {
    assert.throws(() => pair(source, 1));
  }
  for (const invalid of [
    null,
    {},
    { place: 'not-a-place' },
    { place: 'meadow', look: 'adult' },
    { place: 'meadow', look: undefined },
    { place: 'meadow', motion: undefined },
    { place: 'meadow', motion: null },
    { place: 'meadow', motion: 'toString' },
    { place: 'meadow', motion: ['hop'] },
    { place: 'meadow', look: 'baby', motion: 'fly' },
    { place: 'meadow', motion: 'hop', taps: ['hop'] },
    Object.defineProperty({ place: 'meadow' }, 'motion', { value: 'hop' }),
    { place: 'meadow', extra: true },
    Object.assign(Object.create({ place: 'meadow' }), {}),
    Object.defineProperty({}, 'place', { enumerable: true, get() { throw new Error('getter'); } }),
  ]) {
    assert.throws(() => pair(base, 1, invalid, choice('sky')));
    assert.throws(() => pair(base, 1, choice('leaf'), invalid));
    assert.equal(JSON.stringify(base), raw);
  }

  let getterCalls = 0;
  const accessor = { place: 'leaf' };
  Object.defineProperty(accessor, 'look', {
    enumerable: true,
    get() { getterCalls++; return 'bud'; },
  });
  assert.throws(() => pair(base, 1, accessor, choice('sky')));
  const action = Object.defineProperty({ place: 'sky' }, 'motion', {
    enumerable: true,
    get() { getterCalls++; return 'dance'; },
  });
  assert.throws(() => pair(base, 1, choice('leaf'), action));
  assert.equal(getterCalls, 0);

  const symbolChoice = { place: 'leaf', [Symbol('future')]: true };
  assert.throws(() => pair(base, 1, symbolChoice, choice('sky')));
});

test('15쪽에서 정확히 8개 결말에 도달하고 같은 입력의 재생성이 결정적이다', () => {
  let tale = newTale();
  tale = pair(tale, 1);
  tale = pair(tale, 2);
  tale = pair(tale, 3);
  for (let parent = 4; parent <= 7; parent++) tale = pair(tale, parent);

  assert.equal(tale.pages.length, 15);
  assert.deepEqual(tale.pages.map(page => page.no), Array.from({ length: 15 }, (_, i) => i + 1));
  const endings = tale.pages.filter(page => !tale.pages.some(child => Math.floor(child.no / 2) === page.no));
  assert.deepEqual(endings.map(page => page.no), [8, 9, 10, 11, 12, 13, 14, 15]);

  const start = newTale();
  const first = pair(start, 1, choice('leaf', 'bud'), choice('sky'));
  const second = pair(start, 1, choice('leaf', 'bud'), choice('sky'));
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  assert.deepEqual(readTale(JSON.parse(JSON.stringify(first))), first);
});
