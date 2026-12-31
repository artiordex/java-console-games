// 파일명: print.ts
// 경로: studio/book/print.ts
// 목적: 책 제목의 손글씨와 쪽 이동 및 책갈피용 그림을 그려 줌
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

const marks = {
  book: '<path d="M2 4q5-2 10 1 5-3 10-1v16q-5-2-10 1-5-3-10-1zM12 5v16"/>',
  save: '<path d="M4 3h13l4 4v14H3V3h1m3 0v6h9V3M7 21v-8h10v8"/>',
  shelf: '<path d="M3 4h4v16H3zM10 3h3v17h-3zM15 6l3-1 4 14-3 1z"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  detail: '<path d="M5 5h14M5 12h14M5 19h14"/>',
  bookmark: '<path d="M5 3h14v19l-7-5-7 5z"/>',
  marked: '<path d="M5 3h14v19l-7-5-7 5z" fill="currentColor"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16H3V3h13v1"/>',
  bin: '<path d="M3 6h18M9 3h6m4 3-1 15H6L5 6m5 4v7m4-7v7"/>',
  graph: '<path d="M9 12h3v-7h4m-4 7v7h4"/><rect x="2" y="9" width="7" height="6" rx="1"/><rect x="16" y="2" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  play: '<path d="M7 5v14l12-7z" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M6 18 18 6"/>',
  pencil: '<path fill="#f8c45c" d="M3 21l2-7L17 2q1-1 5 4l-12 13z"/><path d="M14 5l5 5M5 14l5 5M3 21l2-3"/>',
  arrow: '<path d="M2 12q7-1 19 0m-7-7 8 7-8 7"/>',
  back: '<path d="M21 12Q12 11 3 12l7-7m-7 7 7 7"/>',
  restart: '<path d="M4 11a8 8 0 1 1 1 6M4 5v6h6"/>',
  tick: '<path d="M3 12l6 7 12-14"/>',
};

export function icon(name: keyof typeof marks): string {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${marks[name]}</svg>`;
}

// 모리의 우체국 간판처럼 글자마다 조금씩 다른 기울기로 그린 제목임
export const lettering = `<svg viewBox="0 0 398 90" class="lettering" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round">
  <g transform="translate(5 11) rotate(-5 30 30)">
    <path d="M5 9Q6 34 5 52L32 50 32 7M6 30l24-2M49 1Q51 30 49 65M51 29l14-2"/>
  </g>
  <g transform="translate(78 8) rotate(2 30 30)">
    <path d="M4 8l29-2-1 13-26 2v14q14 0 30-3M47 1v39m2-21 13-2M12 49l36-2-1 22-34 1z"/>
  </g>
  <g transform="translate(161 13) rotate(-3 30 25)">
    <path d="M31 4C6 4 4 32 31 32S56 2 31 4M1 46q27 1 60-2M32 47v23"/>
  </g>
  <g transform="translate(231 8) rotate(3 30 30)">
    <path d="M12 7l9-1M2 21l29-3M19 20Q17 40 2 53M14 37l15 13M32 33l11-1M44 7l-1 58M60 0v72"/>
  </g>
  <g transform="translate(304 10) rotate(-4 30 30)">
    <path d="M8 4l45-1-3 29M1 34l62-2M31 35l-1 16M10 53l41-1-1 20"/>
  </g>
  <path d="M363 12l8-8m-1 17 15-4m-13 14 9 2" stroke="#d9663f" stroke-width="4.5"/>
</svg>`;
