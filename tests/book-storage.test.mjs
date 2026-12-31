// 게임북 저장소의 손상 판별, 판본 분리와 동시 탭 비교 후 쓰기를 확인함
// 작성일: 2026-12-27

import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? resolve(dirname(fileURLToPath(import.meta.url)), '../target/ts');
const [{ canonicalLog, emptyLog, legacyLogKey, logKey }, storageModule] = await Promise.all([
  import(pathToFileURL(resolve(output, 'studio/book/model.js')).href),
  import(pathToFileURL(resolve(output, 'studio/book/storage.js')).href),
]);
const {
  BOOK_STORAGE_LOCK, readEntryFrom, updateEntriesIfUnchangedFrom,
  writeIfUnchangedWith,
} = storageModule;

class StorageFake {
  values = new Map();
  readFailure = false;
  writeFailure = false;
  removeFailure = false;

  getItem(key) {
    if (this.readFailure) throw new DOMException('읽기 차단', 'SecurityError');
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    if (this.writeFailure) throw new DOMException('공간 부족', 'QuotaExceededError');
    this.values.set(key, value);
  }

  removeItem(key) {
    if (this.removeFailure) throw new DOMException('삭제 차단', 'SecurityError');
    this.values.delete(key);
  }
}

const book = {
  id: 'user-example', version: 'edition-a', start: 1,
  pages: [{ page: 1, scene: 'plain', title: '처음', paragraphs: [], ending: '끝', choices: [] }],
};

test('저장 항목을 없음·정상·손상·접근 불가로 나눠 원본 문자열을 보존함', () => {
  const storage = new StorageFake();
  assert.deepEqual(readEntryFrom(storage, 'missing'), { state: 'missing', raw: null });
  storage.values.set('valid', '{"value":2}');
  assert.deepEqual(readEntryFrom(storage, 'valid'), { state: 'valid', raw: '{"value":2}', value: { value: 2 } });
  storage.values.set('damaged', '{');
  assert.deepEqual(readEntryFrom(storage, 'damaged'), { state: 'damaged', raw: '{' });
  assert.equal(storage.values.get('damaged'), '{');
  storage.readFailure = true;
  assert.deepEqual(readEntryFrom(storage, 'valid'), { state: 'unavailable' });
});

test('같은 원본 문자열일 때만 쓰고 다른 탭의 최신 자료는 유지함', async () => {
  const storage = new StorageFake();
  const original = '{"title":"먼저 쓴 책"}';
  const latest = '{"title":"다른 탭의 최신 책"}';
  storage.values.set('work', original);
  storage.values.set('draft', '{깨진 초안');

  assert.equal(await writeIfUnchangedWith(storage, undefined, 'work', original, { title: '내 수정' }), 'saved');
  assert.deepEqual(JSON.parse(storage.values.get('work')), { title: '내 수정' });
  assert.equal(await writeIfUnchangedWith(storage, undefined, 'work', original, { title: '오래된 탭' }), 'conflict');

  storage.values.set('work', latest);
  assert.equal(await writeIfUnchangedWith(storage, undefined, 'work', original, null), 'conflict');
  assert.equal(storage.values.get('work'), latest);
  assert.equal(storage.values.get('draft'), '{깨진 초안');
});

test('쓰기와 삭제 권한 오류는 실패로 돌려 원본을 유지함', async () => {
  const storage = new StorageFake();
  storage.values.set('entry', '{"saved":true}');
  storage.writeFailure = true;
  assert.equal(await writeIfUnchangedWith(storage, undefined, 'entry', '{"saved":true}', { saved: false }), 'unavailable');
  assert.equal(storage.values.get('entry'), '{"saved":true}');
  storage.writeFailure = false;
  storage.removeFailure = true;
  assert.equal(await writeIfUnchangedWith(storage, undefined, 'entry', '{"saved":true}', null), 'unavailable');
  assert.equal(storage.values.get('entry'), '{"saved":true}');
});

test('Web Locks 지원 시 같은 스냅샷으로 경쟁한 저장은 한 번만 성공함', async () => {
  class LockFake {
    tail = Promise.resolve();
    calls = [];

    request(name, options, callback) {
      this.calls.push([name, options.mode]);
      const result = this.tail.then(callback);
      this.tail = result.then(() => undefined, () => undefined);
      return result;
    }
  }
  const storage = new StorageFake();
  const locks = new LockFake();
  const original = '{"title":"처음"}';
  storage.values.set('work', original);
  const [first, second] = await Promise.all([
    writeIfUnchangedWith(storage, locks, 'work', original, { title: '첫 번째 탭' }),
    writeIfUnchangedWith(storage, locks, 'work', original, { title: '두 번째 탭' }),
  ]);

  assert.deepEqual([first, second], ['saved', 'conflict']);
  assert.deepEqual(locks.calls, [[BOOK_STORAGE_LOCK, 'exclusive'], [BOOK_STORAGE_LOCK, 'exclusive']]);
  assert.deepEqual(JSON.parse(storage.values.get('work')), { title: '첫 번째 탭' });
});

