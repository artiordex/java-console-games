// 파일명: book-story.test.mjs
// 경로: tests/book-story.test.mjs
// 목적: 서재의 원본 책, 조건별 이동, 판본 재현과 원고·기록 검증을 확인함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import { replay, validateBook } from '../target/ts/studio/gamebook.js';
import { originals } from '../target/ts/studio/book/catalog.js';
import { windPost } from '../target/ts/studio/book/story.js';
import { checked, emptyLog, readLog, renumber } from '../target/ts/studio/book/model.js';

function destinations(state) {
  return state.available.map(choice => choice.to);
}

function follow(choices) {
  return replay(windPost, choices);
}

test('이전에 만난 친구와 함께 나눈 인사에 따라 동화의 선택지가 달라짐', () => {
  assert.deepEqual(destinations(follow([])), [12, 27]);
  const paths = [
    { path: [12, 36], flags: ['메아리'], endings: [68] },
    { path: [27, 36], flags: ['도토리'], endings: [72] },
    { path: [12, 20, 36], flags: ['메아리', '둘만의 인사'], endings: [68, 85] },
    { path: [27, 20, 36], flags: ['도토리', '둘만의 인사'], endings: [72, 85] },
  ];
  for (const { path, flags, endings } of paths) {
    const fork = follow(path);
    assert.deepEqual(fork.flags, flags);
    assert.deepEqual(destinations(fork), [47, 51, 54]);
    for (const [next, scene, ending] of [
      [47, 'cloud', 61],
      [51, 'door', 76],
      [54, 'night', 90],
    ]) {
      const state = follow([...path, next]);
      assert.equal(state.page.scene, scene);
      assert.deepEqual(state.flags, flags);
      assert.deepEqual(destinations(state), [ending, ...endings]);
      for (const target of [ending, ...endings]) {
        const terminal = follow([...path, next, target]);
        assert.equal(terminal.page.page, target);
        assert.ok(terminal.page.ending);
        assert.deepEqual(terminal.available, []);
      }
    }
  }

  const previous = follow([12, 20, 36, 47]);
  const next = follow([27, 36, 47]);
  assert.deepEqual(next.flags, ['도토리']);
  assert.deepEqual(destinations(next), [61, 72]);
  assert.throws(() => follow([27, 36, 47, 68]));
  assert.throws(() => follow([27, 36, 47, 85]));
  assert.throws(() => follow([12, 36, 54, 72]));
  assert.deepEqual(follow([]).flags, []);
  assert.deepEqual(follow([12, 20, 36, 47]), previous);
});

test('추리와 신뢰 수치 및 단서가 같은 쪽수에서도 서로 다른 길을 열어 줌', () => {
  const mystery = originals.find(volume => volume.book.id === 'midnight').book;
  const deduction = replay(mystery, [9, 23]);
  const key = replay(mystery, [14, 23]);
  assert.deepEqual(deduction.flags, ['운행 일지']);
  assert.deepEqual(deduction.stats, [{ name: '추리', value: 2 }]);
  assert.deepEqual(destinations(deduction), [40, 58]);
  assert.deepEqual(key.flags, ['태엽 열쇠']);
  assert.deepEqual(key.stats, [{ name: '추리', value: 1 }]);
  assert.deepEqual(destinations(key), [40, 72]);
  assert.throws(() => replay(mystery, [14, 23, 58]));
  assert.throws(() => replay(mystery, [9, 23, 72]));

  const adventure = originals.find(volume => volume.book.id === 'whale-song').book;
  const trust = replay(adventure, [7, 26]);
  const shell = replay(adventure, [18, 26]);
  assert.deepEqual(trust.stats, [{ name: '이솔의 신뢰', value: 2 }]);
  assert.deepEqual(destinations(trust), [35, 64]);
  assert.deepEqual(shell.flags, ['유리 조개']);
  assert.deepEqual(shell.stats, [{ name: '이솔의 신뢰', value: 1 }]);
  assert.deepEqual(destinations(shell), [35, 49]);
  assert.throws(() => replay(adventure, [7, 26, 49]));
  assert.throws(() => replay(adventure, [18, 26, 64]));
});

