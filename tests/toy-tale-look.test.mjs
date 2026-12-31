import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const {
  appendPage, editPage, newTale, pageAt, playTale, readCompanion, readTale, recast,
  removeEnding, setDuet, setPageLook, setPageReply,
} = await toy('my-tale');
const { change, createFamily, growth } = await toy('family');

const looks = ['baby', 'bud', 'snack', 'hug', 'play'];
const companion = readCompanion({ version: 1, drawing: '[]' });
const drawing = [{ color: '#438ec4', width: 8, points: [{ x: 70, y: 90 }, { x: 210, y: 230 }] }];

function fullTale() {
  let tale = newTale();
  for (let parent = 1; parent <= 7; parent++) {
    tale = appendPage(tale, parent, 'leaf').tale;
    tale = appendPage(tale, parent, 'sky').tale;
  }
  return tale;
}

test('각 상상 모습만 저장하고 undefined는 기본 모습으로 optional look 키를 지운다', () => {
  let tale = newTale();
  for (const look of looks) {
    const previous = pageAt(tale, 1).look;
    const changed = setPageLook(tale, 1, look);
    assert.equal(pageAt(changed, 1).look, look);
    assert.equal(pageAt(tale, 1).look, previous);
    tale = changed;
  }
  const unchanged = setPageLook(tale, 1, 'play');
  assert.strictEqual(unchanged, tale);
  assert.equal(Object.isFrozen(pageAt(tale, 1)), true);

  const cleared = setPageLook(tale, 1, undefined);
  assert.equal(Object.hasOwn(pageAt(cleared, 1), 'look'), false);
  assert.equal(pageAt(tale, 1).look, 'play');
  assert.strictEqual(setPageLook(cleared, 1, undefined), cleared);
});

test('페이지 모양은 대화·짝꿍·짝꿍 그림 교체·짝꿍 제거 뒤에도 독립 유지한다', () => {
  let tale = appendPage(newTale(), 1, 'leaf').tale;
  tale = setPageLook(tale, 2, 'bud');
  tale = editPage(tale, 2, { line: '친구를 만났어.' });
  tale = setDuet(tale, 2, 'meet', companion);
  tale = setPageReply(tale, 2, '안녕!');
  assert.equal(pageAt(tale, 2).look, 'bud');

  const switched = setDuet(tale, 2, 'flip');
  assert.equal(pageAt(switched, 2).look, 'bud');
  assert.equal(pageAt(switched, 2).reply, '안녕!');
  const recastTale = recast(switched, readCompanion({ version: 1, drawing: '[]' }));
  assert.equal(pageAt(recastTale, 2).look, 'bud');

  const detached = setDuet(recastTale, 2, null);
  assert.equal(pageAt(detached, 2).duet, undefined);
  assert.equal(Object.hasOwn(pageAt(detached, 2), 'reply'), false);
  assert.equal(pageAt(detached, 2).look, 'bud');
  const restored = setDuet(detached, 2, 'meet', companion);
  assert.equal(pageAt(restored, 2).look, 'bud');
  assert.equal(Object.hasOwn(pageAt(restored, 2), 'reply'), false);
});

test('상상 성장 모습은 방의 실제 돌봄과 성장 단계에 손대지 않는다', () => {
  let family = change(createFamily(), { type: 'add', ink: drawing });
  family = change(family, { type: 'care', kind: 'snack' });
  family = change(family, { type: 'care', kind: 'hug' });
  const before = family.friends.find(member => member.id === family.active);
  const actualCare = before.care;
  const actualGrowth = growth(actualCare);

  const tale = setPageLook(newTale(), 1, 'play');
  const withStory = change(family, { type: 'tale', tale });
  const after = withStory.friends.find(member => member.id === family.active);
  assert.equal(pageAt(after.tale, 1).look, 'play');
  assert.deepEqual(after.care, actualCare);
  assert.deepEqual(growth(after.care), actualGrowth);
  assert.deepEqual(family.friends.find(member => member.id === family.active).care, actualCare);
});

test('잘못된 look·미래 값·접근자는 저장 전 거절하고 기존 판본은 그대로 읽힌다', () => {
  const base = newTale();
  const root = pageAt(base, 1);
  for (const look of ['', 'adult', 'Baby', 'toString', '__proto__', null, 0]) {
    assert.throws(() => setPageLook(base, 1, look));
    assert.throws(() => readTale({ ...base, pages: [{ ...root, look }] }));
  }
  assert.throws(() => readTale({ ...base, pages: [{ ...root, look: undefined }] }));
  assert.throws(() => readTale({ ...base, pages: [{ ...root, look: 'bud', future: true }] }));

  let getterCalls = 0;
  const accessor = { ...root };
  Object.defineProperty(accessor, 'look', {
    enumerable: true,
    get() { getterCalls++; return 'bud'; },
  });
  assert.throws(() => readTale({ ...base, pages: [accessor] }));
  assert.equal(getterCalls, 0);

  const oldRaw = JSON.stringify({
    version: 1,
    title: '옛 판본',
    pages: [{ no: 1, place: 'meadow', motion: 'hop', line: '', sign: '' }],
  });
  const old = readTale(JSON.parse(oldRaw));
  assert.equal(JSON.stringify(old), oldRaw);
  assert.equal(Object.hasOwn(pageAt(old, 1), 'look'), false);
});

test('15쪽 전부에 look을 저장하고 모든 결말 route에서 쪽 내용을 되찾는다', () => {
  let tale = fullTale();
  for (let no = 1; no <= 15; no++) tale = setPageLook(tale, no, looks[(no - 1) % looks.length]);
  const saved = JSON.stringify(tale);
  const restored = readTale(JSON.parse(saved));
  assert.equal(JSON.stringify(restored), saved);
  assert.deepEqual(restored.pages.map(page => page.look), Array.from(
    { length: 15 }, (_, index) => looks[index % looks.length],
  ));

  for (const route of [[2, 4, 8], [2, 4, 9], [2, 5, 10], [2, 5, 11],
    [3, 6, 12], [3, 6, 13], [3, 7, 14], [3, 7, 15]]) {
    const result = playTale(restored, route);
    assert.equal(result.page.page, route.at(-1));
    assert.equal(pageAt(restored, result.page.page).look, looks[(result.page.page - 1) % looks.length]);
  }

  const withoutLast = removeEnding(restored, 15);
  assert.equal(pageAt(withoutLast, 14).look, looks[13 % looks.length]);
  const readded = appendPage(withoutLast, 7, 'moon').tale;
  assert.equal(pageAt(readded, 15).look, undefined);
});
