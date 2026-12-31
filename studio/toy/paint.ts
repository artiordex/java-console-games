import { apply, initial, MAX_STROKES, MAX_STROKE_POINTS, MAX_INK_POINTS, DRAW_SIZE } from "./model.js";
import type { Stroke } from "./model.js";
import { hamster } from "./hamster.js";
import { openPaintDraft } from "./paint-draft.js";
import { eraseTopStrokeAt, ERASER_HIT_RADIUS } from "./paint-eraser.js";
import { flipInkHorizontally } from "./paint-transform.js";
import { protectConfirmation } from "./confirm-tap.js";
import { handleDialogBack } from "./dialog-focus.js";

const PAPER = 400;
const SVG_NS = "http://www.w3.org/2000/svg";
const COLORS = [
  { name: "주황", value: "#e8753e" },
  { name: "노랑", value: "#f2bd36" },
  { name: "연두", value: "#87ab48" },
  { name: "초록", value: "#338d79" },
  { name: "하늘", value: "#438ec4" },
  { name: "보라", value: "#8465b8" },
  { name: "분홍", value: "#da7195" },
  { name: "빨강", value: "#ce4941" },
  { name: "갈색", value: "#966348" },
  { name: "검정", value: "#393433" },
] as const;
const WIDTHS = [
  { name: "가는 선", value: 5 },
  { name: "보통 선", value: 12 },
  { name: "굵은 선", value: 27 },
] as const;

type Point = Stroke["points"][number];
type PaintFrame = { ink: Stroke[]; mirrored: boolean };

function pathData(points: readonly Point[]): string {
  const first = points[0];
  if (!first) return "";
  const start = `M ${first.x} ${first.y}`;
  if (points.length === 1) return `${start} L ${first.x} ${first.y}`;
  return `${start} ${points.slice(1).map(({ x, y }) => `L ${x} ${y}`).join(" ")}`;
}

function strokeMarkup(stroke: Stroke, width = stroke.width, color = stroke.color): string {
  return `<path d="${pathData(stroke.points)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

export function inkPaths(ink: readonly Stroke[], outline: number): string {
  const edge = ink.map(stroke => strokeMarkup(stroke, stroke.width + outline * 2, "#fffdf4")).join("");
  const drawing = ink.map(stroke => strokeMarkup(stroke)).join("");
  return edge + drawing;
}

// Keep the original strokes and their order, and lay a white silhouette underneath
// the whole drawing. A single dot or an open line can be a friend too.
export function inkArt(ink: readonly Stroke[], paths = inkPaths): string {
  if (ink.every(stroke => stroke.points.length === 0)) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" aria-hidden="true"></svg>';
  }
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { points, width } of ink) {
    const radius = width / 2;
    for (const { x, y } of points) {
      left = Math.min(left, x - radius);
      top = Math.min(top, y - radius);
      right = Math.max(right, x + radius);
      bottom = Math.max(bottom, y + radius);
    }
  }
  const span = Math.max(right - left, bottom - top);
  const outline = span * 0.035;
  const side = span * 1.2;
  const x = (left + right - side) / 2;
  const y = (top + bottom - side) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${side} ${side}" width="100%" height="100%" aria-hidden="true" focusable="false">${paths(ink, outline)}</svg>`;
}

function icon(name: "close" | "undo" | "redo" | "clear" | "check" | "eraser" | "pattern" | "mirror" | "previous"): string {
  const shapes = {
    close: '<path d="M8 8l16 16M24 8L8 24"/>',
    undo: '<path d="M13 8L5 14l8 6M6 14h12a9 9 0 0 1 0 18" transform="translate(0 -3)"/>',
    redo: '<path d="M19 8l8 6-8 6M26 14H14a9 9 0 0 0 0 18" transform="translate(0 -3)"/>',
    clear: '<path d="M5 9h22M12 9V5h8v4M8 9l1.5 18h13L24 9M13 14v8M19 14v8"/>',
    check: '<path d="M6 16l7 7L27 9"/>',
    eraser: '<path d="M5 20 18 7a4 4 0 0 1 6 0l4 4a4 4 0 0 1 0 6L17 28H9l-4-4a3 3 0 0 1 0-4ZM11 28l10-10M14 11l8 8"/>',
    pattern: '<path d="M5 8h13v17H5zM11 5h13v17M19 8l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
    mirror: '<path d="M16 4v24M12 9l-5 5 5 5M20 9l5 5-5 5M7 24h5M20 24h5"/>',
    previous: '<path d="M14 6H5v9M5 6l5 5M5 11a11 11 0 1 1-1 10M17 13v7m5-7v7M17 20h5"/>',
  };
  return `<svg viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4" aria-hidden="true">${shapes[name]}</svg>`;
}

function crayon(color: string): string {
  return `<svg viewBox="0 0 56 42" width="56" height="42" aria-hidden="true">
    <g transform="translate(4 33) rotate(-28)">
      <path d="M3-6H40L51 0 40 6H3Q0 6 0 3v-6Q0-6 3-6Z" fill="${color}" stroke="#583e31" stroke-opacity=".38"/>
      <path d="M8-6V6m26-12V6" stroke="#fff7df" stroke-opacity=".86" stroke-width="4"/>
      <path d="M12-6V6m18-12V6" stroke="#583e31" stroke-opacity=".29" stroke-width="2"/>
      <path d="M15-1H27" stroke="#fff7df" stroke-opacity=".6" stroke-width="2" stroke-linecap="round"/>
      <path d="M40-6L51 0" stroke="#fff" stroke-opacity=".3"/>
      <path d="M3 4H40" stroke="#402b24" stroke-opacity=".17" stroke-linecap="round" stroke-width="2"/>
    </g>
  </svg>`;
}

