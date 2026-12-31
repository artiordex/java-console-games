// 파일명: workshop.ts
// 경로: studio/kit/workshop.ts
// 목적: 그림판의 종이 날개 무늬를 그대로 회전하는 삽화에 적용함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-29

const width = 360;
const height = 108;
const maxStrokes = 80;
const maxPoints = 240;
const colors = [
  { hex: '#b64935', label: '주홍' },
  { hex: '#cd952e', label: '황금' },
  { hex: '#3f7d6b', label: '초록' },
  { hex: '#497c9a', label: '하늘' },
  { hex: '#785a85', label: '보라' },
  { hex: '#454b49', label: '연필' },
] as const;

type Point = readonly [number, number];
type Stroke = { color: string; points: Point[] };
/** 두 날개를 편 평면의 무늬 (360 × 108 좌표) */
export type WingDesign = { strokes: Stroke[] };

function copyDesign(design: WingDesign): WingDesign {
  const strokes = design.strokes
    .slice(0, maxStrokes)
    .filter(stroke => colors.some(color => color.hex === stroke.color))
    .map(stroke => ({
      color: stroke.color,
      points: stroke.points.slice(0, maxPoints).filter(([x, y]) =>
        Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= width && y >= 0 && y <= height
      ).map(([x, y]): Point => [x, y]),
    }))
    .filter(stroke => stroke.points.length > 0);
  return { strokes };
}

export function defaultDesign(): WingDesign {
  return {
    strokes: [
      { color: '#b64935', points: [[70, 75], [46, 50], [43, 39], [48, 29], [57, 26], [66, 30], [73, 40], [81, 29], [91, 28], [99, 35], [100, 47], [94, 58], [70, 75]] },
      { color: '#cd952e', points: [[116, 31], [116, 46]] },
      { color: '#cd952e', points: [[108, 38], [124, 38]] },
      { color: '#497c9a', points: [[212, 43], [229, 35], [246, 36], [262, 45], [278, 47], [293, 37], [311, 34], [331, 43]] },
      { color: '#497c9a', points: [[210, 65], [229, 58], [245, 60], [263, 68], [279, 69], [297, 60], [315, 57], [331, 64]] },
    ],
  };
}

function ink(design: WingDesign): string {
  return design.strokes.map(({ color, points }) => {
    const first = points[0];
    if (!first) return '';
    if (points.length === 1) {
      return '<circle cx="' + first[0] + '" cy="' + first[1] + '" r="3.5" fill="' + color + '" opacity=".91"/>';
    }
    return '<polyline points="' + points.map(point => point.join(',')).join(' ') +
      '" fill="none" stroke="' + color + '" stroke-width="6.8" stroke-linecap="round" stroke-linejoin="round" opacity=".91"/>';
  }).join('');
}

function wingPaper(): string {
  return `<rect width="360" height="108" rx="2" fill="#fffdf3"/>
    <rect x="1" y="1" width="358" height="106" rx="2" fill="none" stroke="#bfb39a" stroke-width="2"/>
    <path d="M3 96 Q80 97 177 105 L177 108 H3Z" fill="#e8dfcc"/>
    <path d="M183 1 H358 V9 Q270 7 183 8Z" fill="#e8dfcc"/>
    <path d="M180 1V107" stroke="#c2b097" stroke-width="1.3" stroke-dasharray="6 4"/>
    <path d="M5 4L170 4M190 104L355 104" stroke="#fff" stroke-width="2.6" fill="none"/>`;
}

export function rotor(design: WingDesign): string {
  return `<svg class="lw-rotor" viewBox="0 0 160 160" role="img" aria-label="그림으로 꾸민 종이 헬리콥터" xmlns="http://www.w3.org/2000/svg">
    <g transform="rotate(-4 80 48)">
      <path d="M72 43 L88 40 L91 118 Q84 122 75 118Z" fill="#b5a98e" opacity=".35" transform="translate(2 2)"/>
      <path d="M70 43 L83 40 L90 118 L76 123Z" fill="#f7f0db" stroke="#ada38a" stroke-width="1"/>
      <path d="M83 40 L90 45 L93 112 L90 118Z" fill="#d8ccb0" stroke="#b8ab8e" stroke-width=".7"/>
      <path d="M74 49 L79 118 L89 115" fill="none" stroke="#fffdf1" stroke-width="1.7"/>
      <path d="M78 102 v22 q.1 7 5 7 q5 0 5-7v-18 q0-4-3-4 q-3 0-3 4v17" fill="none" stroke="#6d7975" stroke-width="2" stroke-linecap="round"/>
      <path d="M79 103v20 q0 6 4 6" fill="none" stroke="#e9e9db" stroke-width=".8"/>
      <g class="lw-wing-spin">
        <g transform="translate(9 24) scale(.3944 .28)">
          ${wingPaper()}
          ${ink(copyDesign(design))}
          <path d="M176 0 L183 0 L183 108 L176 108Z" fill="#c7b79d" opacity=".24"/>
        </g>
      </g>
      <path d="M76 51 L70 54 L76 58 L83 53" fill="#fff9e8" stroke="#bfb39a" stroke-width=".65"/>
    </g>
  </svg>`;
}

