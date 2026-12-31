// 아이가 만든 동화의 갈래, 재생과 친구별 원고 보존을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const {
  newTale, appendPage, editPage, nextPages, pageAt, playTale, readTale, removeEnding,
} = await toy('my-tale');
const {
  change, createFamily, decodeFamily, decodeMemberParts, decodeMemberRecord, encodeDrawingRecord,
  encodeFamily, encodeMemberMetadata, encodeMemberRecord, FAMILY_KEY, incompleteMember, replayFamily,
} = await toy('family');
const { changedDrawings, copyIntoFreeSlots, restoreFriend, visitingFamily } = await toy('rescue');
const { openBook, openStoreBook } = await toy('saves');

const add = {
  type: 'add',
  ink: [{ color: '#225599', width: 8, points: [{ x: 50, y: 70 }, { x: 110, y: 140 }] }],
};
const progress = {
  version: 1,
  story: { book: 'little-star-1', choices: [7, 15], endings: [12, 9, 15] },
  path: { rules: 'star-trail-v1', level: 0, moves: ['right', 'right', 'up'], solved: [0], settled: true },
};
const hero = family => family.friends.find(member => member.id === family.active);
const routes = [
  [2, 4, 8], [2, 4, 9], [2, 5, 10], [2, 5, 11],
  [3, 6, 12], [3, 6, 13], [3, 7, 14], [3, 7, 15],
];

function story() {
  let tale = readTale({ ...newTale(), title: '빗방울의 여행' });
  tale = editPage(tale, 1, { line: '어디에 내릴까?' });
  tale = appendPage(tale, 1, 'leaf').tale;
  tale = appendPage(tale, 1, 'sky').tale;
  tale = editPage(tale, 2, { sign: '배를 타자', motion: 'spin' });
  tale = editPage(tale, 3, { line: '구름 친구를 만났어.', motion: 'dance' });
  tale = appendPage(tale, 2, 'home').tale;
  tale = appendPage(tale, 2, 'moon').tale;
  return editPage(tale, 5, { sign: '달빛으로', line: '달빛 속에서 춤을 춰!', motion: 'dance' });
}

function fullTale() {
  let tale = newTale();
  for (let parent = 1; parent <= 7; parent++) {
    tale = appendPage(tale, parent, 'leaf').tale;
    tale = appendPage(tale, parent, 'sky').tale;
  }
  return tale;
}

test('글 없이 만든 첫 장도 읽히고 여러 결말을 원하는 순서로 다시 읽을 수 있다', () => {
  const first = playTale(newTale(), []);
  assert.deepEqual(first.page.paragraphs, ['폴짝']);
  assert.equal(first.page.ending, '1쪽');
  assert.deepEqual(first.available, []);
  const tale = story();
  const saved = JSON.stringify(tale);
  assert.deepEqual(playTale(tale, []).available, [
    { label: '배를 타자', to: 2 }, { label: '구름 위', to: 3 },
  ]);
  const boat = playTale(tale, [2]);
  assert.deepEqual(boat.page.paragraphs, ['빙글']);
  assert.deepEqual(boat.available, [{ label: '우리 집', to: 4 }, { label: '달빛으로', to: 5 }]);
  for (const [route, place, line] of [
    [[2, 5], 'moon', '달빛 속에서 춤을 춰!'],
    [[3], 'sky', '구름 친구를 만났어.'],
    [[2, 4], 'home', '폴짝'],
    [[2, 5], 'moon', '달빛 속에서 춤을 춰!'],
  ]) {
    const result = playTale(tale, Object.freeze(route));
    assert.deepEqual(result.path, [1, ...route]);
    assert.equal(result.page.scene, place);
    assert.deepEqual(result.page.paragraphs, [line]);
    assert.equal(result.page.ending, route.at(-1) + '쪽');
    assert.deepEqual(result.available, []);
    assert.deepEqual(playTale(JSON.parse(saved), route), result);
  }
  assert.equal(JSON.stringify(tale), saved);
});

