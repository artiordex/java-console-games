/*
파일명: plates.ts
경로: studio/book/plates.ts
목적: 미스터리와 바다 탐험 게임북에서 사용하는 판화풍 원작 삽화
작성자: AI전략팀
작성일: 2026-12-26
수정일: 2026-12-26
*/

export type Plate = 'station' | 'clock' | 'archive' | 'dawn' | 'whale' | 'ruins' | 'beacon' | 'lagoon';

type Ink = {
  id: string;
  sky: string;
  light: string;
  gold: string;
  water: string;
  shadow: string;
  glow: string;
};

let illustrationCount = 0;

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function dots(seed: number, count: number, x: number, y: number, width: number, height: number, color: string): string {
  const next = random(seed);
  let result = '';
  for (let i = 0; i < count; i++) {
    const cx = (x + next() * width).toFixed(1);
    const cy = (y + next() * height).toFixed(1);
    const r = (.4 + next() * 1.3).toFixed(1);
    const alpha = (.18 + next() * .66).toFixed(2);
    result += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" opacity="${alpha}"/>`;
  }
  return result;
}

function star(x: number, y: number, r: number, color = '#edd5a0'): string {
  return `<path d="M${x} ${y-r}q${r*.16} ${r*.82} ${r} ${r}q${-r*.87} ${r*.2} ${-r} ${r}q${-r*.17} ${-r*.83} ${-r} ${-r}q${r*.79} ${-r*.16} ${r} ${-r}Z" fill="${color}"/>`;
}

function moon(x: number, y: number, scale: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M-3-38Q37-20 28 19Q14 50-15 36Q-35 27-40 7Q-19 27-4 9Q16-7-3-38Z" fill="#e4c78b"/>
    <path d="M10-24Q31 0 17 23Q10 32-5 35" fill="none" stroke="#f5e3b1" stroke-width="2.2" opacity=".8"/>
  </g>`;
}

function dial(x: number, y: number, scale: number, ink: Ink, face = '#e2d1a6'): string {
  const marks = Array.from({length: 60}, (_, i) => {
    const at = i * 6;
    const long = i % 5 === 0;
    return `<path d="M0 ${long ? -42 : -47}V-51" transform="rotate(${at})" stroke="#594a38" stroke-width="${long ? 2.5 : .9}" stroke-linecap="round"/>`;
  }).join('');
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <circle r="66" fill="#162633" stroke="#876e49" stroke-width="3"/>
    <circle r="61" fill="${ink.gold}" stroke="#493f35" stroke-width="2"/>
    <circle r="55" fill="${face}" stroke="#8d6f43" stroke-width="2.3"/>
    <circle r="40" fill="none" stroke="#ad8d5a" stroke-width=".8" stroke-dasharray="1 3"/>
    ${marks}
    <path d="M-2 3L-3-29 0-35 3-29 2 3Z" transform="rotate(8.5)" fill="#24333c" stroke="#24333c" stroke-width="1"/>
    <path d="M-1.5 4L-2-39 0-45 2-39 1.5 4Z" transform="rotate(102)" fill="#24333c" stroke="#24333c" stroke-width="1"/>
    <circle r="4.8" fill="#72513b" stroke="#e6ce91" stroke-width="1.5"/>
    <path d="M-45-38Q-31-55 1-58" stroke="#fff0b5" stroke-opacity=".7" fill="none" stroke-width="2.3"/>
  </g>`;
}

function detective(x: number, y: number, scale: number, light = '#bc9559'): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})" stroke-linejoin="round">
    <ellipse cx="4" cy="146" rx="41" ry="8" fill="#10212b" opacity=".55"/>
    <path d="M-17 101L-4 102 -5 144Q-13 150-25 144L-20 130ZM5 102L19 99 23 138Q31 144 24 148L10 146Z" fill="#28313b" stroke="#141f29" stroke-width="2"/>
    <path d="M-26 47Q-22 30-8 28Q18 27 31 53Q43 82 35 109Q3 119-40 108Q-31 80-26 47Z" fill="${light}" stroke="#3d4139" stroke-width="2"/>
    <path d="M-6 39Q-2 78-5 110M7 40Q14 70 14 111M-16 71Q-5 68 16 72L24 78 -25 79Z" fill="#776a50" opacity=".68" stroke="#534b3b" stroke-width="1.5"/>
    <path d="M-16 40Q-30 53-30 87L-40 86 -43 62Q-42 45-27 39Z" fill="#957c55" stroke="#4e4b3b" stroke-width="2"/>
    <path d="M30 52Q43 64 43 85L33 92 25 72Z" fill="#7d6a52" stroke="#51483a" stroke-width="1.8"/>
    <path d="M-18 68L-34 109M-12 68L21 108" stroke="#c7ac73" stroke-width="1.5" opacity=".77"/>
    <path d="M-26 39Q-13 23 15 26L30 40 11 50 -6 42 -24 51Z" fill="#d2b47a" stroke="#665943" stroke-width="1.6"/>
    <path d="M-13 31Q-22 14-7 6Q13-2 22 16L15 34Z" fill="#a78b6c" stroke="#5a5142" stroke-width="1.5"/>
    <path d="M-32 14Q-32-5-17-17Q3-26 23-14L28 12Q51 13 41 22Q0 33-42 22Q-47 16-32 14Z" fill="#34414a" stroke="#1b2a34" stroke-width="2"/>
    <path d="M-32 12Q-4 18 27 9L29 16Q-7 25-35 17Z" fill="#896a4f"/>
    <path d="M-26 1Q-13-16 1-16Q11-17 20-8" fill="none" stroke="#839195" stroke-width="2.2" opacity=".76" stroke-linecap="round"/>
    <path d="M-30 92L-46 92 -46 125 -17 125 -18 99Z" fill="#6e4c3d" stroke="#453d31" stroke-width="2"/>
    <path d="M-45 101L-30 108 -18 101M-39 96Q-38 86-25 91Q-20 93-22 99" stroke="#b59162" stroke-width="2" fill="none"/><circle cx="-31" cy="107" r="2" fill="#dbbd7c"/>
  </g>`;
}

function platformLamp(x: number, y: number, scale: number, ink: Ink): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <ellipse rx="66" ry="77" cy="1" fill="${ink.glow}" opacity=".72"/>
    <path d="M-8 180L-4 23 4 23 7 180Z" fill="#38433c" stroke="#b09766" stroke-width="1.6"/>
    <path d="M-11 180H12L16 187H-16Z" fill="#414b42" stroke="#98784f" stroke-width="1.4"/>
    <path d="M-13 2L-10 24 11 24 14 2 9-12 -8-12Z" fill="#f1cc82" stroke="#6f624b" stroke-width="3"/>
    <path d="M0-13V25M-8 22H9" stroke="#826747" stroke-width="1.5"/>
    <path d="M-17-12L-11-18H11L19-12Z" fill="#374842" stroke="#aa9061" stroke-width="1.5"/>
    <circle cy="-20" r="3.8" fill="#c3a46b" stroke="#6e6248"/>
    <path d="M-4 37L-4 167" fill="none" stroke="#c5ab6e" stroke-width="1" opacity=".7"/>
  </g>`;
}

