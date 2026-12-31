// 파일명: app.ts
// 경로: studio/book/app.ts
// 목적: 서재에서 원본과 직접 만든 책을 찾아 읽고 편집할 수 있게 함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-29

import { getExplorer } from '../explorer.js';
import { openBookTrip } from './explorer-reader.js';
import { originals, type Volume } from './catalog.js';
import { checked, draftKey, emptyLog, freshPage, legacyLogKey, load, logKey, ownBooks, readLog, volumeKey } from './model.js';
import { restoreDraft } from './draft.js';
import { readEntry, writeBatchIfUnchanged, writeIfUnchanged } from './storage.js';
import { icon, lettering } from './print.js';
import { actions, dialog, escape as e, inside, notice, picture, popup, root, signature } from './ui.js';
import { read } from './reader.js';
import { edit } from './editor.js';
import type { EditSnapshot } from './editor.js';

let tab = 'all';
const newId = () => 'user-' + Date.now().toString(36) + '-' + crypto.randomUUID();

function draft(v: Volume, snapshot?: EditSnapshot) {
  edit(v, () => library(), () => {
    tab = 'mine';
    library();
    notice('내 서재에 저장했어요.');
  }, snapshot);
}

function create() {
  popup('새 책 만들기', `<form id="new-form">
    <label>책 제목<input required name="title" maxlength="60" placeholder="제목을 지어 주세요"></label>
    <div class="pair"><label>지은이<input name="author" maxlength="32" placeholder="나"></label>
    <label>장르<input name="genre" maxlength="18" placeholder="자유 창작" list="genres"></label></div>
    <datalist id="genres">${['모험','미스터리','동화','판타지','학습','로맨스'].map(g => `<option>${g}</option>`).join('')}</datalist>
    <label>시작 원고<select name="template"><option value="">빈 책</option>
    ${originals.map((v,i) => `<option value="${i}">${e(v.title)} 각색</option>`).join('')}</select></label>
    <button class="primary">집필 시작 ${icon('arrow')}</button></form>`);
  const form = inside.querySelector('form')!;
  form.querySelector('input')!.focus();
  form.onsubmit = event => {
    event.preventDefault();
    const data = new FormData(form);
    const field = (key: string) => String(data.get(key)).trim();
    if (!field('title')) return;
    const template = field('template');
    const copy = template ? structuredClone(originals[Number(template)]) : null;
    const book = copy?.book ?? { id: '', version: '1', start: 1, pages: [freshPage(1, 'plain')] };
    book.id = newId();
    book.version = '1';
    dialog.close();
    draft({ book, images: {}, title: field('title'), genre: field('genre') || copy?.genre || '자유 창작', author: field('author') || '나' });
  };
}

function importText() {
  popup('원고 붙여넣기', `<label>편집기에서 복사한 원고 JSON<textarea id="source" rows="9"></textarea></label>
    <p class="muted">쪽수와 분기를 확인한 뒤 새 책으로 엽니다.</p>
    <p role="alert"></p><button class="primary" id="import">편집기로 열기</button>`);
  actions('#import', () => {
    try {
      const volume = checked(JSON.parse(inside.querySelector('textarea')!.value));
      volume.book.id = newId();
      volume.book.version = '1';
      dialog.close();
      draft(volume);
    } catch (error) {
      inside.querySelector<HTMLElement>('[role="alert"]')!.textContent = error instanceof SyntaxError ? 'JSON 형식을 확인해 주세요.' : String(error);
    }
  }, inside);
}