test('첫 쪽부터 15쪽까지 부모 주소와 두 갈래, 여덟 결말은 저장 순서와 무관하다', () => {
  const tale = fullTale();
  assert.deepEqual(tale.pages.map(page => page.no), Array.from({ length: 15 }, (_, i) => i + 1));
  const reversed = readTale({ ...tale, pages: [...tale.pages].reverse() });
  assert.deepEqual(reversed, tale);
  for (let no = 1; no <= 15; no++) {
    const children = no <= 7 ? [2 * no, 2 * no + 1] : [];
    assert.deepEqual(nextPages(reversed, no).map(page => page.no), children);
    assert.throws(() => appendPage(tale, no, 'dawn'));
    if (children.length) assert.throws(() => removeEnding(tale, no));
  }
  for (const route of routes) {
    for (let steps = 0; steps <= route.length; steps++) {
      const choices = route.slice(0, steps);
      const result = playTale(tale, choices);
      assert.deepEqual(result.path, [1, ...choices]);
      assert.equal(result.page.page, choices.at(-1) ?? 1);
      assert.equal(result.page.ending !== undefined, steps === 3);
      assert.deepEqual(result, playTale(reversed, choices));
    }
  }
});

test('끝 쪽만 지우고 빈 갈래에 다시 쓰면 다른 갈래의 주소와 내용은 그대로 남는다', () => {
  const original = story();
  const kept = playTale(original, [2, 5]);
  const withoutFour = removeEnding(original, 4);
  assert.deepEqual(playTale(withoutFour, [2, 5]), kept);
  assert.throws(() => playTale(withoutFour, [2, 4]));
  const replacement = appendPage(withoutFour, 2, 'dawn');
  assert.equal(replacement.no, 4);
  assert.equal(playTale(replacement.tale, [2, 4]).page.scene, 'dawn');
  assert.equal(playTale(original, [2, 4]).page.scene, 'home');
  assert.deepEqual(playTale(replacement.tale, [2, 5]), kept);
  const onlyTwo = removeEnding(withoutFour, 5);
  assert.equal(playTale(onlyTwo, [2]).page.ending, '2쪽');
  assert.deepEqual(playTale(removeEnding(onlyTwo, 2), [3]), playTale(original, [3]));
  assert.throws(() => removeEnding(newTale(), 1));
  assert.throws(() => appendPage(original, 3.5, 'home'));
  assert.throws(() => editPage(original, 15, { line: '없는 쪽' }));
  assert.throws(() => removeEnding(original, 15));
});

test('누락된 부모, 중복 쪽, 임의 이동과 잘못된 글·판본은 친구에게 저장되지 않는다', () => {
  const tale = story();
  const [root, left, right] = tale.pages;
  const family = replayFamily([add, { type: 'tale', tale }]);
  const original = encodeFamily(family);
  const badPages = [
    [], [left], [root, left, left], [root, right, { ...left, no: 4 }],
    [root, { ...left, no: 16 }], [root, { ...left, no: 2.5 }], [root, { ...left, no: '2' }],
    [{ ...root, sign: '첫 쪽에는 표지판이 없음' }], [{ ...root, extra: true }],
    [{ ...root, motion: 'toString' }], [{ ...root, place: '__proto__' }],
    [{ ...root, line: '가'.repeat(49) }], [root, { ...left, sign: '나'.repeat(15) }],
    [{ ...root, line: '\ud800' }], [root, { ...left, sign: '금지\n문자' }],
    Object.assign([root], { extra: 1 }), [root, , right],
  ];
  for (const invalid of [
    null, { ...tale, version: 2 }, { ...tale, title: '가'.repeat(21) }, { ...tale, title: '\0' },
    { ...tale, title: 0 }, { ...tale, unknown: true }, ...badPages.map(pages => ({ ...tale, pages })),
  ]) {
    assert.throws(() => readTale(invalid));
    assert.throws(() => change(family, { type: 'tale', tale: invalid }));
  }
  for (const route of [[1], [5], [3, 5], [2, 3], [2, 4, 5], [2, '4'], [2, NaN], Array(1)]) {
    assert.throws(() => playTale(tale, route));
  }
  assert.equal(encodeFamily(family), original);
});