function railLine(x: number, y: number, horizonX: number, horizonY: number): string {
  let result = '';
  for (let i = 1; i <= 18; i++) {
    const t = (i / 18) ** 2.4;
    const cx = horizonX + (x - horizonX) * t;
    const cy = horizonY + (y - horizonY) * t;
    const w = 7 + 111 * t;
    result += `<path d="M${(cx-w).toFixed(1)} ${cy.toFixed(1)}l${(w*2).toFixed(1)} ${(t*7).toFixed(1)}" stroke="#746d59" stroke-width="${(1+7*t).toFixed(1)}" opacity=".8"/>`;
  }
  return `${result}<path d="M${horizonX-4} ${horizonY}L${x-97} ${y}M${horizonX+5} ${horizonY}L${x+97} ${y}" stroke="#172830" fill="none" stroke-width="7"/><path d="M${horizonX-4} ${horizonY}L${x-97} ${y}M${horizonX+5} ${horizonY}L${x+97} ${y}" stroke="#a59e80" fill="none" stroke-width="2.2"/>`;
}

function train(x: number, y: number, scale: number, ink: Ink): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})" stroke-linejoin="round" stroke-linecap="round">
    <path d="M70 85L264 30 290 39 279 109 82 153Z" fill="#793e42" stroke="#281f2b" stroke-width="2.6"/>
    <path d="M73 87L263 40 282 45 273 57 83 105Z" fill="#b45e4b"/>
    <path d="M94 106L273 65 270 90 89 132Z" fill="#a96a47"/>
    <path d="M253 42L252 61 221 67 222 50ZM208 54L206 71 172 79 174 63ZM159 67L155 86 121 94 124 77Z" fill="#efd69b" stroke="#674f3d" stroke-width="2"/>
    <path d="M251 64L250 87M209 74L208 96M159 90L157 108" stroke="#e2b275" stroke-width="1.6"/>
    <path d="M91 43L181 31 207 53 202 108 96 143Z" fill="#963f3f" stroke="#3c3037" stroke-width="3"/>
    <path d="M90 41L182 28 209 48 204 57 97 58Z" fill="#b56753" stroke="#433339" stroke-width="2"/>
    <path d="M119 57L162 50 162 83 120 92Z" fill="#e6cb94" stroke="#533c38" stroke-width="3"/>
    <path d="M137 54L138 88M122 74L160 66" stroke="#93784b" stroke-width="2.3"/>
    <path d="M87 67Q126 53 153 67Q170 79 167 106Q162 130 125 139L34 156Z" fill="#25383e" stroke="#131f29" stroke-width="3.5"/>
    <path d="M35 91L128 64Q142 61 153 69" fill="none" stroke="#84908a" stroke-width="4.3"/>
    <path d="M39 140L125 115Q150 109 161 94" fill="none" stroke="#14262e" stroke-width="8"/>
    <path d="M52 76L50 43 38 33 42 23 70 23 73 34 65 43 66 70Z" fill="#334047" stroke="#1f2930" stroke-width="3"/>
    <path d="M38 24L73 23 72 31 40 34Z" fill="#62716d" stroke="#1f2930" stroke-width="2"/>
    <path d="M112 65L112 51 122 48 131 53 131 62" fill="#b79557" stroke="#514e41" stroke-width="2"/>
    <path d="M8 152L166 117 178 126 166 143 24 184Z" fill="#352b31" stroke="#181f26" stroke-width="3"/>
    ${[77,112,148,202,247].map((cx,i)=>`<g transform="translate(${cx} ${i<3 ? 159-i*9 : 131-(i-3)*12}) scale(${i<3?1:.72})"><circle r="16" fill="#873d3d" stroke="#192832" stroke-width="4"/><circle r="11" fill="#a95d4f" stroke="#d0a274" stroke-width="1.2"/><path d="M-10 0H10M0-10V10M-7-7L7 7M7-7L-7 7" stroke="#573b3b" stroke-width="1.5"/><circle r="4" fill="#d1ad72"/></g>`).join('')}
    <path d="M74 161L145 143" stroke="#c5a36f" stroke-width="5" opacity=".8"/>
    <ellipse cx="39" cy="115" rx="40" ry="46" transform="rotate(-9 39 115)" fill="#984d42" stroke="#241f2b" stroke-width="4"/>
    <ellipse cx="37" cy="113" rx="34" ry="38" transform="rotate(-9 37 113)" fill="${ink.gold}" stroke="#3c3630" stroke-width="2"/>
    <ellipse cx="37" cy="113" rx="29" ry="33" transform="rotate(-9 37 113)" fill="#2a3d43" stroke="#1a2b32" stroke-width="2"/>
    <ellipse cx="38" cy="112" rx="15" ry="17" fill="#354b4e" stroke="#60786f" stroke-width="1.5"/>
    <path d="M23 86Q41 78 53 91M17 124L24 140M52 137L56 126" stroke="#ad9563" stroke-width="2" fill="none"/>
    <path d="M5 146Q42 165 84 142L86 158 14 180 -7 167Z" fill="#b85b46" stroke="#482f32" stroke-width="3"/>
    <path d="M9 158L25 173M25 159L39 168M42 155L55 164M59 151L72 157" stroke="#532e31" stroke-width="4"/>
    <circle cx="39" cy="112" r="5" fill="#d4ad71"/>
    <ellipse cx="44" cy="69" rx="43" ry="38" fill="${ink.glow}" opacity=".8"/>
    <path d="M35 64Q36 52 48 56Q62 60 62 72L34 76Z" fill="#6c573f" stroke="#2c3030" stroke-width="2"/>
    <ellipse cx="48" cy="67" rx="10" ry="10" fill="#fff1b0" stroke="#b9965f" stroke-width="2"/>
  </g>`;
}

function station(ink: Ink): string {
  return `<rect width="500" height="600" fill="${ink.sky}"/>
    ${dots(9, 95, 0, 0, 500, 300, '#d5c69e')}
    <g fill="#263e50" opacity=".75"><path d="M0 180Q96 164 196 216Q307 242 500 168V344H0Z"/><path d="M0 222Q117 203 206 264Q327 283 500 225V386H0Z" fill="#3b515d"/></g>
    ${moon(407, 190, .75)}${star(343, 193, 6)}${star(454, 166, 3)}
    <path d="M0 208L53 217 242 331 242 417 0 486Z" fill="#182c38"/>
    <path d="M500 221L425 227 255 332V410L500 463Z" fill="#1d303b"/>
    <path d="M0 205Q126 201 242 331L231 340Q113 223 0 232Z" fill="#53605c" stroke="#8b7b59" stroke-width="2.3"/>
    <path d="M500 211Q373 216 255 331L267 342Q380 233 500 238Z" fill="#485a58" stroke="#925f4e" stroke-width="2.1"/>
    <path d="M0 235L246 342M500 241L259 341" stroke="#b49b65" stroke-width="2.8"/>
    <path d="M0 265L244 343M500 269L259 343" stroke="#88785a" stroke-width="1.5"/>
    <g stroke="#947f56" stroke-width="1.8" fill="none" opacity=".72"><path d="M3 238L30 273 59 256 86 293 116 286 139 311 162 307 181 324 201 325M497 244L470 278 441 260 414 296 384 290 361 314 338 311 315 330 299 329"/><path d="M14 289L33 265M486 288L469 269M73 312L92 293M427 315L408 297"/></g>
    ${[0,1,2,3,4].map(i=>{
      const left=[21,83,139,183,219][i]!; const top=[245,260,291,312,331][i]!; const bottom=[515,465,428,404,386][i]!;
      const weight=[8,6,5,3,2][i]!;
      return `<path d="M${left} ${top}V${bottom}M${500-left} ${top}V${bottom}" stroke="#354747" stroke-width="${weight+4}"/><path d="M${left-2} ${top}V${bottom}M${502-left} ${top}V${bottom}" stroke="#ad9566" stroke-width="${weight*.3}" opacity=".77"/>`;
    }).join('')}
    <path d="M0 460L241 356 253 356 145 600H0ZM500 451L261 356 249 356 340 600H500Z" fill="#59605a"/>
    <path d="M0 486L242 358 232 377 53 600H0ZM500 481L260 358 273 378 448 600H500Z" fill="#7f7961"/>
    <path d="M244 356L0 600H500L261 356Z" fill="#303e43"/>
    ${railLine(231, 612, 252, 354)}
    <path d="M46 536L221 387M449 532L277 386" stroke="#c5b078" stroke-width="3.1" stroke-dasharray="7 6" opacity=".82"/>
    <g opacity=".35" fill="#a8b2a4"><ellipse cx="247" cy="351" rx="99" ry="16"/><ellipse cx="101" cy="393" rx="118" ry="15"/><ellipse cx="416" cy="406" rx="100" ry="14"/></g>
    <g fill="#b7b9a8" opacity=".65"><path d="M133 336Q101 301 126 279Q129 263 162 271Q179 241 209 248Q231 223 264 230Q310 241 324 230Q305 265 257 275Q229 287 204 302Q213 318 189 329Q172 350 133 336Z" fill="#8b9a97"/><path d="M152 292Q169 269 192 269Q219 247 248 250Q275 258 299 243" stroke="#c4c8b5" stroke-width="5" fill="none" opacity=".57"/></g>
    ${platformLamp(55, 338, .66, ink)}${platformLamp(443, 321, .91, ink)}
    ${dial(388, 291, .64, ink)}
    ${train(102, 302, 1.18, ink)}
    <path d="M0 546Q159 502 234 520L296 600H0ZM500 519Q426 508 337 547L314 600H500Z" fill="#35433f" opacity=".8"/>
    <path d="M-.5 551Q70 533 124 526M374 569l106-36M3 588l79-22" stroke="#a59266" stroke-width="2.5" fill="none" opacity=".8"/>
    ${detective(397, 442, .91)}
    <path d="M283 526Q329 510 354 521" stroke="#c7af76" stroke-width="3" opacity=".6" fill="none"/>
  `;
}

function gear(x: number, y: number, r: number, teeth: number, shade: string, inner: string, angle = 0): string {
  const points: string[] = [];
  for (let i = 0; i < teeth*4; i++) {
    const a = (i/(teeth*4))*Math.PI*2;
    const radius = i%4===0 || i%4===3 ? r*.82 : r;
    points.push(`${(Math.cos(a)*radius).toFixed(2)},${(Math.sin(a)*radius).toFixed(2)}`);
  }
  const spokes = Array.from({length: 6},(_,i)=>`<path d="M0 ${-r*.66}V${r*.66}" transform="rotate(${i*30})" stroke="${shade}" stroke-width="${r*.105}"/>`).join('');
  return `<g transform="translate(${x} ${y}) rotate(${angle})"><polygon points="${points.join(' ')}" fill="${shade}" stroke="#352d30" stroke-width="2.2"/><circle r="${r*.7}" fill="${inner}" stroke="#392f32" stroke-width="3"/><circle r="${r*.62}" fill="none" stroke="#dfb178" stroke-opacity=".68" stroke-width="1.3"/>${spokes}<circle r="${r*.21}" fill="${shade}" stroke="#493b32" stroke-width="2"/><circle r="${r*.083}" fill="#352c2c"/></g>`;
}

function clock(ink: Ink): string {
  return `<rect width="500" height="600" fill="${ink.sky}"/>
    ${dots(33,75,0,0,500,300,'#deca96')}${moon(411,217,.63)}
    <path d="M0 284L56 258 115 316 175 293 212 322 279 267 366 304 428 245 500 287V600H0Z" fill="#354654"/>
    <path d="M0 370L57 333 113 389 173 353 225 397 286 348 336 370 425 325 500 375V600H0Z" fill="#273a45"/>
    <path d="M95 609L105 278 142 257 150 197 180 197 249 126 320 197 353 197 360 255 397 280 407 610Z" fill="#343c42" stroke="#907753" stroke-width="4"/>
    <path d="M112 288L250 151 388 288L364 293 250 181 136 296Z" fill="#58605a" stroke="#ac8f5e" stroke-width="3"/>
    <path d="M131 306L133 600M369 307L370 600M158 307V600M343 307V600" stroke="#927d57" stroke-width="3.4"/>
    <path d="M111 402H397M108 534H402M121 291H382" stroke="#afa071" stroke-width="5" opacity=".82"/>
    <path d="M183 534V463Q250 391 318 463V534Z" fill="#1e303a" stroke="#9f8054" stroke-width="3"/>
    ${gear(203,489,43,13,'#a88a58','#263943',9)}${gear(284,476,49,14,'#c0995e','#253740',15)}${gear(246,535,30,10,'#8f6f48','#253740',4)}
    ${dial(250,333,1.42,ink)}
    <path d="M69 600L99 559 250 571 402 552 439 600Z" fill="#263740"/>
    ${gear(45,469,66,16,'#807557','#2a3a42',6)}${gear(430,443,50,14,'#917751','#263943',8)}
    ${detective(367,482,.66)}
    ${star(313,214,4)}${star(416,328,5)}
  `;
}

function bookcase(x: number, y: number, scale: number, seed: number): string {
  const next = random(seed);
  const colors=['#87604b','#6c7d70','#75664e','#a98b62','#855a4f','#56747b','#806651'];
  let rows='';
  for(let row=0;row<5;row++) {
    let left=8;
    while(left<93) {
      const w=Math.min(94-left,5+next()*7);
      const h=14+next()*13;
      rows+=`<rect x="${left.toFixed(1)}" y="${(34+row*32-h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx=".8" fill="${colors[Math.floor(next()*colors.length)]!}" stroke="#443b37" stroke-width=".7"/><path d="M${(left+1).toFixed(1)} ${(39+row*32-h).toFixed(1)}h${(w-2).toFixed(1)}" stroke="#c5a871" stroke-width=".8" opacity=".72"/>`;
      left+=w+1.1;
    }
  }
  return `<g transform="translate(${x} ${y}) scale(${scale})"><rect width="100" height="169" fill="#423d36" stroke="#9a8059" stroke-width="3"/>${rows}${[35,67,99,131,163].map(y=>`<path d="M3 ${y}H96" stroke="#b09368" stroke-width="3"/>`).join('')}<path d="M2 0H98V5H2Z" fill="#c0a16b"/><path d="M-4 166H104V175H-4Z" fill="#846b4f"/></g>`;
}

