// 파일명: kit.ts
// 경로: studio/kit/kit.ts
// 목적: 종이 헬리콥터 활동에 필요한 도안과 실험 안내를 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
//
// 원리 참고: NASA JPL, Make a Paper Mars Helicopter
// https://www.jpl.nasa.gov/edu/resources/project/make-a-paper-mars-helicopter-2/

const cutDiagram = `
<svg viewBox="0 0 124 150" role="img" aria-label="폭 5cm, 길이 14cm 종이. 빨간 실선 세 곳을 자르고 초록 점선 위아래를 접는 도안">
  <path d="M41 16h46v128H41z" fill="#bca98b" opacity=".24"/>
  <path d="M39 14h46v128H39z" fill="#fffdf5" stroke="#c2b39a" stroke-width="1"/>
  <path d="M40 15h44v126" fill="none" stroke="#fffeff" stroke-width="1.2"/>
  <path d="M39 9v-3h46v3M32 14h-3v128h3" stroke="#9b957f" stroke-width="1" fill="none"/>
  <text x="62" y="5.5" text-anchor="middle" class="lk-dimension">5cm</text>
  <text transform="translate(23 78) rotate(-90)" text-anchor="middle" class="lk-dimension">14cm</text>
  <path d="M39 78h46M53 87v55M71 87v55M39 133h46" class="lk-fold"/>
  <path d="M62 14v64M39 87h14M71 87h14" class="lk-cut"/>
  <text class="lk-dimension" transform="translate(56 46) rotate(-90)" text-anchor="middle">7cm</text>
  <path d="M74 86l17-14" stroke="#9b957f" fill="none"/>
  <text x="89" y="70" class="lk-dimension">1.5cm</text>
  <path d="M91 34l5 4m-5 1 5-5" stroke="#b64935" stroke-linecap="round" stroke-width="1.5"/>
  <circle cx="97" cy="33" r="2.3" fill="none" stroke="#b64935" stroke-width="1.4"/>
  <circle cx="97" cy="40" r="2.3" fill="none" stroke="#b64935" stroke-width="1.4"/>
</svg>`;

const foldDiagram = `
<svg viewBox="0 0 124 150" role="img" aria-label="왼쪽 위 날개는 앞으로, 오른쪽 위 날개는 뒤로 접고, 아래 종이의 양옆을 가운데로 접는 방법">
  <path d="M41 73h42v69H41z" fill="#fffdf5" stroke="#bfae90"/>
  <path d="M41 84l-13 7v44l13 7M83 84l13 7v44l-13 7" fill="#e0d3b9" stroke="#bfae90"/>
  <path d="M55 84v58M69 84v58M55 133h14" class="lk-fold"/>
  <path d="M22 103 Q31 91 50 105M46 99l4 6-7 1M102 103Q93 91 74 105M78 99l-4 6 7 1" class="lk-arrow"/>
  <path d="M62 73 L41 73 L29 14 L50 14Z" fill="#fffcf2" stroke="#bfae90"/>
  <path d="M62 73 L83 73 L96 23 L75 23Z" fill="#e7d8b8" stroke="#bfae90"/>
  <path d="M41 73 L62 73 L39 47 L16 47 Z" fill="#f9edd4" stroke="#bfae90" stroke-dasharray="3 3" opacity=".85"/>
  <path d="M62 73 L83 73 L117 50 L96 50 Z" fill="#f4ead4" stroke="#bfae90" stroke-dasharray="3 3" opacity=".8"/>
  <path d="M41 73h42" class="lk-fold"/>
  <path d="M27 27C9 32 8 45 19 53m-1-8 1 8-8-3" class="lk-arrow"/>
  <path d="M92 33Q114 35 109 52m-4-6 4 6 6-6" class="lk-arrow"/>
  <text x="19" y="23" text-anchor="middle" class="lk-direction">앞</text>
  <text x="109" y="26" text-anchor="middle" class="lk-direction">뒤</text>
  <path d="M61 88v49" stroke="#c7baa0" stroke-width=".8"/>
</svg>`;

const dropDiagram = `
<svg viewBox="0 0 124 150" role="img" aria-label="클립을 끼운 완성된 종이 헬리콥터. 빙글 돌아 바닥으로 내려오는 모습">
  <g transform="translate(4 -7) rotate(-6 62 75)">
    <path d="M55 44h14l3 65-15 3Z" fill="#f7e9d1" stroke="#bfae90"/>
    <path d="M69 44l4 3 2 59-3 3Z" fill="#d9c9a7" stroke="#baab8d"/>
    <path d="M57 107l13-2v7l-12 1Z" fill="#fffdf4" stroke="#bfae90"/>
    <path d="M57 44L12 35l-5-17 55 15Z" fill="#fffdf5" stroke="#bfae90"/>
    <path d="M62 33l53-7-4 17-48 7Z" fill="#f2e4c9" stroke="#bfae90"/>
    <path d="M62 33v14M11 21l47 14" class="lk-fold"/>
    <path d="M22 27q-4-6 2-5l4 5q4-6 6-2t-8 7z" stroke="#b64935" stroke-width="1.8" fill="none" stroke-linejoin="round"/>
    <path d="M82 35q6-8 13-4t12-3M81 39q6-8 13-4t12-3" stroke="#497c9a" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    <path d="M61 94v20q0 5 4 5t4-5v-16q0-3-2-3t-2 3v14" stroke="#64746d" stroke-width="1.5" stroke-linecap="round" fill="none"/>
  </g>
  <path d="M15 52C2 40 10 27 24 29M16 24l8 5-7 4M82 56C112 59 124 51 115 40m0 7v-7l7 2" class="lk-arrow"/>
  <path d="M90 74v34m-4-6 4 6 4-6" class="lk-fold"/>
  <path d="M16 136c29-2 61-2 92 0" stroke="#a6a58c" stroke-width="1.3" stroke-linecap="round" fill="none"/>
  <ellipse cx="62" cy="133" rx="18" ry="3" fill="#cbbba3" opacity=".32"/>
</svg>`;