test('서재의 원본 세 책 모두 모든 실제 경로와 결말을 같은 판본으로 재현함', () => {
  const expected = {
    midnight: { endings: [40, 58, 72, 86], paths: 8 },
    'whale-song': { endings: [35, 49, 64], paths: 6 },
    'wind-post': { endings: [61, 68, 72, 76, 85, 90], paths: 32 },
  };
  assert.deepEqual(originals.map(volume => volume.book.id), Object.keys(expected));
  for (const volume of originals) {
    const { book } = checked(volume);
    const edition = checked(JSON.parse(JSON.stringify(volume))).book;
    assert.equal(edition.version, book.version);
    const visited = new Set();
    const endings = new Set();
    const paths = [[]];
    let terminalPaths = 0;
    for (const path of paths) {
      const state = replay(book, path);
      assert.deepEqual(state.path, [book.start, ...path]);
      assert.deepEqual(replay(edition, path), state);
      visited.add(state.page.page);
      if (state.page.ending !== undefined) {
        assert.deepEqual(state.available, []);
        terminalPaths++;
        endings.add(state.page.page);
        const log = { ...emptyLog(book), route: path, endings: [path] };
        assert.deepEqual(readLog(edition, log), log);
      } else {
        for (const choice of state.available) paths.push([...path, choice.to]);
      }
    }
    assert.deepEqual([...visited].sort((a, b) => a - b),
      book.pages.map(page => page.page).sort((a, b) => a - b));
    assert.deepEqual([...endings].sort((a, b) => a - b), expected[book.id].endings);
    assert.equal(terminalPaths, expected[book.id].paths);
  }
});

test('쪽수 변경 시 시작 쪽과 모든 진입 링크를 갱신하고 번호 충돌을 거부함', () => {
  const book = structuredClone(windPost);
  renumber(book, 36, 136);
  assert.equal(book.pages.filter(page => page.choices.some(choice => choice.to === 136)).length, 3);
  assert.ok(book.pages.every(page => page.choices.every(choice => choice.to !== 36)));
  renumber(book, 1, 101);
  assert.equal(book.start, 101);
  const updated = validateBook(book);
  const state = replay(updated, [12, 20, 136, 47, 85]);
  assert.deepEqual(state.path, [101, 12, 20, 136, 47, 85]);
  assert.deepEqual(state.flags, ['메아리', '둘만의 인사']);
  const snapshot = structuredClone(book);
  assert.throws(() => renumber(book, 136, 47), /이미/);
  assert.throws(() => renumber(book, 136, 0), /쪽수/);
  assert.deepEqual(book, snapshot);
  assert.equal(windPost.start, 1);
});

test('읽기 기록은 같은 판본의 실제로 선택할 수 있는 길과 결말만 복원함', () => {
  const validPath = [12, 20, 36, 47, 85];
  const lockedPath = [27, 36, 47, 85];
  const intermediatePath = [27, 36, 47];
  const log = {
    version: windPost.version,
    route: lockedPath,
    bookmarks: [intermediatePath, lockedPath, [999], null],
    endings: [validPath, intermediatePath, lockedPath],
    notes: { 85: '그 뒤에 별을 만났어요', 36: '결말 아닌 쪽', 61: '가'.repeat(601), 72: 7 },
  };
  assert.deepEqual(readLog(windPost, { ...log, version: 'different' }), emptyLog(windPost));
  assert.deepEqual(readLog(windPost, log), {
    ...emptyLog(windPost),
    bookmarks: [intermediatePath],
    endings: [validPath],
    notes: { 85: '그 뒤에 별을 만났어요' },
  });
  assert.deepEqual(readLog(windPost, { ...log, route: intermediatePath }).route, intermediatePath);
});

test('사용자 삽화는 원고에 실제 존재하는 JPEG 데이터 참조만 허용함', () => {
  const source = originals.find(volume => volume.book.id === 'wind-post');
  const custom = structuredClone(source);
  const image = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAQL/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwC9AQX/2Q==';
  custom.book.pages[0].scene = 'art-cover';
  custom.book.pages[1].scene = 'art-cover';
  custom.images = { 'art-cover': image, 'art-unused': image, hill: image };
  assert.deepEqual(checked(custom).images, { 'art-cover': image });

  for (const images of [
    {},
    { 'art-cover': 'https://example.test/cover.jpg' },
    { 'art-cover': 'data:image/svg+xml;base64,AA==' },
    { 'art-cover': 'data:image/jpeg;base64,not!base64' },
  ]) {
    assert.throws(() => checked({ ...custom, images }), /삽화/);
  }
  const unknownScene = structuredClone(source);
  unknownScene.book.pages[0].scene = 'not-in-scenes';
  assert.throws(() => checked(unknownScene), /삽화/);
});
