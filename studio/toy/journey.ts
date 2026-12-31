// 파일명: journey.ts
// 경로: studio/toy/journey.ts
// 목적: 한 친구의 성장 그림책과 내 동화, 갈림길 모험, 화살표 놀이를 연결함
// 작성자: AI전략팀
// 작성일: 2026-12-27
// 수정일: 2026-12-29
import { replay } from '../gamebook.js';
import { icon } from './art.js';
import { openCareBook } from './care-book.js';
import { effect } from './sound.js';
import { sketchOf, forms, futures } from './evolution.js';
import { growth, normalizeName } from './family.js';
import type { Member } from './family.js';
import { actions, friendName, portraitOf, previewPortraits, stageLabel } from './growth.js';
import { landscape, star } from './illustration.js';
import { arrows, directions, starBook, trails, walk, PATH_LIMIT, START, COLS, ROWS } from './adventure.js';
import type { Move } from './adventure.js';
import { emptyJourneyProgress } from './progress.js';
import type { JourneyProgress } from './progress.js';
import { PAD_ORDER } from './trail-grid.js';
import { trailHint } from './trail-hint.js';
import { taleEditor } from './tale-editor.js';
import { emptyStory } from './my-tale.js';
import type { MyTale } from './my-tale.js';
import { openTaleShelf } from './tale-shelf.js';
import { stamp } from './tale-stamp.js';
import { protectPageEdits } from './confirm-tap.js';
import { handleDialogBack, watchBookFocus } from './dialog-focus.js';
import { commandSlots, openCorrection } from './trail-correction.js';

type Activity = 'picture' | 'story' | 'path' | 'mine';
const careTales = {
  snack: '간식을 아삭아삭 먹다 보니',
  hug: '꼭 안아 줄 때마다 마음이 포근해져',
  play: '같이 뛰어놀다 보니',
};
const tabs = { picture: '성장 그림책', story: '게임북', path: '길 찾기', mine: '내 동화' };