function library() {
  document.title = '게임북 서재 · LUDUS';
  root.className = 'library';
  const books = [...ownBooks(), ...originals];
  const logs = books.map(v => {
    const current = readEntry(logKey(v.book));
    if (current.state === 'valid') return readLog(v.book, current.value);
    if (current.state !== 'missing') return emptyLog(v.book);
    return readLog(v.book, load(legacyLogKey(v.book)));
  });
  const drafts = new Map<string, Volume>();
  const draftSnapshots = new Map<string, string | null>();
  let unreadableDrafts = 0;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(draftKey('user-'))) continue;
      const entry = readEntry(key);
      const id = key.slice(draftKey('').length);
      if (entry.state !== 'valid') {
        if (entry.state !== 'unavailable') draftSnapshots.set(id, entry.raw);
        unreadableDrafts++;
        continue;
      }
      try {
        const v = restoreDraft(entry.value);
        if (draftKey(v.book.id) === key) {
          drafts.set(v.book.id, v);
          draftSnapshots.set(v.book.id, entry.raw);
        } else unreadableDrafts++;
      } catch {
        draftSnapshots.set(id, entry.raw);
        unreadableDrafts++;
      }
    }
  } catch { /* 로컬 저장이 차단된 경우에도 원본 읽기 제공 */ }
  const snapshots = new Map<string, EditSnapshot>();
  const logSnapshots = new Map<string, string | null>();
  let logScanAvailable = true;
  let allKeys: string[] = [];
  try { allKeys = Object.keys(localStorage); }
  catch { logScanAvailable = false; }
  for (const volume of books) {
    if (!volume.book.id.startsWith('user-')) continue;
    const work = readEntry(volumeKey(volume.book.id));
    const storedDraft = readEntry(draftKey(volume.book.id));
    if (work.state === 'unavailable' || storedDraft.state === 'unavailable') continue;
    snapshots.set(volume.book.id, {
      work: work.raw,
      draft: draftSnapshots.get(volume.book.id) ?? storedDraft.raw,
    });
    if (logScanAvailable) {
      const prefix = legacyLogKey(volume.book);
      const expectedKeys = new Set([
        prefix,
        logKey(volume.book),
        ...allKeys.filter(key => key.startsWith(prefix + ':')),
      ]);
      for (const key of expectedKeys) {
        const entry = readEntry(key);
        if (entry.state !== 'unavailable') logSnapshots.set(key, entry.raw);
      }
    }
  }
  for (const id of drafts.keys()) {
    if (snapshots.has(id)) continue;
    const work = readEntry(volumeKey(id));
    const storedDraft = readEntry(draftKey(id));
    if (work.state === 'unavailable' || storedDraft.state === 'unavailable') continue;
    snapshots.set(id, {
      work: work.raw,
      draft: draftSnapshots.get(id) ?? storedDraft.raw,
    });
  }
  root.innerHTML = `<header class="mast"><div>${signature}<span class="tag">게임북</span></div>
    <nav><button id="paste">${icon('copy')} 원고 붙여넣기</button>
    <button id="new" class="primary">${icon('plus')} 새 책 만들기</button></nav></header>
    <section class="shelf">
      <div class="shelf-head"><h1>내 서재</h1>
        <label class="search">${icon('search')}<input id="query" type="search" aria-label="서재 검색" placeholder="제목, 장르, 지은이 검색"></label>
      </div>
      <div id="tabs"><button data-filter="all">모든 책</button><button data-filter="mine">내가 만든 책</button>
        <button data-filter="reading">읽던 책</button></div>
      <div id="drafts">${unreadableDrafts ? `<p class="muted" role="status">읽을 수 없는 초안 ${unreadableDrafts}개를 원본 그대로 보관했어. 저장된 책은 그대로 열 수 있어.</p>` : ''}${[...drafts.values()].map(v => `<div>
        <button data-resume="${v.book.id}">${icon('pencil')} ${e(v.title || '제목 없음')} · 초안 이어 쓰기</button>
        <button data-discard="${v.book.id}" aria-label="초안 지우기">${icon('bin')}</button></div>`).join('')}</div>
      <div id="books"></div>
    </section>`;
  const query = root.querySelector<HTMLInputElement>('#query')!;
  const list = root.querySelector<HTMLDivElement>('#books')!;
  function show() {
    root.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === tab)));
    list.innerHTML = books.map((v,i) => {
      const book = v.book;
      const mine = book.id.startsWith('user-');
      const log = logs[i];
      const current = log.route.at(-1);
      if ((tab === 'mine' && !mine) || (tab === 'reading' && !current && !log.endings.length && !log.bookmarks.length)) return '';
      if (![v.title, v.author, v.genre].some(t => t.toLowerCase().includes(query.value.trim().toLowerCase()))) return '';
      const first = book.pages.find(p => p.page === book.start)!;
      const name = book.id === 'wind-post' ? lettering :
        `<span class="cover-title">${book.id === 'midnight' ? '0시 17분의<br>승강장' : book.id === 'whale-song' ? '고래가 잠든<br>바다' : e(v.title)}</span>`;
      return `<article class="volume">
        <button data-open="${i}" aria-label="${e(v.title)} 읽기" class="cover" data-scene="${first.scene}">
          ${picture(v, first.scene)}
          <span class="cover-type">${e(v.genre)}</span>${name}
          <span class="byline">${e(v.author)}</span>
        </button>
        <div class="details"><p>${book.pages.length}개 장면 <i>·</i> 결말 ${book.pages.filter(p => p.ending).length}개</p>
          <button class="edit-link" data-edit="${i}">${icon(mine ? 'pencil' : 'copy')}${mine ? '편집' : '각색'}</button>
          ${mine ? `<button data-delete="${i}" aria-label="${e(v.title)} 삭제">${icon('bin')}</button>` : ''}
        </div>
        <button class="read-now" data-open="${i}">${current ? `${current}쪽 이어 읽기` : '첫 장 읽기'} ${icon('arrow')}</button>
      </article>`;
    }).join('');
    if (!list.innerHTML) list.innerHTML = `<p class="empty">${query.value ? '검색 결과가 없어요.' : tab === 'mine' ? '새 책을 만들거나 서재의 책을 각색해 보세요.' : '책을 펼쳐 다음 쪽으로 가면 이곳에서 이어 읽을 수 있어요.'}</p>`;
    actions('[data-open]', b => read(books[Number(b.dataset.open)], library));
    actions('[data-edit]', b => {
      const original = books[Number(b.dataset.edit)];
      const copy = structuredClone(drafts.get(original.book.id) ?? original);
      let snapshot: EditSnapshot | undefined;
      if (original.book.id.startsWith('user-')) {
        snapshot = snapshots.get(original.book.id);
        if (!snapshot) {
          notice('저장 기록을 확인할 수 없어. 최신 서재를 다시 열어 주세요.');
          return;
        }
      }
      if (!copy.book.id.startsWith('user-')) {
        copy.book.id = newId();
        copy.book.version = '1';
        copy.title += ' 각색본';
        copy.author = '나';
        snapshot = undefined;
      }
      draft(copy, snapshot);
    });
    actions('[data-delete]', async b => {
      const v = books[Number(b.dataset.delete)];
      if (!confirm(`《${v.title}》과 초안, 독서 기록을 지울까요? 이 작업은 되돌릴 수 없어요.`)) return;
      const snapshot = snapshots.get(v.book.id);
      if (!snapshot || !logScanAvailable) {
        notice('저장 기록을 모두 확인하지 못했어. 책과 초안을 그대로 두었어.');
        return;
      }
      const prefix = legacyLogKey(v.book);
      const entries: Array<[string, string | null]> = [
        [volumeKey(v.book.id), snapshot.work],
        [draftKey(v.book.id), snapshot.draft],
        ...[...logSnapshots].filter(([key]) => key === prefix || key.startsWith(prefix + ':')),
      ];
      const result = await writeBatchIfUnchanged(entries.map(([key, raw]) => ({ key, raw, value: null })));
      if (result === 'conflict') {
        notice('다른 창에서 저장 자료가 바뀌었어. 아무것도 지우지 않았어. 최신 서재를 다시 열어 주세요.');
      } else if (result === 'unavailable') {
        notice('자료를 지우지 못했어. 현재 저장 자료를 그대로 보관했어. 다시 시도해 주세요.');
      } else if (result === 'recovery-needed') {
        notice('삭제 작업 중 저장 권한 오류가 났어. 서재를 다시 열어 현재 자료를 확인해 주세요.');
      } else library();
    });
  }
  actions('#new', create);
  actions('[data-resume]', b => {
    const id = b.dataset.resume!;
    const snapshot = snapshots.get(id);
    if (!snapshot) {
      notice('저장 기록을 확인할 수 없어. 최신 서재를 다시 열어 주세요.');
      return;
    }
    draft(drafts.get(id)!, snapshot);
  });
  actions('[data-discard]', async b => {
    if (!confirm('쓰던 초안을 지울까요? 저장한 책은 그대로 남아요.')) return;
    const id = b.dataset.discard!;
    const snapshot = draftSnapshots.get(id);
    if (snapshot === undefined) {
      notice('초안 기록을 확인할 수 없어 그대로 보관했어. 서재를 다시 열어 주세요.');
      return;
    }
    const result = await writeIfUnchanged(draftKey(id), snapshot, null);
    if (result === 'saved') library();
    else notice(result === 'conflict'
      ? '다른 창에서 초안이 바뀌었어. 최신 서재를 다시 열어 주세요.'
      : '초안을 지우지 못했어. 원본은 그대로 보관했어.');
  });
  actions('#paste', importText);
  actions('[data-filter]', b => { tab = b.dataset.filter!; show(); });
  query.oninput = show;
  show();
  window.scrollTo(0, 0);
}
// 방에서 온 탐험은 공개된 이야기만 읽으며 개인 서재와 독서 기록을 열지 않음
if (location.hash === '#explore') {
  const explorer = getExplorer('book');
  if (explorer) openBookTrip(explorer);
} else library();