test('불러온 원고와 선택 경로는 접근자를 실행하지 않고 원본과 분리한다', () => {
  const input = structuredClone(story());
  const copy = readTale(input);
  input.pages[0].line = '외부 변경';
  input.pages.pop();
  assert.equal(pageAt(copy, 1).line, '어디에 내릴까?');
  assert.throws(() => { copy.pages[0].line = '변경'; }, TypeError);
  assert.throws(() => { copy.pages.pop(); }, TypeError);
  assert.throws(() => { copy.title = '변경'; }, TypeError);
  let reads = 0;
  function getter(target, key) {
    return Object.defineProperty(target, key, { enumerable: true, get() { reads++; return 2; } });
  }
  assert.throws(() => readTale(getter(structuredClone(copy), 'version')));
  assert.throws(() => readTale({ ...copy, pages: getter([copy.pages[0]], 0) }));
  assert.throws(() => readTale({ ...copy, pages: [getter({ ...copy.pages[0] }, 'line')] }));
  assert.throws(() => playTale(copy, getter([2], 0)));
  assert.equal(reads, 0);
});

test('이름·돌봄·그림·춤·방·모험을 바꿔도 매 단계의 저장과 재생이 일치한다', () => {
  const tale = story();
  const actions = [
    add, { type: 'tale', tale }, { type: 'name', name: '몽글이' }, { type: 'care', kind: 'hug' },
    { type: 'draw', ink: [{ ...add.ink[0], color: '#8844cc' }] },
    { type: 'teach', dance: [{ x: 0, y: 0, angle: 0 }, { x: 13.55, y: -8.75, angle: 12 }] },
    { type: 'turn' }, { type: 'progress', progress }, { type: 'name', name: '보라비' },
    { type: 'care', kind: 'snack' }, { type: 'care', kind: 'play' },
  ];
  let family = createFamily();
  for (const [index, action] of actions.entries()) {
    family = change(family, action);
    const repeated = replayFamily(structuredClone(actions.slice(0, index + 1)));
    assert.deepEqual(family, repeated, (index + 1) + '번째 동작 ' + action.type);
    assert.equal(encodeFamily(family), encodeFamily(repeated));
    assert.deepEqual(decodeFamily(encodeFamily(family)), family);
    if (index) assert.deepEqual(hero(family).tale, tale);
  }
  assert.deepEqual(hero(family).progress, progress);
  assert.equal(change(family, { type: 'tale', tale: structuredClone(tale) }), family);
  const edited = change(family, { type: 'tale', tale: editPage(tale, 3, { line: '별이 반짝!' }) });
  assert.deepEqual(hero(edited).progress, progress);
  assert.deepEqual(playTale(hero(edited).tale, [2, 5]), playTale(tale, [2, 5]));
  assert.equal(playTale(hero(edited).tale, [3]).page.paragraphs[0], '별이 반짝!');
});

test('처음 쓴 동화를 되돌리면 선택한 친구의 원고만 사라지고 같은 입력으로 재생된다', () => {
  const start = [add, { type: 'tale', tale: story() }, add, { type: 'name', name: '보리' },
    { type: 'care', kind: 'play' }, { type: 'progress', progress }];
  const before = replayFamily(start);
  const write = { type: 'tale', tale: fullTale() };
  const undo = { type: 'clear-tale' };
  const after = change(before, write);
  const restored = change(after, undo);
  assert.deepEqual(restored, before);
  assert.ok(!Object.hasOwn(hero(restored), 'tale'));
  assert.equal(hero(restored).ink, hero(before).ink);
  assert.equal(hero(after).tale.pages.length, 15);
  assert.equal(change(restored, undo), restored);
  assert.equal(encodeFamily(replayFamily([...start, write, undo, undo])), encodeFamily(before));
  assert.deepEqual(decodeFamily(encodeFamily(restored)), before);

  let accessed = false;
  const invalid = Object.defineProperty({ ...undo }, 'tale', {
    get() { accessed = true; return story(); }, enumerable: true,
  });
  for (const item of [invalid, { ...undo, id: 1 }, { ...undo, [Symbol('later')]: true }]) {
    assert.throws(() => change(after, item));
    assert.throws(() => replayFamily([...start, write, item]));
  }
  assert.equal(accessed, false);
  assert.equal(hero(after).tale.pages.length, 15);
});

