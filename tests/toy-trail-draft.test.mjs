import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { openTrailDraft } = await toy('trail-draft');
const { reviewCustomTrail, validTrail } = await toy('custom-trail');
const { START, ROWS, COLS } = await toy('trail-grid');
const base = { version: 1, goal: 6, rocks: [1, 3] };
const pending = { ...base, goal: 2 };
const blocked = { ...base, rocks: [4, 9] };
const origin = 'a'.repeat(32);

function tab() {
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
  return { data, storage, open: (id = 1, slot = origin) => openTrailDraft(() => storage, id, slot) };
}

test('별 위치 11곳과 2,048가지 돌 배치를 다시 열어도 저장 가능 판정이 같다', () => {
  const { open } = tab();
  const cells = Array.from({ length: ROWS * COLS }, (_, i) => i).filter(i => i !== START);
  const editor = open();
  const counts = { valid: 0, 'no-route': 0, 'goal-blocked': 0 };
  for (const goal of cells) {
    for (let mask = 0; mask < 2 ** cells.length; mask++) {
      const rocks = cells.filter((_, i) => mask & (1 << i));
      const board = { version: 1, goal, rocks };
      assert.equal(editor.keep(undefined, board), true);
      const { found } = open();
      assert.deepEqual(found, { base: null, board });
      const before = reviewCustomTrail(board);
      const after = reviewCustomTrail(found.board);
      assert.deepEqual(after, before);
      counts[after.valid ? 'valid' : after.code]++;
    }
  }
  assert.deepEqual(counts, { valid: 6491, 'no-route': 4773, 'goal-blocked': 11264 });
  assert.throws(() => validTrail(blocked));
  assert.throws(() => validTrail({ ...pending, goal: 1 }));
});

test('친구 번호와 생성 시점을 구분하고, 예전 편집기에서는 새 임시본을 지우거나 쓰지 못한다', () => {
  const { open, data } = tab();
  const first = open();
  assert.ok(first.keep(base, pending));
  const second = open();
  assert.deepEqual(second.found, { base, board: pending });
  assert.ok(second.keep(base, blocked));
  const snapshot = new Map(data);
  assert.equal(first.matches(), false);
  assert.equal(first.issue, 'changed');
  assert.equal(first.clear(), false);
  assert.equal(first.keep(base, pending), false);
  assert.deepEqual(data, snapshot);
  for (const other of [open(0, ''), open(100), open(1, 'b'.repeat(32))]) {
    assert.equal(other.found, undefined);
    assert.ok(other.keep(undefined, pending));
  }
  assert.equal(data.size, 4);
  assert.ok(second.clear());
  assert.equal(data.size, 3);
  assert.equal(open().found, undefined);
  assert.ok(open(0, '').found);
});

test('다른 판본, 손상되거나 엉뚱한 대상의 길, 잘못된 바탕은 원문을 그대로 둔다', () => {
  const { data, open } = tab();
  open().keep(base, pending);
  const [[key, raw]] = data;
  const record = JSON.parse(raw);
  const broken = [
    { version: 2 }, { id: 2 }, { origin: '' }, { moves: [] }, { base: blocked },
    ...[{ version: 7 }, { goal: -1 }, { goal: 12 }, { rocks: [START] }, { rocks: [1, 1] },
      { rocks: [2.1] }, { rocks: [12] }, { mystery: true }].map(fields => ({ board: { ...pending, ...fields } })),
  ].map(change => JSON.stringify({ ...record, ...change }));
  for (const value of [...broken, '{', 'null', ' '.repeat(513), raw + ' ']) {
    data.set(key, value);
    const editor = open();
    assert.equal(editor.found, undefined);
    assert.equal(editor.issue, 'protected');
    assert.equal(editor.keep(base, pending), false);
    assert.equal(editor.clear(), false);
    assert.equal(data.get(key), value);
  }
  for (const editor of [open(-1), open(101), open(1, 'other')]) {
    assert.equal(editor.issue, 'protected');
    assert.equal(editor.keep(base, pending), false);
  }
  assert.equal(data.size, 1);
});

test('저장소가 막히거나 공간이 부족해도 마지막 임시본을 보호하고 다시 쓸 수 있다', () => {
  const { storage, open } = tab();
  assert.equal(openTrailDraft(() => { throw Error(); }, 1, origin).issue, 'unavailable');
  const editor = open();
  assert.ok(editor.keep(base, pending));
  const { setItem, removeItem } = storage;
  storage.setItem = storage.removeItem = () => { throw Error('quota'); };
  assert.equal(editor.keep(base, blocked), false);
  assert.equal(editor.issue, 'unavailable');
  assert.equal(editor.clear(), false);
  assert.deepEqual(open().found.board, pending);
  Object.assign(storage, { setItem, removeItem });
  assert.ok(editor.keep(base, blocked));
  assert.equal(editor.issue, undefined);
  assert.deepEqual(open().found.board, blocked);
  assert.ok(editor.clear());
  assert.equal(open().found, undefined);
});
