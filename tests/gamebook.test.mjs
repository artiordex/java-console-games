// 파일명: gamebook.test.mjs
// 경로: tests/gamebook.test.mjs
// 목적: 게임북의 분기, 조건 조합과 번호 선택의 결정성을 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import { replay, validateBook } from '../target/ts/studio/gamebook.js';

function page(number, choices, extra = {}) {
  return {
    page: number,
    title: `${number}쪽`,
    paragraphs: ['어느 길로 갈까?'],
    scene: 'hill',
    choices,
    ...extra,
  };
}

function choice(to, extra = {}) {
  return { label: `${to}쪽으로 이동한다`, to, ...extra };
}

function ending(number) {
  return page(number, [], { ending: '그다음에는 어떤 일이 생길까?' });
}

// 두 경로 모두 24쪽에 도달하지만, 얻은 소지품에 따라 다른 선택지가 열림
function fixture() {
  return {
    id: 'letter',
    version: 'v1',
    start: 1,
    pages: [
      page(1, [choice(12, { set: 'letter' }), choice(19)]),
      page(12, [choice(24, { set: 'friend' })]),
      page(19, [choice(24)]),
      page(24, [choice(70), choice(85, { requires: 'letter' })]),
      ending(70),
      ending(85),
    ],
  };
}

test('같은 쪽에 도착해도 이전 선택에 따라 다음 선택지가 달라짐', () => {
  const book = validateBook(fixture());
  const early = replay(book, []);
  assert.deepEqual(early.path, [1]);
  assert.deepEqual(early.flags, []);
  assert.deepEqual(early.stats, []);
  assert.deepEqual(early.available.map((option) => option.to), [12, 19]);

  const withLetter = replay(book, [12, 24]);
  const withoutLetter = replay(book, [19, 24]);
  assert.deepEqual(withLetter.page, withoutLetter.page);
  assert.deepEqual(withLetter.flags, ['letter', 'friend']);
  assert.deepEqual(withLetter.path, [1, 12, 24]);
  assert.deepEqual(withLetter.available.map((option) => option.to), [70, 85]);
  assert.deepEqual(withoutLetter.flags, []);
  assert.deepEqual(withoutLetter.path, [1, 19, 24]);
  assert.deepEqual(withoutLetter.available.map((option) => option.to), [70]);
  assert.equal(replay(book, [12, 24, 85]).page.page, 85);
  assert.deepEqual(replay(book, [12, 24, 85]).available, []);
  assert.equal(replay(book, [19, 24, 70]).page.page, 70);
});

test('책의 필드와 선택 기록을 엄격하게 검사하고 잘못된 이동을 거부함', () => {
  const book = fixture();
  for (const path of [
    [1],
    [24],
    [19, 24, 85],
    [12, 24, 85, 70],
    [12, 24, 70, 85],
    ['12'],
    [NaN],
    [12.5],
    [1000],
    Array(1).concat(24),
    null,
    '12',
  ]) {
    assert.throws(() => replay(book, path));
  }
  for (const mutate of [
    (b) => { b.pages[0].page = '1'; },
    (b) => { b.pages[0].page = 0; },
    (b) => { b.pages[0].page = 1000; },
    (b) => { b.pages[0].title = ' '; },
    (b) => { b.pages[0].scene = 'bad name'; },
    (b) => { b.pages[0].scene = 'hill\n'; },
    (b) => { b.pages[0].activity = 'draw'; },
    (b) => { b.pages[0].paragraphs = []; },
    (b) => { b.pages[0].paragraphs = ['안녕\u0000']; },
    (b) => { b.pages[0].choices[0].set = undefined; },
    (b) => { b.pages[0].choices[0].label = 7; },
    (b) => { b.pages[0].choices[0].to = -1; },
    (b) => { b.pages[0].choices[0].unknown = true; },
    (b) => { b.pages[0].choices.push(choice(12)); },
    (b) => { b.pages[0].choices = []; },
    (b) => { b.pages[0].ending = '끝날까?'; },
    (b) => { b.pages[4].ending = ' '; },
    (b) => { delete b.pages[4].ending; },
    (b) => { b.pages[4].choices = [choice(85)]; },
    (b) => { b.pages[4].page = 85; },
    (b) => { b.start = 99; },
    (b) => { b.version = ''; },
    (b) => { b.unknown = true; },
    (b) => { delete b.pages[1]; },
    (b) => { b.pages = {}; },
  ]) {
    const invalid = fixture();
    mutate(invalid);
    assert.throws(() => validateBook(invalid));
    assert.throws(() => replay(invalid, []));
  }
});