function archive(ink: Ink): string {
  return `<rect width="500" height="600" fill="${ink.sky}"/>
    <path d="M25 600V270Q41 130 250 138Q458 139 476 270V600Z" fill="#4c4c44" stroke="#a28a5d" stroke-width="3"/>
    <path d="M67 600V289Q86 176 250 168Q414 176 433 289V600Z" fill="#2e3d42" stroke="#846f51" stroke-width="4"/>
    <path d="M153 483V322Q154 228 250 203Q345 230 347 322V483Z" fill="#7b8c86" stroke="#be9f68" stroke-width="6"/>
    <path d="M166 340Q187 275 249 219Q308 274 333 340Z" fill="#cebb7e" opacity=".8"/>
    <path d="M250 216V483M164 341H336M185 295L250 341 315 295M191 346V483M309 346V483" fill="none" stroke="#52665e" stroke-width="5"/>
    <path d="M192 483L250 350 308 483Z" fill="#ecd49b" opacity=".43"/>
    <path d="M0 330L193 340 193 600H0ZM500 330L307 340V600H500Z" fill="#263437"/>
    ${bookcase(-8,290,1.71,12)}${bookcase(335,283,1.76,29)}
    ${bookcase(157,350,.59,78)}${bookcase(281,350,.59,45)}
    <path d="M0 558L209 465H291L500 557V600H0Z" fill="#80775b"/>
    <path d="M0 590L237 466M500 591L264 466M112 600L243 466M386 600L257 466M0 552H500M0 580H500" stroke="#625c49" stroke-width="2" fill="none"/>
    <ellipse cx="240" cy="527" rx="118" ry="34" fill="#292e2e" opacity=".57"/>
    <path d="M176 489L168 573H182L204 491M307 488L296 575H313L324 487Z" fill="#5c4c3c" stroke="#b09060" stroke-width="2"/>
    <ellipse cx="250" cy="489" rx="113" ry="22" fill="#a7895e" stroke="#54483a" stroke-width="3"/>
    <path d="M197 479L249 472 279 484 228 495Z" fill="#e5cea0" stroke="#826d4f" stroke-width="1.7"/>
    <path d="M249 472L228 495M205 481l17-2M210 485l14-2M253 480l12 5" stroke="#9b7850" stroke-width="1.2"/>
    <g transform="translate(286 473) rotate(-13)"><rect width="28" height="21" fill="#d6c39a" stroke="#8c7655"/><path d="M1 1L14 13 27 1" stroke="#966f4b" fill="none"/></g>
    ${platformLamp(251,407,.48,ink)}
    ${detective(111,468,.78)}
    <path d="M362 437q-14-13-27-9l-6 27q18 3 31 12Z" fill="#e0cb9d" transform="rotate(13 346 447)"/>
    <path d="M344 442l10 2M343 448l11 1" stroke="#978060" stroke-width="1.4"/>
    ${dots(54,80,0,250,500,300,'#d2ba80')}
  `;
}

