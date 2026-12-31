// 임시 그림의 대상 격리와 손상·저장소 오류 처리를 확인함
// 작성일: 2026-12-27

import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? resolve(dirname(fileURLToPath(import.meta.url)), '../target/ts');
const paintDraft = await import(pathToFileURL(resolve(output, 'studio/toy/paint-draft.js')).href);
const { PAINT_DRAFT_LIMITS, openPaintDraft, readPaintDraft, removeNewPaintDraft, removePaintDraft, writePaintDraft } = paintDraft;

class StorageFake {
  entries = new Map();
  failRead = false;
  failWrite = false;
  failRemove = false;

  getItem(key) {
    if (this.failRead) throw new DOMException('읽기 제한', 'SecurityError');
    return this.entries.get(key) ?? null;
  }

  setItem(key, value) {
    if (this.failWrite) throw new DOMException('공간 부족', 'QuotaExceededError');
    this.entries.set(key, value);
  }

  removeItem(key) {
    if (this.failRemove) throw new DOMException('삭제 제한', 'SecurityError');
    this.entries.delete(key);
  }
}

function picture(color = '#a9427b', x = 42) {
  return [{ color, width: 12, points: [{ x, y: 80 }, { x: 200, y: 300 }] }];
}

test('지난 화면은 새 화면이 쓴 임시본을 수정하거나 지우지 못하며 삭제한 그림도 되살리지 않는다', () => {
  for (const target of [undefined, 1, 100]) {
    const storage = new StorageFake();
    const base = target ? picture() : [];
    const open = () => openPaintDraft(() => storage, target, base, 'same');
    const old = open();
    assert.equal(old.write(base, picture('#e8753e'), 'same'), true);
    const recent = open();
    const edited = picture('#8465b8');
    assert.equal(recent.write(base, edited, 'same'), true);
    assert.equal(old.write(base, picture(), 'same'), false);
    assert.equal(old.remove(), false);
    assert.equal(old.changed, true);
    assert.deepEqual(open().loaded, { type: 'draft', ink: edited });
    assert.equal(recent.remove(), true);
    assert.equal(old.write(base, picture(), 'same'), false);
    assert.equal(storage.entries.size, 0);
    assert.equal(recent.write(base, edited, 'same'), true);
  }
});

test('공간 부족과 접근 오류는 다시 시도하고 편집 중 바뀐 판본은 보존한다', () => {
  const storage = new StorageFake();
  const key = 'ludus.toy.paint.draft.v1:new';
  const open = () => openPaintDraft(() => storage, undefined, []);
  const view = open();
  storage.failWrite = true;
  assert.equal(view.write([], picture(), ''), false);
  storage.failWrite = false;
  assert.equal(view.write([], picture(), ''), true);
  storage.failRead = true;
  assert.equal(view.remove(), false);
  const unavailable = open();
  storage.failRead = false;
  assert.equal(unavailable.write([], picture(), ''), false);
  assert.equal(view.remove(), true);
  const newer = JSON.stringify({ version: 2, sketch: 'new' });
  storage.setItem(key, newer);
  assert.equal(view.write([], picture(), ''), false);
  assert.equal(view.remove(), false);
  assert.equal(open().remove(), false);
  assert.equal(storage.getItem(key), newer);
});

test('새 그림과 친구별 편집 초안은 서로 분리하고 명시적으로 읽음', () => {
  const storage = new StorageFake();
  const base = picture();
  const edited = [...base, ...picture('#438ec4', 90)];
  assert.equal(writePaintDraft(storage, 3, base, edited), true);
  assert.equal(writePaintDraft(storage, undefined, [], picture('#338d79')), true);

  assert.deepEqual(readPaintDraft(storage, 3, base), { type: 'draft', ink: edited });
  assert.deepEqual(readPaintDraft(storage, 4, base), { type: 'none' });
  assert.deepEqual(readPaintDraft(storage, undefined, []), {
    type: 'draft', ink: picture('#338d79'),
  });
  assert.deepEqual(readPaintDraft(storage, 3, []), { type: 'detached', base, ink: edited });
});