test('모든 페이지와 선택지가 실제로 열리고 끝까지 진행할 수 있어야 함', () => {
  const book = fixture();
  book.pages[0].choices[0].to = 999;
  assert.throws(() => validateBook(book), /이동 대상/);

  const cycle = fixture();
  cycle.pages[2].choices[0].to = 1;
  assert.throws(() => validateBook(cycle), /순환/);

  const unreachable = fixture();
  unreachable.pages.push(ending(999));
  assert.throws(() => validateBook(unreachable), /도달할 수 없는/);

  const missingFlag = fixture();
  missingFlag.pages[3].choices[1].requires = 'lost';
  assert.throws(() => validateBook(missingFlag), /획득할 수 없는 조건/);

  const hiddenEnding = fixture();
  hiddenEnding.pages[0].choices[1].set = 'shortcut';
  hiddenEnding.pages[1].choices.push(choice(85, { requires: 'shortcut' }));
  assert.throws(() => validateBook(hiddenEnding), /열리지 않는 선택지/);

  const deadEnd = fixture();
  deadEnd.pages[3].choices[0].requires = 'friend';
  // 편지가 없는 19쪽 경로는 24쪽에서 진행할 수 없음
  assert.throws(() => validateBook(deadEnd), /결말에 닿지 못하는/);
});

function numericFixture() {
  const letter = '파란 열쇠';
  const friendship = '친구 호감도';
  return {
    id: 'numeric',
    version: 'v1',
    start: 1,
    pages: [
      page(1, [
        choice(2, { set: letter, gain: friendship }),
        choice(3, { gain: friendship }),
        choice(4, { set: letter }),
      ]),
      page(2, [choice(5, { gain: friendship })]),
      page(3, [choice(5, { gain: friendship })]),
      page(4, [choice(5)]),
      page(5, [choice(6, { gain: '용기' }), choice(7)]),
      page(6, [choice(8, { gain: friendship })]),
      page(7, [choice(8)]),
      page(8, [
        choice(40),
        choice(41, { requires: letter, need: { name: friendship, min: 2 } }),
        choice(42, { need: { name: friendship, min: 3 } }),
        choice(43, { need: { name: '용기', min: 1 } }),
        choice(44, { gain: friendship, need: { name: friendship, min: 1 } }),
      ]),
      page(40, [], { ending: '친구와 함께 집으로 돌아왔다.' }),
      ending(41),
      ending(42),
      ending(43),
      ending(44),
    ],
  };
}