function dawn(ink: Ink): string {
  return `<rect width="500" height="600" fill="${ink.sky}"/>
    <path d="M0 174Q130 195 253 174T500 166V371H0Z" fill="#d3ad82" opacity=".34"/>
    <circle cx="252" cy="282" r="68" fill="#e6bd7d"/>
    <path d="M0 304Q114 242 217 319Q358 235 500 304V600H0Z" fill="#a28479"/>
    <path d="M0 359Q95 279 193 355Q274 380 380 313Q436 291 500 344V600H0Z" fill="#758481"/>
    <path d="M0 392Q114 337 184 411Q337 374 500 357V600H0Z" fill="#4c716d"/>
    <path d="M0 472Q103 425 187 484Q257 524 500 412V600H0Z" fill="#365857"/>
    <path d="M0 451L500 405 500 421 0 469Z" fill="#2e4048" stroke="#c49e70" stroke-width="2.3"/>
    <path d="M0 468L500 420 500 441 0 491Z" fill="#6f7667" stroke="#3e4c46" stroke-width="3"/>
    ${[35,165,295,425].map((x,i)=>`<path d="M${x} ${486-i*12}V600H${x+29}V${485-i*12}Z" fill="#72796b" stroke="#a38d68" stroke-width="1.5"/><path d="M${x+29} ${510-i*12}Q${x+80} ${448-i*12} ${x+130} ${498-i*12}" stroke="#73796d" stroke-width="16" fill="none"/>`).join('')}
    <g fill="#b3b7a4" opacity=".68"><path d="M139 360Q109 341 137 319Q185 302 207 325Q253 290 286 311Q322 296 363 305Q319 322 305 341Q256 364 221 357Q177 380 139 360Z"/></g>
    ${train(89,329,.84,ink)}
    <path d="M0 546Q129 516 225 552Q344 565 500 525V600H0Z" fill="#59756b" opacity=".75"/>
    <g fill="#243e43">${[14,49,82,417,449,480].map((x,i)=>`<path d="M${x} ${446+(i%3)*19}l-22 74 12-2-18 39 25-4v45h10v-45l24 4-19-40 15 2Z"/>`).join('')}</g>
    ${dots(65,120,0,450,500,150,'#b7a77c')}
  `;
}

