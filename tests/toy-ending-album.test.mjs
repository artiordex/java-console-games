// 파일명: toy-ending-album.test.mjs
// 경로: tests/toy-ending-album.test.mjs
// 목적: 발견한 결말과 그 쪽까지의 재생 경로가 같은 원고에 속하는지 확인함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { playTale, readTale } = await toy('my-tale');
const { endingAlbum } = await toy('reading-path');

function story(numbers) {
  return readTale({ version: 1, title: '비밀', pages: numbers.map(no => ({
    no, sign: no === 1 ? '' : '표지판', line: '숨은 대사', place: 'moon',
    motion: no % 2 === 0 ? 'spin' : 'rest', ...(no === 5 ? { look: 'bud' } : {}),
  })) });
}

test('읽은 결말만 쪽수 순으로 모으고 대사와 표지판은 옮기지 않음', () => {
  const tale = story([15, 7, 3, 2, 4, 5, 1]);
  const found = Object.freeze([15, 5, 5]);
  const result = endingAlbum(tale, found);
  assert.deepEqual(result, { endings: 3, cards: [
    { no: 5, place: 'moon', motion: 'rest', look: 'bud', route: [2, 5] },
    { no: 15, place: 'moon', motion: 'rest', look: undefined, route: [3, 7, 15] },
  ] });
  assert.deepEqual(endingAlbum(tale, [5, 15]), result);
  assert.ok([result, result.cards, ...result.cards, ...result.cards.map(c => c.route)].every(Object.isFrozen));
});

test('15쪽 동화의 모든 결말 조합에서 선택한 쪽과 돌아온 쪽을 재생함', () => {
  const tale = story(Array.from({ length: 15 }, (_, i) => i + 1));
  for (let bits = 0; bits < 256; bits++) {
    const found = tale.pages.filter(p => p.no >= 8 && bits & (1 << (p.no - 8))).map(p => p.no);
    const { cards, endings } = endingAlbum(tale, found);
    assert.equal(endings, 8);
    assert.deepEqual(cards.map(c => c.no), found);
    for (const card of cards) {
      const result = playTale(tale, card.route);
      assert.equal(result.page.page, card.no);
      assert.deepEqual(result.available, []);
      assert.equal(playTale(tale, card.route.slice(0, -1)).page.page, Math.floor(card.no / 2));
    }
  }
});

test('결말이 하나면 건너뛰기를 제공하지 않고 다른 원고의 쪽과 중간 쪽은 거절함', () => {
  assert.deepEqual(endingAlbum(story([1]), []).cards, []);
  assert.deepEqual(endingAlbum(story([1, 3, 7]), [7]).cards, []);
  for (const found of [[1], [2], [6], [15], ['4'], [4, 2], Array(1)]) {
    assert.throws(() => endingAlbum(story([1, 2, 3, 4]), found));
  }
});