function paintMarkup(): string {
  return `<header class="paint-head">
    <div class="paint-heading">
      <svg viewBox="0 0 46 46" width="40" height="40" aria-hidden="true">
        <rect x="7" y="3" width="32" height="38" rx="6" transform="rotate(-9 23 22)" stroke="#b89b69" fill="#fff8e6" stroke-width="1.5"/>
        <path d="M16 20q-5-8 1-9 4 0 6 6 5-7 9-3 6 5-8 15-8-1-8-9Z" fill="#dc7194" stroke="#8f434c" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M12 32l3 2 3-3M29 32l3 1" fill="none" stroke="#c6a067" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
      <h2 id="toy-paint-title">내 친구 그리기</h2>
    </div>
    <div class="paint-template-tools">
      <button class="paint-hamster" type="button" data-paint="hamster" aria-label="햄스터 밑그림 넣기">${inkArt(hamster())}<span>햄스터</span></button>
      <button class="paint-pattern" type="button" data-paint="pattern" aria-label="친구 그림을 밑그림으로 가져오기" title="친구 그림으로 시작해요" hidden>${icon("pattern")}<span>친구 그림</span></button>
      <button class="paint-previous" type="button" data-paint="previous" aria-label="저장 전 그림 불러오기" title="저장하기 전 그림을 불러와요" hidden>${icon("previous")}<span>저장 전 그림</span></button>
    </div>
    <button class="paint-close" type="button" data-paint="close" aria-label="닫기">${icon("close")}</button>
  </header>
  <section class="paint-draft-choice" data-paint="draft-choice" role="group" aria-label="임시 그림 선택" hidden>
    <p>어느 쪽에서 시작할까?</p>
    <div>
      <button type="button" data-paint="resume">
        <svg data-paint="draft-preview" viewBox="0 0 ${PAPER} ${PAPER}" aria-hidden="true"></svg>
        <span>이어 그리기</span>
      </button>
      <button type="button" data-paint="start-over">
        <svg data-paint="base-preview" viewBox="0 0 ${PAPER} ${PAPER}" aria-hidden="true"></svg>
        <span>처음부터</span>
      </button>
    </div>
    <p data-paint="draft-error" role="status"></p>
  </section>
  <div class="paint-workbench">
    <div class="paint-sheet">
      <svg class="paint-board" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAPER} ${PAPER}" tabindex="0" role="group"
        aria-label="그림 종이" aria-describedby="toy-paint-keyboard">
        <g data-paint="strokes"></g>
        <g class="paint-cursor" aria-hidden="true" visibility="hidden" pointer-events="none">
          <circle r="10" fill="none" stroke="#fff" stroke-width="4"/>
          <circle r="10" fill="none" stroke="#395855" stroke-width="2" stroke-dasharray="3 3"/>
          <circle r="2" fill="#395855"/>
        </g>
      </svg>
      <span id="toy-paint-keyboard" class="paint-sr">방향키로 연필을 옮겨요. 스페이스로 그리기 시작하거나 멈춰요. 엔터로 점을 찍어요.</span>
    </div>
    <div class="paint-tray">
      <fieldset>
        <legend>색연필</legend>
        <div class="paint-colors">
          ${COLORS.map(({ name, value }, index) => `<button type="button" class="paint-color" data-color="${value}" aria-label="${name}" title="${name}" aria-pressed="${index === 0}">${crayon(value)}</button>`).join("")}
        </div>
      </fieldset>
      <fieldset>
        <legend>굵기와 고치기</legend>
        <div class="paint-widths">
          ${WIDTHS.map(({ name, value }, index) => `<button type="button" class="paint-width" data-width="${value}" aria-label="${name}" title="${name}" aria-pressed="${index === 1}"><span style="--dot:${value}px"></span></button>`).join("")}
        </div>
        <button type="button" class="paint-eraser" data-paint="eraser" aria-label="획 지우개" title="선을 눌러 획 하나를 지워요" aria-pressed="false">${icon("eraser")}<span>획 지우개</span></button>
      </fieldset>
    </div>
  </div>
  <div class="paint-status" role="status" aria-live="polite"></div>
  <footer class="paint-foot">
    <div class="paint-history" role="group" aria-label="그림 고치기">
      <button type="button" data-paint="undo">${icon("undo")}<span>되돌리기</span></button>
      <button type="button" data-paint="redo">${icon("redo")}<span>다시 하기</span></button>
      <button type="button" data-paint="mirror" aria-label="그림 좌우 뒤집기" title="종이를 좌우로 뒤집어요">${icon("mirror")}<span>좌우 뒤집기</span></button>
      <button type="button" data-paint="clear">${icon("clear")}<span>모두 지우기</span></button>
    </div>
    <button class="paint-done" type="button" data-paint="save">${icon("check")}<span>완성!</span></button>
  </footer>`;
}