function seaLight(ink: Ink, seed: number): string {
  return `<rect width="500" height="600" fill="${ink.sky}"/>
    <path d="M0 144Q66 156 118 137T236 139T356 131T500 146" stroke="#6bada6" fill="none" stroke-width="2.3" opacity=".25"/>
    <path d="M52 173L169 163 87 600H0Z" fill="#7dccbe" opacity=".1"/>
    <path d="M178 164L215 163 195 600H118Z" fill="#bee0cb" opacity=".10"/>
    <path d="M248 168L272 166 441 600H360Z" fill="#a3d4c6" opacity=".11"/>
    <path d="M338 168L418 171 500 545V600H474Z" fill="#75b5ae" opacity=".13"/>
    <ellipse cx="237" cy="287" rx="202" ry="215" fill="${ink.glow}" opacity=".26"/>
    ${dots(seed,150,0,90,500,480,'#a8d0c0')}`;
}

function fish(x: number, y: number, scale: number, color = '#d2bf89', angle = 0): string {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"><path d="M-11 0Q-1-10 12 0Q0 10-11 0ZM11 0L20-6 19 6Z" fill="${color}"/><path d="M-4-2Q2-6 8-1" fill="none" stroke="#f0d7a0" stroke-width=".8" opacity=".7"/><circle cx="-5" cy="-1" r="1.2" fill="#385a5d"/></g>`;
}

function school(x: number, y: number, scale: number, seed: number): string {
  const next=random(seed);
  const color=['#e0ca8d','#91c0b7','#bdd1ac','#d4b581'];
  let shapes='';
  for(let i=0;i<17;i++) {
    const px=x+next()*113*scale;
    const py=y+next()*64*scale+(px-x)*.13;
    shapes+=fish(px,py,(.3+next()*.5)*scale,color[i%4]!,next()*20-10);
  }
  return shapes;
}

function kelp(x: number, y: number, scale: number, color = '#386f67'): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M0 0Q-22-25-8-59Q3-85-26-117Q-11-120-5-113Q31-78 9-49Q-3-21 0 0Z" fill="${color}"/>
    <path d="M4 0Q20-38 13-68Q2-99 24-125Q13-93 25-78Q49-42 12 2Z" fill="${color}"/>
    <path d="M0 0Q-9-26-34-38Q-48-53-45-76Q-38-57-24-56Q-5-40 0 0ZM9 0Q32-20 32-47Q32-68 52-81Q40-61 43-46Q49-17 13 2Z" fill="${color}"/>
    <path d="M3-3Q-6-36 0-58Q11-84-15-110M9-3Q34-46 21-75Q17-92 22-110" stroke="#96b89a" stroke-width="1.3" fill="none" opacity=".65"/>
  </g>`;
}

function coral(x: number, y: number, scale: number, color = '#ae7561'): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M0 1Q-3-39 3-78M-1-35Q-27-46-31-75L-27-94M-24-61Q-42-65-48-84M2-52Q23-59 27-84L24-103M24-71Q44-78 49-97M4-74Q-7-95 3-111M-1-18Q26-21 39-42L34-63M35-45L55-57" stroke="#224d53" stroke-width="12"/>
    <path d="M0 1Q-3-39 3-78M-1-35Q-27-46-31-75L-27-94M-24-61Q-42-65-48-84M2-52Q23-59 27-84L24-103M24-71Q44-78 49-97M4-74Q-7-95 3-111M-1-18Q26-21 39-42L34-63M35-45L55-57" stroke="${color}" stroke-width="8"/>
    <path d="M-2-36L-1-70M-27-80L-27-92M-8-43L-20-53M14-60L25-78M6-91L4-103M23-29L35-42" stroke="#efb58b" stroke-width="1.8" opacity=".72"/>
  </g>`;
}