export function openJourney(
  initial: Member,
  rename: (name: string) => Member,
  care: () => void,
  saveProgress: (progress: JourneyProgress) => Member = _progress => initial,
  guest = false,
  pendingSave: () => Promise<boolean> | undefined = () => undefined,
  saveTale?: (tale: MyTale | undefined) => Member,
  makeTrail?: (opener: HTMLElement, saved: (updated: Member) => void) => void,
  pickFriend?: (picked: (member: Member) => void) => void,
) {
  let hero = initial;
  const modes = (Object.keys(tabs) as Activity[]).filter(key => key !== 'mine' || saveTale || hero.tale);
  let activity: Activity = 'picture';
  const restored = initial.progress ?? emptyJourneyProgress();
  const now = growth(hero.care).stage;
  let page: number = now;
  let ending = 0;
  let choices: number[] = [...restored.story.choices];
  let endings: number[] = [...restored.story.endings];
  let souvenir: number | undefined;
  let level = restored.path.level;
  let moves: Move[] = [...restored.path.moves];
  let solved: number[] = [...restored.path.solved];
  let settled = restored.path.settled;
  let timer = 0;

  const book = document.createElement('dialog');
  if (saveTale) protectPageEdits(book);
  book.className = 'journey';
  book.setAttribute('aria-label', '내 친구의 모험책');
  book.innerHTML = `<div class="journey-bar">
    <div class="journey-buttons" role="tablist" aria-label="책 갈래">${modes.map(key =>
      `<button type="button" role="tab" id="journey-tab-${key}" aria-controls="journey-panel" data-mode="${key}">${tabs[key]}</button>`).join('')}</div>
    <button type="button" data-do="close" aria-label="내 책 닫기">${icon('close')}</button>
  </div><div class="journey-pages"><div class="spread" id="journey-panel" role="tabpanel" tabindex="-1"></div></div>`;
  const pages = book.querySelector<HTMLElement>('.journey-pages')!;
  const spread = book.querySelector<HTMLElement>('.spread')!;
  watchBookFocus(book, pages, spread);
  const editor = taleEditor(spread, () => hero, saveTale ? tale => { hero = saveTale(tale); } : undefined, render,
    guest ? undefined : openTaleShelf, guest ? undefined : pickFriend);
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => book.querySelector<T>(selector)!;

  function detachBook() {
    window.clearTimeout(timer);
    timer = 0;
    book.remove();
  }
  function dismissBook() {
    // Remove tab and panel IDs before opening another friend's book.
    book.close();
    detachBook();
  }

  // Keep the last input on screen until its transaction finishes. A second
  // close is always available if storage stops responding.
  async function closeBook() {
    const write = pendingSave();
    const archive = editor.pendingArchive();
    if ((!write && !archive) || book.hasAttribute('aria-busy')) return dismissBook();
    window.clearTimeout(timer);
    book.setAttribute('aria-busy', 'true');
    spread.inert = true;
    get('.journey-buttons').inert = true;
    const note = document.createElement('div');
    note.setAttribute('role', 'status');
    note.textContent = (archive ? '책장에 꽂고 있어…' : '친구첩에 기억하는 중…') +
      ' 한 번 더 누르면 바로 닫혀.';
    book.append(note);
    const [, archived] = await Promise.all([write, archive]);
    if (!book.open) return;
    if (archived !== false) return dismissBook();
    book.removeAttribute('aria-busy');
    spread.inert = false;
    get('.journey-buttons').inert = false;
    const retry = book.querySelector<HTMLButtonElement>('[data-make=archive]');
    if (retry) {
      note.remove();
      retry.focus();
    } else {
      note.textContent = '동화를 책장에 꽂지 못했어. 내 동화에서 다시 해 봐.';
      get<HTMLButtonElement>('#journey-tab-mine').focus();
    }
  }
  handleDialogBack(book, () => {
    if (activity === 'mine' && editor.backToPage()) return;
    void closeBook();
  });

  function progress(): JourneyProgress {
    return {
      version: 1,
      story: { book: 'little-star-1', choices: [...choices], endings: [...endings] },
      path: { rules: 'star-trail-v1', level, moves: [...moves], solved: [...solved], settled },
    };
  }

  function remember() {
    hero = saveProgress(progress());
  }

  // 첫 장면의 주인공과 같은 현재 모습에서만 빈 동화를 시작함
  function canStartStory() {
    return !guest && !!saveTale && page === now && (!hero.tale || emptyStory(hero.tale));
  }

  function picture() {
    const portrait = previewPortraits('stages-ink');
    const possible = futures(hero);
    const last = possible[ending]!;
    const stages = [{...hero, care: []}, {...hero, care: last.care.slice(0, 2)}, last];
    const show = stages[page]!;
    const { trait } = growth(last.care);
    const sketch = hero.id ? sketchOf(hero) : null;
    const swatch = sketch ? `<i class="ink-dot" style="background:${sketch.color}"></i>` : '';
    const preview = page > now;
    const lines = [
      sketch ? `${swatch}${forms[sketch.form].hint}에 네가 칠한 색을 입고 종이 밖으로 폴짝!` : '동그란 귤 한 알이 빨간 신발과 파란 신발을 신고 폴짝!',
      `두 번 돌봐 주니 두근두근, ${stageLabel(stages[1]!)} 모습으로 자랐어.`,
      `${careTales[trait!]} ${stageLabel(last)} 모습으로 자랐어!`,
    ];
    const name = friendName(hero);
    const options = possible.map((candidate, i) =>
      `<button data-future="${i}" aria-pressed="${i === ending}">${actions[growth(candidate.care).trait!]}</button>`).join('');
    return `${landscape(['dawn', 'meadow', 'sky'][page]!, portraitOf(show, 'tale-picture'))}
      <section class="tale-copy">
        <div class="tale-meta"><span>${page+1}쪽 · ${preview ? '상상해 봐' : page === now ? '지금 내 모습' : '어렸을 때'}</span>
        ${hero.id && !guest ? `<button data-do="rename">${hero.name ? '이름 바꾸기' : '이름 짓기'}</button>` : ''}
        ${guest ? '' : '<button type="button" data-do="read-shelf" aria-haspopup="dialog">내 책장</button>'}</div>
        <h2 tabindex="-1">${name}의 첫 모험</h2>
        <p>${lines[page]}</p>
        ${canStartStory() ? `<button type="button" data-do="first-story" aria-haspopup="dialog">
          <span aria-hidden="true">${stamp('dawn')}${stamp('moon')}</span>두 갈래 동화 만들기</button>` : ''}
        <div class="tale-stages" role="group" aria-label="그림책 쪽 고르기">
        ${stages.map((member, i) => `<button data-picture="${i}" aria-pressed="${page === i}" aria-label="${i+1}쪽, ${stageLabel(member)}${i > now ? ', 상상한 모습' : ''}">
          ${portrait(member, 'step-' + i)}<span>${stageLabel(member)}</span></button>`).join('')}
        </div>
        ${page === 2 && possible.length > 1 ? `<div class="tale-options" aria-label="좋아하는 놀이를 바꿔 봐" role="group">${options}</div>` : ''}
        <div class="tale-actions">
          ${page === 2 && !guest ? '<button data-do="try-care" aria-haspopup="dialog">다르게 키워 보기</button>' : ''}
          ${now < 2 ? `<button data-do="care">돌보기 · ${hero.care.length}/5</button>` : ''}
          ${page < 2 ? '<button data-do="next" class="go">다음 쪽 →</button>' : '<button data-mode="story" class="go">게임북으로 →</button>'}
        </div>
      </section>`;
  }

  function story() {
    const storybook = starBook(hero);
    const result = replay(storybook, choices);
    const p = result.page;
    // The collection is a read-only look at discovered pages. Returning to
    // the story always restores the exact route, including a shared ending.
    if (souvenir !== undefined) {
      const found = storybook.pages.filter(candidate => candidate.ending && endings.includes(candidate.page));
      const opened = found.find(candidate => candidate.page === souvenir) ?? found[0]!;
      return `${landscape(opened.scene, portraitOf(hero, 'tale-memory'))}
        <section class="tale-copy">
          <div class="tale-meta"><span>찾은 결말 · ${opened.page}쪽</span><button data-do="resume-story">읽던 쪽으로</button></div>
          <h2 tabindex="-1">${opened.title}</h2>
          ${opened.paragraphs.map(line => `<p>${line}</p>`).join('')}
          <div class="tale-choices" role="group" aria-label="찾은 결말 다시 읽기">
            ${found.map(ending => `<button data-souvenir="${ending.page}" aria-current="${ending.page === opened.page ? 'page' : 'false'}">
              ${ending.ending} <b>${ending.page}쪽</b></button>`).join('')}
          </div>
        </section>`;
    }
    const counter = `<span role="status" aria-label="발견한 결말">결말 ${endings.length} / 3</span>`;
    return `${landscape(p.scene, portraitOf(hero, 'tale-story'))}
      <section class="tale-copy">
        <div class="tale-meta"><span>${p.page}쪽 · ${p.ending ?? friendName(hero) + '의 모험'}</span>
          ${endings.length ? `<button class="found" data-do="endings" aria-label="찾은 결말 ${endings.length}개 다시 읽기">★ ${counter}</button>` : counter}
          ${choices.length ? '<button data-do="back">← 돌아가기</button>' : ''}</div>
        <h2 tabindex="-1">${p.title}</h2>
        ${p.paragraphs.map(line => `<p>${line}</p>`).join('')}
        <div class="tale-choices">
        ${result.available.map(choice => `<button data-choice="${choice.to}">${choice.label}<b>${choice.to}쪽 →</b></button>`).join('')}
        ${p.ending ? '<button data-do="again">다른 결말 찾기</button><button class="go" data-mode="path">별까지 길 찾기 →</button>' : ''}
        </div>
      </section>`;
  }

  function pathGame() {
    const { goal, rocks, hint } = trails[level];
    const cells = Array.from({length: COLS*ROWS}, (_, i) => {
      const rock = (rocks as readonly number[]).includes(i);
      const label = i === goal ? '별' : rock ? '돌' : i === START ? '출발' : '길';
      return `<div class="trail-tile${rock ? ' rock' : ''}" role="img" aria-label="${Math.floor(i/COLS)+1}줄 ${i%COLS+1}칸 ${label}">
        ${i === goal ? star : ''}</div>`;
    });
    return `<div class="trail-meadow">
      <div class="trail-map">${cells.join('')}<div class="trail-walker">${portraitOf(hero, 'trail')}</div></div>
      </div>
      <section class="tale-copy">
        <div class="tale-meta"><span><span class="trail-owner">${friendName(hero)}의 </span>길 · ${level+1} / ${trails.length}</span><span role="status">푼 길 ${solved.length} / ${trails.length}</span><button data-do="hint">한 칸 힌트</button></div>
        <div class="trail-heading"><h2 tabindex="-1">별까지 가 보자!</h2>
          ${makeTrail ? `<button data-do="custom">${guest ? '친구가 만든 길' : '내 길 만들기'}</button>` : ''}</div>
        <p role="status" aria-live="polite" class="trail-status">${hint}</p>
        <span role="status" class="trail-count"></span>
        <div class="trail-code" role="group" aria-label="내가 만든 순서"></div>
        <div class="trail-arrows">${PAD_ORDER.map(key =>
          `<button data-move="${key}" aria-label="${directions[key]}">${arrows[key]}</button>`).join('')}</div>
        <div class="tale-actions">
          <button data-do="undo">한 칸 지우기</button>
          <button data-do="twice">두 칸 반복</button>
          <button data-do="run" class="go">출발</button>
        </div>
      </section>`;
  }

  function stepOn(tile: number) {
    const walker = get('.trail-walker');
    walker.style.left = (100 * (tile%COLS) / COLS) + '%';
    walker.style.top = (100 * Math.floor(tile/COLS) / ROWS) + '%';
  }

  function controls(solvedState = false) {
    const active = document.activeElement;
    if (makeTrail) get<HTMLButtonElement>('[data-do="custom"]').disabled = false;
    const hint = get<HTMLButtonElement>('[data-do="hint"]');
    hint.disabled = hint.hidden = solvedState;
    get('.tale-meta [role="status"]').textContent = `푼 길 ${solved.length} / ${trails.length}`;
    const run = get<HTMLButtonElement>('[data-do="run"]');
    run.disabled = solvedState ? false : !moves.length;
    get<HTMLButtonElement>('[data-do="undo"]').disabled = solvedState || !moves.length;
    get<HTMLButtonElement>('[data-do="twice"]').disabled = solvedState || moves.length < 2 || moves.length > PATH_LIMIT-2;
    for (const btn of spread.querySelectorAll<HTMLButtonElement>('[data-move]')) {
      btn.disabled = solvedState || moves.length === PATH_LIMIT;
    }
    for (const step of spread.querySelectorAll<HTMLButtonElement>('[data-review-step]')) step.disabled = solvedState;
    if (active instanceof HTMLButtonElement && spread.contains(active) && active.disabled) {
      (solvedState || moves.length === PATH_LIMIT ? run : get('[data-move]')).focus();
    }
  }

  function clearClues() {
    for (const target of spread.querySelectorAll('.clue')) target.classList.remove('clue');
  }

  function showHint() {
    clearClues();
    const hint = trailHint(level, moves);
    const status = get('.trail-status');
    const steps = get('.trail-code').children;
    for (const child of steps) child.className = '';
    const keep = hint?.keep ?? moves.length;
    stepOn(walk(level, moves.slice(0, keep)).path.at(-1)!);
    for (let i = 0; i < keep; ++i) steps[i]!.className = 'done';
    if (!hint) {
      status.textContent = '준비됐어! 출발을 눌러 볼까?';
      get('[data-do="run"]').classList.add('clue');
    } else if (keep < moves.length) {
      for (let i = keep; i < moves.length; ++i) steps[i]!.className = 'blocked';
      const why = hint.move ? '여기서 다른 길로 가 볼까?' : '벌써 별에 닿았어!';
      status.textContent = `${why} 뒤에서 ${moves.length - keep}칸을 지워 봐.`;
      get('[data-do="undo"]').classList.add('clue');
    } else if (hint.move) {
      steps[keep]!.className = 'current';
      status.textContent = `${keep+1}번째는 ${directions[hint.move]} ${arrows[hint.move]} 한 칸! 직접 눌러 봐.`;
      get(`[data-move="${hint.move}"]`).classList.add('clue');
    }
  }

  function program() {
    clearClues();
    const line = get('.trail-code');
    line.innerHTML = commandSlots(moves);
    const status = get('.trail-status');
    status.textContent = moves.length === PATH_LIMIT ? '준비 끝! 출발을 눌러 봐.' :
      moves.length ? '놓은 화살표를 누르면 한 칸씩 고칠 수 있어.' : trails[level].hint;
    const last = moves.at(-1);
    get('.trail-count').textContent = last ? `${moves.length}번째는 ${directions[last]}` : '모두 빈칸';
    stepOn(START);
    const run = get<HTMLButtonElement>('[data-do="run"]');
    run.textContent = '출발';
    delete run.dataset.solved;
    controls();
    const result = walk(level, moves);
    if (settled && solved.includes(level) && result.solved) {
      for (let i = 0; i < moves.length; i++) line.children[i]!.className = 'done';
      stepOn(result.path.at(-1)!);
      status.textContent = level === trails.length-1 ? '모든 길을 찾았어! 별이 반짝여.' : '별에 닿았어! 다음 길도 찾아볼까?';
      run.dataset.solved = 'true';
      run.textContent = level === trails.length-1 ? '처음부터' : '다음 길';
      controls(true);
    }
  }

  function play() {
    clearClues();
    const result = walk(level, moves);
    const line = get('.trail-code');
    const status = get('.trail-status');
    const run = get<HTMLButtonElement>('[data-do="run"]');
    if (run.dataset.solved) {
      level = (level + 1) % trails.length;
      moves.length = 0;
      settled = false;
      remember();
      render();
      return;
    }
    stepOn(START);
    status.textContent = '하나씩 따라가 볼게!';
    for (const button of spread.querySelectorAll<HTMLButtonElement>('button')) button.disabled = true;
    let tick = 0;
    function advance() {
      if (tick > 0) line.children[tick - 1]!.className = 'done';
      if (tick === result.path.length - 1) {
        timer = 0;
        if (result.solved) {
          if (!solved.includes(level)) solved.push(level);
          settled = true;
          remember();
          status.textContent = level === trails.length-1 ? '모든 길을 찾았어! 별이 반짝여.' : '별에 닿았어! 다음 길도 찾아볼까?';
          effect('bubble');
          run.dataset.solved = 'true';
          run.textContent = level === trails.length-1 ? '처음부터' : '다음 길';
          controls(true);
        } else if (result.stop) {
          line.children[tick]!.className = 'blocked';
          status.textContent = `${tick+1}번째에 ${result.stop === 'rock' ? '돌이 있어' : '길이 끝나'}. 그 칸을 눌러 봐.`;
          controls();
        } else {
          status.textContent = '아직 별에 닿지 않았어. 순서를 바꿔 볼까?';
          controls();
        }
        run.focus({ preventScroll: true });
        return;
      }
      line.children[tick]!.className = 'current';
      stepOn(result.path[++tick]!);
      timer = window.setTimeout(advance, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 410);
    }
    for (const cell of line.children) cell.className = '';
    timer = window.setTimeout(advance, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220);
  }

  function render(focus = true) {
    window.clearTimeout(timer);
    timer = 0;
    for (const btn of book.querySelectorAll<HTMLButtonElement>('.journey-buttons button')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === activity));
      btn.setAttribute('aria-selected', String(btn.dataset.mode === activity));
      btn.tabIndex = btn.dataset.mode === activity ? 0 : -1;
    }
    get('[role="tabpanel"]').setAttribute('aria-labelledby', `journey-tab-${activity}`);
    spread.classList.toggle('my-spread', activity === 'mine');
    spread.innerHTML = activity === 'picture' ? picture() : activity === 'story' ? story() :
      activity === 'mine' ? editor.html() : pathGame();
    if (activity === 'path') program();
    if (activity === 'mine') editor.afterRender();
    if (focus) {
      get('h2').focus({ preventScroll: true });
      effect('paper');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        get('.tale-copy').animate([{transform:'perspective(700px) rotateY(-27deg)', opacity:.4}, {transform:'none', opacity:1}], {duration:300});
      }
    }
    book.scrollTop = 0;
    pages.scrollTop = 0;
  }

  function editName() {
    if (guest) return;
    const head = get('h2');
    const form = document.createElement('form');
    form.innerHTML = `<label>친구 이름<input aria-label="친구 이름" placeholder="여덟 글자까지" autocomplete="off"/></label>
      <button type="submit" class="go">저장</button><button data-do="cancel" type="button">취소</button>
      <small role="alert"></small>`;
    head.replaceWith(form);
    get('[data-do="rename"]').hidden = true;
    const input = form.querySelector('input')!;
    let composing = false;
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; });
    input.addEventListener('keydown', event => {
      // The Enter that accepts an IME candidate belongs to the input.
      if (event.key === 'Enter' && (composing || event.isComposing)) event.preventDefault();
    });
    input.value = hero.name ?? '';
    input.focus();
    form.onsubmit = event => {
      event.preventDefault();
      if (composing) return;
      let name: string;
      try { name = normalizeName(input.value.trim()); }
      catch {
        get('small').textContent = '글자와 숫자로 여덟 칸까지 써 줘.';
        input.focus();
        return;
      }
      hero = rename(name);
      render();
    };
  }

  book.addEventListener('click', event => {
    const btn = event.target instanceof Element ? event.target.closest('button') : null;
    if (!btn || btn.disabled || (btn.type === 'submit' && btn.form)) return;
    const { mode, picture: index, future, choice, move, do: action } = btn.dataset;
    if (action === 'close') return void closeBook();
    if (action === 'custom') return makeTrail?.(btn, updated => { hero = updated; });
    if (activity === 'mine' && spread.contains(btn)) return editor.click(btn, event);
    if (action === 'first-story') {
      if (activity !== 'picture' || !canStartStory() || spread.inert || !book.open) return;
      activity = 'mine';
      return editor.startFirstStory(event);
    }
    if (action === 'care') { dismissBook(); return care(); }
    if (action === 'try-care') {
      if (!guest && activity === 'picture' && page === 2) openCareBook(hero, btn, event);
      return;
    }
    if (action === 'read-shelf') {
      if (!guest && activity === 'picture') openTaleShelf('read');
      return;
    }
    if (action === 'rename') return editName();
    if (mode && modes.includes(mode as Activity)) { activity = mode as Activity; souvenir = undefined; }
    else if (action === 'endings' && endings.length) souvenir = endings.at(-1);
    else if (action === 'resume-story') souvenir = undefined;
    else if (btn.dataset.souvenir) souvenir = Number(btn.dataset.souvenir);
    else if (index !== undefined) page = Number(index);
    else if (future !== undefined) ending = Number(future);
    else if (action === 'next') page = page === 0 ? 1 : 2;
    else if (choice) {
      choices.push(Number(choice));
      const result = replay(starBook(hero), choices);
      if (result.page.ending && !endings.includes(result.page.page)) endings.push(result.page.page);
      remember();
    }
    else if (action === 'back') { choices.pop(); remember(); }
    else if (action === 'again') { choices = []; remember(); }
    else if (action === 'hint') return showHint();
    else if (action === 'run') return play();
    else if (activity === 'path') {
      if (btn.hasAttribute('data-review-step') && !settled && !timer) {
        return openCorrection(btn, event, hero, trails[level]!, moves, next => {
          moves = next;
          remember();
          program();
        });
      }
      let changed = false;
      if (move && moves.length < PATH_LIMIT) { moves.push(move as Move); changed = true; }
      else if (action === 'undo' && moves.length) { moves.pop(); changed = true; }
      else if (action === 'twice' && moves.length >= 2 && moves.length <= PATH_LIMIT-2) {
        moves.push(...moves.slice(-2));
        changed = true;
      }
      if (changed) {
        settled = false;
        remember();
      }
      return program();
    }
    render();
  });
  book.addEventListener('close', detachBook, { once: true });
  book.addEventListener('keydown', event => {
    const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[role="tab"][data-mode]') : null;
    if (!target) return;
    const index = modes.indexOf(target.dataset.mode as Activity);
    const next = event.key === 'ArrowRight' ? (index + 1) % modes.length
      : event.key === 'ArrowLeft' ? (index + modes.length - 1) % modes.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? modes.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    activity = modes[next]!;
    souvenir = undefined;
    render(false);
    book.querySelector<HTMLButtonElement>(`[data-mode="${activity}"]`)?.focus({ preventScroll: true });
  });
  document.body.append(book);
  render(false);
  book.showModal();
  get('h2').focus({ preventScroll: true });
}
