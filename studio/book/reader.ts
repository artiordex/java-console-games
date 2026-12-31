// 파일명: reader.ts
// 경로: studio/book/reader.ts
// 목적: 판본별 선택 순서, 책갈피, 모은 단서와 결말을 독립적으로 재생함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import { replay } from '../gamebook.js';
import type { Volume } from './catalog.js';
import { canonicalLog, emptyLog, legacyLogKey, logKey } from './model.js';
import type { Log } from './model.js';
import { readEntry, writeIfUnchanged } from './storage.js';
import { actions, dialog, escape as e, inside, notice, picture, popup, root } from './ui.js';
import { icon } from './print.js';

export function read(volume: Volume, leave: () => void, preview = false) {
  const { book } = volume;
  const key = logKey(book);
  let knownRaw: string | null = null;
  let mode: 'ready' | 'unavailable' | 'conflict' | 'blocked' = 'ready';
  let readNotice = '';
  let log: Log = emptyLog(book);
  if (!preview) {
    const current = readEntry(key);
    if (current.state === 'valid') {
      const canonical = canonicalLog(book, current.value);
      if (canonical) {
        log = canonical;
        knownRaw = current.raw;
      } else {
        mode = 'blocked';
        readNotice = '이 판본의 독서 기록을 확인할 수 없어. 원본은 그대로 두고 저장을 멈췄어.';
      }
    } else if (current.state === 'damaged') {
      mode = 'blocked';
      readNotice = '이 판본의 독서 기록이 손상되어 있어. 원본은 그대로 보관하고 저장을 멈췄어.';
    } else if (current.state === 'unavailable') {
      mode = 'blocked';
      readNotice = '독서 기록 저장소에 접근하지 못했어. 읽기는 계속할 수 있어.';
    } else {
      const legacy = readEntry(legacyLogKey(book));
      if (legacy.state === 'valid') {
        const old = canonicalLog(book, legacy.value);
        if (old) {
          log = old;
          readNotice = '이전 저장 기록은 그대로 보관돼. 이번 판본의 기록은 따로 저장돼.';
        } else {
          readNotice = '손상되었거나 다른 판본인 기록을 그대로 보관했어. 새 판본에서 처음부터 시작해.';
        }
      } else if (legacy.state === 'damaged') {
        readNotice = '읽을 수 없는 이전 기록을 그대로 보관했어. 새 판본에서 처음부터 시작해.';
      } else if (legacy.state === 'unavailable') {
        mode = 'blocked';
        readNotice = '독서 기록 저장소에 접근하지 못했어. 읽기는 계속할 수 있어.';
      }
    }
  }
  const pages = new Map(book.pages.map(p => [p.page, p]));
  const same = (path: number[]) => path.join() === log.route.join();
  const last = (path: number[]) => path.at(-1) ?? book.start;
  const title = (n: number) => e(pages.get(n)!.title);
  let scale = 1;
  let dirty = false;
  let revision = 0;
  let saveInFlight: Promise<boolean> | null = null;
  let saveState = preview ? '미리 보기' : '저장됨';

  function setSaveState(value: string) {
    saveState = value;
    const status = root.querySelector<HTMLElement>('#reading-save-state');
    if (status) status.textContent = value;
  }

  function guard(event: BeforeUnloadEvent) {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = true;
  }
  function setDirty(value: boolean) {
    dirty = value;
    if (dirty) window.addEventListener('beforeunload', guard);
    else window.removeEventListener('beforeunload', guard);
  }
  async function closeReader(next: () => void) {
    if (saveInFlight) await saveInFlight;
    if (dirty && !confirm('이 창의 책갈피나 뒷이야기가 저장되지 않았어. 저장하지 않은 변경을 버려도 될까?')) return;
    setDirty(false);
    next();
  }

  async function save(): Promise<boolean> {
    if (preview || !dirty) return true;
    if (mode === 'blocked' || mode === 'conflict') {
      setSaveState(mode === 'conflict' ? '다른 창 변경' : '저장 상태 확인 필요');
      return false;
    }
    if (saveInFlight) return saveInFlight;
    const job = (async () => {
      while (dirty) {
        const saveRevision = revision;
        const snapshot = structuredClone(log);
        const result = await writeIfUnchanged(key, knownRaw, snapshot);
        if (result === 'saved') {
          knownRaw = JSON.stringify(snapshot);
          mode = 'ready';
          readNotice = '';
          if (revision === saveRevision) {
            setDirty(false);
            setSaveState('저장됨');
          } else {
            setSaveState('저장 중');
          }
          refreshWarning();
          continue;
        }
        if (result === 'conflict') {
          mode = 'conflict';
          readNotice = '다른 탭에서 최신 기록을 저장했어. 그 기록은 그대로 남겼어. 다시 읽어 와 줘.';
          setSaveState('다른 창 변경');
        } else if (result === 'recovery-needed') {
          mode = 'blocked';
          readNotice = '저장 뒤 기록을 확인하지 못했어. 다시 읽어 현재 기록을 확인해 줘.';
          setSaveState('저장 상태 확인 필요');
        } else {
          mode = 'unavailable';
          readNotice = '독서 기록을 저장하지 못했어. 읽은 내용은 이 창에 남아 있어.';
          setSaveState('저장 실패');
        }
        notice(readNotice);
        refreshWarning();
        return false;
      }
      return true;
    })();
    saveInFlight = job;
    try {
      return await job;
    } finally {
      if (saveInFlight === job) saveInFlight = null;
    }
  }

  function warning() {
    if (preview || !readNotice) return '';
    const action = mode === 'unavailable'
      ? '<button id="retry-log">다시 저장</button>'
      : mode === 'conflict' || mode === 'blocked'
        ? '<button id="reload-log">다시 읽기</button>'
        : '';
    return `<div id="log-warning" role="alert"><span>${e(readNotice)}</span>${action}</div>`;
  }

  function trail() {
    const path = [book.start, ...log.route];
    const paths: number[][] = [];
    function link(route: number[], active = false) {
      const n = last(route);
      const index = paths.push(route) - 1;
      return `<button data-route="${index}" ${active ? 'disabled aria-current="page"' : ''}>
        <b>${n}쪽</b><span>${title(n)}</span>${active ? '현재' : icon('arrow')}</button>`;
    }
    popup('독서 기록', `<div class="paths">
      <h3>읽어 온 길</h3>${path.map((_, i) => link(log.route.slice(0, i), i === path.length - 1)).join('')}
      <h3>책갈피</h3>${log.bookmarks.map(p => link(p)).join('') || '<p>오른쪽 위 책갈피를 누르면 이 길을 기억해요.</p>'}
      <h3>발견한 결말 · ${log.endings.length} / ${book.pages.filter(p => p.ending).length}</h3>
      ${log.endings.map(p => link(p)).join('') || '<p>이야기의 끝에 닿으면 여기에 남아요.</p>'}
      </div><button id="restart" class="soft">${icon('restart')} 첫 장으로</button>`);
    actions('[data-route]', b => turn(paths[Number(b.dataset.route)]), inside);
    actions('#restart', () => turn([]), inside);
  }

  function write(n: number) {
    popup('이어 쓰는 이야기', `<label for="note">${e(pages.get(n)!.ending!)}</label>
      <textarea maxlength="600" id="note" rows="6" placeholder="다음 문장은 어떻게 시작할까요?"></textarea>
      <p class="muted">${preview ? '미리 읽기를 나가면 사라져요.' : '이 브라우저에만 저장돼요. 빈칸으로 저장하면 지워져요.'}</p>
      <button class="primary" id="keep">${preview ? '적용하기' : '내 결말 저장'}</button>`);
    const text = inside.querySelector('textarea')!;
    text.value = log.notes[n] ?? '';
    text.focus();
    actions('#keep', () => {
      if (text.value.trim()) log.notes[n] = text.value.trim();
      else delete log.notes[n];
      dialog.close();
      turn(log.route, false);
      root.querySelector<HTMLButtonElement>('#write')!.focus();
    }, inside);
  }

  function turn(route: number[], move = true, changed = true) {
    const { page, flags, stats, available } = replay(book, route);
    if (dialog.open) dialog.close();
    log.route = route;
    const n = page.page;
    if (page.ending && !log.endings.some(path => last(path) === n)) log.endings.push(route);
    if (changed && !preview) {
      revision++;
      setDirty(true);
      setSaveState('저장 중');
      void save();
    }
    const marked = log.bookmarks.some(same);
    const note = log.notes[n];
    const statsText = [...flags.map(e), ...stats.map(s => `${e(s.name)} <b>${s.value}</b>`)];
    const previous = route.length ? route.at(-2) ?? book.start : undefined;
    document.title = `${n}쪽 · ${volume.title} · LUDUS`;
    root.className = 'reader';
    root.style.setProperty('--scale', String(scale));
    root.innerHTML = `${warning()}<header class="read-head">
      <button id="exit">${icon('back')} ${preview ? '편집으로' : '서재'}</button>
      <strong>${e(volume.title)}</strong>
      <nav><button id="size" aria-label="글자 크기 바꾸기" title="글자 크기">가<span>+</span></button>
      <button id="trail">${icon('detail')} 독서 기록</button></nav></header>
      <p id="reading-save-state" class="reading-save-state" role="status" aria-live="polite">${e(saveState)}</p>
      <div class="spread">
        <div class="picture" data-scene="${page.scene}">${picture(volume, page.scene)}</div>
        <article class="paper${move ? ' turn' : ''}">
          <button id="mark" aria-label="${marked ? '책갈피 빼기' : '책갈피 꽂기'}" aria-pressed="${marked}">
            ${icon(marked ? 'marked' : 'bookmark')}</button>
          <div class="copy">
            <div class="folio">${n}쪽</div>
            <h1 tabindex="-1" id="title">${title(n)}</h1>
            <div class="story">${page.paragraphs.map(p => `<p>${e(p)}</p>`).join('')}</div>
          </div>
          ${page.ending ? `<div class="ending">
            <p>${e(page.ending)}</p>${note ? `<blockquote>${e(note)}</blockquote>` : ''}
            <button class="primary" id="write">${icon('pencil')}${note ? '내 글 고치기' : '뒷이야기 쓰기'}</button>
            <button id="again" class="soft">${icon('restart')} 처음부터</button></div>` :
            `<div class="choices">${available.map(c => `<button class="choice" data-to="${c.to}">
              <span>${e(c.label)}</span><b>${c.to}<small>쪽</small></b>${icon('arrow')}</button>`).join('')}</div>`}
          <footer>${previous ? `<button id="back">${icon('back')} ${previous}쪽으로</button>` : ''}${statsText.length ? `<span>${statsText.join(' · ')}</span>` : ''}</footer>
        </article></div>`;
    actions('#exit', () => { void closeReader(leave); });
    actions('#size', () => {
      scale = scale === 1 ? 1.18 : scale === 1.18 ? 1.35 : 1;
      root.style.setProperty('--scale', String(scale));
    });
    actions('#trail', trail);
    actions('#back', () => turn(route.slice(0, -1)));
    actions('#again', () => turn([]));
    actions('#write', () => write(n));
    actions('[data-to]', b => turn([...route, Number(b.dataset.to)]));
    actions('#mark', () => {
      log.bookmarks = marked ? log.bookmarks.filter(p => !same(p)) : [route, ...log.bookmarks].slice(0, 20);
      turn(route, false);
      root.querySelector<HTMLButtonElement>('#mark')!.focus({ preventScroll: true });
    });
    bindRecovery();
    if (move) {
      root.querySelector<HTMLElement>('#title')!.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }
  function bindRecovery() {
    actions('#retry-log', async () => {
      mode = 'ready';
      const saved = await save();
      if (saved) turn(log.route, false, false);
      else refreshWarning();
      root.querySelector<HTMLElement>('#log-warning button, #title')?.focus();
    });
    actions('#reload-log', () => { void closeReader(() => read(volume, leave, preview)); });
  }

  function refreshWarning() {
    const current = root.querySelector<HTMLElement>('#log-warning');
    const next = warning();
    if (current) {
      if (next) current.outerHTML = next;
      else current.remove();
    } else if (next) {
      root.querySelector('.read-head')?.insertAdjacentHTML('beforebegin', next);
    }
    bindRecovery();
  }

  turn(log.route, false, false);
}
