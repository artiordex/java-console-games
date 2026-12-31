// 아이가 직접 놓은 별과 돌을 저장하고, 친구와 만든 길을 재생한다.
import { arrows, directions, PATH_LIMIT, START, COLS, ROWS } from './adventure.js';
import type { Move } from './adventure.js';
import { CUSTOM_TRAIL_VERSION, replayCustomTrail, reviewCustomTrail } from './custom-trail.js';
import { PAD_ORDER, hintForReplay } from './trail-grid.js';
import type { CustomTrail } from './custom-trail.js';
import { friendName, portraitOf, stageLabel } from './growth.js';
import type { Member } from './family.js';
import type { TaleLook } from './my-tale.js';
import { handleDialogBack, restoreDialogFocus, watchBookFocus } from './dialog-focus.js';
import { commandSlots, openCorrection } from './trail-correction.js';
import { star } from './illustration.js';
import { offerTrailDraft } from './trail-recovery.js';
import type { TrailDraft } from './trail-draft.js';
import { protectConfirmation } from './confirm-tap.js';
import { rockHint } from './trail-repair.js';

type Tool = 'goal' | 'rock';
type Mode = 'edit' | 'solve';

let nextMakerId = 0;
const DEFAULT_TRAIL: CustomTrail = { version: CUSTOM_TRAIL_VERSION, goal: 6, rocks: [1, 3] };

function cloneTrail(trail: CustomTrail): CustomTrail {
  return { version: CUSTOM_TRAIL_VERSION, goal: trail.goal, rocks: [...trail.rocks] };
}

function sameTrail(a: CustomTrail | undefined, b: CustomTrail): boolean {
  return !!a && a.version === b.version && a.goal === b.goal &&
    a.rocks.length === b.rocks.length && a.rocks.every((rock, index) => rock === b.rocks[index]);
}

function sameCells(a: CustomTrail, b: CustomTrail): boolean {
  return a.goal === b.goal && a.rocks.length === b.rocks.length &&
    a.rocks.every(rock => b.rocks.includes(rock));
}

function cellName(board: CustomTrail, cell: number): string {
  const rock = board.rocks.includes(cell);
  const occupant = cell === board.goal ? rock ? '돌 위의 별' : '별' : rock ? '돌' : '빈 칸';
  const start = cell === START ? ', 출발 칸' : '';
  return `${Math.floor(cell / COLS) + 1}행 ${cell % COLS + 1}열, ${occupant}${start}`;
}