test('저장 공간 오류 뒤 원본을 보존하고 같은 작업을 명시적으로 재시도할 수 있음', async () => {
  const storage = new StorageFake();
  const original = '{"title":"원본"}';
  storage.values.set('work', original);
  storage.writeFailure = true;
  assert.equal(await writeIfUnchangedWith(storage, undefined, 'work', original, { title: '수정본' }), 'unavailable');
  assert.equal(storage.values.get('work'), original);
  storage.writeFailure = false;
  assert.equal(await writeIfUnchangedWith(storage, undefined, 'work', original, { title: '수정본' }), 'saved');
  assert.deepEqual(JSON.parse(storage.values.get('work')), { title: '수정본' });
});

test('잠금 지원이 없는 경우에도 다중 키 충돌은 아무 키도 바꾸지 않음', async () => {
  const storage = new StorageFake();
  storage.values.set('work', '{"title":"원고"}');
  storage.values.set('draft', '{"title":"다른 탭의 최신 초안"}');
  const result = await updateEntriesIfUnchangedFrom(
    storage,
    undefined,
    [{ key: 'work', raw: '{"title":"원고"}' }, { key: 'draft', raw: '{"title":"오래된 초안"}' }],
    [{ key: 'work', raw: '{"title":"원고"}', value: { title: '새 원고' } }],
  );
  assert.equal(result, 'conflict');
  assert.equal(storage.values.get('work'), '{"title":"원고"}');
  assert.equal(storage.values.get('draft'), '{"title":"다른 탭의 최신 초안"}');
});

test('다중 키 변경은 두 스냅샷이 맞을 때 원고를 쓰고 초안을 함께 정리함', async () => {
  const storage = new StorageFake();
  const original = '{"title":"원고 원문"}';
  const draft = '{"title":"초안 원문"}';
  storage.values.set('work', original);
  storage.values.set('draft', draft);
  const entries = [
    { key: 'work', raw: original, value: { title: '새 원고' } },
    { key: 'draft', raw: draft, value: null },
  ];

  assert.equal(await updateEntriesIfUnchangedFrom(
    storage, undefined, entries.map(({ key, raw }) => ({ key, raw })), entries,
  ), 'saved');
  assert.deepEqual(JSON.parse(storage.values.get('work')), { title: '새 원고' });
  assert.equal(storage.values.has('draft'), false);
});

test('다중 키 변경 중 삭제가 실패하면 앞서 쓴 원고를 원문으로 복구함', async () => {
  class FailOnceStorage extends StorageFake {
    failed = false;

    removeItem(key) {
      if (key === 'draft' && !this.failed) {
        this.failed = true;
        throw new DOMException('합성 삭제 실패', 'SecurityError');
      }
      super.removeItem(key);
    }
  }
  const storage = new FailOnceStorage();
  const original = '{"title":"원고 원문"}';
  const draft = '{"title":"초안 원문"}';
  storage.values.set('work', original);
  storage.values.set('draft', draft);
  const entries = [
    { key: 'work', raw: original, value: { title: '새 원고' } },
    { key: 'draft', raw: draft, value: null },
  ];

  assert.equal(await updateEntriesIfUnchangedFrom(
    storage, undefined, entries.map(({ key, raw }) => ({ key, raw })), entries,
  ), 'unavailable');
  assert.equal(storage.values.get('work'), original);
  assert.equal(storage.values.get('draft'), draft);
});

test('복구 자체가 실패하면 성공으로 알리지 않고 현재 저장본 재확인을 요구함', async () => {
  class FailRecoveryStorage extends StorageFake {
    original = '{"title":"원고 원문"}';
    failedRemove = false;
    failedRestore = false;

    removeItem(key) {
      if (key === 'draft' && !this.failedRemove) {
        this.failedRemove = true;
        throw new DOMException('합성 삭제 실패', 'SecurityError');
      }
      super.removeItem(key);
    }

    setItem(key, value) {
      if (key === 'work' && value === this.original && !this.failedRestore) {
        this.failedRestore = true;
        throw new DOMException('합성 복구 실패', 'SecurityError');
      }
      super.setItem(key, value);
    }
  }
  const storage = new FailRecoveryStorage();
  const draft = '{"title":"초안 원문"}';
  storage.values.set('work', storage.original);
  storage.values.set('draft', draft);
  const entries = [
    { key: 'work', raw: storage.original, value: { title: '새 원고' } },
    { key: 'draft', raw: draft, value: null },
  ];

  assert.equal(await updateEntriesIfUnchangedFrom(
    storage, undefined, entries.map(({ key, raw }) => ({ key, raw })), entries,
  ), 'recovery-needed');
  assert.deepEqual(JSON.parse(storage.values.get('work')), { title: '새 원고' });
  assert.equal(storage.values.get('draft'), draft);
});

test('독서 기록 키를 판본마다 분리하고 불완전하거나 다른 판본인 로그를 교체하지 않음', () => {
  const first = { ...book, version: 'edition-a' };
  const second = { ...book, version: 'edition-b' };
  assert.notEqual(logKey(first), logKey(second));
  assert.equal(legacyLogKey(first), 'ludus:books:2:reading:user-example');
  const clean = emptyLog(first);
  assert.deepEqual(canonicalLog(first, clean), clean);
  assert.equal(canonicalLog(first, { ...clean, version: 'edition-old' }), null);
  assert.equal(canonicalLog(first, { ...clean, unused: 'keep original' }), null);
  assert.equal(canonicalLog(first, { ...clean, route: [999] }), null);
});