export const kitInstructions = `<section class="lk-kit">
  <p class="lk-prep"><strong>준비물</strong> 가로 5cm, 세로 14cm인 종이 한 장, 가위, 클립, 자</p>
  <p class="lk-safety">가위가 필요하니 어른과 함께 만들어요.</p>
  <div class="lk-legend" aria-label="도안의 선 읽는 법">
    <span><i class="lk-legend-cut"></i> 자르는 선</span>
    <span><i class="lk-legend-fold"></i> 접는 선</span>
  </div>
  <ol class="lk-steps">
    <li>
      <div class="lk-figure">${cutDiagram}</div>
      <div class="lk-copy"><h3>1. 종이 자르기</h3><p>위에서 가운데를 따라 7cm 잘라요. 그보다 1cm 아래에서 양옆을 1.5cm씩 잘라요.</p></div>
    </li>
    <li>
      <div class="lk-figure">${foldDiagram}</div>
      <div class="lk-copy"><h3>2. 날개 접기</h3><p>아래 양옆을 가운데로 접어요. 위 날개는 하나는 앞으로, 하나는 뒤로 접어요.</p></div>
    </li>
    <li>
      <div class="lk-figure">${dropDiagram}</div>
      <div class="lk-copy"><h3>3. 날려 보기</h3><p>아래 끝을 1cm 접고 클립을 끼워요. 바닥에 서서 어깨 높이에서 톡 놓아 봐요.</p></div>
    </li>
  </ol>
  <div class="lk-question"><strong>한 번 더!</strong><p>두 날개를 각각 반대로 접고 같은 높이에서 놓아 봐요. 빙글빙글 도는 방향도 바뀌었나요?</p></div>
</section>`;

export const kitStyles = `
.lk-kit {
  max-width:500px;
  margin-inline:auto;
  color:#3e594b;
  font-size:15px;
  line-height:1.55;
  word-break:keep-all;
}
.lk-kit * { box-sizing:border-box; }
.lk-kit p, .lk-kit h3 { margin:0; }
.lk-prep strong {
  display:inline-block;
  margin-right:.4em;
  color:#a34631;
  font-size:14px;
}
.lk-safety { font-size:13px; color:#696650; margin:4px 0 12px !important; }
.lk-legend {
  display:flex;
  flex-wrap:wrap;
  justify-content:center;
  gap:10px 22px;
  margin-bottom:8px;
  font-size:12px;
  color:#555d4c;
}
.lk-legend span { display:inline-flex; align-items:center; gap:7px; }
.lk-legend i { width:23px; height:0; }
.lk-legend-cut { border-top:2px solid #b64935; }
.lk-legend-fold { border-top:2px dashed #3f7d6b; }
.lk-steps {
  list-style:none;
  margin:0;
  padding:0;
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:0;
}
.lk-steps li { padding:0 9px 10px; min-width:0; }
.lk-steps li:not(:first-child) { border-left:1px solid #dfd2bb; }
.lk-figure {
  background:#f1e8d6;
  border:1px solid #dfd2bb;
  border-radius:7px 5px 8px 5px;
  display:grid;
  place-items:center;
  aspect-ratio:124 / 142;
  margin-bottom:9px;
  overflow:hidden;
}
.lk-figure svg { display:block; width:93%; height:auto; max-height:153px; overflow:visible; }
.lk-dimension { fill:#766b57; font-family:inherit; font-size:8.7px; }
.lk-direction { fill:#386c5b; font-family:inherit; font-size:11.5px; font-weight:700; }
.lk-cut, .lk-fold, .lk-arrow { fill:none; stroke-linecap:round; stroke-linejoin:round; }
.lk-cut { stroke:#b64935; stroke-width:2; }
.lk-fold { stroke:#3f7d6b; stroke-width:1.4; stroke-dasharray:3 3; }
.lk-arrow { stroke:#3f7d6b; stroke-width:1.9; }
.lk-copy h3 { font-size:14px; font-weight:700; line-height:1.4; color:#3b5c4c; margin-bottom:5px; }
.lk-copy p { font-size:14px; line-height:1.6; }
.lk-question {
  margin-top:5px;
  border-top:1px dashed #c7b694;
  padding:10px 2px 3px;
  display:flex;
  gap:10px;
  font-size:13px;
}
.lk-question strong { flex:none; color:#ad4b36; font-size:13px; }
@media(max-width:500px) {
  .lk-legend { justify-content:start; }
  .lk-steps { grid-template-columns:1fr; }
  .lk-steps li {
    display:grid;
    grid-template-columns:95px 1fr;
    align-items:center;
    gap:12px;
    padding:9px 0;
  }
  .lk-steps li:not(:first-child) { border-left:0; border-top:1px solid #dfd2bb; }
  .lk-figure { margin:0; aspect-ratio:124 / 142; }
  .lk-copy h3 { font-size:15px; }
  .lk-copy p { font-size:14px; }
}
`;
