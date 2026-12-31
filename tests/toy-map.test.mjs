import assert from 'node:assert/strict';
import test from 'node:test';
import { taleMap, mapTarget } from '../target/ts/studio/toy/tale-map.js';
import { newTale, playTale } from '../target/ts/studio/toy/my-tale.js';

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

function expectedRows(numbers) {
  const set = new Set(numbers);
  const rows = new Map();
  const endings = [];
  function visit(no) {
    const children = [no * 2, no * 2 + 1].filter(child => set.has(child));
    if (!children.length) {
      const row = endings.length;
      endings.push(no);
      rows.set(no, row);
      return row;
    }
    const childRows = children.map(visit);
    const row = childRows.length === 1 ? childRows[0] : (childRows[0] + childRows[1]) / 2;
    rows.set(no, row);
    return row;
  }
  visit(1);
  return { rows, endings };
}

function expectedRoute(no) {
  if (no === 1) return [];
  return [...expectedRoute(Math.floor(no / 2)), no];
}

function expectedVertical(nodes, current, direction) {
  const candidates = nodes.filter(node => node.depth === current.depth && node.no !== current.no &&
    (direction === 'up' ? node.row < current.row : node.row > current.row));
  candidates.sort((left, right) => direction === 'up'
    ? right.row - left.row || right.no - left.no
    : left.row - right.row || left.no - right.no);
  return candidates[0]?.no ?? current.no;
}

test('가능한 676개 고정 쪽수 트리의 깊이·DFS 행·route를 독립 계산한다', () => {
  const sets = validPageSets();
  assert.equal(sets.length, 676);
  for (const numbers of sets) {
    const tale = { version: 1, title: '', pages: numbers.map(page) };
    const map = taleMap(tale);
    const expected = expectedRows(numbers);
    assert.deepEqual(map.nodes.map(node => node.no), numbers);
    assert.equal(map.rows, expected.endings.length);
    assert.ok(map.rows >= 1 && map.rows <= 8);
    for (const node of map.nodes) {
      assert.equal(node.depth, expectedRoute(node.no).length);
      assert.deepEqual(node.route, expectedRoute(node.no));
      assert.equal(node.row, expected.rows.get(node.no));
      assert.equal(node.ending, expected.endings.includes(node.no));
      const result = playTale(tale, node.route);
      assert.equal(result.page.page, node.no);
      assert.deepEqual(result.path, [1, ...node.route]);
    }
  }
});

test('오른쪽에만 남은 자식과 한 자식 부모도 고정 쪽수와 행을 유지한다', () => {
  const tale = { version: 1, title: '', pages: [page(1), page(3), page(7), page(14)] };
  const map = taleMap(tale);
  assert.deepEqual(map.nodes.map(node => node.no), [1, 3, 7, 14]);
  assert.deepEqual(map.nodes.map(node => node.row), [0, 0, 0, 0]);
  assert.equal(mapTarget(map, 1, 'ArrowRight'), 3);
  assert.equal(mapTarget(map, 7, 'ArrowRight'), 14);
  assert.equal(mapTarget(map, 14, 'ArrowLeft'), 7);
});

test('화살표·Home·End는 같은 깊이의 행과 왼갈래 우선 마지막 결말로 이동한다', () => {
  const tale = {
    version: 1, title: '', pages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15].map(page),
  };
  const map = taleMap(tale);
  assert.equal(map.rows, 7);
  assert.equal(mapTarget(map, 1, 'Home'), 1);
  assert.equal(mapTarget(map, 1, 'End'), 15);
  assert.equal(mapTarget(map, 1, 'ArrowLeft'), 1);
  assert.equal(mapTarget(map, 1, 'ArrowRight'), 2);
  assert.equal(mapTarget(map, 2, 'ArrowRight'), 4);
  assert.equal(mapTarget(map, 3, 'ArrowLeft'), 1);
  for (const node of map.nodes) {
    assert.equal(mapTarget(map, node.no, 'ArrowUp'), expectedVertical(map.nodes, node, 'up'));
    assert.equal(mapTarget(map, node.no, 'ArrowDown'), expectedVertical(map.nodes, node, 'down'));
  }
});

test('깊이와 row가 유효하고 결과 객체·노드·경로가 모두 얼어 있다', () => {
  const tale = {
    version: 1, title: '', pages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(page),
  };
  const map = taleMap(tale);
  assert.equal(map.rows, 8);
  assert.equal(map.nodes.find(node => node.no === 1).row, 3.5);
  assert.equal(map.nodes.find(node => node.no === 2).row, 1.5);
  assert.ok(Object.isFrozen(map));
  assert.ok(Object.isFrozen(map.nodes));
  for (const node of map.nodes) {
    assert.ok(Object.isFrozen(node));
    assert.ok(Object.isFrozen(node.route));
  }
  assert.throws(() => { map.nodes[0].row = 4; }, TypeError);
  assert.throws(() => { map.nodes[0].route.push(2); }, TypeError);
  assert.deepEqual(tale.pages.map(item => item.no), Array.from({ length: 15 }, (_, index) => index + 1));
});

test('잘못된 동화·지도·쪽수·키 입력을 예외로 거절한다', () => {
  const valid = newTale();
  for (const invalid of [
    null,
    { version: 2, title: '', pages: [page(1)] },
    { version: 1, title: '', pages: [] },
    { version: 1, title: '', pages: [page(2)] },
    { version: 1, title: '', pages: [page(1), page(4)] },
  ]) assert.throws(() => taleMap(invalid));

  const map = taleMap(valid);
  assert.throws(() => mapTarget({ rows: 1, nodes: [] }, 1, 'Home'));
  assert.throws(() => mapTarget(map, 2, 'Home'));
  assert.throws(() => mapTarget(map, 1.5, 'Home'));
  assert.throws(() => mapTarget(map, 1, 'Enter'));
  assert.equal(mapTarget(map, 1, 'ArrowRight'), 1);
  assert.equal(mapTarget(map, 1, 'ArrowDown'), 1);
});