function submarine(x: number, y: number, scale: number, ink: Ink): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})" stroke-linejoin="round">
    <path d="M-65-8L-210-54V42L-65 13Z" fill="#edd9a5" opacity=".14"/>
    <path d="M40-5L62-17 63 17 41 10Z" fill="#a28350" stroke="#345a59" stroke-width="2"/>
    <path d="M61-1L72-12 74 0 72 14 62 5" fill="#b5a873" stroke="#4c6e65" stroke-width="1.4"/>
    <path d="M-43-23Q-9-37 22-25Q60-15 53 15Q42 34-10 32Q-58 31-65 9Q-73-13-43-23Z" fill="${ink.gold}" stroke="#344e50" stroke-width="2.7"/>
    <path d="M-57 18Q-12 34 49 17L45 26Q1 40-49 27Z" fill="#a97746"/>
    <path d="M-49-18Q-7-32 32-17" fill="none" stroke="#f3dca1" stroke-width="3" stroke-linecap="round"/>
    <path d="M-11-27L-10-39 20-36 25-23Z" fill="#c4a369" stroke="#4d6760" stroke-width="2.4"/>
    <path d="M2-39V-51L15-51V-57H26V-43L10-43V-39" fill="#d9b96f" stroke="#456460" stroke-width="1.5"/>
    <circle cx="-28" cy="2" r="16" fill="#a87e47" stroke="#6f755c" stroke-width="2.8"/>
    <circle cx="-28" cy="2" r="12.3" fill="#437b81" stroke="#edcc84" stroke-width="1.5"/>
    <path d="M-36-5Q-31-11-23-7" fill="none" stroke="#a9d0c3" stroke-width="1.8"/>
    <circle cx="-27" cy="2" r="4.7" fill="#203d49"/>
    <path d="M-33 11Q-30 3-26 5Q-22 6-20 11Z" fill="#2f4c55"/>
    <circle cx="6" cy="2" r="9" fill="#416b76" stroke="#e3c47e" stroke-width="2"/>
    <path d="M1 0L10-4" stroke="#a3beb2" stroke-width="1.4"/>
    <circle cx="-63" cy="2" r="15" fill="${ink.glow}" opacity=".8"/><ellipse cx="-63" cy="2" rx="4" ry="6" fill="#fff2bd"/>
    <path d="M17 20L31 19M16 24L30 23" stroke="#8a6847" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M24-38Q37-56 43-64" fill="none" stroke="#9cd6c5" stroke-width="1.4" opacity=".8"/>
    <g fill="none" stroke="#b5d9c6" stroke-width="1.2" opacity=".78"><circle cx="42" cy="-65" r="4"/><circle cx="45" cy="-80" r="5.5"/><circle cx="40" cy="-99" r="7.6"/></g>
  </g>`;
}

function humpback(ink: Ink): string {
  return `<g stroke-linejoin="round" stroke-linecap="round">
    <path d="M365 320Q404 312 418 291L426 264Q447 223 485 233Q473 261 455 281Q476 302 491 330Q461 343 437 324Q424 311 406 327L387 343Z" fill="#336e78" stroke="#254f5e" stroke-width="2.6"/>
    <path d="M431 288Q451 251 477 241M438 306Q462 324 482 325" stroke="#77a4a0" stroke-width="3.1" fill="none"/>
    <path d="M21 324Q29 278 91 259Q158 228 238 264Q277 272 282 247Q296 258 298 284Q346 310 405 305Q425 310 411 335Q345 373 289 393Q213 423 124 408Q56 399 32 375Q8 355 21 324Z" fill="${ink.water}" stroke="#264f60" stroke-width="3.2"/>
    <path d="M23 345Q56 368 102 369Q172 377 208 367Q282 351 408 323Q352 372 294 394Q200 427 113 405Q46 393 27 371Z" fill="#97c1b7" opacity=".97"/>
    <path d="M34 351Q81 367 136 370Q195 376 251 357" stroke="#386b72" stroke-width="3" fill="none"/>
    <path d="M25 362Q60 389 121 398Q169 406 205 394M49 369Q78 390 130 391Q183 397 225 379M69 369Q120 389 164 386Q201 386 242 371" stroke="#4d7e80" stroke-width="1.8" opacity=".8" fill="none"/>
    <path d="M183 359Q166 376 188 405Q219 446 274 458Q260 438 253 423Q229 389 217 361Z" fill="#397a83" stroke="#285563" stroke-width="2.8"/>
    <path d="M192 378Q196 406 260 446" stroke="#acd0bc" stroke-width="4" opacity=".8" fill="none"/>
    <path d="M55 300Q117 254 205 269Q265 281 327 315" fill="none" stroke="#a4cebf" stroke-width="4.5" opacity=".49"/>
    <path d="M45 305Q49 289 71 284M103 267l18-3M149 265q26 1 40 5M239 286q25 7 38 13" fill="none" stroke="#d1d7ba" stroke-width="1.7" opacity=".65"/>
    <ellipse cx="115" cy="340" rx="8.7" ry="7.3" fill="#507e7f"/><ellipse cx="115" cy="340" rx="4.5" ry="4.9" fill="#203e50"/><circle cx="113.6" cy="338.1" r="1.8" fill="#d9e0be"/>
    <path d="M115 331Q107 331 104 336" stroke="#356b72" stroke-width="1.9" fill="none"/>
    <g fill="#a9caba" opacity=".85"><ellipse cx="35" cy="314" rx="4" ry="3.2"/><ellipse cx="41" cy="301" rx="4.7" ry="3"/><ellipse cx="51" cy="289" rx="4.6" ry="3.2"/><ellipse cx="64" cy="282" rx="4.2" ry="2.5"/><ellipse cx="31" cy="327" rx="2.8" ry="2.3"/><ellipse cx="54" cy="302" rx="2.7" ry="2.1"/></g>
    <path d="M38 344Q55 347 64 342" stroke="#376d70" stroke-width="1.2" fill="none"/>
    <g fill="#cce0c2" opacity=".44"><circle cx="86" cy="315" r="2.4"/><circle cx="100" cy="299" r="1.6"/><circle cx="93" cy="305" r="1.8"/><circle cx="142" cy="313" r="1.8"/><circle cx="153" cy="307" r="2.1"/><circle cx="166" cy="316" r="1.2"/><circle cx="157" cy="322" r="1.9"/><circle cx="305" cy="325" r="2.7"/><circle cx="320" cy="330" r="1.8"/></g>
  </g>`;
}

function whale(ink: Ink): string {
  return `${seaLight(ink,43)}
    <path d="M0 361Q75 342 114 362Q182 396 252 386Q329 373 381 353Q451 337 500 376V600H0Z" fill="#417e81" opacity=".44"/>
    <path d="M0 472Q92 422 181 467Q277 487 373 443Q440 419 500 456V600H0Z" fill="#285e68" opacity=".68"/>
    ${school(337,203,.63,23)}${school(24,422,.66,78)}
    <path d="M369 393Q395 341 450 352Q478 344 500 356V425Q463 403 430 407Z" fill="#3b7681" opacity=".46"/>
    <g transform="translate(18 18) scale(.925)">${humpback(ink)}</g>
    ${submarine(346,459,.78,ink)}
    <path d="M0 565Q97 524 181 554Q278 580 377 529Q448 498 500 531V600H0Z" fill="#587f75"/>
    <path d="M0 571Q89 543 174 576Q300 594 368 550Q443 533 500 561V600H0Z" fill="#285560"/>
    <path d="M0 587Q69 565 105 581Q137 552 170 570Q210 590 260 599H0ZM500 558Q460 548 444 568Q405 559 389 597H500Z" fill="#254954"/>
    ${kelp(25,594,1.08,'#447c71')}${kelp(107,613,.67,'#648a70')}${kelp(466,609,1.2,'#397872')}
    ${coral(62,597,.83,'#c58470')}${coral(437,604,.8,'#c39368')}${coral(480,595,.47,'#ae7865')}
    ${dots(55,95,0,531,500,69,'#a9bd93')}
    <path d="M131 573q15-8 35-6M274 570q22-7 48-5M327 591q19-9 35-7M198 585l9-2" stroke="#9db39b" stroke-width="2.5" opacity=".66" fill="none" stroke-linecap="round"/>
  `;
}

function column(x: number, y: number, scale: number, angle: number, ink: Ink): string {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">
    <path d="M-33 12H34V27H-33Z" fill="#8b9e88" stroke="#3d6a6a" stroke-width="2"/>
    <path d="M-23 027L-25 176 25 174 22 27Z" fill="${ink.water}" stroke="#3b666b" stroke-width="2"/>
    <path d="M-17 30L-18 173M-6 30L-7 175M7 30L8 173M18 30L18 172" stroke="#a1bda4" opacity=".7" stroke-width="3.4"/>
    <path d="M-36 5L-28-6H28L37 5 34 12H-33Z" fill="#c1c4a0" stroke="#527c77" stroke-width="2"/>
    <path d="M-29 173H30L38 188H-39Z" fill="#9aaf91" stroke="#476a68" stroke-width="2"/>
    <path d="M-39 188H38V197H-39Z" fill="#527d77" stroke="#345b60"/>
    <path d="M-20 62L-9 77-13 97M14 130l-10 13 4 24" stroke="#547c76" stroke-width="1.8" fill="none"/>
  </g>`;
}