const PAINT_STYLE = `
.toy-paint {
  --paint-wood: #e9cfa3;
  --paint-text: #514136;
  --paint-paper: #fffdf3;
  box-sizing: border-box;
  width: min(740px, 96vw);
  max-width: 96vw;
  max-height: 96vh;
  max-height: 96dvh;
  margin: auto;
  padding: 16px 22px 18px;
  border: 1px solid #cda876;
  border-radius: 24px;
  background:
    repeating-linear-gradient(95deg,#fff3d715 0 2px,#aa75400b 3px 4px,transparent 4px 22px),
    linear-gradient(150deg,#f3dfbc 0%,var(--paint-wood) 60%,#d8b682 100%);
  box-shadow: inset 0 2px 2px #fff5db, inset 0 -5px 6px #9e704229, 0 17px 50px #483a3266;
  color: var(--paint-text);
  font-family: inherit;
  overflow: auto;
}
.toy-paint *, .toy-paint *::before, .toy-paint *::after { box-sizing: border-box; }
.toy-paint::backdrop { background: #40352c8a; backdrop-filter: blur(2px); }
.toy-paint button {
  min-width: 44px;
  min-height: 44px;
  touch-action: manipulation;
  user-select: none;
  font: inherit;
  color: inherit;
  border: 1px solid #ba956d;
  border-radius: 13px;
  background: #fff6df;
  box-shadow: 0 3px #bb9369, inset 0 1px #fffdf8;
  cursor: pointer;
}
.toy-paint button:focus-visible, .toy-paint .paint-board:focus-visible {
  outline: 3px solid #1b6d67;
  outline-offset: 2px;
}
.toy-paint button:active:not(:disabled) { transform: translateY(2px); box-shadow: 0 1px #a07a54; }
.toy-paint button:disabled { opacity: .42; box-shadow: none; cursor: default; }
.paint-head { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:12px; }
.paint-heading { display:flex; align-items:center; gap:8px; }
.paint-template-tools { display:flex; align-items:center; justify-content:flex-end; gap:6px; min-height:44px; margin-left:auto; }
.toy-paint .paint-hamster { display:flex; align-items:center; gap:2px; padding:0 8px 0 0; font-size:14px; font-weight:bold; }
.paint-hamster svg { width:43px; height:40px; }
.toy-paint .paint-pattern, .toy-paint .paint-previous { display:flex; align-items:center; justify-content:center; gap:4px; min-height:44px; padding:0 9px; font-size:13px; font-weight:700; white-space:nowrap; }
.toy-paint .paint-pattern svg, .toy-paint .paint-previous svg { width:23px; height:23px; flex:none; }
.toy-paint .paint-template-tools [hidden] { display:none; }
@media(max-width:430px) {
  .paint-heading>svg { display:none; }
  .toy-paint .paint-head { gap:5px; }
  .paint-heading { flex:1 1 auto; }
  .toy-paint .paint-heading h2 { font-size:clamp(15px,4.6vw,18px); word-break:keep-all; }
  .toy-paint .paint-pattern { padding-inline:3px; gap:2px; }
  .toy-paint .paint-pattern svg { width:19px; }
}
@media(max-width:390px) {
  .paint-hamster span { display:none; }
  .toy-paint .paint-hamster { padding:0; }
}
.paint-heading h2 { margin:0; font-size:clamp(18px,3.6vw,25px); font-weight:800; line-height:1.2; letter-spacing:-.04em; }
.toy-paint .paint-close { display:grid;place-items:center; width:44px;height:44px;padding:0; border-radius:50%; }
.paint-workbench { display:grid;grid-template-columns:minmax(0,1fr) 194px;align-items:center;justify-content:center;gap:18px; }
.paint-sheet {
  position:relative;
  justify-self:center;
  width:min(100%, 440px, calc(96dvh - 188px));
  min-width: 0;
  max-width:440px;
  aspect-ratio:1;
  padding:0;
  border-radius:9px;
  box-shadow:
    1px 2px 0 #e9d9bd, 2px 4px 0 #fff9e8, 2px 5px 0 #bda27a,
    3px 7px 10px #77513448;
  background: var(--paint-paper);
}
.toy-paint .paint-board {
  display:block;
  width:100%;
  height:100%;
  aspect-ratio:1;
  overflow:hidden;
  touch-action:none;
  pointer-events:auto;
  user-select:none;
  cursor:crosshair;
  border:1px solid #ead9b5;
  border-radius:9px;
  background:
    radial-gradient(ellipse at 17% 28%,#c4b39d20 .4px,transparent .7px) 0 0 / 7px 9px,
    radial-gradient(ellipse at 58% 72%,#997e6520 .35px,transparent .7px) 0 0 / 11px 7px,
    var(--paint-paper);
}
.paint-tray {
  display:flex;
  flex-direction:column;
  align-items:stretch;
  justify-content:center;
  gap:14px;
  padding:13px;
  border:1px solid #c6a071;
  border-radius:16px;
  background:#b489511b;
  box-shadow:inset 0 2px 4px #8c613227,inset 0 -1px #fff6e4a0;
}
.paint-tray fieldset { margin:0; padding:0; min-inline-size:0; border:0; }
.paint-tray legend { margin:0 0 6px; padding:0; font-size:13px; line-height:1.2; font-weight:700; }
.paint-colors { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px; }
.toy-paint .paint-color {
  display:grid;
  place-items:center;
  padding:2px 0;
  height:45px;
  border-radius:9px;
  background:#f7e4bc;
  border-color:#b78e61;
  box-shadow:inset 0 2px 3px #8a62321c,0 1px #fff5dc5e;
}
.paint-color svg { max-width:100%; overflow:visible; }
.toy-paint .paint-color[aria-pressed="true"], .toy-paint .paint-width[aria-pressed="true"] {
  border-color:#246e64;
  box-shadow:0 0 0 2px #246e64 inset,0 2px 0 #a78d60;
  background:#fffdf4;
}
.paint-widths { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px; }
.toy-paint .paint-width { display:grid;place-items:center;padding:0; }
.paint-width span { display:block;width:var(--dot);height:var(--dot);border-radius:50%;background:#61544a; }
.toy-paint .paint-eraser { display:flex;align-items:center;justify-content:center;gap:4px;width:100%;min-height:44px;margin-top:6px;padding:3px 8px;font-size:13px;font-weight:700; }
.toy-paint .paint-eraser svg { width:22px;height:22px;flex:none; }
.toy-paint .paint-eraser[aria-pressed="true"] { background:#f7d8cc;border-color:#9a4a3e;box-shadow:0 0 0 2px #9a4a3e inset,0 2px #a8795c; }
.toy-paint.paint-eraser-mode .paint-board { cursor:cell; }
.paint-status { min-height:calc(2.4em + 3px); font-size:12px;line-height:1.2; color:#7c4930; padding:3px 0 0; }
.paint-draft-choice { min-height:190px; display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center; }
.paint-draft-choice[hidden] { display:none; }
.paint-draft-choice p { margin:0;max-width:30em;line-height:1.45;font-weight:700;word-break:keep-all; }
.paint-draft-choice p:empty { display:none; }
.paint-draft-choice>div { display:flex;align-items:center;justify-content:center;gap:12px;max-width:100%; }
.paint-draft-choice button { display:grid;gap:10px;justify-items:center;align-items:center;min-height:48px;padding:7px 7px 10px;font-size:clamp(14px,4vw,17px);font-weight:700;word-break:keep-all; }
.paint-draft-choice button svg { display:block;width:clamp(78px,min(36vw,45dvh),225px);aspect-ratio:1;border-radius:8px;background:var(--paint-paper);border:1px solid #e8cc98; }
.paint-draft-choice [data-paint="resume"] { background:#23645b;color:#fffdf3;border-color:#1c534b;box-shadow:0 3px #1c534b; }
.paint-draft-choice [data-paint="resume"]:disabled { opacity:1;background:#e5d4b3;color:#66503a;box-shadow:none;border-color:#ba956d; }
.paint-draft-choice .paint-discard { padding:10px;max-width:9em; }
@media(max-height:410px) {
  .paint-draft-choice { gap:8px;min-height:0; }
  .paint-draft-choice button svg { width:clamp(68px,calc(98dvh - 206px),170px); }
}
.toy-paint[data-draft-choice="true"] .paint-workbench,
.toy-paint[data-draft-choice="true"] .paint-status,
.toy-paint[data-draft-choice="true"] .paint-foot { display:none; }
.paint-foot { display:flex;align-items:center;justify-content:space-between;gap:10px; }
.paint-history { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.paint-history button, .toy-paint .paint-done { display:flex;gap:5px;align-items:center;justify-content:center; min-height:48px; padding:7px 12px; font-size:14px; font-weight:700; }
.paint-history button[hidden] { display:none; }
.paint-history button[data-paint="mirror"] { min-width:48px; }
.toy-paint .paint-done {
  color:#fffdf3;
  background:linear-gradient(#48a193,#27776b);
  box-shadow:0 4px #1a514b,inset 0 1px #ffffff54;
  border-color:#22685d;
  border-radius:16px;
  min-width:126px;
  min-height:50px;
  font-size:19px;
  flex-shrink:0;
}
.toy-paint .paint-done:active:not(:disabled) { box-shadow:0 2px #1a514b; }
.paint-sr {
  position:absolute;
  width:1px;
  height:1px;
  padding:0;
  margin:-1px;
  overflow:hidden;
  clip:rect(0,0,0,0);
  white-space:nowrap;
  border:0;
}
@media (min-width:681px) and (max-width:755px) and (min-height:651px) {
  .paint-history button { padding-inline:6px; gap:3px; }
}
@media (max-width:680px), (max-height:650px) {
  .toy-paint { padding:11px 13px 14px; border-radius:20px;max-height:98dvh; }
  .paint-head { margin-bottom:8px; }
  .paint-workbench { grid-template-columns:1fr;gap:12px; }
  .paint-sheet { width:min(100%, 400px, max(148px, calc(98dvh - 366px))); }
  .paint-tray { gap:7px; padding:8px; }
  .paint-tray fieldset:last-child { display:grid; grid-template-columns:minmax(144px,3fr) minmax(85px,2fr); gap:5px; }
  .toy-paint .paint-eraser { margin:0; padding:3px; }
  .paint-tray legend { font-size:12px; margin-bottom:4px; }
  .paint-colors { grid-template-columns:repeat(5,minmax(0,1fr)); gap:4px; }
  .toy-paint .paint-color { height:44px; }
  .paint-history button { width:44px;min-height:46px;padding:4px; }
  .paint-history button span { position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap; }
  .paint-history button[data-paint="mirror"] { width:44px; }
  .paint-foot, .paint-history { gap:6px; }
  .toy-paint .paint-done { min-height:46px;min-width:105px;font-size:17px; }
}
@media (max-height:650px) {
  .toy-paint { padding:7px 8px 10px; }
  .paint-head { margin-bottom:6px; }
  .paint-heading svg { width:32px; height:32px; }
  .paint-workbench { gap:9px; }
  .paint-sheet { width:min(100%,max(148px,calc(98dvh - 318px))); }
  .paint-tray { gap:6px; padding:6px; }
  .paint-tray legend { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
}
@media (max-width:360px) {
  .toy-paint { padding-inline:8px; }
  .toy-paint .paint-done { min-width:80px; padding:4px; }
  .paint-history button[data-paint="mirror"] { min-width:44px; }
}
@media (min-width:480px) and (max-height:650px) and (orientation:landscape) {
  .paint-workbench { grid-template-columns:minmax(0,1fr) minmax(254px,1.15fr); }
  .paint-sheet { width:min(100%,max(148px,calc(98dvh - 153px))); }
}
@media (prefers-reduced-motion:reduce) {
  .toy-paint button:active:not(:disabled) { transform:none; }
}
@media (forced-colors: active) {
  .toy-paint .paint-color[aria-pressed="true"],
  .toy-paint .paint-width[aria-pressed="true"],
  .toy-paint .paint-eraser[aria-pressed="true"] {
    border: 3px solid Highlight;
    box-shadow: none;
  }
  .toy-paint .paint-width span {
    forced-color-adjust: none;
    background: CanvasText;
  }
  .toy-paint button:focus-visible, .toy-paint .paint-board:focus-visible {
    outline-color: Highlight;
  }
}
`;

