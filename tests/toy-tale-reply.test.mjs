import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const {
  appendPage, editPage, limits, newTale, pageAt, readCompanion, readTale, recast,
  setDuet, setPageReply, speechAt,
} = await toy('my-tale');

const companion = readCompanion({ version: 1, drawing: '[]' });

function pairedStory() {
  const tale = appendPage(newTale(), 1, 'leaf').tale;
  return setDuet(tale, 2, 'meet', companion);
}

test('reply는 짝꿍 장면에만 최대 48자 저장하고 빈 입력은 optional 필드를 지운다', () => {
  assert.equal(limits.reply, 48);
  const tale = pairedStory();
  assert.throws(() => setPageReply(tale, 1, '대답'));

  const replied = setPageReply(tale, 2, '  ');
  assert.equal(pageAt(replied, 2).reply, '  ');
  assert.equal(Object.hasOwn(pageAt(replied, 1), 'reply'), false);
  assert.strictEqual(setPageReply(replied, 2, '  '), replied);

  const cleared = setPageReply(replied, 2, '');
  assert.equal(Object.hasOwn(pageAt(cleared, 2), 'reply'), false);
  assert.strictEqual(setPageReply(cleared, 2, ''), cleared);
  assert.equal(pageAt(replied, 2).reply, '  ');
});

test('readTale 거절: 짝꿍 없는 답, 빈 문자열, 초과 길이, 제어 문자, 잘못된 키와 접근자', () => {
  const plain = newTale();
  const root = pageAt(plain, 1);
  assert.throws(() => readTale({
    ...plain, pages: [{ ...root, reply: '혼자 하는 대답' }],
  }));
  const paired = pairedStory();
  const scene = pageAt(paired, 2);
  for (const reply of ['', '가'.repeat(49), '줄\n바꿈', '\0', '\ud800', undefined]) {
    assert.throws(() => readTale({
      ...paired, pages: paired.pages.map(page => page.no === 2 ? { ...scene, reply } : page),
    }));
  }
  assert.throws(() => readTale({
    ...paired, pages: paired.pages.map(page => page.no === 2 ? { ...scene, reply: '답', extra: true } : page),
  }));

  let getterCalls = 0;
  const accessor = { ...scene };
  Object.defineProperty(accessor, 'reply', {
    enumerable: true,
    get() { getterCalls += 1; return '몰래 읽은 답'; },
  });
  assert.throws(() => readTale({
    ...paired, pages: paired.pages.map(page => page.no === 2 ? accessor : page),
  }));
  assert.equal(getterCalls, 0);
});

test('짝꿍 해제는 그 쪽의 답만 없애고 방식 바꾸기와 그림 갈아끼우기는 답을 지킨다', () => {
  let tale = appendPage(pairedStory(), 1, 'sky').tale;
  tale = setDuet(tale, 3, 'flip');
  tale = setPageReply(tale, 2, '첫 번째 대답');
  tale = setPageReply(tale, 3, '두 번째 대답');
  assert.strictEqual(setDuet(tale, 3, 'flip'), tale);

  const changedMode = setDuet(tale, 2, 'flip');
  assert.equal(pageAt(changedMode, 2).reply, '첫 번째 대답');
  const newCompanion = readCompanion({ version: 1, drawing: '[]' });
  const recastTale = recast(changedMode, newCompanion);
  assert.equal(pageAt(recastTale, 2).reply, '첫 번째 대답');
  assert.equal(pageAt(recastTale, 3).reply, '두 번째 대답');

  const oneUnpaired = setDuet(recastTale, 2, null);
  assert.equal(pageAt(oneUnpaired, 2).duet, undefined);
  assert.equal(Object.hasOwn(pageAt(oneUnpaired, 2), 'reply'), false);
  assert.equal(pageAt(oneUnpaired, 3).duet, 'flip');
  assert.equal(pageAt(oneUnpaired, 3).reply, '두 번째 대답');

  const nonePaired = setDuet(oneUnpaired, 3, null);
  assert.equal(nonePaired.companion, undefined);
  assert.equal(Object.hasOwn(pageAt(nonePaired, 3), 'reply'), false);
});

test('speechAt은 0번 주인공부터 시작하고 답이 있을 때만 홀수 차례를 짝꿍에게 준다', () => {
  const base = editPage(pairedStory(), 2, { line: '<b>주인공 & 말</b>' });
  const replied = setPageReply(base, 2, '"짝꿍 & 답"');
  const page = pageAt(replied, 2);
  assert.deepEqual(speechAt(page, 0), { speaker: 'hero', text: '<b>주인공 & 말</b>' });
  assert.deepEqual(speechAt(page, 1), { speaker: 'companion', text: '"짝꿍 & 답"' });
  assert.deepEqual(speechAt(page, 2), { speaker: 'hero', text: '<b>주인공 & 말</b>' });
  assert.deepEqual(speechAt(page, 3), { speaker: 'companion', text: '"짝꿍 & 답"' });

  const noReply = pageAt(base, 2);
  assert.deepEqual(speechAt(noReply, 1), { speaker: 'hero', text: '<b>주인공 & 말</b>' });
  assert.deepEqual(speechAt(noReply, Number.MAX_SAFE_INTEGER), {
    speaker: 'hero', text: '<b>주인공 & 말</b>',
  });
  assert.ok(Object.isFrozen(speechAt(page, 0)));
  for (const count of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1']) {
    assert.throws(() => speechAt(page, count));
  }
});

test('옛 쪽의 직렬화 순서와 필드는 reply 없이 그대로 유지한다', () => {
  const old = {
    version: 1,
    title: '옛 동화',
    pages: [{ no: 1, place: 'meadow', motion: 'hop', line: '첫 말', sign: '' }],
  };
  const raw = JSON.stringify(old);
  const loaded = readTale(JSON.parse(raw));
  assert.equal(JSON.stringify(loaded), raw);
  assert.deepEqual(Object.keys(pageAt(loaded, 1)), ['no', 'place', 'motion', 'line', 'sign']);
});
