// 제작실 저장 가드의 원문 보존, 충돌 감지, 재시도를 검사함.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const output = process.env.LUDUS_TS_OUT ?? 'target/ts';
const { blockSaves, createSaveGuard, observeText, readText, writeIfCurrent } = await import(
  pathToFileURL(resolve(output, 'studio/author/storage.js')).href
);

class StorageFake {
  constructor(entries = []) {
    this.entries = new Map(entries);
    this.failRead = false;
    this.failWrite = false;
  }
  getItem(key) {
    if (this.failRead) throw new DOMException('blocked', 'SecurityError');
    return this.entries.get(key) ?? null;
  }
  setItem(key, value) {
    if (this.failWrite) throw new DOMException('quota', 'QuotaExceededError');
    this.entries.set(key, String(value));
  }
}

class LockFake {
  tail = Promise.resolve();

  async request(_name, _options, callback) {
    const previous = this.tail;
    let release;
    this.tail = new Promise(resolve => { release = resolve; });
    await previous;
    try {
      return await callback();
    } finally {
      release();
    }
  }
}

test('새 문서는 빈 원문에서 한 번 저장하고 같은 탭의 이후 변경을 이어 쓴다', async () => {
  const store = new StorageFake();
  const key = 'course';
  const source = readText(() => store, key);
  assert.deepEqual(source, { type: 'empty' });
  const guard = createSaveGuard(null);
  assert.equal(await writeIfCurrent(() => store, key, guard, 'first'), 'saved');
  assert.equal(await writeIfCurrent(() => store, key, guard, 'second'), 'saved');
  assert.equal(store.getItem(key), 'second');
  assert.equal(guard.expected, 'second');
});

test('같은 키의 동시 저장은 Web Lock 안에서 원문을 다시 검사한다', async () => {
  const store = new StorageFake([['course', 'opened']]);
  const locks = new LockFake();
  const first = createSaveGuard('opened');
  const stale = createSaveGuard('opened');
  const results = await Promise.all([
    writeIfCurrent(() => store, 'course', first, 'winner', locks),
    writeIfCurrent(() => store, 'course', stale, 'stale', locks),
  ]);
  assert.deepEqual(results, ['saved', 'conflict']);
  assert.equal(store.getItem('course'), 'winner');
  assert.equal(stale.state, 'conflict');
});

test('다른 탭이 먼저 쓴 문서는 오래된 탭의 저장을 거부하고 그대로 둔다', async () => {
  const store = new StorageFake([['course', 'opened']]);
  const first = createSaveGuard('opened');
  const stale = createSaveGuard('opened');
  assert.equal(await writeIfCurrent(() => store, 'course', first, 'winner'), 'saved');
  assert.equal(await writeIfCurrent(() => store, 'course', stale, 'stale'), 'conflict');
  assert.equal(store.getItem('course'), 'winner');
  assert.equal(stale.state, 'conflict');
  assert.equal(await writeIfCurrent(() => store, 'course', stale, 'retry'), 'conflict');
  assert.equal(store.getItem('course'), 'winner');
});

test('저장 이벤트에서 충돌을 알면 이후 원문이 되돌아와도 쓰지 않는다', async () => {
  const store = new StorageFake([['course', 'opened']]);
  const guard = createSaveGuard('opened');
  assert.equal(observeText(guard, 'external'), true);
  store.setItem('course', 'opened');
  assert.equal(await writeIfCurrent(() => store, 'course', guard, 'replacement'), 'conflict');
  assert.equal(store.getItem('course'), 'opened');
});

test('손상 자료나 바뀐 기본 판본으로 세션을 막으면 원문을 덮지 않는다', async () => {
  const raw = '{"base":"older","course":"untouched"';
  const store = new StorageFake([['course', raw]]);
  const damaged = createSaveGuard(raw);
  blockSaves(damaged, 'damaged');
  const changedBase = createSaveGuard(raw);
  blockSaves(changedBase, 'base-changed');
  assert.equal(await writeIfCurrent(() => store, 'course', damaged, 'default'), 'blocked');
  assert.equal(await writeIfCurrent(() => store, 'course', changedBase, 'default'), 'blocked');
  assert.equal(store.getItem('course'), raw);
});

test('저장소 접근 실패는 원문과 기대 버전을 보존해 뒤에 다시 시도할 수 있다', async () => {
  const store = new StorageFake([['course', 'original']]);
  const guard = createSaveGuard('original');
  store.failWrite = true;
  assert.equal(await writeIfCurrent(() => store, 'course', guard, 'new'), 'unavailable');
  assert.equal(store.getItem('course'), 'original');
  assert.equal(guard.expected, 'original');
  store.failWrite = false;
  assert.equal(await writeIfCurrent(() => store, 'course', guard, 'new'), 'saved');
  assert.equal(readText(() => store, 'course').text, 'new');

  store.failRead = true;
  assert.deepEqual(readText(() => store, 'course'), { type: 'unavailable' });
  assert.equal(await writeIfCurrent(() => store, 'course', guard, 'replacement'), 'unavailable');
  assert.equal(guard.expected, 'new');
  store.failRead = false;
  assert.equal(store.getItem('course'), 'new');
});

