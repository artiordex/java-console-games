// 파일명: book-explorer.test.mjs
// 경로: tests/book-explorer.test.mjs
// 목적: 탐험 동화의 모든 선택과 선물에 따라 달라지는 세 결말을 확인함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const studio = name => import(pathToFileURL(resolve(output, 'studio', name + '.js')).href);
const { replay } = await studio('gamebook');
const { checked } = await studio('book/model');
const { originals } = await studio('book/catalog');
const { starOutcome, starTrip } = await studio('book/explorer-book');

test('같은 별을 찾아도 처음 부른 친구와 마지막에 사용한 물건이 그림에 남음', () => {
  for (const [first, helper, gift] of [[2, '고래', '물방울'], [3, '구름', '연']]) {
    const route = [first, 4, 7];
    const outcome = starOutcome(route);
    assert.deepEqual(outcome, { helper, used: '등대', ending: '등대별', route });
    assert.ok(Object.isFrozen(outcome));
    assert.ok(Object.isFrozen(outcome.route));
    assert.equal(starOutcome([first, 4]), undefined);
    assert.equal(starOutcome([first, 4, first + 3]).used, gift);
    assert.throws(() => starOutcome([first, 4, 8 - first]));
  }
});

test('등대에서 받은 선물에 따라 선택이 달라지며 다른 길의 선물은 사용할 수 없음', () => {
  const { book } = starTrip;
  for (const [path, gift, allowed, other] of [
    [[2, 4], '물방울', 5, 6],
    [[3, 4], '연', 6, 5],
  ]) {
    const result = replay(book, path);
    assert.deepEqual(result.flags, [gift]);
    assert.deepEqual(result.available.map(c => c.to), [allowed, 7]);
    assert.throws(() => replay(book, [...path, other]));
    assert.deepEqual(replay(book, path.slice(0, -1)).flags, []);
  }
});

test('독립된 일곱 쪽의 모든 길을 같은 판본으로 재생하고 원래 서재를 유지함', () => {
  assert.deepEqual(originals.map(volume => volume.book.id), ['midnight', 'whale-song', 'wind-post']);
  const before = JSON.stringify(starTrip);
  const { book } = checked(JSON.parse(before));
  assert.equal(book.version, '1');
  const paths = [[]];
  const ends = [];
  const visited = new Set();
  for (const path of paths) {
    const state = replay(book, path);
    assert.deepEqual(state, replay(starTrip.book, path));
    assert.deepEqual(state.path, [book.start, ...path]);
    visited.add(state.page.page);
    if (state.page.ending) {
      assert.deepEqual(state.available, []);
      ends.push([path, state.page.ending]);
    }
    for (const choice of state.available) paths.push([...path, choice.to]);
  }
  assert.equal(visited.size, 7);
  assert.deepEqual(ends, [
    [[2, 4, 5], '물방울별'], [[2, 4, 7], '등대별'],
    [[3, 4, 6], '꼬리별'], [[3, 4, 7], '등대별'],
  ]);
  assert.equal(JSON.stringify(starTrip), before);
});