function shell(x: number, y: number, scale: number, ink: Ink): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <ellipse cx="0" cy="19" rx="48" ry="14" fill="#294d53" opacity=".5"/>
    <path d="M0 21Q-43 17-41-5Q-53-20-36-30Q-35-48-17-45Q0-64 17-46Q36-50 40-33Q58-22 45-5Q42 14 0 21Z" fill="${ink.gold}" stroke="#856b50" stroke-width="2.5"/>
    <path d="M0 15L-34-24M0 15L-19-40M0 15V-48M0 15L20-40M0 15L37-28M0 15L42-7" stroke="#9d754f" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M-41-4Q-29 4-12 4M12 5Q31 1 43-5" stroke="#f6e4bc" stroke-width="3.1" fill="none" opacity=".8"/>
    <circle cx="0" cy="1" r="17" fill="#e8dfb7" stroke="#b9a877" stroke-width="1.6"/>
    <circle cx="-5" cy="-5" r="6" fill="#fff2cc" opacity=".8"/>
  </g>`;
}

function ruins(ink: Ink): string {
  return `${seaLight(ink,88)}
    <path d="M0 417Q86 326 188 367Q280 348 365 335Q432 306 500 374V600H0Z" fill="#417e80" opacity=".65"/>
    <path d="M0 501Q96 439 187 463Q286 509 500 430V600H0Z" fill="#497e77"/>
    <path d="M83 466V333Q104 256 185 255L304 246Q383 256 407 329L421 461Z" fill="#336570" stroke="#6d9b91" stroke-width="5"/>
    <path d="M132 471V347Q155 297 218 296L272 296Q337 296 365 345V472Z" fill="#214e5c" stroke="#b5c6a5" stroke-width="6"/>
    <path d="M152 344Q250 256 346 344" stroke="#d1ce9f" stroke-width="5.2" fill="none"/>
    ${column(106,303,.88,-7,ink)}${column(393,302,.84,8,ink)}
    ${column(52,363,.82,13,ink)}${column(451,366,.8,-19,ink)}
    <path d="M168 453H330L364 473H139Z" fill="#a2af94" stroke="#4e7e77" stroke-width="3"/>
    <path d="M139 473H364L377 485H128ZM128 485H377L395 504H108Z" fill="#7f9c87" stroke="#406f6f" stroke-width="2.2"/>
    <ellipse cx="250" cy="414" rx="95" ry="103" fill="${ink.glow}" opacity=".78"/>
    ${shell(250,425,.92,ink)}
    ${school(320,236,.7,54)}${school(30,320,.49,32)}
    ${submarine(117,525,.65,ink)}
    <path d="M0 552Q109 527 186 575Q327 572 500 540V600H0Z" fill="#315c61"/>
    ${kelp(43,605,1.13)}${kelp(455,610,1.27)}${coral(469,611,.6,'#c38b74')}
    ${dots(51,95,0,540,500,60,'#9aba9b')}
  `;
}

function wave(x: number, y: number, scale: number, shade: string): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M-72 4Q-43-9-20-3Q3-26 31-15Q45-11 59 6Q20-8-1 5Q-40 10-72 4Z" fill="${shade}" opacity=".85"/><path d="M-60 3Q-41-9-21-2Q3-25 30-14Q45-8 49-2" stroke="#c4d6be" stroke-width="2.3" fill="none" opacity=".8" stroke-linecap="round"/></g>`;
}

function beacon(ink: Ink): string {
  return `<rect width="500" height="600" fill="${ink.sky}"/>
    ${dots(32,74,0,0,500,280,'#e3cda0')}${moon(102,232,.75)}
    <path d="M0 287Q92 250 191 282Q285 258 370 282Q447 250 500 271V430H0Z" fill="#657d7a" opacity=".61"/>
    <path d="M0 341Q98 321 166 353Q287 320 380 347Q439 323 500 333V600H0Z" fill="#376b79"/>
    <path d="M0 404Q83 370 199 406Q288 381 385 409Q449 388 500 398V600H0Z" fill="#2e596a"/>
    <path d="M0 478Q81 427 180 447Q231 466 264 419Q302 372 362 397Q448 366 500 421V600H0Z" fill="#334b53" stroke="#6a7e72" stroke-width="2.8"/>
    <path d="M257 435L297 399 329 403 366 383 429 399 471 428 500 420V600H250Z" fill="#546d66"/>
    <path d="M285 405L291 348 310 242 351 242 368 350 376 408Z" fill="#dbcfab" stroke="#495d59" stroke-width="3"/>
    <path d="M318 249H351L367 350 367 406 335 408Z" fill="#9d9e88" opacity=".65"/>
    <path d="M298 315L359 315 365 342 294 342Z" fill="#a05d53" stroke="#8c5c4f" stroke-width="1.8"/>
    <path d="M312 266L348 266 352 287 307 287Z" fill="#ad6253"/>
    <path d="M320 405L318 371Q331 351 344 371L346 407Z" fill="#354951" stroke="#987d54" stroke-width="2"/>
    <path d="M302 239H356V251H302Z" fill="#4d6764" stroke="#b5ad82" stroke-width="2.5"/>
    <path d="M307 239V207H351V239Z" fill="#e8ce8d" stroke="#425b5b" stroke-width="3"/>
    <path d="M320 208V239M338 208V239" stroke="#6a7260" stroke-width="2.5"/>
    <path d="M300 205L330 179 359 205 353 211H305Z" fill="#986450" stroke="#3f5654" stroke-width="3"/>
    <path d="M330 180V167" stroke="#a7a182" stroke-width="3"/>
    <ellipse cx="329" cy="224" rx="62" ry="50" fill="${ink.glow}" opacity=".82"/>
    <path d="M319 215L0 293V343L333 231Z" fill="#e9d29a" opacity=".24"/>
    <path d="M338 216L500 185V265L342 230Z" fill="#edd8a0" opacity=".2"/>
    <path d="M253 433Q282 407 308 409Q347 413 393 400M289 449l42-16M411 430l59 25" fill="none" stroke="#a2aa84" stroke-width="2.4" opacity=".75"/>
    ${wave(51,431,.9,'#7ca19e')}${wave(157,530,1.26,'#668f91')}${wave(260,567,1.02,'#8fae9f')}${wave(41,590,1.31,'#7ea49b')}
    ${dots(23,58,269,426,231,174,'#b5b28b')}
  `;
}

