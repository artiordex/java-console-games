import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { appendPage, newTale } = await toy('my-tale');
const { exploreTale } = await toy('reading-path');

function page(no) {
  return { no, place: 'meadow', motion: 'hop', line: '', sign: '' };
}

function validPageSets() {
  const result = [];
  for (let mask = 0; mask < 1 << 14; mask++) {
    const selected = new Set([1]);
    let closed = true;
    for (let no = 2; no <= 15; no++) {
      if ((mask & (1 << (no - 2))) === 0) continue;
      if (!selected.has(Math.floor(no / 2))) closed = false;
      selected.add(no);
    }
    if (closed) result.push([...selected].sort((left, right) => left - right));
  }
  return result;
}

function makeTale(numbers, reverse = false) {
  const pages = numbers.map(page);
  return { version: 1, title: '', pages: reverse ? pages.reverse() : pages };
}

function expected(numbers, current, prior) {
  const children = new Map();
  for (const no of numbers) {
    if (no === 1) continue;
    const parent = Math.floor(no / 2);
    children.set(parent, [...(children.get(parent) ?? []), no]);
  }
  function endingsBelow(no) {
    const next = children.get(no) ?? [];
    return next.length ? next.flatMap(endingsBelow) : [no];
  }
  function pathTo(no) {
    const route = [];
    while (no !== 1) {
      route.push(no);
      no = Math.floor(no / 2);
    }
    return route.reverse();
  }
  const endings = endingsBelow(1);
  const read = new Set(prior);
  if (!(children.get(current)?.length)) read.add(current);
  const options = (children.get(current) ?? []).map(no => {
    const branch = endingsBelow(no);
    const count = branch.filter(ending => read.has(ending)).length;
    return {
      no,
      state: count === 0 ? 'new' : count === branch.length ? 'read' : 'more',
    };
  });
  let nextFork;
  if (!(children.get(current)?.length) && read.size < endings.length) {
    let at = current;
    while (at !== 1) {
      const no = Math.floor(at / 2);
      const next = at % 2 === 0 ? no * 2 + 1 : no * 2;
      if (endingsBelowIfPresent(next, numbers, endingsBelow).some(ending => !read.has(ending))) {
        nextFork = { no, next, route: pathTo(no) };
        break;
      }
      at = no;
    }
  }
  return {
    endings: endings.length,
    found: [...read].sort((left, right) => left - right),
    options,
    ...(nextFork ? { nextFork } : {}),
  };
}

function endingsBelowIfPresent(no, numbers, endingsBelow) {
  return numbers.includes(no) ? endingsBelow(no) : [];
}

test('15쪽까지 가능한 모든 나무·발견 결말 부분집합·현재 쪽을 독립 기준과 대조한다', () => {
  const sets = validPageSets();
  assert.equal(sets.length, 676);
  let checked = 0;
  for (const [treeIndex, numbers] of sets.entries()) {
    const tale = makeTale(numbers, treeIndex % 2 === 1);
    const endings = numbers.filter(no => !numbers.some(other => Math.floor(other / 2) === no));
    for (let mask = 0; mask < 1 << endings.length; mask++) {
      const prior = endings.filter((_, bit) => mask & (1 << bit)).reverse();
      // Duplicates are normalized, and input order does not affect the result.
      if (prior.length) prior.push(prior[0]);
      for (const current of numbers) {
        const before = JSON.stringify(tale);
        const actual = exploreTale(tale, current, prior);
        assert.deepEqual(actual, expected(numbers, current, prior));
        assert.equal(JSON.stringify(tale), before);
        checked++;
      }
    }
  }
  assert.equal(checked, 164_206);
});

test('단일 쪽 결말은 자동으로 발견 처리하고 옵션·다음 갈래 없이 반환한다', () => {
  assert.deepEqual(exploreTale(newTale(), 1, []), {
    endings: 1, found: [1], options: [],
  });
});

test('가장 가까운 반대 가지를 먼저 고르고 route는 첫 쪽을 뺀 조상 경로다', () => {
  const numbers = [1, 2, 3, 4, 5, 8, 9, 10, 11];
  const tale = makeTale(numbers);
  assert.deepEqual(exploreTale(tale, 8, []), {
    endings: 5,
    found: [8],
    options: [],
    nextFork: { no: 4, next: 9, route: [2, 4] },
  });
  assert.deepEqual(exploreTale(tale, 8, [9, 8, 9]), {
    endings: 5,
    found: [8, 9],
    options: [],
    nextFork: { no: 2, next: 5, route: [2] },
  });
  assert.deepEqual(exploreTale(tale, 8, [10, 11, 9]), {
    endings: 5,
    found: [8, 9, 10, 11],
    options: [],
    nextFork: { no: 1, next: 3, route: [] },
  });
  assert.equal(Object.hasOwn(exploreTale(tale, 8, [3, 9, 10, 11]), 'nextFork'), false);
});

test('현재 쪽의 자식마다 새 길·일부 읽음·모두 읽음을 구분한다', () => {
  const tale = makeTale([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(exploreTale(tale, 1, []).options, [
    { no: 2, state: 'new' }, { no: 3, state: 'new' },
  ]);
  assert.deepEqual(exploreTale(tale, 1, [8, 8]).options, [
    { no: 2, state: 'more' }, { no: 3, state: 'new' },
  ]);
  assert.deepEqual(exploreTale(tale, 1, [8, 9, 10, 11, 6, 7]).options, [
    { no: 2, state: 'read' }, { no: 3, state: 'read' },
  ]);
});

test('결과와 nested route는 모두 얼어 있고 현재 입력을 변경하지 않는다', () => {
  let tale = newTale();
  tale = appendPage(tale, 1, 'leaf').tale;
  tale = appendPage(tale, 1, 'sky').tale;
  const result = exploreTale(tale, 2, []);
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.found));
  assert.ok(Object.isFrozen(result.options));
  assert.ok(Object.isFrozen(result.nextFork));
  assert.ok(Object.isFrozen(result.nextFork.route));
  assert.throws(() => result.found.push(3), TypeError);
  assert.throws(() => result.options.push({ no: 3, state: 'new' }), TypeError);
  assert.throws(() => result.nextFork.route.push(3), TypeError);
});

test('잘못된 쪽·나무·found 값과 accessor 또는 sparse 배열을 거절한다', () => {
  const single = newTale();
  const branched = makeTale([1, 2, 3]);
  for (const current of [0, 1.5, NaN, Infinity, 16, 2]) {
    assert.throws(() => exploreTale(single, current, []));
  }
  for (const invalid of [
    null,
    { version: 1, title: '', pages: [page(2)] },
    { version: 1, title: '', pages: [page(1), page(4)] },
    { version: 1, title: '', pages: [page(1), page(2), page(2)] },
  ]) assert.throws(() => exploreTale(invalid, 1, []));

  for (const found of [null, {}, [1], [4], [-1], [2.5], [NaN], ['2'], [undefined]]) {
    assert.throws(() => exploreTale(branched, 1, found));
  }
  assert.throws(() => exploreTale(branched, 1, Array(1)));
  const custom = [2];
  custom.extra = true;
  assert.throws(() => exploreTale(branched, 1, custom));
  let getterCalls = 0;
  const accessor = [];
  Object.defineProperty(accessor, '0', {
    enumerable: true,
    get() { getterCalls++; return 2; },
  });
  accessor.length = 1;
  assert.throws(() => exploreTale(branched, 1, accessor));
  assert.equal(getterCalls, 0);
});
