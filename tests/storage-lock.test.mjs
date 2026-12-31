import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const { StorageWaitInterrupted, withStorageLock } = await import(
  pathToFileURL(resolve(output, 'studio/storage-lock.js')).href
);

function setDocument(value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value,
  });
  return () => {
    if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
    else delete globalThis.document;
  };
}

class VisibilityDocument {
  hidden = false;
  listeners = new Set();

  get visibilityState() {
    return this.hidden ? 'hidden' : 'visible';
  }

  addEventListener(type, listener) {
    if (type === 'visibilitychange') this.listeners.add(listener);
  }

  removeEventListener(type, listener) {
    if (type === 'visibilitychange') this.listeners.delete(listener);
  }

  changeVisibility(hidden) {
    this.hidden = hidden;
    for (const listener of this.listeners) listener();
  }
}

test('락 부재 시 작업은 즉시 시작하고 동기 예외는 reject 된다', async () => {
  let called = false;
  const result = withStorageLock(undefined, 'book', () => {
    called = true;
    return 'saved';
  });
  assert.equal(called, true);
  assert.equal(await result, 'saved');

  const issue = new Error('sync work failed');
  await assert.rejects(withStorageLock(undefined, 'book', () => { throw issue; }), error => error === issue);
});

test('락을 얻으면 즉시 대기 장치를 정리하고 작업 결과를 반환한다', async () => {
  const doc = new VisibilityDocument();
  const restoreDocument = setDocument(doc);
  try {
    let receivedName;
    let receivedOptions;
    const locks = {
      request(name, options, callback) {
        receivedName = name;
        receivedOptions = options;
        return callback();
      },
    };
    let called = false;
    const result = await withStorageLock(locks, 'ludus:test', () => {
      called = true;
      return 23;
    });
    assert.equal(result, 23);
    assert.equal(called, true);
    assert.equal(receivedName, 'ludus:test');
    assert.equal(receivedOptions.mode, 'exclusive');
    assert.ok(receivedOptions.signal instanceof AbortSignal);
    assert.equal(receivedOptions.signal.aborted, false);
    assert.equal(doc.listeners.size, 0);
  } finally {
    restoreDocument();
  }
});

test('사용자 작업과 락 요청의 예외는 그대로 전달된다', async () => {
  const workIssue = new Error('write failed');
  const locks = { request: (_name, _options, callback) => callback() };
  await assert.rejects(withStorageLock(locks, 'key', () => Promise.reject(workIssue)), error => error === workIssue);

  const lockIssue = new Error('lock failed');
  await assert.rejects(withStorageLock({ request: () => Promise.reject(lockIssue) }, 'key', () => 'unused'),
    error => error === lockIssue);
});

test('12초 공개 대기 만료 시 요청을 abort하고 지연 콜백은 쓰지 않는다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => t.mock.timers.reset());

  let callback;
  let signal;
  let workCalls = 0;
  const locks = {
    request(_name, options, later) {
      callback = later;
      signal = options.signal;
      return new Promise(() => {}); // Deliberately ignores AbortSignal.
    },
  };
  const pending = withStorageLock(locks, 'busy', () => {
    workCalls++;
    return 'must not write';
  });
  let caught;
  const observed = pending.catch(error => { caught = error; });

  t.mock.timers.tick(11_999);
  await Promise.resolve();
  assert.equal(caught, undefined);
  t.mock.timers.tick(1);
  await observed;
  assert.ok(caught instanceof StorageWaitInterrupted);
  assert.equal(signal.aborted, true);
  assert.equal(workCalls, 0);
  await assert.rejects(callback(), error => error instanceof StorageWaitInterrupted);
  assert.equal(workCalls, 0);
});

test('숨김 상태에서는 timer 콜백이 와도 기다리고 다시 보이면 새 12초를 센다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => t.mock.timers.reset());
  const doc = new VisibilityDocument();
  const restoreDocument = setDocument(doc);
  try {
    let signal;
    const locks = {
      request(_name, options) {
        signal = options.signal;
        return new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        });
      },
    };
    let caught;
    const observed = withStorageLock(locks, 'hidden', () => 'unused').catch(error => { caught = error; });

    t.mock.timers.tick(4_000);
    doc.changeVisibility(true);
    assert.equal(doc.listeners.size, 1);
    t.mock.timers.tick(30_000);
    assert.equal(caught, undefined);
    assert.equal(signal.aborted, false);

    doc.changeVisibility(false);
    t.mock.timers.tick(11_999);
    await Promise.resolve();
    assert.equal(caught, undefined);
    t.mock.timers.tick(1);
    await observed;
    assert.ok(caught instanceof StorageWaitInterrupted);
    assert.equal(signal.aborted, true);
    assert.equal(doc.listeners.size, 0);
  } finally {
    restoreDocument();
  }
});

test('숨겨진 채 대기를 시작해도 보인 뒤에만 12초 타이머가 돈다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => t.mock.timers.reset());
  const doc = new VisibilityDocument();
  doc.hidden = true;
  const restoreDocument = setDocument(doc);
  try {
    let caught;
    const locks = { request: () => new Promise(() => {}) };
    const observed = withStorageLock(locks, 'hidden-first', () => 'unused').catch(error => { caught = error; });
    t.mock.timers.tick(24_000);
    assert.equal(caught, undefined);
    doc.changeVisibility(false);
    t.mock.timers.tick(12_000);
    await observed;
    assert.ok(caught instanceof StorageWaitInterrupted);
  } finally {
    restoreDocument();
  }
});

test('같은 락의 대기자는 앞선 작업이 끝난 뒤에만 쓰기를 시작한다', async () => {
  let tail = Promise.resolve();
  const locks = {
    request(_name, _options, callback) {
      const previous = tail;
      let release;
      tail = new Promise(resolve => { release = resolve; });
      return previous.then(callback).finally(release);
    },
  };
  const events = [];
  let releaseFirst;
  const gate = new Promise(resolve => { releaseFirst = resolve; });
  const first = withStorageLock(locks, 'same', async () => {
    events.push('first-start');
    await gate;
    events.push('first-end');
  });
  const second = withStorageLock(locks, 'same', () => { events.push('second-start'); });
  await Promise.resolve();
  assert.deepEqual(events, ['first-start']);
  releaseFirst();
  await Promise.all([first, second]);
  assert.deepEqual(events, ['first-start', 'first-end', 'second-start']);
});
