import { protectConfirmation } from "./confirm-tap.js";
import { findFriends } from "./album-search.js";
import type { FriendFilter } from "./album-search.js";
import { handleDialogBack, returnFocus } from "./dialog-focus.js";
import { GROUP_SIZE, LIMIT, groupOf } from "./family.js";
import type { Family, Member } from "./family.js";
import { friendName, portraitOf, stageLabel } from "./growth.js";
import type { Stroke } from "./model.js";

type Picker = { mode: "companion" | "pattern"; select: (member: Member) => void };

export type AlbumIntent =
  | { type: "add" }
  | { type: "select" | "edit" | "remove"; id: number };

function icon(name: "book" | "close" | "pencil" | "trash" | "add" | "heart" | "previous" | "next" | "sprout" | "bloom" | "trail"): string {
  const paths = {
    book: '<path d="M3 4q9-3 13 2 5-5 13-2v24q-8-2-13 2-5-4-13-2Z" fill="#fff4ce"/><path d="M16 6v24" stroke="#c8a578"/><path d="M8 12l5 2-3 7-4-3Z" fill="#ed9e47"/><path d="M20 14q-2-3 1-4 2-1 3 2 3-2 4 1 1 3-5 6Z" fill="#dc86a1" stroke-width="1.5"/>',
    close: '<path d="M8 8l16 16M24 8L8 24" stroke-width="2.7"/>',
    pencil: '<path d="M5 20L20 5l7 7L12 27l-8 1Z" fill="#f1b548"/><path d="m17 8 7 7M5 20l7 7M4 28l4-1-3-3" stroke-width="1.5"/><path d="M20 5l3-3 7 7-3 3Z" fill="#e98c84"/>',
    trash: '<path d="M6 9h20M11 9V5h10v4M8 9l2 18h12l2-18M13 14v8M19 14v8" stroke-width="2.1"/>',
    add: '<path d="M7 17h18M16 8v18" stroke="#428b78" stroke-width="3.5"/><path d="M24 3v6m-3-3h6M4 23v6m-3-3h6" stroke="#d7ae62" stroke-width="1.7"/>',
    heart: '<path d="M16 27C5 20 0 13 5 7q6-6 11 2 5-8 11-2C32 13 27 20 16 27Z" stroke="#a24b48" fill="#eb8d84" stroke-width="1.8"/><path d="M8 9q-3 3 0 6" stroke="#ffd9b3"/>',
    previous: '<path d="M19 7l-9 9 9 9" stroke-width="3.2"/>',
    next: '<path d="M13 7l9 9-9 9" stroke-width="3.2"/>',
    sprout: '<path d="M16 26V14m-9 13q9-6 18 0" fill="#d9a77b"/><path d="M16 19Q5 21 3 8q13-1 13 11Zm0-4Q15 3 29 3q-1 12-13 12Z" fill="#87c86f"/>',
    bloom: '<path d="M16 21V30M16 29q0-8 11-8-1 8-11 8" fill="#86c771"/><path d="M16 5c8-10 15 2 8 6 11 4 2 17-5 10-2 9-16 3-10-5C-2 18 1 3 11 8q1-5 5-3Z" fill="#ffa391"/><circle cx="16" cy="13" r="5" fill="#ffdf76"/>',
    trail: '<path d="M3 28h19q9 0 5-6-1-2-9-2H6q-5 0-3-5 1-3 7-3" stroke-width="3" stroke="#5b907c"/><path d="m21 2 3 5 6 1-4 5 1 5-6-3-5 3 1-6-5-4 6-1Z" fill="#ffda57"/>',
  };
  return `<svg viewBox="0 0 32 32" fill="none" stroke="#72513b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
}

const shelves: Record<FriendFilter, [string, Parameters<typeof icon>[0]]> = {
  all: ["모두", "heart"], growing: ["크는 중", "sprout"], grown: ["다 자람", "bloom"],
  tale: ["동화", "book"], trail: ["내 길", "trail"],
};

function escapeText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function pocketOf(id: number): number {
  return id === 0 ? 0 : (id - 1) % GROUP_SIZE + 1;
}

function memberCard(member: Member, active: boolean, picker?: Picker): string {
  const { id } = member;
  const name = escapeText(friendName(member));
  const stageName = escapeText(stageLabel(member));
  const protagonist = active && picker?.mode === "companion";
  const action = protagonist ? "주인공, 짝꿍으로 고를 수 없음" : picker?.mode === "pattern"
    ? "밑그림으로 고르기" : picker ? "짝꿍 그림으로 고르기" : active ? "함께 놀기, 함께 노는 중" : "함께 놀기";
  return `<article class="album-slot album-member${active ? " album-active" : ""}${protagonist ? " album-protagonist" : ""}" data-slot="${id}" data-pocket="${pocketOf(id)}">
    <button class="album-select" type="button" data-album="select" data-id="${id}"
      aria-label="${id > 0 ? id + "번, " : ""}${name}, ${stageName}, ${action}"
      ${active ? 'aria-current="true"' : ""} ${protagonist ? "disabled" : ""}>
      ${id > 0 ? `<span class="album-number" aria-hidden="true">${id}번</span>` : ""}
      <span class="album-art">${portraitOf(member, `toy-album-${id}`)}</span>
      <span class="album-caption"><span class="album-name" title="${name}">${name}</span><span class="album-growth">${stageName}</span></span>
      ${active ? `<span class="album-playing">${icon("heart")} ${protagonist ? "주인공" : "함께 노는 중"}</span>` : ""}
    </button>
    ${picker ? "" : id === 0 ? '<span class="album-always">늘 함께하는 친구</span>' : `<div class="album-actions" role="group" aria-label="${name} 고치기">
      <button type="button" data-album="edit" data-id="${id}" aria-label="${name} 이어 그리기" title="이어 그리기">${icon("pencil")}<span class="album-edit-label">이어 그리기</span><span class="album-edit-short">고치기</span></button>
      <button type="button" data-album="remove" data-id="${id}" aria-label="${name} 지우기" title="지우기">${icon("trash")}<span>지우기</span></button>
    </div>`}
  </article>`;
}

function emptyCard(id: number, add: boolean): string {
  const content = `<span class="album-number" aria-hidden="true">${id}번</span><span class="album-blank-art">${add ? icon("add") : ""}</span><span class="album-name">${add ? "새 친구 그리기" : "빈자리"}</span>`;
  return `<article class="album-slot album-empty" data-slot="${id}" data-pocket="${pocketOf(id)}">${add
    ? `<button class="album-select album-new" type="button" data-album="add" aria-label="${id}번 자리에 새 친구 그리기">${content}</button>`
    : `<div class="album-placeholder" aria-label="${id}번 친구가 올 빈자리">${content}</div>`
  }</article>`;
}

type AlbumPages = {
  entries: ReadonlyMap<number, Member>;
  next: number | undefined;
  last: number;
};

function pagesFor(family: Family, picker?: Picker): AlbumPages {
  const entries = new Map(family.friends.map(member => [member.id, member]));
  const next = Array.from({ length: LIMIT }, (_, index) => index + 1).find(id => !entries.has(id));
  // The last page covers every existing sticker and just the next usable slot.
  const last = groupOf(Math.max(0, picker ? 0 : next ?? 0, ...entries.keys()));
  return { entries, next, last };
}

function pageCards(family: Family, pages: AlbumPages, page: number, picker?: Picker): string {
  const first = page * GROUP_SIZE + 1;
  const ids = Array.from({ length: Math.min(GROUP_SIZE, LIMIT - first + 1) }, (_, index) => first + index);
  if (picker?.mode !== "pattern") ids.unshift(0);
  return ids.map(id => {
    const member = pages.entries.get(id);
    return member ? memberCard(member, member.id === family.active, picker) : emptyCard(id, !picker && pages.next === id);
  }).join("");
}

function albumMarkup(family: Family, pages: AlbumPages, page: number, picker?: Picker): string {
  const count = pages.entries.size - 1;
  const options = Array.from({ length: pages.last + 1 }, (_, index) => {
    const first = index * GROUP_SIZE + 1;
    const end = Math.min(LIMIT, first + GROUP_SIZE - 1);
    return `<option value="${index}"${index === page ? " selected" : ""}>${first}~${end}번</option>`;
  }).join("");
  return `<div class="album-head">
    <div class="album-heading">${icon("book")}<h2 id="toy-album-title">${picker?.mode === "pattern" ? "밑그림 고르기" : picker ? "짝꿍 그림 고르기" : "내 친구 모음집"}</h2></div>
    <div class="album-browse" role="group" aria-label="친구첩 장 이동">
      <button type="button" data-album="prev" aria-label="앞 장"${page === 0 ? " disabled" : ""}>${icon("previous")}</button>
      <select class="album-page-select" data-album="page" aria-label="장 고르기">${options}</select>
      <button type="button" data-album="next" aria-label="다음 장"${page === pages.last ? " disabled" : ""}>${icon("next")}</button>
      ${picker ? "" : pages.next === undefined
        ? '<button class="album-vacancy" type="button" data-album="add" aria-label="새 친구 자리가 다 찼어요" disabled>가득 참</button>'
        : `<button class="album-vacancy" type="button" data-album="vacancy" aria-label="다음 빈자리로 가기, ${pages.next}번">${icon("add")}<span>빈자리</span></button>`}
    </div>
    <button type="button" data-album="close" class="album-close" aria-label="닫기">${icon("close")}</button>
  </div>
  <div class="album-paper">
    <div class="album-summary">
      <span>내가 그린 친구 <strong>${count} / ${LIMIT}</strong></span>
      ${pages.last ? '<button type="button" class="album-find" data-album="find" aria-haspopup="dialog">친구 찾기</button>' : ''}
      <span class="album-page-counter" aria-live="polite">${page + 1} / ${pages.last + 1}장</span>
    </div>
    ${picker ? `<p class="album-companion-note">${picker.mode === "pattern"
      ? "그림을 골라 새 친구를 그려 봐. 원래 친구는 그대로야."
      : "고른 친구의 그림만 가져와. 이름과 성장 기록은 친구첩에 그대로 있어."}</p>` : ''}
    <div class="album-grid">${pageCards(family, pages, page, picker)}</div>
  </div>`;
}

const ALBUM_STYLE = `
.toy-album,.toy-album-confirm {
  --album-text:#614c39;
  --album-green:#2d7566;
  --album-paper:#fffaf0;
  box-sizing:border-box;
  color:var(--album-text);
  font:inherit;
  max-width:96vw;
  max-height:96vh;
  max-height:96dvh;
  margin:auto;
  border:1px solid #ad8658;
  border-radius:25px;
  background:linear-gradient(145deg,#efd9b5,#dcba84);
  box-shadow:inset 0 2px 2px #fff5d769,inset 0 -3px 5px #8b613d20,0 18px 45px #49382261;
}
.toy-album { width:min(760px,96vw);padding:14px 18px 18px;overflow:auto; }
.toy-album *,.toy-album *::before,.toy-album *::after,
.toy-album-confirm *,.toy-album-confirm *::before,.toy-album-confirm *::after { box-sizing:border-box; }
.toy-album::backdrop { background:#40352c8a;backdrop-filter:blur(2px); }
.toy-album-confirm::backdrop { background:#3e302c82;backdrop-filter:blur(1px); }
.toy-album button,.toy-album select,.toy-album-confirm button {
  min-width:44px; min-height:44px;
  touch-action:manipulation; user-select:none; -webkit-user-select:none;
  font:inherit; color:inherit; cursor:pointer;
  background:#fff7e0;border:1px solid #c2a176;border-radius:11px;
  box-shadow:0 2px #b9966e,inset 0 1px #fffdf7;
}
.toy-album button:focus-visible,.toy-album select:focus-visible,.toy-album-confirm button:focus-visible {
  outline:3px solid #1e695f;outline-offset:2px;
}
.toy-album button:active:not(:disabled),.toy-album-confirm button:active:not(:disabled) {
  transform:translateY(1px);box-shadow:0 1px #ac835a;
}
.toy-album button:disabled { cursor:default; }
.album-head {
  display:grid;grid-template-columns:minmax(0,1fr) auto 44px;
  grid-template-areas:"heading browse close";
  align-items:center;gap:8px;margin-bottom:12px;
}
.album-heading { grid-area:heading;display:flex;align-items:center;gap:9px; }
.album-heading svg { flex:none;width:38px;height:38px;transform:rotate(-5deg); }
.album-heading h2 { margin:0;font-size:clamp(19px,3.5vw,26px);font-weight:800;letter-spacing:-.04em;line-height:1.2; }
.album-browse { grid-area:browse;display:flex;align-items:center;justify-content:center;gap:4px; }
.toy-album .album-browse button {
  display:grid;place-items:center;width:44px;height:44px;padding:0;
  border-radius:10px;
}
.album-browse button svg { width:26px;height:26px;pointer-events:none; }
.album-browse button:disabled { opacity:.43;box-shadow:none; }
.toy-album .album-page-select {
  min-width:98px;width:98px;max-width:100%;
  min-height:44px;padding:4px 3px 4px 7px;text-align:center;
  background:#fff9e9;border-color:#c8a97e;
  font-size:14px;font-weight:800;letter-spacing:-.04em;
}
.toy-album .album-browse .album-vacancy {
  width:auto;min-width:65px;padding:0 5px;display:flex;
  align-items:center;justify-content:center;gap:3px;white-space:nowrap;
  color:#386f5f;background:#eaf2dd;border-color:#a4baa0;font-size:12px;font-weight:800;
}
.toy-album .album-browse .album-vacancy:disabled {
  opacity:.85;color:#796347;background:#f0e0bc;border-color:#d9bf92;
}
.album-browse .album-vacancy svg { width:19px;height:19px; }
.toy-album .album-close { grid-area:close;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;padding:0; }
.album-close svg { width:27px;height:27px; }
.album-paper {
  padding:11px 13px 13px;
  border:1px solid #cfb68e;border-radius:14px;
  background:
    radial-gradient(circle at 20% 30%,#b59e7320 .32px,transparent .7px) 0 0/7px 9px,
    linear-gradient(160deg,#fffcf1,#f9efd8);
  box-shadow:1px 2px #f8f1df,2px 4px #cdb690,3px 6px #fff8e6,3px 8px 7px #8b673e3b;
}
.album-summary {
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  color:#705840;min-height:24px;margin-bottom:9px;
  font-size:clamp(12px,2.5vw,14px);font-weight:700;line-height:1.25;
}
.album-summary strong { color:#286f60; }
.album-companion-note { margin:0 0 8px;padding:7px 10px;border:1px solid #c5d4aa;border-radius:10px;
  color:#326552;background:#edf4df;font-size:14px;font-weight:700;line-height:1.4; }
.toy-album.companion-picker .album-protagonist .album-select { cursor:default;opacity:.76; }
.toy-album.companion-picker .album-protagonist .album-select:hover { background:transparent; }
.album-matches .album-match-role { color:#724623;font-size:11px;font-weight:800; }
.album-matches button:disabled { opacity:.68;cursor:default;box-shadow:none; }
.toy-album .album-find { color:#276253;background:#e4f4df;font-weight:800;padding:3px 9px;white-space:nowrap; }
.toy-album .album-search { width:min(470px,95vw);max-height:94dvh;padding:14px;border:2px solid #b89965;
  background:#fff9e5;color:#543f2f;border-radius:20px;margin:auto;overflow:auto; }
.album-search::backdrop { background:#40352c80; }
.album-search label { flex:1;min-width:0;font-weight:800;text-align:left; }
.album-search form { display:flex;gap:8px;align-items:end; }
.album-search input { display:block;width:100%;margin-top:6px;min-height:44px;border-radius:12px;
  background:white;border:2px solid #98724d;color:inherit;font:inherit;font-size:16px;padding:6px; }
.album-search input:focus { outline:3px solid var(--album-green);outline-offset:1px; }
.album-search [role=status] { margin:0;flex:1;font-size:14px;text-align:center;word-break:keep-all; }
.album-search [role=status] b { display:inline-block;white-space:nowrap;color:#245f51; }
.album-search .album-filters { display:grid;grid-template-columns:repeat(5,1fr);gap:5px;margin-top:12px; }
.album-search .album-filters button { display:grid;justify-items:center;align-content:center;
  gap:2px;padding:4px 1px;font-size:14px;font-weight:750;white-space:nowrap; }
.album-filters button[aria-pressed=true] { color:white;background:#317663;border-color:#245740;box-shadow:0 2px #225949; }
.album-filters button[aria-pressed=true] svg { background:#fff7df;border-radius:50%; }
.album-filters svg,.album-turn svg { width:27px;height:27px;display:block; }
.album-turn { display:flex;gap:6px;align-items:center;justify-content:space-between;margin:9px 0;min-height:44px; }
.album-turn button { padding:4px;display:grid;place-items:center; }
.album-turn button:disabled { box-shadow:none;opacity:.5;cursor:default; }
.album-search .album-matches {
  --thumb:clamp(48px,10dvh,88px);
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;
  grid-template-rows:repeat(2, minmax(calc(var(--thumb) + 76px),auto));
}
.album-search .album-matches button {
  display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:0;
  font-size:14px;font-weight:700;line-height:1.35;word-break:break-all;overflow-wrap:anywhere;
  gap:2px;padding:6px 3px;background:#fffcf3;
}
.album-matches button > svg { display:block;width:100%;height:var(--thumb);pointer-events:none; }
.album-matches b { display:block;color:#246355;font-size:13px; }
@media(max-width:370px),(max-height:560px) {
  .toy-album .album-search { padding:8px; }
  .album-search .album-matches { grid-template-rows:repeat(2,minmax(calc(var(--thumb) + 66px),auto));gap:5px; }
  .album-search .album-matches button { font-size:13px;padding:4px 2px; }
  .album-search .album-filters button { font-size:12px; }
  .album-search .album-filters { margin-top:8px;gap:4px; }
  .album-turn { margin:6px 0; }
  .album-filters svg { width:23px;height:23px; }
}
@media(orientation:landscape) and (min-width:475px) and (max-height:485px) {
  .toy-album .album-search[open] { display:grid;grid-template-columns:minmax(0,1fr) minmax(242px,1.3fr);
    width:min(96vw,760px);column-gap:8px;align-items:end; }
  .album-search .album-matches,.album-search .album-turn { grid-column:1 / -1; }
  .album-search .album-matches { grid-template-columns:repeat(6,minmax(0,1fr));grid-template-rows:minmax(calc(var(--thumb) + 80px),auto); }
  .album-search form { font-size:13px;gap:5px; }
  .album-search [data-album-search-close] { padding:3px; }
}
@media(max-height:460px) and (orientation:portrait) {
  .album-search .album-matches { --thumb:36px; }
  .album-turn { margin:4px 0; }
}
@media(forced-colors:active) {
  .album-filters button[aria-pressed=true] { border:4px double Highlight; }
}
.album-page-counter { white-space:nowrap;color:#856b4e;font-size:.95em; }
.album-grid { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:1fr;gap:11px; }
.album-slot {
  --pocket:#fff6dc;
  --pocket-border:#ddcda6;
  position:relative;
  display:flex;flex-direction:column;
  min-width:0;min-height:0;
  padding:6px;
  border:1px solid var(--pocket-border);border-radius:13px;
  background:var(--pocket);
  box-shadow:0 1px 2px #79553215,inset 0 1px #fffdf7;
}
.album-slot[data-pocket="0"] { --pocket:#fce7bd;--pocket-border:#e4c48c; }
.album-slot[data-pocket="1"] { --pocket:#f9e3d8;--pocket-border:#e2c1af; }
.album-slot[data-pocket="2"] { --pocket:#e0edda;--pocket-border:#bdceb0; }
.album-slot[data-pocket="3"] { --pocket:#e1eaf4;--pocket-border:#bfcfe0; }
.album-slot[data-pocket="4"] { --pocket:#efe1f0;--pocket-border:#d4bdd2; }
.album-slot[data-pocket="5"] { --pocket:#f7e8c9;--pocket-border:#e4c99b; }
.album-slot.album-active {
  border-color:#4d9278;
  box-shadow:0 0 0 2px #4d9278,inset 0 2px 0 #ffffff9c,0 4px 8px #4d92782b;
}
.toy-album .album-select,.album-placeholder {
  display:flex;flex:1;flex-direction:column;
  align-items:center;justify-content:center;
  gap:2px;min-height:117px;min-width:0;
  width:100%;padding:5px 3px;
  position:relative;
  background:transparent;border:1px solid transparent;
  box-shadow:none;text-align:center;
}
.toy-album .album-select { border-radius:9px; }
.toy-album .album-select:hover { background:#fffcf06e; }
.album-art {
  display:grid;place-items:center;
  width:min(100%,108px);height:108px;flex:none;
  filter:drop-shadow(0 2px 1px #71554230);
}
.album-art > svg,.album-blank-art > svg { display:block;width:100%;height:100%;overflow:visible;pointer-events:none; }
.album-number {
  position:absolute;top:1px;left:3px;
  color:#8a7357;background:#fff7e7bc;
  border-radius:5px;padding:1px 3px;font-size:11px;font-weight:700;
  line-height:1.2;pointer-events:none;
}
.album-caption { display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:2px 5px;max-width:100%;min-width:0; }
.album-name { display:block;font-size:15px;font-weight:800;line-height:1.35;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
.album-growth {
  display:inline-block;
  background:#fff9e8dc;border-radius:7px;padding:2px 4px;
  font-size:11px;line-height:1.2;color:#786344;
  white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis;
}
.album-playing {
  position:absolute;top:-8px;right:-8px;
  display:flex;align-items:center;gap:3px;
  padding:3px 5px;background:#eff4dc;border:1px solid #83a58b;border-radius:9px;
  box-shadow:0 2px 3px #56784e1e;
  color:#2b6959;font-size:11px;font-weight:800;line-height:1.2;
  transform:rotate(2deg);pointer-events:none;
}
.album-playing svg { width:14px;height:14px; }
.album-actions { display:flex;gap:5px;margin-top:5px; }
.toy-album.read-only :is(.album-actions,.album-vacancy,.album-new,.album-always) { display:none; }
.toy-album .album-actions button {
  display:flex;align-items:center;justify-content:center;gap:3px;flex:1 1 auto;
  min-height:44px;padding:4px 3px;
  background:#fff9e9d9;border-color:#c8af90;
  font-size:12px;font-weight:700;letter-spacing:-.04em;line-height:1.1;
}
.album-actions svg { flex:none;width:20px;height:20px;pointer-events:none; }
.album-edit-short { display:none; }
.album-actions button[data-album="remove"] { color:#875341; }
.album-always {
  display:flex;align-items:center;justify-content:center;
  min-height:44px;margin-top:5px;
  color:#8b6d4d;font-size:12px;font-weight:700;
}
.album-slot.album-empty {
  border:1px dashed #d3bd99;
  background:#f8f0dcb0;
  box-shadow:inset 0 1px 4px #ad94731f;
}
.album-placeholder { justify-content:center;color:#9c886b; }
.album-placeholder .album-name { font-size:13px;font-weight:600; }
.album-blank-art {
  display:grid;place-items:center;width:76px;height:76px;flex:none;
  padding:11px;border:1px dashed #c6b48d;border-radius:47% 50% 45% 52%;
  transform:rotate(-5deg);background:#f9f1dd;
}
.album-placeholder .album-blank-art { opacity:.48; }
.toy-album .album-new { background:#fff8e6;border:1px solid #cfb98d;box-shadow:0 2px #d9c49b;color:#356f60; }
.album-new .album-blank-art { width:83px;height:83px;background:#e8f0db;border-color:#a8b898; }
.toy-album-confirm {
  width:min(410px,94vw);padding:18px;
  background:#fff5e2;border-color:#c6a376;text-align:center;overflow:auto;
}
.album-confirm-portrait {
  width:112px;height:112px;display:grid;place-items:center;
  margin:4px auto 10px;padding:10px;
  transform:rotate(-3deg);
  background:#f1e3c0;border:1px solid #deca9c;border-radius:18px;
  box-shadow:0 3px #e2cda6;
}
.album-confirm-portrait > svg { width:100%;height:100%;overflow:visible;filter:drop-shadow(0 2px 1px #71554235); }
.toy-album-confirm h2 { margin:0 0 8px;font-size:clamp(19px,4.5vw,23px);line-height:1.3;letter-spacing:-.04em; }
.toy-album-confirm p { margin:0 0 17px;color:#795b42;font-size:15px;line-height:1.5; }
.album-confirm-actions { display:flex;gap:10px; }
.toy-album-confirm .album-confirm-actions button {
  flex:1;display:flex;align-items:center;justify-content:center;gap:5px;
  min-height:49px;padding:8px 5px;
  font-weight:800;border-radius:13px;font-size:15px;
}
.album-confirm-actions button svg { width:21px;height:21px;pointer-events:none; }
.toy-album-confirm [data-album="cancel"] {
  color:#fffaf0;background:linear-gradient(#4b9b82,#307763);
  border-color:#2f7865;box-shadow:0 3px #205b4d;
}
.toy-album-confirm [data-album="confirm"] { background:#fbe1d4;color:#87513d;border-color:#d5a78f;box-shadow:0 3px #c69a82; }
@media (max-width:560px) {
  .toy-album { padding:10px 10px 12px;border-radius:20px;max-height:98dvh; }
  .album-head {
    grid-template-columns:minmax(0,1fr) 44px;
    grid-template-areas:"heading close" "browse browse";
    gap:5px;margin-bottom:8px;
  }
  .album-heading svg { width:32px;height:32px; }
  .album-paper { padding:8px; }
  .album-summary { margin-bottom:7px; }
  .album-grid { grid-template-columns:repeat(2,minmax(0,1fr));gap:8px; }
  .album-slot { padding:5px;border-radius:11px; }
  .toy-album .album-select,.album-placeholder { min-height:92px;padding:4px 2px; }
  .album-art { width:85px;height:85px; }
  .album-name { font-size:14px; }
  .album-caption { gap:4px; }
  .album-playing { font-size:10px;top:-6px;right:-6px;padding:2px 4px; }
  .album-actions { gap:4px;margin-top:3px; }
  .toy-album .album-actions button { font-size:11px;gap:3px;padding:3px 2px; }
  .album-always { margin-top:3px; }
  .album-blank-art,.album-new .album-blank-art { width:66px;height:66px; }
}
@media (max-width:560px) and (max-height:650px) and (orientation:portrait) {
  .album-head { margin-bottom:5px; }
  .album-paper { padding:7px; }
  .album-summary { margin-bottom:4px;min-height:20px; }
  .album-art { width:44px;height:44px; }
  .toy-album .album-select,.album-placeholder { min-height:60px;padding:1px;gap:1px; }
  .album-slot { padding:2px; }
  .album-grid { gap:6px; }
  .album-number { font-size:10px;top:0;left:2px; }
  .album-playing { font-size:9px; }
  .album-new .album-blank-art,.album-blank-art { width:43px;height:43px;padding:6px; }
  .album-actions svg { width:18px;height:18px; }
}
@media (max-width:560px) and (max-height:650px) and (orientation:portrait),
       (min-width:540px) and (max-height:340px) and (orientation:landscape) {
  .toy-album .album-member .album-select {
    display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);
    grid-template-rows:44px auto;align-content:center;align-items:center;
    column-gap:3px;row-gap:0;
  }
  .album-member .album-caption { display:contents; }
  .album-member .album-art { grid-area:1/1;width:44px;height:44px;justify-self:end; }
  .album-member .album-growth { grid-area:1/2;justify-self:center;white-space:normal;overflow-wrap:anywhere; }
  .album-member .album-name { grid-area:2/1/3/3;justify-self:center; }
}
@media (max-width:360px) {
  .album-summary { font-size:11px;gap:5px; }
  .toy-album .album-actions button { font-size:10px;gap:2px;flex:1 1 0;white-space:nowrap; }
  .album-actions svg { width:17px;height:17px; }
  .album-growth { font-size:10px;padding:2px 3px; }
  .album-edit-label { display:none; }
  .album-edit-short { display:inline; }
}
@media (min-width:561px) and (max-height:620px) {
  .toy-album { padding:10px 14px 14px; }
  .album-head { margin-bottom:8px; }
  .album-paper { padding:9px; }
  .album-grid { gap:8px; }
  .album-art { width:90px;height:90px; }
  .toy-album .album-select,.album-placeholder { min-height:105px; }
}
@media (min-width:540px) and (max-height:480px) and (orientation:landscape) {
  .toy-album { padding:8px 10px 10px;max-height:98dvh; }
  .album-head {
    grid-template-columns:minmax(0,1fr) auto 44px;
    grid-template-areas:"heading browse close";gap:6px;margin-bottom:3px;
  }
  .album-heading h2 { font-size:clamp(16px,3.1vw,23px); }
  .album-heading svg { width:30px;height:30px; }
  .album-browse { gap:3px; }
  .toy-album .album-page-select { min-width:89px;width:89px;padding-left:4px;font-size:12px; }
  .toy-album .album-browse .album-vacancy { min-width:58px;padding:0 4px;font-size:11px; }
  .album-browse .album-vacancy svg { width:17px;height:17px; }
  .album-paper { padding:6px; }
  .album-summary { margin-bottom:4px;min-height:20px; }
  .album-grid { grid-template-columns:repeat(3,minmax(0,1fr));gap:6px; }
  .album-slot { display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:center;padding:4px; }
  .album-slot[data-slot="0"],.album-slot.album-empty,.toy-album.read-only .album-slot { grid-template-columns:1fr; }
  .album-slot[data-slot="0"] .album-always { display:none; }
  .toy-album .album-select,.album-placeholder { min-height:88px;padding:2px; }
  .album-art { width:60px;height:60px; }
  .album-name { font-size:13px; }
  .album-growth { font-size:10px;padding:2px 3px; }
  .album-number { font-size:9px; }
  .album-caption { gap:1px 3px; }
  .album-playing { top:-3px;right:-3px;font-size:9px;padding:2px; }
  .album-actions { flex-direction:column;gap:4px;margin-top:0; }
  .toy-album .album-actions button { width:44px;padding:0; }
  .album-actions button span { position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap; }
  .album-blank-art,.album-new .album-blank-art { width:53px;height:53px; }
}
@media (max-height:400px) and (orientation:landscape) {
  .toy-album-confirm { padding:12px; }
  .album-confirm-portrait { width:82px;height:82px;margin:0 auto 7px; }
  .toy-album-confirm p { margin-bottom:10px; }
}
@media (max-height:340px) and (orientation:landscape) {
  .album-head { margin-bottom:2px; }
  .album-paper { padding:5px; }
  .album-member .album-art { width:44px;height:44px; }
}
@media (prefers-reduced-motion:reduce) {
  .toy-album button:active:not(:disabled),.toy-album-confirm button:active:not(:disabled) { transform:none; }
}
`;

function showAlbum(
  family: Family,
  choose: (intent: AlbumIntent, event?: MouseEvent) => void,
  saveRemoval?: (id: number) => Promise<boolean>,
  picker?: Picker,
): void {
  if (document.querySelector(".toy-album[open]")) return;
  const companionPicker = picker?.mode === "companion";
  const eligible = (member: Member) => companionPicker ? member.id !== family.active
    : picker?.mode !== "pattern" || member.id > 0;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  // A picked drawing closes both search and album. A second tap then lands
  // on the drawing paper or the page that asked for a companion.
  const caller = picker && document.querySelector<HTMLDialogElement>(
    picker.mode === "pattern" ? ".toy-paint[open]" : ".journey[open]");
  const album = document.createElement("dialog");
  album.className = "toy-album";
  album.classList.toggle("read-only", !saveRemoval);
  album.classList.toggle("companion-picker", companionPicker);
  album.dataset.mode = picker?.mode ?? "manage";
  album.setAttribute("aria-labelledby", "toy-album-title");
  const pages = pagesFor(family, picker);
  let page = groupOf(family.active);
  album.dataset.page = String(page + 1);
  album.dataset.group = String(page);
  album.innerHTML = `<style>${ALBUM_STYLE}</style>${albumMarkup(family, pages, page, picker)}`;
  const grid = album.querySelector<HTMLElement>(".album-grid")!;
  const pageCounter = album.querySelector<HTMLElement>(".album-page-counter")!;
  const pageSelect = album.querySelector<HTMLSelectElement>('[data-album="page"]')!;
  const previousPage = album.querySelector<HTMLButtonElement>('[data-album="prev"]')!;
  const nextPage = album.querySelector<HTMLButtonElement>('[data-album="next"]')!;
  let finished = false;
  let confirmation: HTMLDialogElement | null = null;

  function showPage(destination: number): void {
    if (!Number.isInteger(destination) || destination < 0 || destination > pages.last) return;
    if (destination === page) return;
    const focused = document.activeElement;
    page = destination;
    album.dataset.page = String(page + 1);
    album.dataset.group = String(page);
    pageSelect.value = String(page);
    pageCounter.textContent = `${page + 1} / ${pages.last + 1}장`;
    previousPage.disabled = page === 0;
    nextPage.disabled = page === pages.last;
    grid.innerHTML = pageCards(family, pages, page, picker);
    if ((focused === previousPage && previousPage.disabled) || (focused === nextPage && nextPage.disabled)) {
      returnFocus(pageSelect);
    }
  }

  function closeConfirmation(): void {
    if (!confirmation) return;
    const dialog = confirmation;
    confirmation = null;
    if (dialog.open) dialog.close();
    dialog.remove();
  }

  function findFriend(trigger: HTMLButtonElement, opener: MouseEvent): void {
    if (album.querySelector(".album-search[open]")) return;
    album.querySelector(".album-search")?.remove();
    const lookup = document.createElement("dialog");
    lookup.className = "album-search";
    lookup.setAttribute("aria-label", "친구 찾기");
    lookup.innerHTML = `<form>
      <label>친구 이름이나 번호<input autofocus maxlength="24" autocomplete="off" type="text" enterkeyhint="search"></label>
      <button type="button" data-album-search-close>닫기</button></form>
      <div class="album-filters" role="group" aria-label="친구 모아 보기">
        ${Object.entries(shelves).map(([key, [name, art]]) =>
          `<button type="button" data-filter="${key}">${icon(art)}${name}</button>`).join("")}
      </div>
      <div class="album-turn">
        <button type="button" data-results="prev" aria-label="앞 친구들">${icon("previous")}</button>
        <p role="status"></p>
        <button type="button" data-results="next" aria-label="다음 친구들">${icon("next")}</button>
      </div>
      <div class="album-matches"></div>`;
    lookup.querySelector("form")!.addEventListener("submit", event => event.preventDefault());
    lookup.querySelector<HTMLButtonElement>("[data-album-search-close]")!.onclick = event => {
      protectConfirmation(album, event);
      lookup.close();
    };
    const input = lookup.querySelector("input")!;
    const matches = lookup.querySelector<HTMLElement>(".album-matches")!;
    const filters = lookup.querySelectorAll<HTMLButtonElement>("[data-filter]");
    const prev = lookup.querySelector<HTMLButtonElement>('[data-results="prev"]')!;
    const next = lookup.querySelector<HTMLButtonElement>('[data-results="next"]')!;
    let selection: number | undefined;
    let category: FriendFilter = "all";
    let resultPage = 0;
    let first: number | undefined;

    function resultCard(member: Member) {
      const card = document.createElement("button");
      card.type = "button";
      card.dataset.match = String(member.id);
      card.disabled = !eligible(member);
      const action = card.disabled ? "주인공, 선택할 수 없음" : companionPicker ? "짝꿍으로 고르기" :
        picker ? "밑그림으로 고르기" : "친구첩에서 보기";
      const number = member.id ? member.id + "번" : "기본 친구";
      const name = friendName(member);
      card.setAttribute("aria-label", `${number}, ${name}, ${stageLabel(member)}, ${action}`);
      card.innerHTML = `${portraitOf(member, "match-" + member.id)}
        <b>${number}${card.disabled ? '<span class="album-match-role"> 주인공</span>' : ""}</b>${escapeText(name)}`;
      return card;
    }

    function filter(destination = 0) {
      const result = findFriends(family, input.value, category, picker?.mode ?? "manage", destination);
      resultPage = result.page;
      first = result.first;
      for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.filter === category));
      const count = result.hasOrange
        ? result.count === 1 ? "귤이" : `${result.count - 1}마리 + 귤이`
        : `${result.count}마리`;
      lookup.querySelector('[role="status"]')!.innerHTML = result.count
        ? `${count} <b>${result.page + 1} / ${result.pages}장</b>`
        : result.members.length ? "주인공은 짝꿍으로 고를 수 없어." :
          input.value.trim() ? "아직 못 찾았어. 이름을 짧게 써 볼까?" : "아직 못 찾았어. ‘모두’를 눌러 봐.";
      const focus = document.activeElement;
      prev.disabled = result.page === 0;
      next.disabled = result.page === result.pages - 1;
      // Keep at most one sheet of drawings. Reuse the visible ones while typing.
      const visible = result.members.map(member =>
        matches.querySelector<HTMLButtonElement>(`[data-match="${member.id}"]`) ?? resultCard(member));
      matches.replaceChildren(...visible);
      if (focus === prev && prev.disabled) returnFocus(next);
      if (focus === next && next.disabled) returnFocus(prev);
    }

    for (const button of filters) button.onclick = () => {
      category = button.dataset.filter as FriendFilter;
      filter();
    };
    function turnResults(delta: number, event: MouseEvent) {
      filter(resultPage + delta);
      // Keep repeated page turns available. A tap on a reflowed card or
      // filter must not choose a different friend as the last sheet opens.
      protectConfirmation(matches, event);
      protectConfirmation(lookup.querySelector<HTMLElement>(".album-filters")!, event);
    }
    prev.onclick = event => turnResults(-1, event);
    next.onclick = event => turnResults(1, event);
    input.oninput = () => filter();
    input.onkeydown = event => {
      if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      if (first !== undefined) matches.querySelector<HTMLButtonElement>(`[data-match="${first}"]`)?.click();
    };
    matches.onclick = event => {
      const target = event.target instanceof Element && event.target.closest<HTMLButtonElement>("button[data-match]");
      if (!target || target.disabled) return;
      selection = Number(target.dataset.match);
      protectConfirmation(album, event);
      if (caller) protectConfirmation(caller, event);
      lookup.close();
    };
    lookup.onclose = () => {
      if (!lookup.isConnected) return;
      lookup.remove();
      if (selection === undefined) return returnFocus(trigger);
      if (picker) {
        const member = family.friends.find(entry => entry.id === selection);
        if (member && eligible(member)) finish(undefined, member);
        return;
      }
      showPage(groupOf(selection));
      grid.querySelector<HTMLButtonElement>(`[data-album="select"][data-id="${selection}"]`)?.focus();
    };
    album.append(lookup);
    filter();
    protectConfirmation(lookup, opener);
    lookup.showModal();
  }

  function finish(intent?: AlbumIntent, member?: Member, event?: MouseEvent): void {
    if (finished) return;
    finished = true;
    closeConfirmation();
    if (album.open) album.close();
    album.remove();
    returnFocus(opener);
    if (intent) choose(intent, event);
    if (member) picker?.select(member);
  }

  function askToRemove(member: Member, trigger: HTMLButtonElement, openingEvent: MouseEvent): void {
    if (confirmation || member.id === 0) return;
    const name = escapeText(friendName(member));
    const dialog = document.createElement("dialog");
    dialog.className = "toy-album-confirm";
    dialog.setAttribute("aria-labelledby", "toy-album-remove-title");
    dialog.setAttribute("aria-describedby", "toy-album-remove-message");
    dialog.innerHTML = `<div class="album-confirm-portrait">${portraitOf(member, `toy-album-confirm-${member.id}`)}</div>
      <h2 id="toy-album-remove-title">이 친구와 작별할까요?</h2>
      <p id="toy-album-remove-message">${name} 그림을 모음집에서 뺄 거예요. 앞서 지운 친구가 있다면 더는 되돌릴 수 없어요.</p>
      <div class="album-confirm-actions">
        <button type="button" data-album="cancel" autofocus>계속 함께하기</button>
        <button type="button" data-album="confirm">${icon("trash")} 지우기</button>
      </div>`;
    confirmation = dialog;
    function cancel(): void {
      if (confirmation !== dialog) return;
      closeConfirmation();
      returnFocus(trigger);
    }
    dialog.querySelector<HTMLButtonElement>('[data-album="cancel"]')!.onclick = cancel;
    const confirm = dialog.querySelector<HTMLButtonElement>('[data-album="confirm"]')!;
    const message = dialog.querySelector<HTMLElement>("#toy-album-remove-message")!;
    message.setAttribute("role", "status");
    protectConfirmation(dialog, openingEvent);
    handleDialogBack(dialog, () => {
      if (!confirm.disabled) cancel();
    });
    confirm.onclick = async () => {
      // Do not free a number or its draft until deletion is committed.
      for (const control of dialog.querySelectorAll("button")) control.disabled = true;
      message.textContent = "친구첩을 정리하고 있어…";
      if (saveRemoval && await saveRemoval(member.id)) {
        finish({ type: "remove", id: member.id });
      } else {
        for (const control of dialog.querySelectorAll("button")) control.disabled = false;
        message.textContent = "지우지 못했어. 원래 친구는 그대로야. 저장 공간과 다른 창을 확인해 줘.";
        confirm.textContent = "다시 지우기";
        dialog.querySelector<HTMLButtonElement>('[data-album="cancel"]')!.focus();
      }
    };
    dialog.addEventListener("close", cancel, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    if (openingEvent.detail) {
      // Move a confirmation that covers the original tap away from it.
      // Anchor to a viewport edge so rotation cannot strand the dialog.
      const { clientX: x, clientY: y } = openingEvent;
      const button = confirm.getBoundingClientRect();
      if (x >= button.left - 24 && x <= button.right + 24 &&
          y >= button.top - 24 && y <= button.bottom + 24) {
        const nearBottom = y >= window.innerHeight / 2;
        dialog.style.marginBlock = "0";
        dialog.style.top = nearBottom ? "2dvh" : "auto";
        dialog.style.bottom = nearBottom ? "auto" : "2dvh";
      }
    }
  }

  // The same handlers work for each existing friend and the next free slot,
  // with their fixed slot IDs available to the app.
  album.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button[data-album]");
    if (!button || button.disabled) return;
    const action = button.dataset.album;
    if (!saveRemoval && ["add", "edit", "remove", "vacancy"].includes(action ?? "")) return;
    if (action === "close") {
      if (caller) protectConfirmation(caller, event);
      finish();
    } else if (action === "find") {
      findFriend(button, event);
    } else if (action === "add") {
      if (pages.next !== undefined) finish({ type: "add" }, undefined, event);
    } else if (action === "prev") {
      showPage(page - 1);
    } else if (action === "next") {
      showPage(page + 1);
    } else if (action === "vacancy") {
      if (pages.next === undefined) return;
      showPage(groupOf(pages.next));
      grid.querySelector<HTMLButtonElement>('[data-album="add"]')?.focus();
    } else {
      const id = Number(button.dataset.id);
      const member = family.friends.find(entry => entry.id === id);
      if (!member) return;
      if (action === "select" && picker) {
        if (eligible(member)) {
          if (caller) protectConfirmation(caller, event);
          finish(undefined, member);
        }
      } else if (action === "select") finish({ type: "select", id });
      else if (action === "edit" && id !== 0) finish({ type: "edit", id }, undefined, event);
      else if (action === "remove") askToRemove(member, button, event as MouseEvent);
    }
  });
  pageSelect.addEventListener("change", () => showPage(Number(pageSelect.value)));
  album.addEventListener("close", () => finish(), { once: true });
  document.body.append(album);
  album.showModal();
}

export function openAlbum(
  family: Family,
  choose: (intent: AlbumIntent, event?: MouseEvent) => void,
  saveRemoval?: (id: number) => Promise<boolean>,
): void {
  showAlbum(family, choose, saveRemoval);
}

/** Let the author borrow only another friend's drawing for a story. */
export function chooseCompanion(family: Family, picked: (member: Member) => void): void {
  showAlbum(family, () => undefined, undefined, { mode: "companion", select: picked });
}

/** Start on fresh paper. The selected member and their stories stay in the album. */
export function choosePattern(family: Family, place: (ink: readonly Stroke[]) => void): void {
  showAlbum(family, () => undefined, undefined, { mode: "pattern", select: member => place(member.ink) });
}
