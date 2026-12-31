// 파일명: editor.ts
// 경로: studio/book/editor.ts
// 목적: 쪽 편집과 조건 설정, 연결도 검사, 원고 미리 읽기 및 저장을 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import type { Choice } from '../gamebook.js';
import type { Volume } from './catalog.js';
import { checked, draftKey, freshPage, legacyLogKey, logKey, nextNumber, renumber, scenes, volumeKey } from './model.js';
import { restoreDraft } from './draft.js';
import { readEntry, updateEntriesIfUnchanged } from './storage.js';
import { graph, graphStyles } from './graph.js';
import { icon } from './print.js';
import { read } from './reader.js';
import { actions, dialog, escape as e, inside, notice, picture, popup, root } from './ui.js';

export type EditSnapshot = { work: string | null; draft: string | null };

const style = document.createElement('style');
style.textContent = graphStyles;
document.head.append(style);

async function compress(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10000000) {
    throw new Error('10MB 이하 JPEG, PNG 또는 WebP 사진을 골라 주세요.');
  }
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, 1050 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff9ed';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', .84);
}

export function edit(volume: Volume, exit: () => void, saved: () => void, expected?: EditSnapshot) {
  const { book } = volume;
  const key = volumeKey(book.id);
  const temp = draftKey(book.id);
  const workEntry = readEntry(key);
  const draftEntry = readEntry(temp);
  if (workEntry.state === 'unavailable' || draftEntry.state === 'unavailable') {
    notice('저장소에 접근하지 못해 편집을 열지 않았어. 원고와 초안은 그대로 남아 있어.');
    exit();
    return;
  }
  const rawOf = (entry: Exclude<typeof workEntry, { state: 'unavailable' }>) => entry.raw;
  const workRaw = rawOf(workEntry);
  const draftRaw = rawOf(draftEntry);
  if (expected && (workRaw !== expected.work || draftRaw !== expected.draft)) {
    notice('서재를 연 뒤 저장 자료가 바뀌었어. 최신 서재를 다시 열어 주세요.');
    exit();
    return;
  }
  if (workEntry.state === 'damaged') {
    notice('저장한 원고가 손상되어 있어. 원본은 그대로 보관하고 편집을 열지 않았어.');
    exit();
    return;
  }
  const original = workEntry.state === 'valid' ? workEntry.value : null;
  let originalRaw = workRaw;
  let snapshot = draftRaw;
  let draftDamaged = draftEntry.state === 'damaged';
  if (draftEntry.state === 'valid') {
    try {
      if (restoreDraft(draftEntry.value).book.id !== book.id) draftDamaged = true;
    } catch {
      draftDamaged = true;
    }
  }
  let draftUnavailable = false;
  let draftConflict = false;
  let last = JSON.stringify(volume);
  let pending = 0;
  let inFlight: Promise<boolean> | null = null;
  let editing = true;
  let current = book.start;
  function draftLabel(): string {
    if (draftDamaged) return '손상된 초안을 그대로 보관 중';
    if (draftConflict) return '다른 창에서 초안이 바뀜';
    if (draftUnavailable) return '초안 저장소 접근 실패';
    return snapshot === null ? '수정하면 초안 자동 저장' : '초안 저장됨';
  }
  const guard = (event: BeforeUnloadEvent) => {
    if (last === JSON.stringify(volume)) return;
    event.preventDefault();
    void flush();
  };
  window.addEventListener('beforeunload', guard);
  async function flush(): Promise<boolean> {
    clearTimeout(pending);
    if (inFlight) {
      const result = await inFlight;
      if (result && last !== JSON.stringify(volume)) return flush();
      return result;
    }
    const value = JSON.stringify(volume);
    if (last === value) {
      const state = root.querySelector('#draft-state');
      if (state) state.textContent = draftDamaged
        ? '손상된 초안을 그대로 보관 중'
        : draftConflict ? '다른 창에서 초안이 바뀜'
          : snapshot === null ? '수정하면 초안 자동 저장' : '초안 저장됨';
      return true;
    }
    if (draftDamaged) {
      notice('손상된 초안을 덮어쓰지 않았어. 원본을 보관하고 저장된 책으로 저장해 줘.');
      const state = root.querySelector('#draft-state');
      if (state) state.textContent = '손상된 초안을 보관 중';
      return false;
    }
    if (draftConflict) {
      const state = root.querySelector('#draft-state');
      if (state) state.textContent = '다른 창의 초안을 보관 중';
      return false;
    }
    const job = (async () => {
      try {
        const draft = restoreDraft(volume);
        const latestWork = readEntry(key);
        if (latestWork.state === 'unavailable') {
          draftUnavailable = true;
          throw new Error('원고 저장소를 읽지 못했어요. 입력한 내용은 이 창에 남아 있어요.');
        }
        // A published edit can remove its draft. A stale editor must not
        // recreate a draft based on an older edition in the now vacant key.
        if (latestWork.raw !== originalRaw) {
          draftConflict = true;
          throw new Error('다른 창에서 원고가 바뀌었어요. 이 창의 변경은 원고 복사로 보관해 주세요.');
        }
        const result = await updateEntriesIfUnchanged(
          [{ key, raw: originalRaw }, { key: temp, raw: snapshot }],
          [{ key: temp, raw: snapshot, value: draft }],
        );
        if (result === 'conflict') {
          draftConflict = true;
          throw new Error('다른 창에서 초안이 바뀌었어요. 원본은 그대로 두었어요. 원고를 복사해 주세요.');
        }
        if (result === 'unavailable') {
          draftUnavailable = true;
          throw new Error('초안을 저장하지 못했어요. 원고는 이 창에 남아 있어요. 저장 공간과 사이트 권한을 확인해 주세요.');
        }
        if (result === 'recovery-needed') {
          draftUnavailable = true;
          throw new Error('저장 공간을 확인하지 못했어요. 원고는 이 창에 남아 있어요. 서재를 다시 열어 현재 원문을 확인해 주세요.');
        }
        snapshot = JSON.stringify(draft);
        draftUnavailable = false;
        last = value;
        const state = root.querySelector('#draft-state');
        if (state) state.textContent = '초안 저장됨';
        return true;
      } catch (error) {
        notice(error);
        const state = root.querySelector('#draft-state');
        if (state) state.textContent = draftConflict ? '다른 창에서 원고 또는 초안이 바뀜' : '초안 저장 실패';
        return false;
      }
    })();
    inFlight = job;
    const result = await job;
    if (inFlight === job) inFlight = null;
    if (result && last !== JSON.stringify(volume)) return flush();
    return result;
  }
  function schedule() {
    clearTimeout(pending);
    const state = root.querySelector('#draft-state');
    if (state) state.textContent = '저장 중';
    pending = window.setTimeout(() => { void flush(); }, 450);
  }
  function finish(fn: () => void) {
    editing = false;
    clearTimeout(pending);
    window.removeEventListener('beforeunload', guard);
    fn();
  }

  async function run(fn: (clean: Volume) => void | Promise<void>) {
    try {
      const clean = checked(volume);
      if (clean.book.pages.length < 2) throw new Error('새 쪽을 연결해 첫 선택지를 만들어 주세요.');
      await fn(clean);
    } catch (error) {
      const alert = root.querySelector<HTMLElement>('#problem')!;
      alert.textContent = error instanceof Error ? error.message : String(error);
      alert.hidden = false;
      alert.scrollIntoView({ block: 'nearest' });
    }
  }

  function go(n: number) {
    if (!book.pages.some(p => p.page === n)) return;
    current = n;
    render();
    root.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    window.scrollTo(0, 0);
  }

  function branch(c: Choice, i: number) {
    const tag = (key: 'set' | 'gain' | 'requires', hint: string, example: string, list: string) =>
      `<label>${hint}<input data-field="${key}" maxlength="80" list="${list}" placeholder="${example}" value="${e(c[key] ?? '')}"></label>`;
    return `<section class="branch" data-index="${i}">
      <label>선택 ${i + 1}<input class="line" maxlength="300" value="${e(c.label)}" placeholder="무슨 행동을 할까요?"></label>
      <div class="target">
        <select aria-label="선택 ${i + 1}의 도착 쪽">${book.pages.filter(p => p.page !== current).map(p =>
          `<option value="${p.page}" ${p.page === c.to ? 'selected' : ''}>${p.page}쪽 · ${e(p.title || '제목 없음')}</option>`).join('')}</select>
        <button class="jump" title="연결된 쪽 편집">열기 ${icon('arrow')}</button>
        <button class="remove" aria-label="선택 ${i+1} 지우기">${icon('bin')}</button>
      </div>
      <details><summary>조건과 효과${c.set || c.gain || c.need || c.requires ? ' · 설정됨' : ''}</summary>
        <div class="pair">${tag('set', '얻는 단서', '황동 열쇠', 'tokens')}${tag('gain', '수치 +1', '신뢰', 'counters')}</div>
        <p class="muted">아래 조건을 모두 만족할 때만 선택지가 보여요.</p>
        ${tag('requires', '필요한 단서', '황동 열쇠', 'tokens')}
        <div class="pair"><label>필요한 수치<input class="need" maxlength="80" list="counters" placeholder="신뢰" value="${e(c.need?.name ?? '')}"></label>
        <label>최솟값<input class="min" type="number" min="1" max="998" value="${c.need?.min ?? 1}"></label></div>
      </details></section>`;
  }
  function render() {
    const p = book.pages.find(item => item.page === current)!;
    const sorted = [...book.pages].sort((a,b) => a.page - b.page);
    const free = sorted.find(q => q !== p && q.page !== book.start && !p.choices.some(c => c.to === q.page));
    document.title = `${volume.title} · 게임북 편집`;
    root.className = 'editor';
    const options = (prop: 'set' | 'gain') => [...new Set(book.pages.flatMap(q => q.choices.map(c => c[prop])))]
      .map(name => name ? `<option value="${e(name)}"></option>` : '').join('');
    root.innerHTML = `<header class="mast">
        <div><button id="exit">${icon('back')} 서재</button><small id="draft-state">${e(draftLabel())}</small></div>
        <nav><button id="source">${icon('copy')} 원고 복사</button>
          <button id="map">${icon('graph')} 연결도</button>
          <button id="preview">${icon('play')} 미리 읽기</button>
          <button class="primary" id="save">${icon('save')} 저장</button></nav>
      </header>
      <p role="alert" hidden id="problem"></p>
      <div class="desk-grid">
        <aside class="contents">
          <label>책 제목<input id="book-name" maxlength="60" value="${e(volume.title)}"></label>
          <div class="pair"><label>지은이<input id="author" maxlength="32" value="${e(volume.author)}"></label>
            <label>장르<input id="genre" maxlength="18" value="${e(volume.genre)}"></label></div>
          <h3>차례 <small>${book.pages.length}개 장면</small></h3>
          <div class="toc">${sorted.map(q =>
            `<button data-page="${q.page}" ${p === q ? 'aria-current="page"' : ''}>
              <b>${q.page}</b><span>${e(q.title || '제목 없음')}</span>${q.page === book.start ? '<small>시작</small>' : q.ending !== undefined ? '<small>결말</small>' : ''}</button>`).join('')}</div>
          <button class="soft" id="add">${icon('plus')} 빈 쪽 추가</button>
        </aside>
        <div class="manuscript">
          <div class="folio-tools"><label><input type="number" min="1" max="999" aria-label="쪽 번호" value="${p.page}" id="number">쪽</label>
          ${book.start === p.page ? '<span>첫 장 · 표지 삽화</span>' :
            `<button id="start">첫 장으로 지정</button><button id="delete">${icon('bin')} 쪽 삭제</button>`}</div>
          <div id="art" data-scene="${p.scene}">${picture(volume, p.scene)}</div>
          <div class="target"><select id="scene" aria-label="삽화">
            ${Object.entries(scenes).map(([key,value]) => `<option value="${key}" ${key === p.scene ? 'selected' : ''}>${value}</option>`).join('')}
            ${Object.keys(volume.images).map((id,i) => `<option value="${id}" ${id === p.scene ? 'selected' : ''}>내 그림 ${i+1}</option>`).join('')}
          </select><button id="image">내 그림 넣기</button><input id="file" type="file" hidden accept="image/png,image/jpeg,image/webp"></div>
          <input aria-label="장면 제목" id="chapter" maxlength="120" value="${e(p.title)}" placeholder="장면 제목">
          <textarea aria-label="본문" id="body" rows="8" placeholder="이 장면에서 어떤 일이 벌어지나요?">${e(p.paragraphs.join('\n'))}</textarea>
        </div>
        <aside class="branches">
          <h2>${p.choices.length ? '다음 쪽으로' : '이야기의 끝'}</h2>
          ${p.choices.length ? p.choices.map(branch).join('') :
            `<label>결말 문장이나 질문<textarea id="ending" rows="3" maxlength="500" placeholder="독자가 이어 쓸 이야기를 남겨 보세요.">${e(p.ending ?? '')}</textarea></label>`}
          <datalist id="tokens">${options('set')}</datalist><datalist id="counters">${options('gain')}</datalist>
          <button class="soft" id="connect">${icon('plus')} 새 쪽 연결</button>
          <button class="soft" id="existing" ${free ? '' : 'disabled'}>${icon('graph')} 기존 쪽 연결</button>
          <p class="muted">${p.choices.length ? '열기를 누르면 연결된 장면을 쓸 수 있어요.' : '선택지를 연결하면 결말이 중간 장면으로 바뀌어요.'}</p>
        </aside>
      </div>`;
    root.querySelector<HTMLElement>('.desk-grid')!.oninput = () => {
      input('problem').hidden = true;
      schedule();
    };
    if (JSON.stringify(volume) !== last) schedule();
    const input = (id: string) => root.querySelector<HTMLInputElement>('#' + id)!;
    input('book-name').oninput = () => volume.title = input('book-name').value;
    input('author').oninput = () => volume.author = input('author').value;
    input('genre').oninput = () => volume.genre = input('genre').value;
    input('chapter').oninput = () => {
      p.title = input('chapter').value;
      root.querySelector('[aria-current="page"] span')!.textContent = p.title || '제목 없음';
    };
    input('body').oninput = () => p.paragraphs = input('body').value.split(/\n+/).filter(t => t.trim());
    if (!p.choices.length) input('ending').oninput = () => p.ending = input('ending').value;
    input('number').onchange = () => {
      try {
        renumber(book, current, Number(input('number').value));
        current = p.page;
      } catch (error) { notice(error); }
      render();
    };
    function changeScene(scene: string) {
      p.scene = scene;
      input('art').dataset.scene = scene;
      input('art').innerHTML = picture(volume, scene);
    }
    input('scene').onchange = () => changeScene(input('scene').value);
    actions('#image', () => input('file').click());
    input('file').onchange = async () => {
      const file = input('file').files?.[0];
      if (!file) return;
      try {
        const image = await compress(file);
        if (!editing || root.className !== 'editor' || current !== p.page || !book.pages.includes(p)) return;
        const id = 'art-' + crypto.randomUUID();
        volume.images[id] = image;
        p.scene = id;
        render();
      } catch (error) { notice(error); }
    };
    actions('[data-page]', button => go(Number(button.dataset.page)));
    actions('#start', () => { book.start = current; render(); });
    actions('#delete', () => {
      const refs = book.pages.filter(q => q.choices.some(c => c.to === current));
      if (refs.length) return notice(`먼저 ${refs.map(q => q.page).join(', ')}쪽의 연결을 지워 주세요.`);
      if (!confirm(`${current}쪽을 삭제할까요?`)) return;
      book.pages.splice(book.pages.indexOf(p), 1);
      go(book.start);
    });
    actions('#add,#connect,#existing', button => {
      const link = button.id !== 'add';
      if (link && p.choices.length >= 32) return notice('선택지는 한 쪽에 32개까지 넣을 수 있어요.');
      if (link && p.ending && !confirm('이 쪽의 결말 문장을 지우고 대신 선택지를 연결할까요?')) return;
      try {
        const page = button.id === 'existing' ? free! : freshPage(nextNumber(book), p.scene);
        if (button.id !== 'existing') book.pages.push(page);
        if (!link) return go(page.page);
        delete p.ending;
        p.choices.push({ label: '', to: page.page });
        render();
        root.querySelectorAll<HTMLInputElement>('.line')[p.choices.length-1].focus();
      } catch (error) { notice(error); }
    });
    root.querySelectorAll<HTMLElement>('.branch').forEach((row, i) => {
      const c = p.choices[i];
      const get = (css: string) => row.querySelector<HTMLInputElement>(css)!;
      get('.line').oninput = () => c.label = get('.line').value;
      get('select').onchange = () => c.to = Number(get('select').value);
      get('.jump').onclick = () => go(c.to);
      get('.remove').onclick = () => {
        p.choices.splice(i, 1);
        if (!p.choices.length) p.ending = '';
        render();
      };
      for (const k of ['set','requires','gain'] as const) {
        const field = get(`[data-field="${k}"]`);
        field.oninput = () => {
          if (field.value.trim()) c[k] = field.value.trim();
          else delete c[k];
        };
      }
      get('.need').oninput = get('.min').oninput = () => {
        const name = get('.need').value.trim();
        if (name) c.need = { name, min: Number(get('.min').value) };
        else delete c.need;
      };
    });
    actions('#exit', async () => {
      if (await flush() || confirm('저장하지 못한 변경을 버리고 서재로 갈까요?')) finish(exit);
    });
    actions('#map', () => {
      popup('이야기 연결도', graph(book, current), 'wide');
      actions('[data-jump]', b => { dialog.close(); go(Number(b.dataset.jump)); }, inside);
    });
    actions('#preview', () => run(clean => read(clean, render, true)));
    actions('#source', () => run(clean => {
      popup('원고 복사', '<label>다른 서재에 붙여넣을 수 있는 JSON 원고<textarea rows="9" readonly></textarea></label><p class="muted">개인 그림이 포함됩니다. 독서 기록은 포함되지 않습니다.</p><button class="primary" id="copy">복사하기</button>');
      const text = inside.querySelector('textarea')!;
      text.value = JSON.stringify(clean, null, 2);
      actions('#copy', async () => {
        text.select();
        try {
          await navigator.clipboard.writeText(text.value);
          dialog.close();
          notice('원고를 복사했어요.');
        } catch { inside.querySelector('p')!.textContent = '선택한 원고를 직접 복사해 주세요.'; }
      }, inside);
    }));
    actions('#save', () => void run(async clean => {
      if (original && JSON.stringify(checked(original).book) !== JSON.stringify(clean.book)) {
        const currentLog = readEntry(logKey(book));
        const legacyLog = readEntry(legacyLogKey(book));
        if ((currentLog.state !== 'missing' || legacyLog.state !== 'missing') &&
            !confirm('이야기가 바뀌면 이전 판의 독서 기록과 뒷이야기는 예전 판에 남아요. 새 판을 저장할까요?')) return;
        clean.book.version = 'v-' + crypto.randomUUID();
      }
      const result = await updateEntriesIfUnchanged(
        [{ key, raw: originalRaw }, { key: temp, raw: snapshot }],
        [
          { key, raw: originalRaw, value: clean },
          ...(draftDamaged ? [] : [{ key: temp, raw: snapshot, value: null }]),
        ],
      );
      if (result === 'conflict') {
        throw new Error('다른 창에서 원고나 초안이 바뀌었어요. 두 원본을 보존했어요. 최신 서재를 다시 열어 주세요.');
      }
      if (result === 'unavailable') {
        throw new Error('저장 작업을 마치지 못했어요. 입력한 내용과 원본은 보존했어요. 다시 저장해 주세요.');
      }
      if (result === 'recovery-needed') {
        throw new Error('저장 작업 뒤 원문 복구를 확인하지 못했어요. 서재를 다시 열어 현재 원고와 초안을 확인해 주세요.');
      }
      originalRaw = JSON.stringify(clean);
      let draftMessage = '';
      if (draftDamaged) {
        draftMessage = '저장한 책은 반영했지만 읽을 수 없는 초안은 원본 그대로 보관했어.';
      }
      finish(() => {
        saved();
        if (draftMessage) notice(draftMessage);
      });
    }));
  }
  render();
  window.scrollTo(0, 0);
}