type ActiveStroke = { stroke: Stroke; node: SVGPathElement; path: string; pointLimit: number };

function cloneInk(ink: readonly Stroke[]): Stroke[] {
  return ink.map(stroke => ({
    color: stroke.color,
    width: stroke.width,
    points: stroke.points.map(point => ({ ...point })),
  }));
}

function clampToPaper(coordinate: number): number {
  return Math.round(Math.max(0, Math.min(PAPER, coordinate)));
}

export function openPaint(
  ink: readonly Stroke[],
  save: (ink: Stroke[], asNew: boolean, saved: () => void) => void | boolean | Promise<void | boolean>,
  id?: number,
  albumFull = false,
  origin = "",
  pickPattern?: (place: (ink: readonly Stroke[]) => void) => void,
  previousDrawing?: readonly Stroke[],
  openingEvent?: MouseEvent,
  onFinished?: (event: MouseEvent) => void,
): void {
  if (document.querySelector(".toy-paint[open]")) return;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const dialog = document.createElement("dialog");
  dialog.className = "toy-paint";
  dialog.setAttribute("aria-labelledby", "toy-paint-title");
  dialog.innerHTML = `<style>${PAINT_STYLE}</style>${paintMarkup()}`;

  const board = dialog.querySelector<SVGSVGElement>(".paint-board")!;
  const strokes = dialog.querySelector<SVGGElement>('[data-paint="strokes"]')!;
  const cursor = dialog.querySelector<SVGGElement>(".paint-cursor")!;
  const status = dialog.querySelector<HTMLElement>(".paint-status")!;
  const undo = dialog.querySelector<HTMLButtonElement>('[data-paint="undo"]')!;
  const redo = dialog.querySelector<HTMLButtonElement>('[data-paint="redo"]')!;
  const clear = dialog.querySelector<HTMLButtonElement>('[data-paint="clear"]')!;
  const eraser = dialog.querySelector<HTMLButtonElement>('[data-paint="eraser"]')!;
  const template = dialog.querySelector<HTMLButtonElement>('[data-paint="hamster"]')!;
  const patternButton = dialog.querySelector<HTMLButtonElement>('[data-paint="pattern"]')!;
  const mirror = dialog.querySelector<HTMLButtonElement>('[data-paint="mirror"]')!;
  const previousButton = dialog.querySelector<HTMLButtonElement>('[data-paint="previous"]')!;
  const done = dialog.querySelector<HTMLButtonElement>('[data-paint="save"]')!;
  const close = dialog.querySelector<HTMLButtonElement>('[data-paint="close"]')!;
  const draftChoice = dialog.querySelector<HTMLElement>('[data-paint="draft-choice"]')!;
  const resume = dialog.querySelector<HTMLButtonElement>('[data-paint="resume"]')!;
  const startOver = dialog.querySelector<HTMLButtonElement>('[data-paint="start-over"]')!;
  const colors = [...dialog.querySelectorAll<HTMLButtonElement>(".paint-color")];
  const widths = [...dialog.querySelectorAll<HTMLButtonElement>(".paint-width")];
  const isNewFriend = id === undefined;
  const canPickPattern = isNewFriend && typeof pickPattern === "function";

  const sourceInk = cloneInk(ink);
  let previousInk: Stroke[] | null = null;
  if (!isNewFriend && previousDrawing) {
    try {
      const checked = apply(initial(), { type: "draw", ink: [...previousDrawing] }).ink;
      if (checked.length > 0) previousInk = checked;
    } catch {
      previousInk = null;
    }
  }
  let current = cloneInk(sourceInk);
  let mirrored = false;
  let editRevision = 0;
  let patternRequest = 0;
  let pendingDraft: Stroke[] | null = null;
  let choicePending = false;
  let touched = false;
  let saving = false;
  let saveSucceeded = false;
  let draftWarning = "";
  let operationNotice = "";
  const last = current.at(-1);
  let color: string = COLORS.find(item => item.value === last?.color)?.value ?? COLORS[0].value;
  let width: number = WIDTHS.find(item => item.value === last?.width)?.value ?? WIDTHS[1].value;
  const previous: PaintFrame[] = [];
  const next: PaintFrame[] = [];
  let active: ActiveStroke | null = null;
  let activePointer: number | null = null;
  let keyboardDrawing = false;
  let keyboardPoint: Point = { x: PAPER / 2, y: PAPER / 2 };
  let tool: "pencil" | "eraser" = "pencil";

  const draft = openPaintDraft(() => window.sessionStorage, id, sourceInk, origin);
  const loadedDraft = draft.loaded;
  let detached = loadedDraft.type === "detached";
  if (loadedDraft.type === "draft" || loadedDraft.type === "detached") {
    pendingDraft = loadedDraft.ink;
    choicePending = true;
    dialog.dataset.draftChoice = "true";
    draftChoice.hidden = false;
    // Show the whole sheet, including dots at the edges and a deliberately
    // erased draft. The editable strokes stay untouched until a choice.
    resume.querySelector("svg")!.innerHTML = pendingDraft.map(stroke => strokeMarkup(stroke)).join("");
    if (detached) {
      draftChoice.querySelector("p")!.textContent = albumFull
        ? "친구가 바뀌었어. 임시 그림을 새 친구로 만들려면 빈자리가 필요해. 닫으면 이 탭에 그대로 남아."
        : "원래 그림이 바뀌었어. 그리던 그림을 새 친구로 만들까? 지금 친구는 그대로 남아.";
      resume.querySelector("span")!.textContent = "새 친구로 이어 그리기";
      resume.disabled = albumFull;
      startOver.classList.add("paint-discard");
      startOver.textContent = "임시 그림 버리기";
    } else if (sourceInk.length) {
      startOver.querySelector("svg")!.innerHTML = sourceInk.map(stroke => strokeMarkup(stroke)).join("");
      startOver.querySelector("span")!.textContent = "저장한 그림부터";
    }
  } else if (loadedDraft.type === "protected") {
    draftWarning = "다른 판의 임시 그림은 그대로 뒀어. 지금 그리는 그림은 ‘완성!’을 눌러서 저장해 줘.";
  } else if (loadedDraft.type === "unavailable") {
    draftWarning = "임시 그림을 읽지 못했어. 계속 그릴 수 있지만 닫으면 보관하지 못할 수 있어.";
  }

  function countPoints(): number {
    return current.reduce((count, stroke) => count + stroke.points.length, 0);
  }

  function syncControls(): void {
    const pointerDrawing = activePointer !== null;
    for (const button of colors) button.disabled = saving || choicePending || pointerDrawing;
    for (const button of widths) button.disabled = saving || choicePending || pointerDrawing;
    undo.disabled = saving || pointerDrawing || (!active && previous.length === 0);
    redo.disabled = saving || pointerDrawing || !!active || next.length === 0;
    clear.disabled = saving || pointerDrawing || (current.length === 0 && !active);
    eraser.disabled = saving || choicePending || !!active;
    template.disabled = saving || choicePending || !!active || current.length !== 0;
    patternButton.disabled = saving || choicePending || !!active || current.length !== 0;
    mirror.disabled = saving || choicePending || !!active || current.length === 0;
    previousButton.disabled = saving || choicePending || touched || previousInk === null;
    previousButton.hidden = isNewFriend || previousInk === null || !draft.writable || detached || !current.length;
    close.disabled = saving;
    template.hidden = choicePending || current.length !== 0 || !!active;
    patternButton.hidden = !canPickPattern || choicePending || current.length !== 0 || !!active;
    mirror.hidden = !isNewFriend;
    done.disabled = saving || pointerDrawing || (current.length === 0 && !active);
    const full = current.length >= MAX_STROKES || countPoints() >= MAX_INK_POINTS;
    status.textContent = [
      full ? "종이가 꽉 찼어요. 되돌리거나 지워 봐요." : "",
      draftWarning,
      operationNotice,
    ].filter(Boolean).join(" ");
    dialog.setAttribute("aria-busy", String(saving));
  }

  function renderInk(): void {
    if (mirrored) strokes.setAttribute("transform", `translate(${DRAW_SIZE} 0) scale(-1 1)`);
    else strokes.removeAttribute("transform");
    strokes.innerHTML = current.map(stroke => strokeMarkup(stroke)).join("");
    syncControls();
  }

  function replaceInk(replacement: Stroke[]): void {
    touched = true;
    editRevision += 1;
    operationNotice = "";
    previous.push({ ink: current, mirrored });
    // Drawing snapshots share untouched strokes. A bounded history also keeps
    // repeated clear-and-redraw play from retaining every prior paper forever.
    if (previous.length > MAX_STROKES + 20) previous.shift();
    current = replacement;
    if (current.length === 0) mirrored = false;
    next.length = 0;
    syncControls();
  }

  function chooseTool(next: "pencil" | "eraser"): void {
    tool = next;
    const erasing = tool === "eraser";
    dialog.classList.toggle("paint-eraser-mode", erasing);
    eraser.setAttribute("aria-pressed", String(erasing));
    const radius = erasing ? ERASER_HIT_RADIUS : 10;
    for (const circle of [...cursor.querySelectorAll<SVGCircleElement>("circle")].slice(0, 2)) {
      circle.setAttribute("r", String(radius));
    }
    operationNotice = erasing
      ? "선 위를 눌러 맨 위 획 하나를 지워요. 되돌리기로 다시 살릴 수 있어요."
      : "";
    syncControls();
  }

  function eraseAt(point: Point): void {
    const target = mirrored ? { x: DRAW_SIZE - point.x, y: point.y } : point;
    const replacement = eraseTopStrokeAt(current, target);
    if (!replacement) {
      operationNotice = "이 자리에 지울 획이 없어요.";
      syncControls();
      return;
    }
    replaceInk(replacement);
    renderInk();
    persistDraft();
  }

  function snapshotInk(): Stroke[] {
    const raw = active ? [...current, active.stroke] : current;
    return mirrored ? flipInkHorizontally(raw) : cloneInk(raw);
  }

  function beforeLeave(event: BeforeUnloadEvent): void {
    if (!saveSucceeded && touched && !persistDraft()) {
      event.preventDefault();
      event.returnValue = true;
    }
  }

  function persistDraft(force = false): boolean {
    if (!force && !touched) return true;
    const base = detached && loadedDraft.type === "detached" ? loadedDraft.base : sourceInk;
    if (!draft.write(base, snapshotInk(), detached ? "detached" : origin)) {
      if (draft.writable) draftWarning = draft.changed
        ? "다른 화면에서 임시 그림이 바뀌었어. 이 그림도 남기려면 ‘완성!’을 눌러 줘."
        : "임시 그림을 보관할 수 없어. 저장 공간이나 이 탭의 저장 권한을 확인해 줘.";
      window.addEventListener("beforeunload", beforeLeave);
      syncControls();
      return false;
    }
    draftWarning = "";
    if (!active) window.removeEventListener("beforeunload", beforeLeave);
    syncControls();
    return true;
  }

  function showEditor(event: MouseEvent): void {
    choicePending = false;
    delete dialog.dataset.draftChoice;
    draftChoice.hidden = true;
    draftChoice.replaceChildren();
    protectConfirmation(dialog, event);
    renderInk();
    board.focus({ preventScroll: true });
  }

  resume.addEventListener("click", event => {
    if (!choicePending || !pendingDraft) return;
    current = cloneInk(pendingDraft);
    pendingDraft = null;
    touched = true;
    operationNotice = "";
    showEditor(event);
  });
  startOver.addEventListener("click", event => {
    if (!choicePending || !pendingDraft) return;
    const question = detached
      ? "그리던 임시 그림을 버릴까? 되돌릴 수 없어."
      : sourceInk.length
        ? "그리던 그림을 지우고 저장한 그림부터 다시 그릴까?"
        : "그리던 그림을 지우고 빈 종이에서 다시 그릴까?";
    if (!window.confirm(question)) return;
    if (!draft.remove()) {
      draftChoice.querySelector('[data-paint="draft-error"]')!.textContent = draft.changed
        ? "다른 화면에서 임시 그림이 바뀌었어. 닫고 다시 열어 봐."
        : "임시 그림을 지우지 못했어. 그림은 그대로야. 다시 눌러 줘.";
      return;
    }
    if (detached && !sourceInk.length) {
      dismiss();
      return;
    }
    // An ordinary restart is reversible while drawing. A detached draft
    // belongs to a different friend and must never enter this undo stack.
    if (!detached) previous.push({ ink: pendingDraft, mirrored: false });
    detached = false;
    current = cloneInk(sourceInk);
    pendingDraft = null;
    touched = false;
    operationNotice = previous.length ? "‘되돌리기’를 누르면 그리던 그림이 돌아와." : "";
    showEditor(event);
  });

  function beginStroke(point: Point): void {
    const pointLimit = Math.min(MAX_STROKE_POINTS, MAX_INK_POINTS - countPoints());
    if (saving || choicePending || active || current.length >= MAX_STROKES || pointLimit <= 0) return;
    touched = true;
    editRevision += 1;
    // Reload can begin before pointerup, keyup or even blur. Save the stroke
    // in progress at that boundary, and warn only if the snapshot fails.
    window.addEventListener("beforeunload", beforeLeave);
    const start = mirrored ? { x: DRAW_SIZE - point.x, y: point.y } : point;
    const stroke: Stroke = { color, width, points: [{ ...start }] };
    const node = document.createElementNS(SVG_NS, "path");
    node.setAttribute("d", pathData(stroke.points));
    node.setAttribute("fill", "none");
    node.setAttribute("stroke", color);
    node.setAttribute("stroke-width", String(width));
    node.setAttribute("stroke-linecap", "round");
    node.setAttribute("stroke-linejoin", "round");
    strokes.append(node);
    active = { stroke, node, path: `M ${start.x} ${start.y}`, pointLimit };
    syncControls();
  }

  function extendStroke(point: Point): void {
    if (!active) return;
    const { stroke, node, pointLimit } = active;
    const last = stroke.points[stroke.points.length - 1];
    const target = mirrored ? { x: DRAW_SIZE - point.x, y: point.y } : point;
    if (target.x === last.x && target.y === last.y) return;
    if (stroke.points.length >= pointLimit) {
      if (!status.textContent) status.textContent = "연필을 들어 한 번 더 그려 봐요.";
      return;
    }
    stroke.points.push({ ...target });
    active.path += ` L ${target.x} ${target.y}`;
    node.setAttribute("d", active.path);
  }

  function finishStroke(): void {
    if (!active) return;
    const { stroke } = active;
    active = null;
    replaceInk([...current, stroke]);
    persistDraft();
  }

  function stopDrawing(): void {
    if (activePointer !== null && board.hasPointerCapture(activePointer)) {
      board.releasePointerCapture(activePointer);
    }
    activePointer = null;
    keyboardDrawing = false;
    finishStroke();
  }

  function pointFrom(event: PointerEvent): Point {
    const matrix = board.getScreenCTM();
    if (!matrix) return { ...keyboardPoint };
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return {
      x: clampToPaper(point.x),
      y: clampToPaper(point.y),
    };
  }

  function updateKeyboardCursor(): void {
    cursor.setAttribute("transform", `translate(${keyboardPoint.x} ${keyboardPoint.y})`);
    cursor.setAttribute("visibility", "visible");
  }

  board.addEventListener("pointerdown", event => {
    if (saving || choicePending || event.button !== 0 || activePointer !== null) return;
    event.preventDefault();
    stopDrawing();
    board.focus({ preventScroll: true });
    const point = pointFrom(event);
    if (tool === "eraser") {
      keyboardPoint = point;
      updateKeyboardCursor();
      eraseAt(point);
      return;
    }
    cursor.setAttribute("visibility", "hidden");
    beginStroke(point);
    if (!active) return;
    activePointer = event.pointerId;
    board.setPointerCapture(event.pointerId);
    syncControls();
  });
  board.addEventListener("pointermove", event => {
    if (event.pointerId !== activePointer || !active) {
      if (tool === "eraser" && activePointer === null && !choicePending) {
        keyboardPoint = pointFrom(event);
        updateKeyboardCursor();
      }
      return;
    }
    const coalesced = event.getCoalescedEvents?.() ?? [];
    for (const sample of coalesced.length ? coalesced : [event]) {
      extendStroke(pointFrom(sample));
    }
  });
  board.addEventListener("pointerup", event => {
    if (event.pointerId !== activePointer) return;
    extendStroke(pointFrom(event));
    stopDrawing();
  });
  function cancelPointer(event: PointerEvent): void {
    if (event.pointerId === activePointer) stopDrawing();
  }
  board.addEventListener("pointercancel", cancelPointer);
  board.addEventListener("lostpointercapture", cancelPointer);

  board.addEventListener("keydown", event => {
    if (saving || choicePending || activePointer !== null) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      (event.shiftKey ? redo : undo).click();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redo.click();
      return;
    }
    const step = event.shiftKey ? 24 : 6;
    const directions: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const direction = directions[event.key];
    if (direction) {
      event.preventDefault();
      keyboardPoint = {
        x: clampToPaper(keyboardPoint.x + direction.x),
        y: clampToPaper(keyboardPoint.y + direction.y),
      };
      updateKeyboardCursor();
      if (keyboardDrawing) extendStroke(keyboardPoint);
    } else if (event.key === " ") {
      event.preventDefault();
      if (event.repeat) return;
      updateKeyboardCursor();
      if (tool === "eraser") eraseAt(keyboardPoint);
      else if (keyboardDrawing) stopDrawing();
      else {
        beginStroke(keyboardPoint);
        keyboardDrawing = active !== null;
      }
    } else if (event.key === "Enter" && !event.repeat) {
      event.preventDefault();
      updateKeyboardCursor();
      if (tool === "eraser") {
        eraseAt(keyboardPoint);
        return;
      }
      stopDrawing();
      beginStroke(keyboardPoint);
      stopDrawing();
    }
  });
  board.addEventListener("blur", () => {
    cursor.setAttribute("visibility", "hidden");
    if (activePointer === null) stopDrawing();
  });

  for (const button of colors) {
    button.setAttribute("aria-pressed", String(button.dataset.color === color));
    button.disabled = saving || choicePending;
    button.addEventListener("click", () => {
      stopDrawing();
      chooseTool("pencil");
      color = button.dataset.color!;
      for (const item of colors) item.setAttribute("aria-pressed", String(item === button));
    });
  }
  for (const button of widths) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.width) === width));
    button.disabled = saving || choicePending;
    button.addEventListener("click", () => {
      stopDrawing();
      chooseTool("pencil");
      width = Number(button.dataset.width);
      for (const item of widths) item.setAttribute("aria-pressed", String(item === button));
    });
  }
  patternButton.addEventListener("click", () => {
    if (!canPickPattern || saving || choicePending || active || current.length !== 0) return;
    const request = ++patternRequest;
    const revision = editRevision;
    try {
      pickPattern?.(selected => {
        if (request !== patternRequest) return;
        patternRequest += 1;
        if (!dialog.open || !dialog.isConnected || saving || choicePending || active ||
            current.length !== 0 || editRevision !== revision) return;
        let replacement: Stroke[];
        try {
          replacement = apply(initial(), { type: "draw", ink: [...selected] }).ink;
        } catch {
          operationNotice = "친구 그림을 가져오지 못했어. 다른 그림을 골라 줘.";
          syncControls();
          return;
        }
        if (replacement.length === 0) {
          operationNotice = "그림이 있는 친구를 밑그림으로 골라 줘.";
          syncControls();
          return;
        }
        replaceInk(replacement);
        mirrored = false;
        operationNotice = "친구 그림을 가져왔어. 색연필로 덧그려도 돼.";
        renderInk();
        persistDraft();
        board.focus();
      });
    } catch {
      if (request === patternRequest) patternRequest += 1;
      operationNotice = "친구 그림을 열지 못했어. 다시 눌러 줘.";
      syncControls();
    }
  });
  eraser.addEventListener("click", () => {
    stopDrawing();
    chooseTool(tool === "eraser" ? "pencil" : "eraser");
  });
  mirror.addEventListener("click", () => {
    if (!isNewFriend || saving || choicePending || active || current.length === 0) return;
    previous.push({ ink: current, mirrored });
    if (previous.length > MAX_STROKES + 20) previous.shift();
    mirrored = !mirrored;
    editRevision += 1;
    touched = true;
    operationNotice = mirrored
      ? "종이를 좌우로 뒤집었어. 되돌리기로 돌아갈 수 있어."
      : "그림을 원래 방향으로 돌렸어. 되돌리기로 돌아갈 수 있어.";
    next.length = 0;
    renderInk();
    persistDraft();
  });
  previousButton.addEventListener("click", () => {
    if (isNewFriend || saving || choicePending || touched || detached || !previousInk) return;
    replaceInk(cloneInk(previousInk));
    mirrored = false;
    operationNotice = "저장 전 그림을 불러왔어. ‘완성!’을 눌러야 저장돼.";
    renderInk();
    persistDraft();
    board.focus();
  });
  undo.addEventListener("click", () => {
    const hadFocus = document.activeElement === undo;
    stopDrawing();
    const earlier = previous.pop();
    if (!earlier) return;
    next.push({ ink: current, mirrored });
    current = earlier.ink;
    mirrored = earlier.mirrored;
    editRevision += 1;
    touched = true;
    operationNotice = "";
    renderInk();
    persistDraft();
    if (hadFocus && undo.disabled && !redo.disabled) redo.focus({ preventScroll: true });
  });
  redo.addEventListener("click", () => {
    const hadFocus = document.activeElement === redo;
    stopDrawing();
    const later = next.pop();
    if (!later) return;
    previous.push({ ink: current, mirrored });
    current = later.ink;
    mirrored = later.mirrored;
    editRevision += 1;
    touched = true;
    operationNotice = "";
    renderInk();
    persistDraft();
    if (hadFocus && redo.disabled && !undo.disabled) undo.focus({ preventScroll: true });
  });
  template.addEventListener("click", () => {
    if (active || current.length) return;
    replaceInk(hamster());
    renderInk();
    persistDraft();
    board.focus({ preventScroll: true });
  });
  clear.addEventListener("click", () => {
    const hadFocus = document.activeElement === clear;
    stopDrawing();
    if (current.length === 0) return;
    if (!window.confirm("그림을 모두 지울까? 되돌리기를 누르면 다시 살릴 수 있어.")) {
      operationNotice = "그림을 그대로 두었어.";
      syncControls();
      return;
    }
    replaceInk([]);
    renderInk();
    persistDraft();
    if (hadFocus && clear.disabled && !undo.disabled) undo.focus({ preventScroll: true });
  });
  function closeEditor(): void {
    if (saving) return;
    const savedDraft = persistDraft();
    if (!saveSucceeded && touched && !savedDraft &&
        !window.confirm("임시 그림을 보관하지 못했어. 지금 닫으면 이 그림을 잃을 수 있어. 닫을까?")) {
      return;
    }
    dismiss();
  }
  close.addEventListener("click", closeEditor);
  handleDialogBack(dialog, closeEditor);
  function saved(): void {
    saveSucceeded = true;
    touched = false;
    window.removeEventListener("beforeunload", beforeLeave);
    if (draft.writable && !draft.remove()) {
      draftWarning = "친구에게 그림은 저장했지만 임시본을 지우지 못했어.";
    }
    dismiss();
  }
  done.addEventListener("click", async event => {
    stopDrawing();
    if (saving || current.length === 0 || choicePending) return;
    const result = snapshotInk();
    touched = true;
    operationNotice = "";
    persistDraft(true);
    saving = true;
    // Disabling the active button would move keyboard input outside the dialog.
    board.focus({ preventScroll: true });
    syncControls();
    try {
      const accepted = await save(result, detached, saved);
      if (accepted === false) {
        throw new Error("그림을 저장하지 못했어.");
      }
      saved();
    } catch {
      saving = false;
      operationNotice = draftWarning
        ? "친구첩에 저장하지 못했어. 그림은 이 창에 남아 있어. 다시 눌러 줘."
        : "친구첩에 저장하지 못했어. 임시 그림을 보관했어. 다시 눌러 줘.";
      syncControls();
      if (document.activeElement === board) done.focus({ preventScroll: true });
      return;
    }
    onFinished?.(event);
  });

  const onPageHide = () => {
    if (!saveSucceeded && touched) persistDraft();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden" && !saveSucceeded && touched) persistDraft();
  };
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("visibilitychange", onVisibilityChange);
  // Native close is queued. Remove this sheet now, before the next drawing
  // can reuse its IDs or a late close can steal the next keyboard command.
  function dismiss(): void {
    dialog.close();
    detach();
  }
  function detach(): void {
    dialog.removeEventListener("close", onClosed);
    window.removeEventListener("beforeunload", beforeLeave);
    window.removeEventListener("pagehide", onPageHide);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    dialog.remove();
    if (opener?.isConnected && document.activeElement === document.body) {
      opener.focus({ preventScroll: true });
    }
  }
  function onClosed(): void {
    // A native close outside the buttons has not gone through closeEditor.
    if (!saveSucceeded && touched) persistDraft();
    detach();
  }
  dialog.addEventListener("close", onClosed, { once: true });

  renderInk();
  document.body.append(dialog);
  protectConfirmation(dialog, openingEvent);
  dialog.showModal();
  if (choicePending) (resume.disabled ? close : resume).focus({ preventScroll: true });
}
