// 파일명: art.ts
// 경로: studio/author/art.ts
// 목적: 제작 도구 아이콘과 원본 격자 타일을 오프라인 SVG로 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
const paths = {
  edit: 'M14 5l5 5M5 15L17 3l4 4L9 19l-6 2z',
  route:
    'M8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM22 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 18h10a3 3 0 0 0 0-6H6a3 3 0 0 1 0-6h10',
  pause: 'M8 5v14m8-14v14',
  forward: 'M20 9h-10a6 6 0 0 0 0 12M15 4l5 5-5 5',
  focus: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  collapse: 'M3 9h6V3M15 3v6h6M21 15h-6v6M9 21v-6H3',
  layers: 'm12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
  play: 'M6 4l13 8-13 8z',
  chart: 'M4 20V10m8 10V4m8 16v-7',
  plus: 'M5 12h14M12 5v14',
  up: 'M12 20V4m-7 7 7-7 7 7',
  down: 'M12 4v16m-7-7 7 7 7-7',
  left: 'M20 12H4m7-7-7 7 7 7',
  right: 'M4 12h16m-7-7 7 7-7 7',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
  settings: 'M3 7h5m4 0h9M8 5h4v4H8zM3 17h10m4 0h4m-8-2h4v4h-4z',
  book: 'M12 6c-2-2-5-2-10-2v14c5 0 8 0 10 2 2-2 5-2 10-2V4c-5 0-8 0-10 2v14',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  copy: 'M8 8h12v13H8zM16 5V3H4v13h1',
  close: 'M6 6l12 12M6 18 18 6',
  check: 'M4 12l5 5L20 6',
  redo: 'M4 10a8 8 0 1 1 2 8M4 4v6h6',
  undo: 'M4 9h10a6 6 0 0 1 0 12M9 4 4 9l5 5',
  chat: 'M5 17H3V4h18v13h-9l-6 4v-4zM8 9h8m-8 4h5',
  hint: 'M9 17a7 7 0 1 1 6 0H9zm0 4h6M12 17v-5',
  magic: 'M3 19 14 8l3 3L6 22zM11 11l3 3M6 2v6M3 5h6m10-2v5m-2.5-2.5h5M19 14v6m-3-3h6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  logic: 'M3 8V4h6a3 3 0 1 1 6 0h5v5a3 3 0 1 0 0 6v5h-6a3 3 0 1 0-6 0H3v-5a3 3 0 1 0 0-6z',
  math: 'M4 7h7M7.5 3.5v7M14 7h7M5 14l5 6m0-6-5 6m9-5h7m-7 4h7',
  science: 'M8 3h8m-6 0v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
  language: 'M3 6h12M9 3v3M5 9q2 5 7 7m0-10q-1 7-9 11m10 4 4-11 4 11m-6-4h4',
  physics: 'M12 2 4 14h7l-1 8 10-13h-8z',
  save: 'M5 17a5 5 0 0 1 1-10 7 7 0 0 1 13 2 4 4 0 0 1 0 8M8 16l3 3 6-7',
  list: 'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
  pencil: 'M5 15 17 3l4 4L9 19l-6 2zM14 7l3 3',
  chevron: 'M6 9l6 6 6-6',
};
export function icon(name: keyof typeof paths, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
export const logo =
  '<svg viewBox="0 0 64 64" width="33" height="33" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#24194b"/><path fill="#b5a5ff" d="M11 17l6-6h13l-6 6ZM24 40l6-6h23l-6 6Z"/><path fill="#8060f2" d="M24 17l6-6v23l-6 6ZM47 40l6-6v13l-6 6Z"/><path fill="#f7f4ff" d="M11 17h13v23h23v13H11Z"/><path fill="#fff2a5" d="M35 17l6-6h12l-6 6Z"/><path fill="#ff8645" d="M47 17l6-6v12l-6 6Z"/><path fill="#ffcd44" d="M35 17h12v12H35Z"/></svg>';