test('삭제 뒤 같은 그림으로 번호를 재사용해도 복원한 원고는 원래 친구에게만 돌아간다', () => {
  const before = replayFamily([add, add, { type: 'name', name: '하늘' },
    { type: 'tale', tale: story() }, { type: 'progress', progress }]);
  const backup = encodeMemberRecord(hero(before));
  const slot = { room: before.room, member: decodeMemberRecord(backup, before.room) };
  const left = change(before, { type: 'remove', id: 2 });
  assert.deepEqual(restoreFriend(left, slot), before);
  assert.deepEqual(restoreFriend(change(left, { type: 'turn' }), slot), change(before, { type: 'turn' }));
  const reused = change(left, add);
  assert.equal(reused.active, 2);
  assert.equal(hero(reused).tale, undefined);
  const other = change(reused, { type: 'tale', tale: editPage(newTale(), 1, { line: '다른 이야기' }) });
  const restored = decodeFamily(encodeFamily(restoreFriend(other, slot)));
  assert.deepEqual(restored.friends.slice(0, 3), other.friends);
  assert.equal(restored.active, 3);
  assert.equal(hero(restored).name, '하늘');
  assert.deepEqual(hero(restored).tale, story());
  assert.deepEqual(hero(restored).progress, progress);
  assert.deepEqual(playTale(hero(restored).tale, [2, 5]), playTale(hero(before).tale, [2, 5]));
});

test('원고만 다르게 편집한 두 창은 두 동화를 각각 보관하고 빌려주기에는 글을 넘기지 않는다', () => {
  const base = replayFamily([add, { type: 'tale', tale: story() },
    { type: 'name', name: '별빛' }, { type: 'progress', progress }]);
  const write = line => change(base, {
    type: 'tale', tale: editPage(hero(base).tale, 5, { line }),
  });
  const latest = write('새 친구를 만났어');
  const mine = write('종이배를 띄웠어');
  const changed = changedDrawings(base, mine);
  assert.deepEqual(changed, [hero(mine)]);
  const both = decodeFamily(encodeFamily(copyIntoFreeSlots(latest, changed)));
  assert.deepEqual(both.friends.slice(0, 2), latest.friends);
  assert.equal(both.active, 2);
  assert.deepEqual(hero(both).tale, hero(mine).tale);
  assert.equal(playTale(both.friends[1].tale, [2, 5]).page.paragraphs[0], '새 친구를 만났어');
  assert.equal(playTale(both.friends[2].tale, [2, 5]).page.paragraphs[0], '종이배를 띄웠어');
  const guest = visitingFamily(both);
  assert.equal(guest.friends.length, 2);
  assert.deepEqual(hero(guest).ink, hero(mine).ink);
  assert.deepEqual(hero(guest).dance, hero(mine).dance);
  for (const key of ['tale', 'progress', 'name']) {
    assert.ok(guest.friends.every(friend => !Object.hasOwn(friend, key)));
  }
  assert.ok(!encodeFamily(guest).includes('빗방울의 여행'));
});