/** Open the custom trail editor and solver in a child-friendly modal. */
export function openTrailMaker(
  hero: Member,
  initial: CustomTrail | undefined,
  save: ((board: CustomTrail, onResolved: () => void) => Promise<boolean>) | undefined,
  opener: HTMLElement,
  look?: TaleLook,
  draft?: TrailDraft,
): void {
  const id = ++nextMakerId;
  const incoming = initial === undefined ? undefined : reviewCustomTrail(initial);
  const unreadable = incoming !== undefined && !incoming.valid && incoming.code !== 'no-route';
  let board = incoming?.valid ? cloneTrail(incoming.trail) :
    initial && !unreadable ? cloneTrail(initial) : cloneTrail(DEFAULT_TRAIL);
  let persisted = initial && !unreadable ? cloneTrail(board) : undefined;
  let mode: Mode = save ? 'edit' : 'solve';
  const boardAtOpen = cloneTrail(board);
  let tool: Tool = 'goal';
  let suggested: number | undefined;
  let selected = START;
  let moves: Move[] = [];
  let undoStack: CustomTrail[] = [];
  let saving = false;
  let saveFailed = false;
  let playing = false;
  let confirmOpen = false;
  let closeFocus: HTMLElement | undefined;
  let timer = 0;
  let position = START;
  let announced = unreadable ? incoming!.message : '';

  const dialog = document.createElement('dialog');
  dialog.className = 'trail-maker';
  dialog.setAttribute('aria-labelledby', `trail-maker-title-${id}`);
  dialog.innerHTML = `<div class="tm-shell">
    <header class="tm-head">
      <div class="tm-friend">${portraitOf(hero, `trail-maker-${hero.id}-${id}`, look)}<div><span>${friendName(hero)} · ${stageLabel(hero, look)}</span>
        <h2 id="trail-maker-title-${id}" tabindex="-1">내 길 만들기</h2></div></div>
      <button type="button" data-tm="close" aria-label="길 만들기 닫기">닫기</button>
    </header>
    <p class="tm-intro">별 하나와 돌을 놓아 길을 만들고, 친구가 찾을 수 있는지 함께 살펴봐.</p>
    <div class="tm-layout">
      <section class="tm-place" aria-labelledby="tm-place-title-${id}">
        <h3 id="tm-place-title-${id}">별과 돌 놓기</h3>
        <div class="tm-tools" role="toolbar" aria-label="길에 놓을 것">
          <button type="button" data-tool="goal" aria-pressed="true">별 옮기기</button>
          <button type="button" data-tool="rock" aria-pressed="false">돌 놓기 · 빼기</button>
          <button type="button" data-tm="undo-place" aria-label="놓은 것 되돌리기">되돌리기</button>
        </div>
        <div class="tm-map-wrap"><div class="tm-map" role="grid" aria-label="4열 3행 길 배치"></div>
          <div class="tm-walker" aria-hidden="true">${portraitOf(hero, `trail-maker-walker-${hero.id}-${id}`, look)}</div></div>
        <p class="tm-hintline">칸을 눌러 배치해. 키보드는 칸에 초점을 두고 방향키로 옮긴 뒤 Enter를 눌러.</p>
        <p class="tm-status" role="status" aria-live="polite"></p>
        <p class="tm-edit-status" role="status" aria-live="polite"></p>
      </section>
      <section class="tm-solve" aria-labelledby="tm-solve-title-${id}">
        <div class="tm-solve-head"><h3 id="tm-solve-title-${id}">화살표 순서</h3>
          ${save ? '<button type="button" data-tm="edit">길 고치기</button>' : ''}</div>
        <p class="tm-solve-note">여덟 칸까지 놓아 봐. 놓은 화살표를 누르면 그 칸만 고칠 수 있어.</p>
        <div class="tm-code" role="group" aria-label="내가 놓은 8칸 화살표"></div>
        <div class="tm-arrows" role="group" aria-label="친구가 갈 방향">
          ${PAD_ORDER.map(move => `<button type="button" data-move="${move}" aria-label="${directions[move]}">${arrows[move]}</button>`).join('')}
        </div>
        <div class="tm-play-controls">
          <button type="button" data-tm="undo-move">한 칸 지우기</button>
          <button type="button" data-tm="hint">한 칸 힌트</button>
          <button type="button" data-tm="run" class="tm-primary">출발</button>
        </div>
        <p class="tm-play-status" role="status" aria-live="polite"></p>
      </section>
    </div>
    <footer class="tm-footer">
      <span class="tm-save-status" role="status" aria-live="polite"></span>
      <span class="tm-save-error" role="alert" hidden>저장하지 못했어. 친구첩 저장을 확인한 뒤 다시 눌러 봐.</span>
      <span class="tm-draft-status" role="status"></span>
      ${save ? '<button type="button" data-tm="save" class="tm-save">내 길 저장</button>' : '<span class="tm-readonly">이 길은 도전만 할 수 있어.</span>'}
      ${save ? '<button type="button" data-tm="challenge" class="tm-primary">저장한 길 도전</button>' : ''}
      ${save ? '<button type="button" data-tm="rock-hint" class="tm-primary" hidden>어떤 돌을 뺄까?</button>' : ''}
    </footer>
  </div>
  <div class="tm-confirm" role="alertdialog" aria-modal="true" aria-labelledby="tm-confirm-title-${id}"
    aria-describedby="tm-confirm-detail-${id}" hidden>
    <div class="tm-confirm-card">
      <h3 id="tm-confirm-title-${id}" tabindex="-1">아직 저장하지 않은 길이 있어.</h3>
      <p id="tm-confirm-detail-${id}"></p>
      <p class="tm-confirm-feedback" role="status" aria-live="polite"></p>
      <div class="tm-confirm-actions">
        <button type="button" data-confirm="stay">계속 만들기</button>
        <button type="button" data-confirm="later" hidden>이 탭에 두고 닫기</button>
        <button type="button" data-confirm="save-close" class="tm-primary">저장하고 닫기</button>
        <button type="button" data-confirm="discard">저장하지 않고 닫기</button>
      </div>
    </div>
  </div>`;
  document.body.append(dialog);

  const get = <T extends HTMLElement = HTMLElement>(selector: string): T => dialog.querySelector<T>(selector)!;

  function currentReview() {
    return reviewCustomTrail(board);
  }

  function isSaved() {
    return sameTrail(persisted, board);
  }

  function hasUnsavedChange() {
    return persisted ? !isSaved() : !sameCells(board, boardAtOpen);
  }

  function showDraftStatus() {
    const issue = draft?.issue;
    get('.tm-draft-status').textContent = issue === 'changed'
      ? '이 탭에 다른 임시 길이 있어. 그 길은 그대로 두었어.'
      : issue === 'protected' ? '전에 만들던 길을 읽지 못해 임시 저장을 멈췄어.'
      : issue === 'unavailable' ? '이 탭에 길을 남기지 못했어. 닫기 전에 내 길을 저장해 줘.' : '';
  }

  function keepLayout() {
    if (!draft || !save || unreadable) return false;
    const ok = hasUnsavedChange() ? draft.keep(persisted, board) : draft.clear();
    showDraftStatus();
    return ok;
  }

  function warnBeforeLeave(event: BeforeUnloadEvent) {
    // close() clears .open immediately, but the close event is asynchronous.
    if (!dialog.open || !hasUnsavedChange()) return;
    event.preventDefault();
    event.returnValue = true;
  }

  function syncBeforeUnload() {
    if (hasUnsavedChange()) window.addEventListener('beforeunload', warnBeforeLeave);
    else window.removeEventListener('beforeunload', warnBeforeLeave);
  }

  function focusCell(cell: number) {
    get<HTMLButtonElement>(`.tm-cell[data-cell="${cell}"]`)?.focus({ preventScroll: true });
  }

  function setPosition(cell: number) {
    position = cell;
    const walker = get<HTMLElement>('.tm-walker');
    walker.style.left = `${100 * (cell % COLS) / COLS}%`;
    walker.style.top = `${100 * Math.floor(cell / COLS) / ROWS}%`;
  }

  function renderBoard(focus = false) {
    const grid = get('.tm-map');
    grid.innerHTML = Array.from({ length: ROWS }, (_, row) => `<div class="tm-row" role="row">${Array.from({ length: COLS }, (_, column) => {
      const cell = row * COLS + column;
      const rock = board.rocks.includes(cell);
      const goal = board.goal === cell;
      const occupant = (goal ? 'tm-goal' : '') + (rock ? ' tm-rock' : '');
      const start = cell === START ? ' tm-start' : '';
      const hint = cell === suggested;
      return `<button type="button" role="gridcell" class="tm-cell ${occupant}${start}${hint ? ' tm-suggested' : ''}"
        data-cell="${cell}" aria-label="${cellName(board, cell)}${hint ? ', 이 돌을 빼 볼까?' : ''}" aria-selected="${cell === selected}"
        tabindex="${cell === selected ? '0' : '-1'}" ${mode !== 'edit' || unreadable || saving || playing ? 'disabled' : ''}>
        ${goal ? star : ''}${cell === START ? '<span class="tm-start-label" aria-hidden="true">출발</span>' : ''}</button>`;
    }).join('')}</div>`).join('');
    setPosition(position);
    if (focus) focusCell(selected);
  }

  function renderCode() {
    get('.tm-code').innerHTML = commandSlots(moves, true);
  }

  function updateButtons(review = currentReview()) {
    const active = document.activeElement;
    const editing = mode === 'edit' && !!save && !unreadable;
    const solving = mode === 'solve' && !unreadable;
    for (const step of dialog.querySelectorAll<HTMLButtonElement>('[data-review-step]')) {
      step.disabled = playing || !review.valid || !solving;
    }
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-tool], [data-tm="undo-place"]')) {
      button.hidden = !editing;
      button.disabled = saving || playing || !editing || (button.dataset.tm === 'undo-place' && undoStack.length === 0);
    }
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-move], [data-tm="undo-move"], [data-tm="hint"], [data-tm="run"]')) {
      button.hidden = !solving;
      button.disabled = playing || !review.valid || !solving ||
        (button.hasAttribute('data-move') && moves.length >= PATH_LIMIT) ||
        (button.dataset.tm === 'undo-move' && moves.length === 0) ||
        (button.dataset.tm === 'run' && moves.length === 0 && board.goal !== START);
    }
    if (solving && !playing && active instanceof HTMLButtonElement && active.disabled &&
        dialog.contains(active) && active.matches('[data-move],[data-tm="undo-move"]')) {
      get(moves.length === PATH_LIMIT ? '[data-tm="run"]' : '[data-move]').focus();
    }
    const editButton = get<HTMLButtonElement>('[data-tm="edit"]');
    if (editButton) editButton.hidden = !save || mode === 'edit';
    const challenge = get<HTMLButtonElement>('[data-tm="challenge"]');
    if (challenge) {
      const help = get<HTMLButtonElement>('[data-tm="rock-hint"]');
      help.hidden = !editing || review.valid || (review.code !== 'no-route' && review.code !== 'goal-blocked');
      challenge.hidden = !editing || !help.hidden;
      challenge.disabled = !review.valid || !isSaved() || saving || unreadable;
    }
    const saveButton = get<HTMLButtonElement>('[data-tm="save"]');
    if (saveButton) {
      saveButton.disabled = !review.valid || isSaved() || saving || playing || unreadable;
      saveButton.textContent = '내 길 저장';
    }
    get<HTMLButtonElement>('[data-tm="close"]').disabled = saving;
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-confirm]')) {
      button.disabled = saving || playing;
    }
    const confirmSave = get<HTMLButtonElement>('[data-confirm="save-close"]');
    confirmSave.hidden = !save || !review.valid || unreadable;
    confirmSave.disabled = saving || playing;
    confirmSave.textContent = '저장하고 닫기';
    get<HTMLElement>('.tm-save-error').hidden = !saveFailed;
    const saveStatus = get('.tm-save-status');
    saveStatus.textContent = isSaved() ? '저장한 길' : '아직 저장하지 않은 길';
    saveStatus.setAttribute('data-saved', String(isSaved()));
    dialog.dataset.mode = mode;
    get('.tm-place h3').hidden = mode !== 'edit';
    get('.tm-tools').hidden = mode !== 'edit';
    get('.tm-hintline').hidden = mode !== 'edit';
    get('.tm-status').hidden = mode !== 'edit';
    get('.tm-edit-status').hidden = mode !== 'edit';
    get('.tm-solve').hidden = mode !== 'solve';
    get('h2').textContent = mode === 'edit' ? '내 길 만들기' : '내 길 풀기';
    get('.tm-intro').textContent = mode === 'edit'
      ? '별 하나와 돌을 놓아 길을 만들고, 친구가 찾을 수 있는지 함께 살펴봐.'
      : '친구가 별을 찾도록 화살표 순서를 만들고 한 칸씩 따라가 봐.';
    syncBeforeUnload();
  }

  function announceReview(review = currentReview()) {
    const status = get('.tm-status');
    if (unreadable) status.textContent = incoming!.message;
    else if (review.valid) status.textContent = `이 길로 별까지 갈 수 있어! 가장 짧은 길은 ${review.solution.length}칸이야.`;
    else status.textContent = review.message;
  }

  function clearHint() {
    for (const button of dialog.querySelectorAll('.tm-hint-arrow')) button.classList.remove('tm-hint-arrow');
  }

  function refresh(options: { focusCell?: boolean } = {}) {
    const review = currentReview();
    clearHint();
    renderBoard(options.focusCell ?? false);
    renderCode();
    announceReview(review);
    updateButtons(review);
    get('.tm-play-status').textContent = announced || (mode === 'solve' ? '화살표를 고르고 출발을 눌러 봐.' : '길을 저장하면 친구와 도전할 수 있어.');
    get('.tm-edit-status').textContent = announced || '길을 고친 뒤 저장하고 친구와 도전해 봐.';
  }

  function stopPlayback() {
    window.clearTimeout(timer);
    timer = 0;
    playing = false;
  }

  function changedBoard(next: CustomTrail, focus = false) {
    if (sameCells(board, next)) return;
    undoStack.push(cloneTrail(board));
    if (undoStack.length > 80) undoStack.shift();
    board = cloneTrail(next);
    suggested = undefined;
    keepLayout();
    saveFailed = false;
    moves = [];
    announced = currentReview().valid ? '길을 바꿨어. 이제 저장할 수 있어.' : '돌을 빼거나 별을 옮겨 보자.';
    setPosition(START);
    refresh({ focusCell: focus });
  }

  function place(cell: number) {
    if (mode !== 'edit' || unreadable || saving || playing) return;
    selected = cell;
    if (tool === 'goal') {
      if (cell === START && board.goal !== START) {
        announced = '별은 출발 칸과 다른 곳에 놓아 줘.';
        refresh({ focusCell: true });
        return;
      }
      if (board.goal === cell) {
        refresh({ focusCell: true });
        return;
      }
      changedBoard({ ...board, goal: cell }, true);
      return;
    }
    if (cell === START) {
      announced = '출발 칸은 비워 두자. 돌은 다른 칸에 놓아 봐.';
      refresh({ focusCell: true });
      return;
    }
    if (cell === board.goal && !board.rocks.includes(cell)) {
      announced = '별과 돌은 같은 칸에 둘 수 없어. 별을 옮긴 뒤 돌을 놓아 봐.';
      refresh({ focusCell: true });
      return;
    }
    const rocks = board.rocks.includes(cell) ? board.rocks.filter(rock => rock !== cell) : [...board.rocks, cell].sort((a, b) => a - b);
    changedBoard({ ...board, rocks }, true);
  }

  function undoPlacement() {
    const previous = undoStack.pop();
    if (!previous || mode !== 'edit' || saving || playing) return;
    board = cloneTrail(previous);
    suggested = undefined;
    keepLayout();
    saveFailed = false;
    moves = [];
    announced = '한 번 되돌렸어. 다시 놓아 볼까?';
    setPosition(START);
    refresh();
    focusCell(selected);
  }

  function chooseTool(next: Tool) {
    tool = next;
    suggested = undefined;
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-tool]')) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
    }
  }

  function suggestRock() {
    if (mode !== 'edit' || !save || unreadable || saving || playing) return;
    const hint = rockHint(board);
    if (!hint) return;
    chooseTool('rock');
    selected = suggested = hint.cell;
    announced = hint.count === 1 ? '테두리가 있는 돌 하나를 빼 볼까?'
      : `돌 ${hint.count}개를 빼면 길이 열려. 이 돌부터 빼 볼까?`;
    refresh({ focusCell: true });
  }

  function addMove(move: Move) {
    if (mode !== 'solve' || playing || unreadable || !currentReview().valid || moves.length >= PATH_LIMIT) return;
    moves.push(move);
    announced = `${moves.length}번째는 ${directions[move]} ${arrows[move]}`;
    delete get<HTMLButtonElement>('[data-tm="run"]').dataset.solved;
    setPosition(START);
    refresh();
  }

  function resetProgram(message: string) {
    announced = message;
    delete get<HTMLButtonElement>('[data-tm="run"]').dataset.solved;
    setPosition(START);
    refresh();
  }

  function showHint() {
    if (mode !== 'solve' || playing || unreadable) return;
    const review = currentReview();
    if (!review.valid) {
      announced = review.message;
      refresh();
      return;
    }
    const replay = replayCustomTrail(board, moves);
    const hint = hintForReplay(board, replay);
    renderCode();
    clearHint();
    const keep = hint?.keep ?? moves.length;
    setPosition(replay.path[keep]!);
    const steps = dialog.querySelectorAll('.tm-step');
    for (let index = 0; index < keep; index++) steps[index]!.classList.add('tm-done');
    if (!hint) {
      announced = '별에 닿는 순서야! 출발을 눌러 봐.';
      get('[data-tm="run"]').classList.add('tm-hint-arrow');
    } else if (keep < moves.length) {
      announced = (hint.move ? '여기서 길을 바꿔 볼까?' : '벌써 별에 닿았어!') +
        ` 뒤에서 ${moves.length - keep}칸을 지워 봐.`;
      for (let index = keep; index < moves.length; index++) steps[index]!.classList.add('tm-blocked');
      get('[data-tm="undo-move"]').classList.add('tm-hint-arrow');
    } else if (hint.move) {
      announced = `${keep + 1}번째는 ${directions[hint.move]} ${arrows[hint.move]} 한 칸이야.`;
      steps[keep]!.classList.add('tm-hint-step');
      get(`[data-move="${hint.move}"]`).classList.add('tm-hint-arrow');
    }
    get('.tm-play-status').textContent = announced;
  }

  function play() {
    if (mode !== 'solve' || playing || unreadable) return;
    const review = currentReview();
    if (!review.valid) return;
    const result = replayCustomTrail(board, moves);
    const run = get<HTMLButtonElement>('[data-tm="run"]');
    playing = true;
    announced = '친구가 화살표를 따라가 볼게.';
    setPosition(START);
    refresh();
    const slots = dialog.querySelectorAll<HTMLElement>('.tm-step');
    let step = 0;
    const interval = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350;
    function finish() {
      timer = 0;
      playing = false;
      if (result.stop) {
        const blocked = Math.max(0, result.path.length - 1);
        slots[blocked]?.classList.add('tm-blocked');
        announced = `${blocked + 1}번째 화살표에서 ${result.stop === 'rock' ? '돌을 만났어' : '길이 끝났어'}. 화살표를 바꿔 봐.`;
      } else if (result.solved) {
        announced = '별을 찾았어! 화살표를 보고 잘 찾아왔어.';
        run.dataset.solved = 'true';
      } else {
        announced = '아직 별에 닿지 않았어. 화살표 순서를 바꿔 볼까?';
        delete run.dataset.solved;
      }
      get('.tm-play-status').textContent = announced;
      updateButtons();
      run.focus({ preventScroll: true });
    }
    function advance() {
      if (!dialog.open) return stopPlayback();
      if (step > 0) slots[step - 1]?.classList.replace('tm-current', 'tm-done');
      if (step >= result.path.length - 1) return finish();
      slots[step]?.classList.add('tm-current');
      setPosition(result.path[step + 1]!);
      step++;
      timer = window.setTimeout(advance, interval);
    }
    timer = window.setTimeout(advance, interval);
  }

  function hideConfirmation(event?: MouseEvent) {
    if (!confirmOpen) return;
    confirmOpen = false;
    get('.tm-confirm').hidden = true;
    get('.tm-shell').inert = false;
    protectConfirmation(get('.tm-shell'), event);
    if (closeFocus?.isConnected) closeFocus.focus({ preventScroll: true });
    closeFocus = undefined;
  }

  function requestClose(event?: MouseEvent) {
    if (saving) return;
    if (!save || unreadable || !hasUnsavedChange()) {
      dialog.close();
      return;
    }
    confirmOpen = true;
    const canLeave = keepLayout();
    get('[data-confirm="later"]').hidden = !canLeave;
    get(`#tm-confirm-detail-${id}`).textContent = canLeave
      ? '이 탭에 두면 다음에 이어서 만들 수 있어. 탭을 닫으면 사라질 수 있어.'
      : '저장하지 않고 닫으면 지금 놓은 별과 돌은 사라져.';
    protectConfirmation(get('[data-confirm="discard"]'), event);
    protectConfirmation(get('[data-confirm="save-close"]'), event);
    closeFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    get('.tm-confirm').hidden = false;
    get('.tm-shell').inert = true;
    get('.tm-confirm-feedback').textContent = '';
    get<HTMLButtonElement>('[data-confirm="save-close"]').hidden = !currentReview().valid;
    get<HTMLButtonElement>('[data-confirm="stay"]').focus({ preventScroll: true });
  }

  async function persist(): Promise<boolean> {
    if (!save || saving || playing || unreadable) return false;
    const review = currentReview();
    if (!review.valid || isSaved()) return false;
    saving = true;
    const snapshot = cloneTrail(board);
    announced = '내 길을 저장하는 중이야…';
    get(confirmOpen ? '.tm-confirm h3' : 'h2').focus({ preventScroll: true });
    updateButtons(review);
    let succeeded = false;
    try {
      // A merge, copy or explicit discard settles the conflict later and
      // reloads the album. Close this editor before its navigation guard runs.
      succeeded = await save(snapshot, () => {
        draft?.clear();
        dialog.close();
      });
      if (succeeded) {
        persisted = cloneTrail(snapshot);
        keepLayout();
        saveFailed = false;
        announced = '내 길을 저장했어! 이제 친구와 도전해 봐.';
      } else {
        keepLayout();
        saveFailed = true;
        announced = '저장하지 못했어. 잠깐 뒤에 다시 눌러 봐.';
      }
    } catch {
      keepLayout();
      saveFailed = true;
      announced = '저장하지 못했어. 잠깐 뒤에 다시 눌러 봐.';
    } finally {
      saving = false;
      if (dialog.isConnected) {
        refresh();
        if (confirmOpen) get('.tm-confirm-feedback').textContent = saveFailed
          ? '저장에 실패했어. ‘저장하고 닫기’를 다시 눌러 줘.' : '';
        else {
          const next = succeeded ? dialog.querySelector<HTMLButtonElement>('[data-tm="challenge"]') :
            dialog.querySelector<HTMLButtonElement>('[data-tm="save"]');
          if (next && !next.hidden && !next.disabled) next.focus({ preventScroll: true });
        }
      }
    }
    return succeeded;
  }

  function selectMode(next: Mode) {
    if (playing || unreadable || (next === 'edit' && !save) || (next === 'solve' && !isSaved())) return;
    mode = next;
    moves = [];
    setPosition(START);
    announced = next === 'solve' ? '저장한 길에 화살표를 놓고 출발해 봐.' : '별과 돌을 다시 놓아 볼 수 있어.';
    const run = dialog.querySelector<HTMLButtonElement>('[data-tm="run"]');
    if (run) delete run.dataset.solved;
    refresh();
    if (next === 'edit') focusCell(selected);
    else {
      const review = currentReview();
      const first = review.valid ? review.solution[0] : undefined;
      get<HTMLButtonElement>(first ? `[data-move="${first}"]` : '[data-tm="run"]')?.focus({ preventScroll: true });
    }
  }

  dialog.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null;
    if (!target || target instanceof HTMLButtonElement && target.disabled) return;
    const action = target.dataset.tm;
    const confirmAction = target.dataset.confirm;
    if (confirmAction === 'stay') { hideConfirmation(event); return; }
    if (confirmAction === 'later') {
      if (keepLayout()) dialog.close();
      else {
        get('[data-confirm="later"]').hidden = true;
        get('.tm-confirm-feedback').textContent = '이 탭에 남기지 못했어. 내 길 저장을 해 줘.';
        get('[data-confirm="stay"]').focus();
      }
      return;
    }
    if (confirmAction === 'discard') {
      draft?.clear();
      dialog.close();
      return;
    }
    if (confirmAction === 'save-close') {
      void (async () => {
        if (await persist()) dialog.close();
        else get<HTMLButtonElement>('[data-confirm="save-close"]').focus({ preventScroll: true });
      })();
      return;
    }
    if (action === 'close') { requestClose(event); return; }
    if (action === 'save') { void persist(); return; }
    if (action === 'challenge') { selectMode('solve'); return; }
    if (action === 'rock-hint') { suggestRock(); return; }
    if (action === 'edit') { selectMode('edit'); return; }
    if (action === 'undo-place') { undoPlacement(); return; }
    if (target.hasAttribute('data-review-step') && mode === 'solve' && !playing) {
      return openCorrection(target, event, hero, board, moves, next => {
        moves = next;
        resetProgram(`${Number(target.dataset.reviewStep) + 1}번째 화살표만 바꿨어. 출발해 볼까?`);
      }, look);
    }
    if (action === 'undo-move') { moves.pop(); resetProgram('마지막 화살표를 지웠어. 다시 골라 봐.'); return; }
    if (action === 'hint') { showHint(); return; }
    if (action === 'run') { play(); return; }
    if (target.dataset.tool === 'goal' || target.dataset.tool === 'rock') {
      if (mode !== 'edit' || saving || playing) return;
      chooseTool(target.dataset.tool);
      const status = tool === 'goal' ? '별 옮기기를 골랐어. 별을 놓을 칸을 눌러 봐.' : '돌 놓기·치우기를 골랐어. 칸을 눌러 돌을 놓거나 치워 봐.';
      announced = status;
      refresh();
      return;
    }
    const cell = target.dataset.cell;
    if (cell !== undefined) { place(Number(cell)); return; }
    const move = target.dataset.move;
    if (move && Object.hasOwn(arrows, move)) addMove(move as Move);
  });

  dialog.addEventListener('keydown', event => {
    if (confirmOpen) {
      if (event.key === 'Tab') {
        const buttons = [...get('.tm-confirm').querySelectorAll<HTMLButtonElement>('button:not([disabled]):not([hidden])')];
        const first = buttons[0];
        const last = buttons.at(-1);
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
      return;
    }
    if (event.key === 'Enter' && event.repeat) {
      event.preventDefault();
      return;
    }
    if (mode !== 'edit' || unreadable || saving || playing) return;
    const cell = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[role="gridcell"]') : null;
    if (!cell) return;
    const index = Number(cell.dataset.cell);
    const row = Math.floor(index / COLS), column = index % COLS;
    const target = event.key === 'ArrowLeft' ? (column ? index - 1 : -1)
      : event.key === 'ArrowRight' ? (column < COLS - 1 ? index + 1 : -1)
      : event.key === 'ArrowUp' ? (row ? index - COLS : -1)
      : event.key === 'ArrowDown' ? (row < ROWS - 1 ? index + COLS : -1)
      : event.key === 'Home' ? row * COLS
      : event.key === 'End' ? row * COLS + COLS - 1 : -1;
    if (target < 0) return;
    event.preventDefault();
    selected = target;
    renderBoard(true);
  });

  handleDialogBack(dialog, () => {
    if (saving) return;
    if (confirmOpen) {
      hideConfirmation();
      return;
    }
    requestClose();
  });
  dialog.addEventListener('close', () => {
    stopPlayback();
    window.removeEventListener('beforeunload', warnBeforeLeave);
    dialog.remove();
    restoreDialogFocus(opener);
  }, { once: true });

  refresh();
  if (incoming && !incoming.valid && incoming.code === 'no-route') {
    announced = incoming.message;
    get('.tm-play-status').textContent = announced;
  } else if (!save) {
    announced = '이 길은 도전만 할 수 있어. 화살표를 찾아 보자.';
    get('.tm-play-status').textContent = announced;
  }
  let focus = get('h2');
  if (save && draft && !unreadable) {
    // A page restored from history can show an older album. Even a draft
    // identical to this view may differ from the latest durable board.
    if (draft.found) {
      focus = offerTrailDraft(dialog, draft, friendName(hero), board, !!persisted, pending => {
        if (pending) {
          undoStack.push(cloneTrail(board));
          board = cloneTrail(pending);
          announced = '만들던 길을 펼쳤어. 별과 돌을 마저 놓아 봐.';
          refresh();
        }
        dialog.scrollTop = 0;
        get('h2').focus({ preventScroll: true });
      })!;
    }
    showDraftStatus();
  }
  dialog.showModal();
  watchBookFocus(dialog, dialog);
  focus.focus({ preventScroll: true });
}