function palm(x: number, y: number, scale: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})" stroke-linejoin="round">
    <path d="M-12 1Q10-88-13-125L-4-132Q26-84 4 0Z" fill="#988364" stroke="#5e6c56" stroke-width="2"/>
    <path d="M-6-4Q14-70-8-122" fill="none" stroke="#d1b584" stroke-width="3"/>
    <path d="M-10-125Q-82-136-77-111Q-54-123-10-119Q-56-111-56-85Q-41-107-6-116Q-29-88-14-69Q-8-97 0-117Q23-78 45-84Q29-112 6-122Q60-108 65-132Q28-137 3-128Q27-158 4-168Q2-145-7-132Q-34-167-59-152Q-32-148-10-125Z" fill="#3c7865" stroke="#315b57" stroke-width="1.8"/>
    <path d="M-73-118L-10-125M-50-98L-9-120M-14-88L-1-119M39-94L3-123M55-129L3-126M-48-151L-12-129" stroke="#89ae87" stroke-width="1.5" fill="none" opacity=".8"/>
  </g>`;
}

function lagoon(ink: Ink): string {
  return `<rect width="500" height="600" fill="${ink.sky}"/>
    <circle cx="375" cy="250" r="54" fill="#e9ca85" opacity=".89"/>
    <path d="M0 235Q84 290 172 252Q249 234 300 268Q374 301 500 235V340H0Z" fill="#a2b6a1" opacity=".36"/>
    <path d="M0 326Q45 307 83 322L108 276 139 316 162 287 194 331Q262 312 315 328L349 289 376 320Q440 271 500 324V600H0Z" fill="#427d79"/>
    <path d="M0 345Q116 328 233 343Q329 331 500 348V600H0Z" fill="#6caba6"/>
    <path d="M0 421Q117 380 226 414Q298 429 371 399T500 397V600H0Z" fill="#83c3b4" opacity=".72"/>
    <path d="M500 370Q424 310 353 329Q287 354 318 389Q366 432 500 404Z" fill="#d1c494" stroke="#b7c6a2" stroke-width="3.2"/>
    <path d="M500 351Q416 311 351 326Q320 334 332 350Q391 362 500 377Z" fill="#5e8a6f"/>
    ${palm(411,361,.83)}${palm(464,363,.65)}
    <path d="M0 485Q115 442 204 483Q290 530 500 456V600H0Z" fill="#d8cda0" stroke="#dce3be" stroke-width="4"/>
    <path d="M0 538Q71 507 156 536Q233 568 350 532Q440 534 500 521V600H0Z" fill="#b8aa7e"/>
    <path d="M0 475Q92 451 166 470M245 501Q340 522 500 464M41 391Q113 377 173 390M286 376q39-7 65 0" fill="none" stroke="#dce6c8" stroke-width="2.3" stroke-linecap="round" opacity=".82"/>
    ${wave(103,410,.65,'#bcdbbd')}${wave(267,448,.83,'#b8d9bc')}
    ${palm(49,566,1.13)}
    ${shell(310,527,1.01,ink)}
    <path d="M235 572Q283 548 345 551" stroke="#e6d8aa" stroke-width="6" fill="none" opacity=".6" stroke-linecap="round"/>
    ${dots(68,116,0,478,500,122,'#8f906c')}
  `;
}

const illustrations: Record<Plate,(ink: Ink) => string> = { station, clock, archive, dawn, whale, ruins, beacon, lagoon };

const alt: Record<Plate,string> = {
  station:'별이 뜬 밤의 오래된 기차역과 증기기관차, 작은 탐정',
  clock:'커다란 시계와 톱니바퀴가 있는 시계탑',
  archive:'빛바랜 책과 단서가 숨어 있는 도서관',
  dawn:'떠오르는 해 아래 철교를 지나는 증기기관차',
  whale:'고요한 바다를 헤엄치는 고래를 따라가는 노란 잠수정',
  ruins:'작은 잠수정과 빛나는 조개가 있는 해저 유적',
  beacon:'거친 바다 위에서 불빛을 비추는 등대',
  lagoon:'잔잔한 푸른 바다와 섬, 모래 위의 진주 조개',
};

const colors: Record<Plate,[string,string,string]> = {
  station:['#142535','#354e5d','#6e7b76'],
  clock:['#192836','#354653','#746c5a'],
  archive:['#243039','#4b5147','#554c3e'],
  dawn:['#333f50','#a48b80','#d0aa80'],
  whale:['#103747','#377f85','#649a93'],
  ruins:['#133a4a','#396f7b','#709a89'],
  beacon:['#243743','#5c807f','#93a79a'],
  lagoon:['#205760','#5a9f9e','#a9c9a8'],
};

export function plate(scene: Plate): string {
  // 같은 장면의 표지와 본문을 동시에 렌더링해도 SVG 리소스가 서로를 참조하지 않도록 함
  const id = `plate-${scene}-${++illustrationCount}`;
  const ref = (name: string) => `url(#${id}-${name})`;
  const ink: Ink = {
    id, sky:ref('sky'), light:ref('light'), gold:ref('gold'), water:ref('water'), shadow:ref('shadow'), glow:ref('glow'),
  };
  const [top,middle,bottom]=colors[scene];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 600" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" role="img" aria-label="${alt[scene]}" style="display:block;overflow:hidden">
    <defs>
      <linearGradient id="${id}-sky" x1="0" y1="0" x2=".27" y2="1" gradientUnits="objectBoundingBox">
        <stop stop-color="${top}"/><stop offset=".58" stop-color="${middle}"/><stop offset="1" stop-color="${bottom}"/>
      </linearGradient>
      <linearGradient id="${id}-water" x1="0" y1="0" x2=".32" y2="1">
        <stop stop-color="#4e9399"/><stop offset=".42" stop-color="#326d7a"/><stop offset="1" stop-color="#659e99"/>
      </linearGradient>
      <linearGradient id="${id}-gold" x1="0" y1="0" x2=".53" y2="1">
        <stop stop-color="#f0d9a2"/><stop offset=".46" stop-color="#cda76a"/><stop offset="1" stop-color="#977447"/>
      </linearGradient>
      <radialGradient id="${id}-glow"><stop stop-color="#fff0bb" stop-opacity=".94"/><stop offset=".32" stop-color="#e9d6a0" stop-opacity=".42"/><stop offset="1" stop-color="#e4d39c" stop-opacity="0"/></radialGradient>
      <radialGradient id="${id}-shadow"><stop offset=".52" stop-color="#10252b" stop-opacity="0"/><stop offset="1" stop-color="#10252b" stop-opacity=".28"/></radialGradient>
      <linearGradient id="${id}-light"><stop stop-color="#c9d8c2" stop-opacity=".6"/><stop offset="1" stop-color="#c9d8c2" stop-opacity="0"/></linearGradient>
      <filter id="${id}-grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency=".49" numOctaves="3" seed="31" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/>
      </filter>
      <pattern id="${id}-fiber" width="61" height="57" patternUnits="userSpaceOnUse">
        <path d="M4 6l3 2M13 34l5-1M33 51l3-1M38 12l4 1M55 24l3 1M25 22l1 4M6 53l3-2" stroke="#f7e8c4" stroke-width=".55" fill="none"/>
      </pattern>
    </defs>
    ${illustrations[scene](ink)}
    <rect width="500" height="600" fill="${ink.shadow}" pointer-events="none"/>
    <rect width="500" height="600" filter="url(#${id}-grain)" opacity=".27" style="mix-blend-mode:soft-light" pointer-events="none"/>
    <rect width="500" height="600" fill="url(#${id}-fiber)" opacity=".19" pointer-events="none"/>
  </svg>`;
}