test('최대 15쪽의 긴 원고와 201틱 춤·2만 점 그림·기존 진도를 한 친구에 함께 저장한다', () => {
  // 따옴표와 역슬래시는 저장할 때 길이가 늘어나며, 이모지는 두 코드 단위를 쓴다.
  const tale = readTale({
    ...fullTale(), title: '🌙'.repeat(10),
    pages: fullTale().pages.map(page => ({
      ...page, motion: 'dance', line: '"\\'.repeat(24), sign: page.no === 1 ? '' : '"'.repeat(14),
    })),
  });
  const ink = Array.from({ length: 5 }, (_, stroke) => ({
    color: '#76acef', width: 40,
    points: Array.from({ length: 4000 }, (_, point) => ({ x: 400 - point / 100, y: 400 - stroke })),
  }));
  const dance = Array.from({ length: 201 }, (_, tick) => tick
    ? { x: -1024, y: -462, angle: -360 } : { x: 0, y: 0, angle: 0 });
  const family = replayFamily([
    { type: 'add', ink }, { type: 'name', name: '가나다라마바사아' }, { type: 'teach', dance },
    { type: 'tale', tale }, { type: 'progress', progress },
  ]);
  const member = hero(family);
  assert.deepEqual(member.dance, dance);
  assert.deepEqual(member.tale, tale);
  const packed = encodeMemberRecord(member);
  const meta = encodeMemberMetadata(member);
  const drawing = encodeDrawingRecord(member);
  assert.deepEqual(decodeMemberParts(meta, drawing, family.room), member);
  assert.equal(encodeMemberRecord(decodeMemberRecord(packed, family.room)), packed);
  assert.equal(encodeFamily(decodeFamily(encodeFamily(family))), encodeFamily(family));
  assert.throws(() => change(family, { type: 'teach', dance: [...dance, dance[0]] }));
  assert.throws(() => change(family, { type: 'draw', ink: [...ink, add.ink[0]] }));
});

test('100번째 친구도 자기 원고를 되찾고 101번째 친구를 거절한 뒤 원본이 일치한다', () => {
  const actions = [];
  for (let id = 1; id <= 100; ++id) {
    actions.push(add, { type: 'tale', tale: { ...story(), title: id + '번째 이야기' } });
  }
  const family = replayFamily(actions);
  const raw = encodeFamily(family);
  const full = decodeFamily(raw);
  assert.equal(full.active, 100);
  assert.equal(full.friends[0].tale, undefined);
  for (let id = 1; id <= 100; ++id) {
    const member = hero(change(full, { type: 'select', id }));
    assert.equal(member.tale.title, id + '번째 이야기');
    assert.equal(playTale(member.tale, [2, 5]).page.ending, '5쪽');
  }
  assert.throws(() => change(full, add));
  assert.throws(() => copyIntoFreeSlots(full, [hero(full)]));
  assert.equal(encodeFamily(full), raw);
});

test('다른 판본과 손상된 원고는 온전한 그림·진도와 함께 읽기 전용으로 열고 이전하지 않는다', async () => {
  const original = replayFamily([add, { type: 'tale', tale: story() }, { type: 'progress', progress }]);
  for (const tale of [{ ...story(), version: 2 }, { ...story(), pages: [] }]) {
    const source = JSON.parse(encodeFamily(original));
    source.friends[1].tale = tale;
    const raw = JSON.stringify(source);
    const local = new Map([[FAMILY_KEY, raw]]);
    const storage = () => ({
      getItem: key => local.get(key) ?? null,
      setItem: (key, value) => local.set(key, value),
    });
    const issues = [];
    let writes = 0;
    const emptyStore = { read: async () => null, write: async () => { writes++; return null; } };
    const fallback = openBook(storage, issue => issues.push(issue));
    const migration = await openStoreBook(storage, emptyStore, issue => issues.push(issue));
    for (const book of [fallback, migration]) {
      const member = hero(book.initial);
      assert.equal(book.readOnly, true);
      assert.ok(incompleteMember(member));
      assert.equal(member.tale, undefined);
      assert.deepEqual(member.ink, hero(original).ink);
      assert.deepEqual(member.progress, progress);
      assert.equal(await book.save(change(book.initial, { type: 'turn' })), false);
    }
    assert.deepEqual(issues, ['unreadable', 'unreadable']);
    assert.deepEqual([...local], [[FAMILY_KEY, raw]]);
    assert.equal(writes, 0);
  }
});
