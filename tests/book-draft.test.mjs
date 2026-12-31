// 파일명: book-draft.test.mjs
// 경로: tests/book-draft.test.mjs
// 목적: 미완성 게임북 복원과 편집 입력 및 삽화의 형식 검사를 확인함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreDraft } from '../target/ts/studio/book/draft.js';
import { checked } from '../target/ts/studio/book/model.js';

const image = 'data:image/jpeg;base64,AA==';
const page = (number, choices = [], extra = {}) => ({
  page: number, title: '', scene: 'plain', paragraphs: [], choices, ...extra,
});

function draft() {
  return {
    title: '', author: '', genre: '',
    book: {
      id: 'user-example', version: '1', start: 1,
      pages: [
        page(1, [
          { to: 2, label: '', set: '', gain: '', requires: '아직 없는 단서' },
          { to: 2, label: ' ', need: { name: '', min: 0 } },
          { to: 99, label: '없는 쪽' },
        ]),
        page(2, [{ to: 1, label: '돌아가기' }], { scene: 'art-own' }),
        page(3, [], { ending: '', paragraphs: ['', '  작성 중  '], scene: 'art-own' }),
      ],
    },
    images: { 'art-own': image, 'art-unused': 'https://example.test/unused.jpg' },
  };
}

test('비어 있는 원고와 순환·중복·누락 연결·미완 조건을 그대로 복원함', () => {
  const input = draft();
  const expected = JSON.parse(JSON.stringify(input));
  delete expected.images['art-unused'];
  assert.deepEqual(restoreDraft(input), expected);
  const copy = restoreDraft(JSON.parse(JSON.stringify(input)));
  assert.deepEqual(copy, expected);
  copy.book.pages[0].choices[0].label = '새 선택';
  copy.book.pages[0].choices[1].need.min = 1;
  assert.equal(input.book.pages[0].choices[0].label, '');
  assert.equal(input.book.pages[0].choices[1].need.min, 0);
  assert.throws(() => checked(expected));
});

test('분량이 많은 초안 및 작성 중 수치는 발행 이전까지 보존함', () => {
  const input = draft();
  input.book.pages[0].paragraphs = ['긴'.repeat(4001), ...Array(33).fill('문단')];
  input.book.pages[0].choices[1].need.min = 2.5;
  assert.deepEqual(restoreDraft(input).book, input.book);
});

test('잘못된 쪽수 또는 자료형을 가진 원고를 거부함', () => {
  for (const mutate of [
    v => { v.book = {}; },
    v => { v.title = 1; },
    v => { v.author = null; },
    v => { v.genre = {}; },
    v => { v.book.id = ' '; },
    v => { v.book.version = []; },
    v => { v.book.start = 99; },
    v => { v.book.start = '1'; },
    v => { v.book.pages = []; },
    v => { v.book.pages = {}; },
    v => { v.book.pages[0].page = 2; },
    v => { v.book.pages[0].page = 0; },
    v => { v.book.pages[0].page = 1000; },
    v => { v.book.pages[0].page = '1'; },
    v => { v.book.pages[0].page = 1.5; },
    v => { v.book.pages[0].title = []; },
    v => { v.book.pages[0].paragraphs = '문단'; },
    v => { v.book.pages[0].paragraphs = [null]; },
    v => { v.book.pages[0].choices[0].label = 1; },
    v => { v.book.pages[0].choices[0].to = '2'; },
    v => { v.book.pages[0].choices[0].to = 1000; },
    v => { v.book.pages[0].choices[0].set = null; },
    v => { v.book.pages[0].choices[1].need.min = '1'; },
    v => { v.book.pages[0].choices[1].need.min = Infinity; },
    v => { v.book.pages[0].choices[1].need = []; },
    v => { delete v.book.pages[0].choices[1].need.name; },
    v => { v.book.pages[2].ending = null; },
    v => { delete v.book.pages[2]; },
  ]) {
    const input = draft();
    mutate(input);
    assert.throws(() => restoreDraft(input));
  }
  assert.throws(() => restoreDraft(null));
  assert.throws(() => restoreDraft([]));
});

test('외부 삽화·잘못된 삽화 키를 거부하고 쓰인 JPEG 자료만 반환함', () => {
  const input = draft();
  for (const invalid of [
    'https://example.test/portrait.jpg',
    'data:image/svg+xml,<svg></svg>',
    'javascript:alert(1)',
    'data:image/jpeg;base64,AAA\n',
    null,
  ]) {
    input.images['art-own'] = invalid;
    assert.throws(() => restoreDraft(input));
  }
  input.images['art-own'] = image;
  input.images.plain = 'https://example.test/evil';
  input.images['art-unused'] = 'data:image/jpeg;base64,AA==';
  assert.deepEqual(restoreDraft(input).images, { 'art-own': image });
  input.book.pages[0].scene = 'art-" onclick="alert(1)';
  assert.throws(() => restoreDraft(input));
  input.book.pages[0].scene = 'constructor';
  assert.throws(() => restoreDraft(input));
  input.book.pages[0].scene = 'art-missing';
  assert.throws(() => restoreDraft(input));
  input.book.pages[0].scene = 'plain';
  delete input.images['art-own'];
  assert.throws(() => restoreDraft(input));
});

test('완성 원고와 빈 삽화 목록을 사용하는 원고도 복원함', () => {
  const volume = {
    title: '내 책', genre: '동화', author: '나',
    book: {
      id: 'user-book', version: '1', start: 1,
      pages: [page(1, [], { title: '처음이자 끝', paragraphs: ['이야기가 끝났다.'], ending: '다음에 만나요.' })],
    },
  };
  assert.deepEqual(restoreDraft(volume), checked(volume));
});