test('한글 상태 이름을 쓰고 누적 수치와 획득 조건을 함께 적용함', () => {
  const book = validateBook(numericFixture());
  const destinations = (path) => replay(book, path).available.map((option) => option.to);
  const state = replay(book, [2, 5, 6, 8]);
  assert.deepEqual(state.flags, ['파란 열쇠']);
  assert.deepEqual(state.stats, [{ name: '친구 호감도', value: 3 }, { name: '용기', value: 1 }]);
  assert.deepEqual(destinations([2, 5, 6, 8]), [40, 41, 42, 43, 44]);
  assert.deepEqual(destinations([2, 5, 7, 8]), [40, 41, 44]);
  assert.deepEqual(destinations([3, 5, 6, 8]), [40, 42, 43, 44]);
  assert.deepEqual(destinations([4, 5, 7, 8]), [40]);
  assert.deepEqual(destinations([4, 5, 6, 8]), [40, 43, 44]);
  for (const path of [
    [3, 5, 6, 8, 41],
    [4, 5, 7, 8, 41],
    [4, 5, 7, 8, 44],
    [2, 5, 7, 8, 42],
  ]) {
    assert.throws(() => replay(book, path));
  }
  assert.deepEqual(replay(book, [2, 5, 6, 8, 44]).stats, [
    { name: '친구 호감도', value: 4 },
    { name: '용기', value: 1 },
  ]);
  assert.deepEqual(replay(book, []).stats, []);
  assert.equal(replay(book, [4, 5, 7, 8, 40]).page.ending, '친구와 함께 집으로 돌아왔다.');
  state.stats[0].value = 77;
  assert.equal(replay(book, [2, 5, 6, 8]).stats[0].value, 3);
  state.available[1].need.min = 9;
  assert.equal(replay(book, [2, 5, 6, 8]).available[1].need.min, 2);
});

test('잘못된 누적 수치와 끝까지 도달할 수 없는 수치 분기를 거부함', () => {
  for (const mutate of [
    (b) => { b.pages[0].choices[0].gain = undefined; },
    (b) => { b.pages[0].choices[0].gain = ' 호감도'; },
    (b) => { b.pages[0].choices[0].gain = '호감도 '; },
    (b) => { b.pages[0].choices[0].gain = '호감\n도'; },
    (b) => { b.pages[0].choices[0].set = '<열쇠>'; },
    (b) => { b.pages[7].choices[1].requires = '파란 열쇠 '; },
    (b) => { b.pages[7].choices[1].need.name = ''; },
    (b) => { b.pages[7].choices[1].need.min = 0; },
    (b) => { b.pages[7].choices[1].need.min = 999; },
    (b) => { b.pages[7].choices[1].need.min = -1; },
    (b) => { b.pages[7].choices[1].need.min = 1.5; },
    (b) => { b.pages[7].choices[1].need.min = NaN; },
    (b) => { b.pages[7].choices[1].need.min = '2'; },
    (b) => { b.pages[7].choices[1].need.extra = 2; },
    (b) => { b.pages[7].choices[1].need = {}; },
    (b) => { b.pages[7].choices[1].need = null; },
  ]) {
    const book = numericFixture();
    mutate(book);
    assert.throws(() => validateBook(book));
  }
  const missing = numericFixture();
  missing.pages[7].choices[1].need.name = '없는 수치';
  assert.throws(() => validateBook(missing), /획득할 수 없는 수치/);

  const neverEnough = numericFixture();
  neverEnough.pages[7].choices[2].need.min = 4;
  assert.throws(() => validateBook(neverEnough), /도달할 수 없는/);

  const hidden = numericFixture();
  hidden.pages[6].choices.push(choice(42, { need: { name: '친구 호감도', min: 4 } }));
  assert.throws(() => validateBook(hidden), /열리지 않는 선택지/);

  const noWayOut = numericFixture();
  noWayOut.pages[7].choices.shift();
  assert.throws(() => validateBook(noWayOut), /결말에 닿지 못하는/);

  const needBeforeGain = numericFixture();
  needBeforeGain.pages[7].choices[4].need = { name: '자기 자신', min: 1 };
  needBeforeGain.pages[7].choices[4].gain = '자기 자신';
  assert.throws(() => validateBook(needBeforeGain), /도달할 수 없는/);
});