function designBoard(): string {
  return `<svg class="lw-board" viewBox="0 0 360 108" role="group" tabindex="0"
    aria-label="종이 날개 두 장에 그림 그리기" aria-describedby="wing-hint">
    ${wingPaper()}
    <g class="lw-ink"></g>
    <g class="lw-tip" visibility="hidden" aria-hidden="true" pointer-events="none">
      <circle r="8" fill="none" stroke="#fff" stroke-width="4"/>
      <circle r="8" fill="none" stroke="#385748" stroke-width="2" stroke-dasharray="3 3"/>
      <circle r="3"/>
    </g>
  </svg>`;
}

export function mountWorkshop(container: HTMLElement, design: WingDesign, onDone: (newDesign: WingDesign) => void): void {
  let draft = copyDesign(design);
  let selectedColor: string = colors[0].hex;
  let pointer: number | null = null;
  let activeStroke: Stroke | null = null;
  let cursor: Point = [width / 4, height / 2];
  const history: WingDesign[] = [];

  container.innerHTML = `<div class="lw-workshop">
    <p class="lw-intro">두 날개에 나만의 무늬를 그려 보자!</p>
    <div class="lw-tools" role="group" aria-label="색연필">
      ${colors.map(({ hex, label }) =>
        '<button type="button" class="lw-swatch" style="--lw-color:' + hex +
        '" data-color="' + hex + '" aria-label="' + label + ' 색연필" aria-pressed="false"></button>'
      ).join('')}
      <div class="lw-edits">
        <button type="button" class="lw-undo">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 5L4 10l5 5M4 10h9c4 0 6 2 6 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          되돌리기
        </button>
        <button type="button" class="lw-clear">모두 지우기</button>
      </div>
    </div>
    <div class="lw-paper">${designBoard()}</div>
    <p class="lw-hint" id="wing-hint" aria-live="polite">손가락이나 마우스로 자유롭게 그려 봐.</p>
    <div class="lw-bottom">
      <div class="lw-preview" aria-label="날개 미리보기"></div>
      <div>
        <p class="lw-preview-tip">어떤 무늬가 보이니?</p>
        <button type="button" class="lw-done">
          화면에서 날리기
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12h15m-6-5 6 5-6 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </div>
    </div>
  </div>`;

  const board = container.querySelector<SVGSVGElement>('.lw-board')!;
  const inkLayer = board.querySelector<SVGGElement>('.lw-ink')!;
  const tip = board.querySelector<SVGGElement>('.lw-tip')!;
  const preview = container.querySelector<HTMLElement>('.lw-preview')!;
  const hint = container.querySelector<HTMLElement>('.lw-hint')!;
  const undo = container.querySelector<HTMLButtonElement>('.lw-undo')!;
  const clear = container.querySelector<HTMLButtonElement>('.lw-clear')!;
  const done = container.querySelector<HTMLButtonElement>('.lw-done')!;
  const swatches = container.querySelectorAll<HTMLButtonElement>('.lw-swatch');

  function updateBoard() {
    inkLayer.innerHTML = ink(draft);
  }

  function updatePreview() {
    preview.innerHTML = rotor(draft);
    undo.disabled = history.length === 0;
    clear.disabled = draft.strokes.length === 0;
  }

  function selectColor(hex: string) {
    selectedColor = hex;
    for (const item of swatches) item.setAttribute('aria-pressed', String(item.dataset.color === hex));
  }

  function remember() {
    if (history.length >= maxStrokes) history.shift();
    // 이전 선분은 그리기에서 변경하지 않으므로 배열만 복사함
    history.push({ strokes: [...draft.strokes] });
  }

  function drawingPoint(event: PointerEvent): Point | null {
    const matrix = board.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    const round = (coordinate: number, max: number) => Math.round(Math.max(0, Math.min(max, coordinate)) * 10) / 10;
    return [round(point.x, width), round(point.y, height)];
  }

  function finishStroke() {
    if (!activeStroke) return;
    const current = pointer;
    pointer = null;
    activeStroke = null;
    if (current !== null && board.hasPointerCapture(current)) board.releasePointerCapture(current);
    updatePreview();
  }

  for (const swatch of swatches) swatch.addEventListener('click', () => {
    finishStroke();
    selectColor(swatch.dataset.color ?? colors[0].hex);
  });

  function beginStroke(point: Point) {
    finishStroke();
    if (draft.strokes.length >= maxStrokes) {
      hint.textContent = '날개가 무늬로 가득 찼어. 한 줄을 지우고 더 그릴 수 있어.';
      return false;
    }
    remember();
    activeStroke = { color: selectedColor, points: [point] };
    draft.strokes.push(activeStroke);
    updateBoard();
    return true;
  }

  function extendStroke(point: Point | null) {
    if (!activeStroke) return;
    const points = activeStroke.points;
    const previous = points.at(-1);
    if (!point || !previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) < 1.5) return;
    if (points.length >= maxPoints) {
      hint.textContent = '손을 떼고 새로운 선을 이어 그려 봐.';
      return;
    }
    points.push(point);
    updateBoard();
  }

  board.addEventListener('pointerdown', event => {
    if (pointer !== null || event.button !== 0) return;
    const point = drawingPoint(event);
    if (!point || !beginStroke(point)) return;
    event.preventDefault();
    tip.setAttribute('visibility', 'hidden');
    pointer = event.pointerId;
    board.setPointerCapture(pointer);
    hint.textContent = '손가락이나 마우스로 자유롭게 그려 봐.';
  });

  board.addEventListener('pointermove', event => {
    if (event.pointerId === pointer) extendStroke(drawingPoint(event));
  });

  function stopDrawing(event: PointerEvent) {
    if (event.pointerId === pointer) finishStroke();
  }
  board.addEventListener('pointerup', stopDrawing);
  board.addEventListener('pointercancel', stopDrawing);
  board.addEventListener('lostpointercapture', stopDrawing);

  function showCursor() {
    tip.setAttribute('visibility', 'visible');
    tip.setAttribute('transform', `translate(${cursor[0]} ${cursor[1]})`);
    tip.setAttribute('fill', selectedColor);
  }

  const keyHint = '방향키로 연필을 옮겨. 스페이스로 그리거나 멈춰 봐.';
  board.addEventListener('focus', () => {
    if (pointer !== null) return;
    showCursor();
    hint.textContent = keyHint;
  });
  board.addEventListener('blur', () => {
    tip.setAttribute('visibility', 'hidden');
    if (pointer === null) finishStroke();
    hint.textContent = '손가락이나 마우스로 자유롭게 그려 봐.';
  });
  board.addEventListener('keydown', event => {
    if (event.isComposing || pointer !== null || event.metaKey || event.ctrlKey || event.altKey) return;
    const step = event.shiftKey ? 24 : 6;
    const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    if (dx || dy) {
      event.preventDefault();
      cursor = [Math.max(0, Math.min(width, cursor[0]+dx)), Math.max(0, Math.min(height, cursor[1]+dy))];
      showCursor();
      extendStroke(cursor);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (event.repeat) return;
      showCursor();
      if (activeStroke) {
        finishStroke();
        hint.textContent = keyHint;
      } else if (beginStroke(cursor)) {
        if (event.key === 'Enter') finishStroke();
        hint.textContent = activeStroke ? '방향키로 그리고 스페이스로 멈춰 봐.' : keyHint;
      }
    }
  });

  undo.addEventListener('click', () => {
    finishStroke();
    const previous = history.pop();
    if (!previous) return;
    draft = previous;
    updateBoard();
    updatePreview();
    hint.textContent = '한 번 되돌렸어.';
  });
  clear.addEventListener('click', () => {
    finishStroke();
    if (draft.strokes.length === 0) return;
    remember();
    draft = { strokes: [] };
    updateBoard();
    updatePreview();
    hint.textContent = '깨끗한 날개가 됐어!';
  });
  done.addEventListener('click', () => {
    finishStroke();
    onDone(copyDesign(draft));
  });

  selectColor(selectedColor);
  updateBoard();
  updatePreview();
}