test('그림 갱신과 번호 재사용은 이전 초안을 분리하고 새 친구로 복사할 때까지 보관함', () => {
  const storage = new StorageFake();
  const before = picture();
  const edited = [...before, ...picture('#438ec4', 90)];
  assert.equal(writePaintDraft(storage, 7, before, edited), true);
  assert.deepEqual(readPaintDraft(storage, 7, picture('#ce4941')), { type: 'detached', base: before, ink: edited });
  assert.equal(storage.entries.has('ludus.toy.paint.draft.v1:friend:7'), true);

  assert.equal(writePaintDraft(storage, 7, before, edited), true);
  assert.deepEqual(readPaintDraft(storage, 7, structuredClone(before)), { type: 'draft', ink: edited });
  assert.equal(removePaintDraft(storage, 7), true);
  assert.deepEqual(readPaintDraft(storage, 7, before), { type: 'none' });
});

test('손상되거나 범위를 벗어난 초안은 SVG에 주지 않고 정리함', () => {
  const storage = new StorageFake();
  const key = 'ludus.toy.paint.draft.v1:friend:2';
  storage.entries.set(key, '{손상');
  assert.deepEqual(readPaintDraft(storage, 2, []), { type: 'none' });
  assert.equal(storage.entries.has(key), false);

  const tooMany = [{
    color: '#a9427b', width: 12,
    points: Array.from({ length: 4097 }, (_, index) => ({ x: index % 401, y: 200 })),
  }];
  assert.equal(writePaintDraft(storage, 2, [], tooMany), false);
  assert.deepEqual(readPaintDraft(storage, 2, []), { type: 'none' });
  assert.equal(PAINT_DRAFT_LIMITS.strokes, 180);
  assert.equal(PAINT_DRAFT_LIMITS.points, 20000);
});

test('저장 공간과 권한 오류는 그리기 데이터를 바꾸지 않고 실패를 알림', () => {
  const storage = new StorageFake();
  const base = picture();
  const edited = [...base, ...picture('#438ec4', 90)];
  storage.failWrite = true;
  assert.equal(writePaintDraft(storage, 1, base, edited), false);
  assert.deepEqual(edited, [...base, ...picture('#438ec4', 90)]);
  storage.failWrite = false;
  assert.equal(writePaintDraft(storage, 1, base, edited), true);
  storage.failRead = true;
  assert.deepEqual(readPaintDraft(storage, 1, base), { type: 'unavailable' });
  storage.failRead = false;
  storage.failRemove = true;
  assert.equal(removePaintDraft(storage, 1), false);
  assert.equal(removeNewPaintDraft(storage), false);
  assert.deepEqual(readPaintDraft(storage, 1, base), { type: 'draft', ink: edited });
});

test('새 그림 초안 정리는 편집 대상의 복구본을 그대로 둠', () => {
  const storage = new StorageFake();
  const base = picture();
  const edit = [...base, ...picture('#438ec4', 90)];
  const fresh = picture('#338d79');
  assert.equal(writePaintDraft(storage, 8, base, edit), true);
  assert.equal(writePaintDraft(storage, undefined, [], fresh), true);
  assert.equal(removeNewPaintDraft(storage), true);
  assert.deepEqual(readPaintDraft(storage, 8, base), { type: 'draft', ink: edit });
  assert.deepEqual(readPaintDraft(storage, undefined, []), { type: 'none' });
});

test('더 최신 판본과 확장 필드가 있는 임시 그림은 그대로 두고 기존 판에서 열지 않는다', () => {
  const storage = new StorageFake();
  const key = 'ludus.toy.paint.draft.v1:new';
  const first = { target: null, base: [], ink: picture(), version: 1 };
  for (const raw of [JSON.stringify({ ...first, version: 2 }), JSON.stringify({ ...first, layers: [] }),
      ' '.repeat(PAINT_DRAFT_LIMITS.serializedLength + 1)]) {
    storage.entries.set(key, raw);
    assert.deepEqual(readPaintDraft(storage, undefined, []), { type: 'protected' });
    assert.equal(storage.getItem(key), raw);
  }
});