test('검증 시 필요한 수치만 최고 임계값까지 보존하고 재생 시 실제 수치를 유지함', () => {
  const pages = [];
  const count = 15;
  const gate = count * 4 + 1;
  const names = Array.from({ length: count }, (_, index) => `우정 ${index}`);
  for (let index = 0; index < count; index++) {
    const number = index + 1;
    pages.push(page(number, [choice(number + 1, { gain: names[index] })]));
  }
  const path = Array.from({ length: count }, (_, index) => index + 2);
  for (let index = 0; index < count; index++) {
    const number = count + 1 + index * 3;
    pages.push(page(number, [
      choice(number + 1, { gain: names[index] }),
      choice(number + 2, { gain: `추억 ${index}` }),
    ]));
    pages.push(page(number + 1, [choice(number + 3)]));
    pages.push(page(number + 2, [choice(number + 3)]));
    path.push(number + 1, number + 3);
  }
  pages.push(page(gate, names.map((name, index) => choice(gate + 1 + index, { need: { name, min: 1 } }))));
  for (let index = 0; index < count; index++) pages.push(ending(gate + 1 + index));
  // 선택지가 모두 열린 뒤의 수치 차이는 미래 경로 검증에 영향이 없음
  const book = validateBook({ id: 'capped', version: 'v1', start: 1, pages });
  const state = replay(book, path);
  assert.equal(state.page.page, gate);
  assert.equal(state.available.length, count);
  assert.deepEqual(state.stats, names.map((name) => ({ name, value: 2 })));
});

test('과도한 조건 상태의 탐색을 일정한 예산에서 종료함', () => {
  const pages = [];
  for (let index = 0; index < 15; index++) {
    const current = 3 * index + 1;
    pages.push(page(current, [
      choice(current + 1, { set: `flag-${index}` }),
      choice(current + 2),
    ]));
    pages.push(page(current + 1, [choice(current + 3)]));
    pages.push(page(current + 2, [choice(current + 3)]));
  }
  const gate = 46;
  pages.push(page(gate, [
    choice(gate + 1),
    ...Array.from({ length: 15 }, (_, index) => choice(gate + 2 + index, {
      requires: `flag-${index}`,
    })),
  ]));
  for (let number = 47; number <= 62; number++) pages.push(ending(number));
  assert.throws(() => validateBook({
    id: 'budget', version: 'v1', start: 1, pages,
  }), /상태가 검증 한도/);
  for (const page of pages) {
    for (const choice of page.choices) {
      if (choice.set !== undefined) {
        choice.gain = choice.set;
        delete choice.set;
      }
      if (choice.requires !== undefined) {
        choice.need = { name: choice.requires, min: 1 };
        delete choice.requires;
      }
    }
  }
  assert.throws(() => validateBook({
    id: 'budget-stats', version: 'v1', start: 1, pages,
  }), /상태가 검증 한도/);
});

test('선택 결과와 책 데이터를 외부 수정으로부터 분리해 동일한 입력을 재현함', () => {
  const input = fixture();
  const book = validateBook(input);
  const path = [12, 24];
  const expected = replay(book, path);
  const copy = replay(book, path);
  input.pages[3].choices[0].to = 999;
  input.pages[0].paragraphs.push('책을 수정한다.');
  copy.page.title = '다른 제목';
  copy.flags.push('other');
  copy.path.pop();
  copy.available[0].label = '다른 선택지';
  assert.deepEqual(path, [12, 24]);
  assert.deepEqual(replay(book, path), expected);
  assert.equal(JSON.stringify(replay(book, path)), JSON.stringify(expected));
});

test('상속한 필드, 계산된 속성, 배열 공백이 있는 입력을 거부함', () => {
  let reads = 0;
  const book = fixture();
  Object.defineProperty(book, 'id', {
    enumerable: true,
    get() { reads++; return 'letter'; },
  });
  assert.throws(() => validateBook(book));
  assert.equal(reads, 0);
  const inherited = Object.assign(Object.create({ id: 'letter' }), fixture());
  delete inherited.id;
  assert.throws(() => validateBook(inherited));
  const decorated = fixture();
  decorated.pages.extra = 'extra';
  assert.throws(() => validateBook(decorated));
  const sparse = fixture();
  delete sparse.pages[0].choices[0];
  assert.throws(() => validateBook(sparse));
});