export const workshopStyles = `
.lw-workshop {
  max-width:500px;
  margin-inline:auto;
  color:#3c5247;
  font-size:15px;
  line-height:1.55;
}
.lw-workshop *, .lw-workshop *::before, .lw-workshop *::after { box-sizing:border-box; }
.lw-workshop p { margin:0; }
.lw-intro { max-width:35em; margin-bottom:1em !important; word-break:keep-all; }
.lw-tools { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:0 0 11px; }
.lw-workshop button { font:inherit; cursor:pointer; }
.lw-swatch {
  flex:none;
  width:40px;
  height:40px;
  padding:0;
  border-radius:50%;
  border:5px solid #fcf6e8;
  background:var(--lw-color);
  box-shadow:0 0 0 1px #c2b8a3, inset 0 -3px 3px #3c272032;
}
.lw-swatch[aria-pressed="true"] { box-shadow:0 0 0 2px #415d4c, inset 0 -3px 3px #3c272032; }
.lw-workshop button:focus-visible { outline:3px solid #ba4b34; outline-offset:3px; }
.lw-edits { display:flex; align-items:center; gap:8px; margin-left:auto; }
.lw-edits button {
  display:inline-flex;
  align-items:center;
  gap:3px;
  background:transparent;
  border:0;
  border-bottom:1px solid #a9ab96;
  padding:9px 2px;
  color:#3f6254;
  font-size:14px;
  white-space:nowrap;
}
.lw-edits button:disabled { opacity:.45; cursor:default; }
.lw-edits svg { width:17px; height:17px; }
.lw-paper {
  background:#e8ddc8;
  padding:12px 9px;
  border:1px solid #c9b99f;
  border-radius:4px 9px 5px 6px;
  box-shadow:inset 0 2px 7px #8d775a24;
}
.lw-board {
  display:block;
  width:100%;
  height:auto;
  background:#fffdf3;
  box-shadow:2px 5px 6px #8b72574a;
  touch-action:none;
  user-select:none;
  cursor:crosshair;
}
.lw-board:focus-visible { outline:3px solid #ba4b34; outline-offset:3px; }
.lw-hint { font-size:12px; color:#626c58; margin:9px 0 3px !important; min-height:19px; }
.lw-bottom { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.lw-preview {
  background:radial-gradient(ellipse at center,#e5eee5 0%,#e8eee2 47%,transparent 72%);
  flex:0 1 136px;
  min-width:76px;
}
.lw-preview-tip { color:#686b56; font-size:13px; text-align:right; margin-bottom:7px !important; }
.lw-done {
  display:flex;
  width:fit-content;
  margin-left:auto;
  align-items:center;
  justify-content:center;
  gap:8px;
  padding:12px 15px;
  border:1px solid #963e2e;
  border-radius:6px;
  background:#ba503b;
  color:#fffdf1;
  font-weight:700 !important;
  font-size:14px !important;
  box-shadow:0 3px 0 #8f3c2d;
  white-space:nowrap;
}
.lw-done:hover { background:#aa4431; }
.lw-done:active { transform:translateY(2px); box-shadow:0 1px 0 #8f3c2d; }
.lw-done svg { width:20px; height:20px; }
.lw-rotor { display:block; width:100%; height:auto; overflow:visible; filter:drop-shadow(1px 2px 1px #3d52302e); }
.lw-wing-spin {
  transform-origin: center;
  transform-box: fill-box;
  animation:lw-spin 3.6s ease-in-out infinite;
}
/* 회전면을 비스듬히 내려다보도록 투영해 옆면에서도 두 날개를 구별함 */
@keyframes lw-spin {
  0% { transform:scaleY(.5) rotate(-5deg) scaleY(2); }
  50% { transform:scaleY(.5) rotate(175deg) scaleY(2); }
  100% { transform:scaleY(.5) rotate(355deg) scaleY(2); }
}
@media(max-width:440px) {
  .lw-edits { margin:0 0 0 auto; gap:10px; width:auto; }
  .lw-tools { gap:7px; }
  .lw-paper { padding:8px 6px; }
  .lw-done { padding:10px 11px; gap:5px; }
  .lw-done svg { width:17px; height:17px; }
}
`;
