/*
파일명: art.ts
경로: studio/book/art.ts
목적: 바람 우체국 그림책의 여섯 가지 풍경과 생쥐 모리를 종이 질감의 SVG로 그림
작성자: AI전략팀
작성일: 2026-12-26
수정일: 2026-12-29
*/

export type Scene = 'hill' | 'river' | 'forest' | 'night' | 'home' | 'cloud';

// 작은 선의 길이와 위치를 재현하기 위한 정수 난수
function painter(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function cloud(x: number, y: number, scale: number, fill = '#fff5de'): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M0 30C-12 23-5 11 8 10C15-7 38-10 48 6C65-9 84 4 86 14C102 11 117 18 112 31Q90 40 58 36Q24 41 0 30Z" fill="${fill}" class="cut"/>
    <path d="M10 29Q31 18 49 29T95 28" fill="none" stroke="#c6c9b8" stroke-width="1.6" opacity=".55" stroke-linecap="round"/>
    <path d="M12 17Q24 4 37 11M58 12Q69 6 77 15" fill="none" stroke="#fffdf0" stroke-width="2.2" stroke-linecap="round"/>
  </g>`;
}

function wind(x: number, y: number, scale: number, shade = '#f9f0d4'): string {
  return `<g fill="none" stroke="${shade}" opacity=".77" stroke-linecap="round" transform="translate(${x} ${y}) scale(${scale})">
    <path d="M-5 10Q22-5 47 7T95 8Q111 5 106-5Q99-11 94-3" stroke-width="2.2"/>
    <path d="M15 21Q42 14 68 21Q90 27 111 17M-8 0Q7-8 21-6" stroke-width="1.4"/>
  </g>`;
}

function bird(x: number, y: number, scale: number, color = '#486c73'): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M-13-3Q-3-9 0 1Q5-6 14-4" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/></g>`;
}

function house(x: number, y: number, scale: number, roof = '#ad7055', wall = '#eedaa4'): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M2 72Q25 66 87 69L105 76Q57 84 5 79Z" fill="#526c53" opacity=".36"/>
    <path d="M56 9L56-8 68-7 67 26Z" fill="#987061" stroke="#76594e" stroke-width=".9"/>
    <path d="M14 36L51 11 89 38 87 72 35 76 15 65Z" fill="${wall}" class="cut"/>
    <path d="M58 33L91 39 87 72 58 76Z" fill="#78624e" opacity=".22"/>
    <path d="M3 41L50 3 97 37 89 43 50 15 12 47Z" fill="${roof}" stroke="#735348" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M36 23L48 12M19 37L30 28M60 20L80 35" fill="none" stroke="#f1c699" stroke-width="1.6" opacity=".62" stroke-linecap="round"/>
    <path d="M26 47L40 46 40 60 26 61Z" fill="#628d90" stroke="#8c674e" stroke-width="2.6"/>
    <path d="M33 47V60M27 53L40 53" stroke="#f5e9be" stroke-width="1.4"/>
    <path d="M66 48L79 47 78 60 66 61Z" fill="#628d90" stroke="#8c674e" stroke-width="2.6"/>
    <path d="M72 48V60M66 55L78 54" stroke="#f5e9be" stroke-width="1.4"/>
    <path d="M46 74L46 54Q51 48 58 54L58 74Z" fill="#715b49"/><circle cx="55" cy="64" r="1.4" fill="#efbd65"/>
    <path d="M21 66l10-2M70 65l9-1" stroke="#a98364" stroke-width="1.2" opacity=".6"/>
  </g>`;
}

function deciduous(x: number, y: number, scale: number, leaf = '#567b61', light = '#80a071'): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M-30 170Q13 152 55 168Q26 185-30 170Z" fill="#3f6550" opacity=".32"/>
    <path d="M-5 171Q5 128 1 83L-15 46-7 44 9 75 15 36 22 38 18 89 38 62 44 65 20 107 22 166Q12 178-5 171Z" fill="#8d634c" stroke="#6d5947" stroke-width="1.2"/>
    <path d="M3 165Q12 135 10 110L15 87M18 154L19 129" fill="none" stroke="#d3a17a" stroke-width="2.5" opacity=".7" stroke-linecap="round"/>
    <path d="M-42 81Q-69 49-41 26Q-36 0-10 3Q4-24 32-7Q59-11 71 13Q101 24 87 52Q104 76 74 86Q69 108 39 102Q19 113 1 99Q-28 108-42 81Z" fill="${leaf}" class="cut"/>
    <path d="M-44 54Q-33 17-12 20Q-2 0 21 6Q37-2 56 16Q77 16 78 38Q89 58 66 61Q53 83 33 72Q9 86-8 63Q-35 80-44 54Z" fill="${light}" opacity=".8"/>
    <path d="M-29 38l7-5M-14 18l5-4M12 24l11-8M49 18l9 4M63 43l10 3M13 60l9-6M-18 72l10-3M51 80l13-9M-8 44q14 3 16 13M37 37q-13 7-12 19" fill="none" stroke="#d8df9e" stroke-width="2.2" opacity=".47" stroke-linecap="round"/>
  </g>`;
}

function pine(x: number, y: number, scale: number, color = '#416d66'): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M-5 134L0 29 6 29 7 134Z" fill="#8b604c"/>
    <path d="M1 0Q-8 26-27 47L-12 45Q-23 69-43 86L-21 82Q-36 110-55 122Q-12 117-5 126Q25 119 56 123Q34 99 25 82L42 85Q22 65 15 45L30 47Q9 20 1 0Z" fill="${color}" class="cut"/>
    <path d="M-5 26L-18 42M-4 51Q-12 72-30 83M-2 82L-34 113M14 109L30 113M18 75L25 79" fill="none" stroke="#b5c59a" opacity=".42" stroke-width="2" stroke-linecap="round"/>
  </g>`;
}

function grass(x: number, y: number, scale: number, fill: string): string {
  return `<path d="M0 2Q-3-11-10-16M0 2Q1-13 7-20M1 2Q7-7 13-9" stroke="${fill}" stroke-width="1.8" fill="none" stroke-linecap="round" transform="translate(${x} ${y}) scale(${scale})"/>`;
}

function flower(x: number, y: number, scale: number, petal: string): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M0 0Q3-16-2-30" stroke="#466d53" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M0-9Q-15-7-12-18Q-4-19 0-9ZM2-17Q13-27 16-15Q10-9 2-17Z" fill="#527d5b"/>
    <path d="M-2-29Q-16-31-11-40Q-6-46 0-37Q9-46 14-37Q17-31 7-28Q14-19 6-17Q-1-15-3-24Q-12-17-16-25Q-17-30-2-29Z" fill="${petal}" stroke="#8b8059" stroke-opacity=".3" stroke-width=".8"/>
    <ellipse cx="-2" cy="-31" rx="4.6" ry="4.2" fill="#efb34b"/>
  </g>`;
}

function meadow(seed: number, floor: number, shade = '#647d52', bright = '#dae18d'): string {
  const random = painter(seed);
  let strokes = '';
  for (let i = 0; i < 200; i++) {
    const x = Math.floor(random() * 500);
    const y = Math.floor(floor + random() * (600 - floor));
    const size = .5 + ((y - floor) / (600 - floor)) * .85;
    const color = i % 3 ? shade : bright;
    strokes += `<path d="M${x} ${y}l${(-4 * random() + 1) * size} ${(-2 - 4 * random()) * size}" stroke="${color}" opacity="${(.3 + random() * .4).toFixed(2)}" stroke-width="${(1.1 * size).toFixed(1)}" stroke-linecap="round"/>`;
    if (i % 13 === 0 && (x < 128 || x > 362)) {
      strokes += grass(x, y, size, color);
    }
  }
  return strokes;
}

function mailbox(x: number, y: number, scale: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <ellipse cx="8" cy="171" rx="51" ry="9" fill="#344f43" opacity=".26"/>
    <path d="M0 80L16 79 14 171 1 168Z" fill="#8b654a" stroke="#694b3b" stroke-width="1.3"/>
    <path d="M4 87V162M11 93l-2 56" stroke="#c89a6b" stroke-width="2.7" stroke-linecap="round" opacity=".8"/>
    <path d="M-41 32Q-44-3-13-7L34-13Q66-13 69 26L67 66Q37 77-9 83L-40 74Z" fill="#944d3b" class="cut"/>
    <path d="M-40 33Q-44 2-20 0Q7-7 9 25L8 78 -39 74Z" fill="#c95d3b" stroke="#874435" stroke-width="1.3"/>
    <path d="M9 25L69 17 67 66 8 78Z" fill="#b54d36"/>
    <path d="M0 16Q-7-6-26 7M16 8L48 3Q58 3 62 11" stroke="#ed9761" stroke-width="2.8" stroke-linecap="round" fill="none" opacity=".7"/>
    <path d="M-31 30L0 29 -1 37 -31 39Z" fill="#743e32"/><path d="M-30 41l30-1" stroke="#f5a16a" stroke-width="1.7"/>
    <g transform="translate(29 40) rotate(-7)"><rect width="27" height="19" rx="1" fill="#f1dab2"/><path d="M1 1L13 10 26 1M1 18L9 9M25 18L17 9" fill="none" stroke="#a47759" stroke-width="1.1"/></g>
    <path d="M-29 62l14-1M-29 66l7-1M28 65l28-4" stroke="#de8054" stroke-width="2.1" stroke-linecap="round" opacity=".68"/>
  </g>`;
}

// 모든 장면에서 같은 모리를 사용해 인물의 옷과 표정을 유지함
function mori(x: number, y: number, scale: number, night = false): string {
  const fur = night ? '#b5b0b2' : '#a89b85';
  const muzzle = night ? '#d9c8c4' : '#dfc7a7';
  const coat = night ? '#c99a53' : '#e5b94d';
  return `<g class="mori" transform="translate(${x} ${y}) scale(${scale})" stroke-linejoin="round" stroke-linecap="round">
    <path d="M12 182Q75 168 132 179Q118 196 48 194Q17 194 12 182Z" fill="#364b48" opacity=".24"/>
    <path d="M62 150Q20 174-6 161Q-31 145-14 130Q-3 121 6 129" fill="none" stroke="#806c66" stroke-width="6.5"/><path d="M60 150Q20 171-6 158Q-28 145-12 132Q-4 125 4 130" fill="none" stroke="#c5a49a" stroke-width="3.2"/>
    <path d="M62 156L72 178 58 185Q51 193 41 186Q37 180 48 174L50 154Z" fill="#a99b87" stroke="#77685e" stroke-width="1.7"/>
    <path d="M86 154L99 174 111 179Q121 187 110 190Q92 190 83 183L78 161Z" fill="#a99b87" stroke="#77685e" stroke-width="1.7"/>
    <path d="M50 176Q61 182 72 177L71 189Q53 195 40 187Q35 181 50 176ZM99 174Q110 175 118 182Q121 191 109 191Q93 191 85 184L86 176Z" fill="#785e47" stroke="#5d4c3f" stroke-width="1.3"/>
    <path d="M45 184l13 2M98 183l12 4" stroke="#c5996b" stroke-width="2.6"/>
    <path d="M56 86Q76 81 97 98Q116 124 117 163Q82 174 39 158Q43 123 54 101Z" fill="${coat}" stroke="#826743" stroke-width="1.7" class="cut"/>
    <path d="M91 101Q111 128 110 161L90 166Q77 148 83 128Z" fill="#bc8937" opacity=".58"/>
    <path d="M53 143Q72 133 86 141L87 157Q74 162 57 151Z" fill="#c38c3c" stroke="#a6743c" stroke-width="1.2"/>
    <path d="M56 143Q72 145 85 142M46 158Q70 167 103 164" fill="none" stroke="#f8d780" stroke-width="2.1"/>
    <path d="M67 97L102 162" stroke="#946c4c" stroke-width="5.8"/><path d="M66 96L102 163" stroke="#bf875e" stroke-width="2.1"/>
    <path d="M34 119L70 112 79 151 44 159 34 153Z" fill="#a76b46" stroke="#714d39" stroke-width="2" class="cut"/>
    <path d="M35 119L71 112 73 130 54 143 38 136Z" fill="#c68f62" stroke="#80553c" stroke-width="1.5"/>
    <path d="M40 136L54 143 68 133M45 154l22-5" fill="none" stroke="#e5b580" stroke-width="1.2" stroke-dasharray="2 2"/>
    <circle cx="54" cy="135" r="3.2" fill="#eac779" stroke="#885e3d" stroke-width=".8"/>
    <path d="M93 108Q111 108 115 124L129 117 133 129Q114 147 103 139L91 129Z" fill="${coat}" stroke="#886c46" stroke-width="1.7"/>
    <path d="M116 123L122 135" stroke="#f9d57b" stroke-width="3.1"/>
    <g transform="translate(123 94) rotate(13)"><path d="M0 0L35 0 37 26 0 26Z" fill="#f8e7bd" stroke="#b49a6e" stroke-width="1.2"/><path d="M1 1L18 15 35 1M1 25L13 11M36 25L23 11" fill="none" stroke="#bfa273" stroke-width="1.2"/><path d="M25 4h7v7h-7Z" fill="#b75b45"/><path d="M28 9Q31 5 30 8" stroke="#fbeac6" fill="none" stroke-width=".9"/></g>
    <path d="M127 117Q126 109 132 110Q137 111 139 120Q144 130 135 132Q130 132 127 127Z" fill="${muzzle}" stroke="#92776c" stroke-width="1.4"/>
    <path d="M134 116l3 8M130 115l1 5" stroke="#92776c" stroke-width=".9"/>
    <path d="M68 22Q52-8 28 3Q10 11 17 36Q23 54 47 55L60 42Z" fill="${fur}" stroke="#786d64" stroke-width="1.8"/>
    <path d="M48 36Q17 38 25 17Q34 3 47 17Q56 24 48 36Z" fill="#d0a299"/><path d="M25 16Q34 7 44 14" stroke="#ead0b6" stroke-width="2" fill="none"/>
    <path d="M82 18Q73-6 91-8Q114-13 118 8Q122 26 105 37Z" fill="${fur}" stroke="#776b63" stroke-width="1.5"/>
    <path d="M92 15Q85 0 99-3Q111-4 111 9Q110 19 102 23Z" fill="#d6a59a"/>
    <path d="M39 35Q58 15 83 16Q104 15 114 33Q118 40 130 42L139 36Q145 43 143 48Q136 61 123 69Q108 86 87 91Q64 99 46 83Q24 68 32 48Z" fill="${fur}" stroke="#756a61" stroke-width="1.8" class="cut"/>
    <path d="M83 49Q101 52 112 45Q125 48 137 42Q129 63 112 72Q97 90 80 87Q66 82 70 66Q72 54 83 49Z" fill="${muzzle}"/>
    <path d="M39 48Q48 25 73 23Q87 18 95 23" fill="none" stroke="#d2bfa8" stroke-width="3.5" opacity=".8"/>
    <path d="M60 30Q66 20 70 15M69 31Q77 23 78 18" fill="none" stroke="#7c6b5d" stroke-width="1.3"/>
    <path d="M103 36Q98 32 94 36" stroke="#78675b" stroke-width="1.8" fill="none"/>
    <ellipse cx="102" cy="44" rx="6.3" ry="8.2" transform="rotate(-20 102 44)" fill="#3f3633"/>
    <ellipse cx="104" cy="41" rx="2.1" ry="2.6" fill="#fff3d3"/>
    <ellipse cx="138" cy="42" rx="6.1" ry="4.8" transform="rotate(-23 138 42)" fill="#534139"/>
    <path d="M136 40l3-1" stroke="#dcb6a0" stroke-width="1.2"/>
    <ellipse cx="99" cy="61" rx="8" ry="5.9" fill="#c98d83" opacity=".64" transform="rotate(-19 99 61)"/>
    <path d="M113 61Q116 69 125 60M120 53L132 56M119 57L130 63" stroke="#816e61" stroke-width="1.15" fill="none"/>
    <path d="M48 85Q27 84 11 68Q10 79 2 84Q18 105 47 101L63 96Z" fill="#b84d3b" stroke="#893d32" stroke-width="1.5"/>
    <path d="M12 81Q24 96 46 91M6 85l-7 4M9 89l-6 5" fill="none" stroke="#e8a477" stroke-width="2"/>
    <path d="M44 87Q56 95 82 89L96 82 99 93Q72 110 46 100Z" fill="#bd513d" stroke="#944034" stroke-width="1.4"/>
    <path d="M54 92Q75 99 94 88" stroke="#e7a079" fill="none" stroke-width="2.2"/>
    <path d="M38 59q3 9 8 12M41 59l5 7M62 76l7 5M44 109l-3 10M53 105l-3 7M100 149l1 6" stroke="#f6dfbc" stroke-width="1.2" opacity=".64"/>
  </g>`;
}

function hill(): string {
  return `<rect width="500" height="600" fill="#86b4b3"/>
    <path d="M0 0H500V89Q416 109 315 69T0 103Z" fill="#a2c5c0" opacity=".72"/>
    <circle cx="89" cy="102" r="46" fill="#f7d68e" opacity=".89" class="cut"/>
    <circle cx="89" cy="102" r="34" fill="#fbe4a5" opacity=".65"/>
    ${cloud(-21, 45, 1.36)}${cloud(348, 65, 1.12)}${cloud(163, 175, .72, '#f6ebd0')}
    ${wind(175, 115, 1.18)}${wind(350, 169, .75)}${bird(392, 126, .68)}${bird(413, 139, .43)}
    <path d="M0 300Q45 255 103 263Q175 224 233 266Q302 217 368 230Q446 206 500 257V415H0Z" fill="#719c97"/>
    <path d="M0 299Q63 255 140 304Q195 335 251 300Q322 267 380 292Q449 316 500 270V419H0Z" fill="#98ad85" class="cut"/>
    ${pine(37, 272, .39, '#648b79')}${pine(56, 297, .32, '#71947c')}${pine(178, 256, .31, '#6e9481')}
    ${house(283, 293, .62, '#ab6247', '#e9d4a5')}${house(348, 274, .5, '#8b655a', '#f2ddb5')}${house(390, 302, .44, '#ca9257', '#e8d5b1')}
    ${pine(426, 276, .51, '#577d6f')}${pine(450, 295, .35, '#678b72')}
    <path d="M0 365Q65 297 150 337T302 366Q409 357 500 315V600H0Z" fill="#a5b76d" class="cut"/>
    <path d="M0 397Q85 366 146 386Q224 395 323 383T500 348V600H0Z" fill="#819b61" class="cut"/>
    <path d="M330 366Q396 378 341 400Q302 418 198 444Q132 476 233 519Q298 546 335 600H177Q163 551 104 524Q42 478 117 447Q190 417 293 395Q361 381 323 367Z" fill="#ddc798" class="cut"/>
    <path d="M333 373q30 12-14 24M121 467q-22 20 20 44M206 561l17 20" fill="none" stroke="#ecdbb2" stroke-width="5" opacity=".7" stroke-linecap="round"/>
    <path d="M0 468Q59 490 91 527Q143 563 134 600H0ZM500 434Q434 483 386 501Q335 526 363 600H500Z" fill="#648957"/>
    ${meadow(22, 389)}
    ${deciduous(-17, 309, .92, '#446d59', '#6d9769')}
    ${mailbox(106, 333, 1.03)}
    ${flower(22, 520, .9, '#f2ece0')}${flower(43, 570, 1.16, '#fae7cb')}${flower(66, 552, .77, '#ebb47f')}${flower(442, 520, .92, '#f8eed9')}${flower(467, 586, 1.24, '#fbdf9d')}${flower(419, 574, 1.1, '#e8a57d')}${grass(373, 550, 1.15, '#4c7250')}
    ${mori(197, 349, 1.06)}
    <g fill="#f9e7ac" opacity=".9"><ellipse cx="154" cy="566" rx="5" ry="2.4"/><ellipse cx="177" cy="532" rx="3.2" ry="1.6"/><ellipse cx="293" cy="561" rx="6" ry="2.5"/><ellipse cx="250" cy="588" rx="4" ry="2"/></g>
    ${flower(8, 599, 1.6, '#e6b181')}${grass(87, 606, 1.8, '#375f4a')}${grass(483, 601, 1.65, '#375f4a')}`;
}

function stone(x: number, y: number, sx: number, sy: number): string {
  return `<g transform="translate(${x} ${y}) scale(${sx} ${sy})"><path d="M-28 2Q-23-20-7-21Q11-26 25-11Q32-6 26 8Q11 16-19 12Z" fill="#698383" stroke="#526b6b" stroke-width="1.2"/><path d="M-28 2Q-20-20-7-21Q11-23 23-11Q20 3-1 5Z" fill="#b0b7aa"/><path d="M-17-10l13-5M5-17l7 3" stroke="#e3d9bc" opacity=".7" stroke-width="2" stroke-linecap="round"/></g>`;
}

function frog(x: number, y: number, scale: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M-24 48Q4 40 43 47Q78 58 30 62Q-15 64-24 48Z" fill="#668451" opacity=".45"/><path d="M0 46Q-19 34-5 23Q-9 5 5 2Q14-6 21 5L32 3Q48-6 53 14Q62 35 41 45L46 51 20 51 14 42 1 51 -11 51Z" fill="#94a95a" stroke="#526d49" stroke-width="1.6"/><path d="M3 28Q24 18 42 26Q56 40 30 44Q8 48 3 28Z" fill="#e0d687"/><circle cx="10" cy="11" r="6" fill="#faf3d1"/><circle cx="39" cy="9" r="6" fill="#faf3d1"/><circle cx="9" cy="12" r="3.1" fill="#394d40"/><circle cx="38" cy="10" r="3.1" fill="#394d40"/><path d="M17 25Q28 33 40 23" fill="none" stroke="#536749" stroke-width="1.6" stroke-linecap="round"/><path d="M-5 35l7 3M46 30l4-5" stroke="#c7cf75" stroke-width="3" stroke-linecap="round"/></g>`;
}

function river(): string {
  return `<rect width="500" height="600" fill="#a4c9c1"/>
    ${cloud(18, 43, 1.25)}${cloud(341, 70, 1.3)}${wind(186, 120, 1.05)}${bird(112, 147, .6)}
    <path d="M0 290Q58 215 143 249Q234 281 321 224Q402 203 500 244V405H0Z" fill="#7e9990"/>
    <path d="M0 303Q80 257 161 285Q270 338 336 269Q407 261 500 287V422H0Z" fill="#b0bf8d" class="cut"/>
    ${pine(25, 235, .58)}${pine(74, 263, .44, '#658c7d')}${pine(462, 214, .7)}${pine(413, 269, .38, '#72927b')}
    <path d="M0 332Q103 298 209 334Q310 362 500 303V600H0Z" fill="#91ab6c"/>
    <path d="M239 334Q188 354 237 381Q309 414 137 450Q49 473 70 527Q74 555 0 575V600H500V493Q389 482 344 444Q273 406 331 373Q360 348 318 332Z" fill="#719999" class="cut"/>
    <path d="M250 334Q207 356 254 379Q319 419 159 456Q69 485 103 526Q129 566 35 600H473Q427 534 335 488Q244 439 322 387Q371 354 309 334Z" fill="#8fbfc0"/>
    <path d="M282 348q-38 7-4 22M155 483q35-13 78-9M90 546q27 0 55-9M239 518q45-8 77 6M338 547q37 11 70 22M264 406q-8 9-27 16M155 568q40-17 95-18" fill="none" stroke="#deead8" stroke-width="3.4" opacity=".76" stroke-linecap="round"/>
    <path d="M0 331Q79 301 143 331L166 374Q124 423 67 447L0 472Z" fill="#6d975f" class="cut"/>
    ${deciduous(28, 237, 1.12, '#4b7b68', '#719b73')}
    ${stone(157, 451, .93, .8)}${stone(207, 421, .88, .7)}${stone(255, 398, .8, .62)}${stone(316, 394, .84, .72)}${stone(378, 387, .9, .75)}
    ${stone(142, 537, 1.52, .92)}${mori(63, 350, .97)}${frog(392, 392, 1.03)}
    <path d="M0 528Q48 549 92 575L112 600H0ZM500 462Q430 457 389 484Q382 521 500 600Z" fill="#75965b"/>
    ${flower(28, 547, .94, '#f7edc4')}${flower(65, 594, 1.3, '#f8e3c0')}${flower(451, 497, .8, '#f7eacb')}${grass(471, 530, 1.3, '#3c7561')}${grass(432, 511, .8, '#48765e')}${grass(16, 591, 1.7, '#345f54')}
    <g stroke="#3d705c" stroke-width="3.2" stroke-linecap="round" fill="none"><path d="M479 535Q469 508 461 474M479 535Q496 503 493 462M468 553Q451 524 448 495"/></g><g fill="#986b43"><rect x="457" y="459" width="7" height="22" rx="3.5" transform="rotate(-12 460 459)"/><rect x="490" y="447" width="7" height="23" rx="3.5"/><rect x="444" y="480" width="7" height="20" rx="3.5" transform="rotate(-11 448 480)"/></g>`;
}

function acorn(x: number, y: number, scale: number, angle: number): string {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"><path d="M-10-5Q-13 13 0 20Q13 11 11-5Z" fill="#b48150" stroke="#805b43" stroke-width="1"/><path d="M-13-5Q-11-14 0-14Q10-14 14-5Q11 3-1 3Q-12 2-13-5Z" fill="#876443" stroke="#644e37" stroke-width="1"/><path d="M0-14l5-7M-7-7l4-3 4 3 4-2 5 2M-8-3l4-2 5 3 4-3" fill="none" stroke="#c69b68" stroke-width="1.3" stroke-linecap="round"/><path d="M-6 5Q-8 12-2 15" fill="none" stroke="#e7b778" stroke-width="2.1" stroke-linecap="round"/></g>`;
}

function mushroom(x: number, y: number, scale: number, color = '#b97856'): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M-5-5L-6-22 5-22 8-4Q1 3-5-5Z" fill="#e3d2a8" stroke="#9d9571" stroke-width="1"/><path d="M-22-21Q-16-42 0-41Q20-41 24-21Q4-11-22-21Z" fill="${color}" stroke="#875b49" stroke-width="1.3"/><g fill="#ead7b4"><ellipse cx="-7" cy="-29" rx="3.7" ry="2.8"/><ellipse cx="5" cy="-35" rx="3.4" ry="2.4"/><ellipse cx="14" cy="-24" rx="3" ry="2"/></g></g>`;
}

function postCap(x: number, y: number, scale: number, angle: number): string {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">
    <path d="M-26 6Q-31-13-12-20Q11-29 27-11L30 5 18 12-23 12Z" fill="#b45e45" stroke="#754d39" stroke-width="1.4"/>
    <path d="M-26 3Q-9 10 24 2L29 8Q14 18-13 15Z" fill="#765345"/>
    <ellipse cy="-6" rx="8" ry="6" fill="#ead2a1"/><path d="M-5-8L0-4 6-8M-5-8V-3H6V-8Z" stroke="#a66445" stroke-width="1" fill="none" stroke-linejoin="round"/>
    <path d="M-21-9Q-15-19 2-19" fill="none" stroke="#de9168" stroke-width="2" stroke-linecap="round"/>
  </g>`;
}

function acornFriend(): string {
  return `<g class="acorn-friend" transform="translate(399 436)" stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="2" cy="48" rx="44" ry="7" fill="#354e3f" opacity=".24"/>
    <path d="M-13 30Q-21 35-27 43Q-27 51-6 46L0 35M10 31Q17 37 24 43Q29 50 12 49L4 37" fill="#a9794c" stroke="#755c40" stroke-width="1.7"/>
    <path d="M-31-8Q-45 5-36 18L-25 14M29-7Q42 13 33 25L25 25" fill="#bf955f" stroke="#846548" stroke-width="1.8"/>
    <path d="M-29-19Q-36 11-15 31Q2 49 21 27Q40 5 29-20Z" fill="#ca9a60" stroke="#876241" stroke-width="1.6" class="cut"/>
    <path d="M-26-3Q-22 22-5 32Q-22 29-27 13Z" fill="#ecc185"/>
    <ellipse cx="-20" cy="16" rx="5" ry="3.5" fill="#ce8476" opacity=".7"/><ellipse cx="18" cy="16" rx="6" ry="3.5" fill="#ce8476" opacity=".7"/>
    <g class="shy-acorn">
      <path d="M-36-9Q-44-25-20-34Q7-46 34-28Q46-16 34-6Q-1 10-36-9Z" fill="#806249" stroke="#654d39" stroke-width="1.9"/>
      <path d="M1-37Q-1-44 6-50Q12-55 18-48" fill="none" stroke="#76543d" stroke-width="6"/>
      <path d="M-30-22l6-5 5 4 6-6 7 5 7-7 7 6 7-6 7 7 6-2M-32-14l8-4 7 5 7-6 8 5 8-7 7 6 7-5 6 5 6-2M-19-6l9-5 8 5 9-6 7 5" fill="none" stroke="#bb9468" stroke-width="1.8"/>
      <ellipse cx="-11" cy="8" rx="3.2" ry="5.1" fill="#513c30"/><ellipse cx="9" cy="7" rx="3.1" ry="4.7" fill="#513c30"/>
      <ellipse cx="-12" cy="6" rx="1.1" ry="1.6" fill="#fae4bb"/><ellipse cx="8" cy="5" rx="1.1" ry="1.6" fill="#fae4bb"/>
      <ellipse cx="-1" cy="21" rx="3.4" ry="4.3" fill="#7c5340"/>
      <path d="M-37 7Q-46-2-37-10Q-33-9-33-4Q-26-8-27-2Q-26 3-32 7Z" fill="#d3a978" stroke="#8e6e4d" stroke-width="1.2"/>
    </g>
    <g class="post-acorn">
      ${postCap(1, -23, 1.29, -17)}
      <ellipse cx="-11" cy="0" rx="4" ry="6" fill="#513c30"/><ellipse cx="10" cy="-1" rx="4" ry="6" fill="#513c30"/>
      <circle cx="-12" cy="-2" r="1.6" fill="#fbebcb"/><circle cx="9" cy="-3" r="1.6" fill="#fbebcb"/>
      <path d="M-10 13Q-1 18 10 10Q8 28-2 25Q-8 22-10 13Z" fill="#865342"/><path d="M-3 20Q3 18 5 21Q0 24-3 20Z" fill="#e2a397"/>
      <path d="M29-6Q41-9 40-24Q46-29 49-23Q51-7 41 4L31 10Z" fill="#d3a978" stroke="#8e6e4d" stroke-width="1.3"/>
      <g transform="translate(-37 11) rotate(-13)"><path d="M0 0H24L25 18H0Z" fill="#f3e0bb" stroke="#98734a" stroke-width="1"/><path d="M0 0L12 10 24 0M0 18L8 8M25 18L16 8" stroke="#b99568" fill="none" stroke-width="1"/></g>
    </g>
  </g>`;
}

function forestDoor(): string {
  return `<g class="forest-door" transform="translate(437 407)" stroke-linecap="round" stroke-linejoin="round">
    <path d="M-31 37Q-40-46-1-54Q39-52 34 36Z" fill="#624f42" stroke="#57483b" stroke-width="2.3"/>
    <path d="M-25 35Q-32-34-5-47Q25-49 28 33Z" fill="#e9b66e"/>
    <path d="M-29 34Q-38-33-3-48L14-31 16 46Z" fill="#946d4a" stroke="#664c38" stroke-width="1.5" class="cut"/>
    <path d="M-23-20L-19 31M-9-37L-3 40M5-29L9 35" stroke="#c09a69" stroke-width="2.7" fill="none"/>
    <circle cx="7" cy="3" r="4.1" fill="#e3ba77" stroke="#664c38" stroke-width="1"/>
    <path d="M-36 38Q-5 31 36 39L42 47Q7 53-37 47Z" fill="#a6a48a" stroke="#73765e" stroke-width="1.2"/>
    <path d="M22-15Q-6-22 4-37Q15-51 9-62" fill="none" stroke="#f5dba5" opacity=".79" stroke-width="2.8"/>
    <path d="M20-35Q8-43 17-50" fill="none" stroke="#f8e4b9" opacity=".58" stroke-width="2.2"/>
  </g>`;
}

function forest(): string {
  return `<rect width="500" height="600" fill="#91bab0"/>
    <path d="M129 0H396Q394 106 330 190Q290 256 195 291Q218 141 129 0Z" fill="#e1dfad" opacity=".49"/>
    ${cloud(175, 49, .91, '#fff0cd')}${wind(223, 132, 1.03, '#f7e9b6')}
    ${pine(19, 199, 1.85, '#7a9c84')}${pine(115, 210, 1.2, '#7ba48b')}${pine(355, 211, 1.3, '#7b9b82')}${pine(455, 172, 1.69, '#628b76')}
    <path d="M0 346Q72 302 140 324Q251 359 358 317Q446 298 500 341V600H0Z" fill="#8da36a"/>
    <path d="M0 426Q124 378 205 419Q334 431 500 378V600H0Z" fill="#698a5e" class="cut"/>
    <path d="M207 352Q309 356 324 386Q349 417 276 455Q203 487 301 527Q380 549 409 600H147Q105 557 145 508Q183 458 249 418Q280 394 254 379Z" fill="#ccb68c" class="cut"/>
    <path d="M272 371Q316 389 287 405M168 507q-20 45 26 77M239 443l-35 30" fill="none" stroke="#e9cfa0" stroke-width="4" opacity=".58" stroke-linecap="round"/>
    ${meadow(78, 427, '#416f55', '#c9c58b')}
    <path d="M0 0H114Q83 54 88 155Q82 259 112 405Q109 432 171 456Q88 451 66 472Q27 451 0 459Z" fill="#85664c" class="cut"/>
    <path d="M40 6Q23 155 62 253Q81 358 65 436M86 89Q55 191 87 349M10 347Q24 411 15 439" fill="none" stroke="#b89163" stroke-width="7" opacity=".73" stroke-linecap="round"/>
    <path d="M24 79Q32 46 46 57Q70 72 52 94M37 212l8 52M20 284l9 38" stroke="#624e3e" stroke-width="4" opacity=".68" fill="none" stroke-linecap="round"/>
    <path d="M0 0H195Q223 29 175 43Q209 72 167 84Q153 115 109 105Q72 159 40 123Q14 143 0 121Z" fill="#527c57" class="cut"/>
    <path d="M0 13Q34 2 56 21Q75-8 105 4Q149 7 159 35Q163 54 134 57Q151 86 117 83Q83 108 64 76Q28 99 0 85Z" fill="#7d9d65"/>
    <path d="M500 0H411Q425 126 412 239Q405 346 382 403Q412 424 458 441Q471 424 500 432Z" fill="#7e604a" stroke="#594d3d" stroke-width="1.7"/>
    <path d="M450 2Q439 102 445 194T429 377M483 140Q471 231 479 359" fill="none" stroke="#b28b64" stroke-width="6" opacity=".65" stroke-linecap="round"/>
    <ellipse cx="449" cy="270" rx="9" ry="19" fill="#624b3e" transform="rotate(7 449 270)"/>
    <path d="M500 0H347Q317 31 350 46Q321 78 372 90Q379 109 417 99Q444 133 468 104Q487 122 500 108Z" fill="#4d7859" class="cut"/>
    <path d="M500 10Q457-8 431 8Q380-13 363 16Q341 42 381 51Q355 83 397 82Q439 104 452 72Q478 93 500 69Z" fill="#7f9d64"/>
    <path d="M32 32l17 10M72 58l15-7M110 25l12 9M394 34l20 10M454 28l14-6M471 78l15 1" stroke="#c1ce8c" stroke-width="4" stroke-linecap="round" opacity=".62"/>
    ${mushroom(73, 490, .8)}${mushroom(101, 503, .55, '#d59d5d')}${mushroom(434, 532, 1.1)}${mushroom(470, 544, .72)}
    ${mori(179, 351, .99)}
    ${acornFriend()}${forestDoor()}
    <g class="mori-post-cap">${postCap(247, 367, .8, 10)}</g>
    <g class="mori-acorn-cap" transform="translate(245 360) rotate(13)"><path d="M-23-6Q-23-22-1-24Q22-23 24-7Q5 7-23-6Z" fill="#8b6b4a" stroke="#6e533c" stroke-width="1.4"/><path d="M3-23l4-9M-18-11l7-5 6 5 8-5 7 5 7-2M-12-4l6-4 8 4 8-5" stroke="#c49c68" stroke-width="1.8" fill="none" stroke-linecap="round"/></g>
    <g class="mori-acorn-cap" fill="none" stroke="#b58b58" stroke-width="1.9" stroke-linecap="round"><path d="M336 473Q338 481 349 485Q348 491 356 496M346 485l-4 10M348 489l8-1M353 494l-1 5"/><path d="M330 472l1 9-5 6"/></g>
    ${acorn(352, 532, 1.22, -30)}${acorn(374, 552, .95, 25)}${acorn(104, 565, 1.05, -26)}
    ${flower(43, 548, .84, '#f7e5b8')}${flower(18, 599, 1.32, '#edb37c')}${flower(468, 600, 1.29, '#f7e1b4')}
    ${grass(49, 591, 1.5, '#365f4c')}${grass(393, 591, 1.5, '#3d6a50')}`;
}

function stars(seed: number, count: number, height: number): string {
  const random = painter(seed);
  let result = '';
  for (let i = 0; i < count; i++) {
    const x = (8 + random() * 484).toFixed(1);
    const y = (8 + random() * height).toFixed(1);
    const radius = (.65 + random() * 1.55).toFixed(1);
    result += `<circle cx="${x}" cy="${y}" r="${radius}" fill="${i % 4 ? '#e6dfbb' : '#a8cbbb'}" opacity="${(.4 + random() * .57).toFixed(2)}"/>`;
  }
  return result;
}

function moonStamp(): string {
  return `<g class="moon-stamp" transform="translate(374 294) rotate(11)">
    <path d="M8-12Q-8-21 5-32Q16-42 13-55" stroke="#f2e1ae" stroke-width="1.8" stroke-dasharray="4 5" fill="none" opacity=".7"/>
    <path d="M-24-31H25V29H-24Z" fill="#f5e3bc" stroke="#c2b18d" stroke-width="5" stroke-dasharray="2 3" stroke-linecap="round" class="cut"/>
    <rect x="-19" y="-26" width="39" height="50" fill="#8da6a2" stroke="#b88d65" stroke-width=".9"/>
    <circle cx="10" cy="-17" r="6" fill="#f4d594"/>
    <path d="M-19 12Q-6 3 6 10Q13 12 20 5V24H-19Z" fill="#778c69"/>
    <g transform="translate(-4 0)"><ellipse cx="-8" cy="-10" rx="6" ry="7" fill="#a39480" stroke="#78665b" stroke-width=".8"/><ellipse cx="5" cy="-12" rx="5" ry="6" fill="#b1a28e" stroke="#78665b" stroke-width=".7"/><ellipse cx="-8" cy="-10" rx="3.4" ry="4.1" fill="#d0a095"/><path d="M-9 6Q-16-1-6-9Q1-15 9-4L15 0Q14 7 6 9Z" fill="#b9a48d" stroke="#78665b" stroke-width=".8"/><path d="M2 1L14 0Q10 7 2 7Z" fill="#e6cfaa"/><ellipse cx="7" cy="-3" rx="1.9" ry="2.6" fill="#4d413b"/><circle cx="14" cy="0" r="1.7" fill="#534239"/><path d="M-6 9L8 9 13 22H-8Z" fill="#d6ac55"/><path d="M-7 8L9 7 9 10-8 12Z" fill="#b95342"/><path d="M9 12Q19 9 18 0Q20-3 22 0Q24 13 14 17" fill="#e3c89e" stroke="#826b56" stroke-width=".8"/></g>
  </g>`;
}

function night(): string {
  return `<rect width="500" height="600" fill="#364e6d"/>
    <path d="M0 176Q126 95 262 166T500 130V350H0Z" fill="#49667e" opacity=".7"/>
    <path d="M0 281Q116 228 239 275T500 228V409H0Z" fill="#657f87" opacity=".6"/>
    ${stars(42, 76, 304)}
    <g transform="translate(319 115) scale(.82)"><path d="M95 43Q151 86 108 134Q68 173 35 119Q68 141 91 111Q110 80 95 43Z" fill="#f0d79b" class="cut"/>
    <path d="M112 73Q125 98 112 118M72 143l12-1" stroke="#fdf1c3" stroke-width="3" fill="none" opacity=".78" stroke-linecap="round"/></g>
    <path d="M382 71Q384 83 395 83Q384 87 381 99Q379 87 368 84Q379 82 382 71Z" fill="#f7df9d"/>
    ${cloud(357, 114, 1.19, '#92a9a8')}${cloud(9, 208, .82, '#91a3a6')}${wind(197, 151, 1.1, '#d3dec4')}
    <path d="M0 350Q80 278 161 324Q252 398 357 303Q410 263 500 320V600H0Z" fill="#547272"/>
    <path d="M0 411Q98 345 197 399Q309 430 407 364Q459 345 500 388V600H0Z" fill="#456b68"/>
    ${pine(53, 281, 1.04, '#375f5f')}${pine(87, 334, .64, '#3b605f')}${pine(441, 265, 1.07, '#355a5b')}${pine(473, 312, .75, '#355a5a')}
    <path d="M0 476Q104 424 199 463Q310 504 500 421V600H0Z" fill="#577b67" class="cut"/>
    <path d="M307 441Q353 456 289 491Q233 525 354 600H163Q109 547 174 511Q230 471 307 441Z" fill="#b6ab87"/>
    ${meadow(71, 470, '#365f59', '#bdba8e')}
    ${house(322, 363, .8, '#805e62', '#b5a784')}
    <ellipse cx="349" cy="407" rx="14" ry="15" fill="#f0d584" opacity=".12"/><path d="M343 401l11-1v10l-11 1Z" fill="#efd594"/><path d="M348 401v10M343 405l11-1" stroke="#9e7959" stroke-width="1.2"/>
    ${moonStamp()}
    ${mori(180, 350, 1.07, true)}
    <g fill="#e9dc85"><circle cx="45" cy="435" r="3"/><circle cx="427" cy="492" r="3.6"/><circle cx="394" cy="450" r="2.3"/><circle cx="97" cy="508" r="2.2"/><circle cx="113" cy="462" r="2.7"/></g>
    ${flower(37, 586, 1.07, '#d6d5b1')}${flower(478, 578, .9, '#d8ae84')}${grass(65, 601, 1.6, '#365951')}${grass(459, 601, 1.42, '#33594e')}`;
}

function fence(x: number, y: number, scale: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="#ead5aa" stroke="#aa9870" stroke-width="1.3" stroke-linejoin="round"><path d="M-3 16L130 13 130 22-3 25ZM-2 37L129 35 129 44-2 46Z"/>
    ${[0, 32, 64, 96, 128].map((left) => `<path d="M${left-4} 58L${left-6} 1 ${left+1} -7 ${left+7} 1 ${left+5} 55Z"/>`).join('')}
    <path d="M1 6L1 18M33 3L33 15M66 22l-1 25M99 3l-1 25M130 13v24" fill="none" stroke="#c3ac82"/></g>`;
}

function home(): string {
  return `<rect width="500" height="600" fill="#a9c5b6"/>
    <circle cx="398" cy="110" r="48" fill="#f5d28d" opacity=".85" class="cut"/>
    ${cloud(28, 67, 1.18)}${cloud(320, 46, .75)}${wind(194, 122, .99)}${bird(135, 145, .58)}${bird(156, 153, .4)}
    <path d="M0 315Q75 258 175 292Q266 324 355 253Q436 239 500 287V600H0Z" fill="#83a18b"/>
    <path d="M0 347Q111 305 219 354Q291 378 385 323Q442 300 500 325V600H0Z" fill="#a9b477" class="cut"/>
    ${deciduous(35, 252, 1.13, '#588365', '#81a16d')}${pine(446, 228, 1.09, '#6a8b70')}
    <path d="M0 462Q139 428 219 449T500 425V600H0Z" fill="#82a064" class="cut"/>
    <path d="M260 438Q279 499 185 600H342Q374 529 302 437Z" fill="#ddc39b" class="cut"/>
    ${meadow(83, 457)}
    <g transform="translate(185 252) scale(1.65)">${house(0, 0, 1.7, '#ae644c', '#ead6ac')}</g>
    ${fence(15, 429, .98)}${fence(360, 436, 1)}
    <g transform="translate(360 383) rotate(5)"><rect x="-2" y="-4" width="26" height="24" rx="4" fill="#b15e45"/><path d="M3 4h16v11H3ZM3 4l8 6 8-6" fill="#f2deaf" stroke="#ddc499" stroke-width="1.1"/></g>
    ${mori(105, 385, .99)}
    ${flower(22, 557, .9, '#f8ebc7')}${flower(52, 593, 1.18, '#e7ae68')}${flower(82, 560, .84, '#f7eddb')}${flower(401, 538, .92, '#f6e6c1')}${flower(431, 573, 1.15, '#e6ad83')}${flower(479, 588, 1.1, '#fff0c4')}
    ${grass(366, 592, 1.3, '#507c53')}${grass(12, 600, 1.65, '#4b7252')}`;
}

function cloudHole(x: number, y: number, scale: number, angle: number): string {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">
    <path d="M-26 3Q-24-18-1-19Q27-22 29 0Q28 17 5 18Q-23 18-26 3Z" fill="#7faaa9" stroke="#edf0da" stroke-width="5"/>
    <path d="M-21-3Q-10-17 9-13Q22-10 24-2" fill="none" stroke="#6b9497" stroke-width="3.2" stroke-linecap="round"/>
    <ellipse cx="-7" cy="2" rx="6.8" ry="9.4" fill="#fff3d9"/><ellipse cx="9" cy="1" rx="7.2" ry="9.6" fill="#fff3d9"/>
    <ellipse cx="-6" cy="0" rx="3.9" ry="5.7" fill="#4b6c6b"/><ellipse cx="10" cy="-1" rx="3.9" ry="5.9" fill="#4b6c6b"/><circle cx="-7" cy="-2" r="1.5" fill="#fdf8df"/><circle cx="9" cy="-3" r="1.5" fill="#fdf8df"/>
    <path d="M-27 9Q-5 19 29 8" stroke="#f7ebd0" stroke-width="5.3" fill="none" stroke-linecap="round"/>
  </g>`;
}

function clouds(): string {
  return `<rect width="500" height="600" fill="#80afbd"/>
    <path d="M0 0H500V98Q409 142 319 83T0 107Z" fill="#a4c6cb" opacity=".8"/>
    <circle cx="80" cy="102" r="43" fill="#f8d88a" class="cut"/>
    ${cloud(-11, 45, 1.55)}${cloud(358, 46, 1.38)}${cloud(47, 202, 1.26, '#dfebdc')}${cloud(357, 194, 1.35, '#e5ebd6')}
    ${wind(165, 103, 1.18)}${wind(196, 255, 1.04)}${wind(45, 306, .65)}${bird(380, 132, .75)}${bird(408, 145, .52)}
    <path d="M0 425Q56 390 92 412Q126 363 182 378Q244 335 287 380Q325 359 360 391Q410 359 448 402Q476 395 500 413V600H0Z" fill="#c2d7cc" class="cut"/>
    <path d="M0 482Q49 422 102 454Q147 412 188 438Q245 404 294 441Q341 412 387 451Q464 421 500 466V600H0Z" fill="#f2e8cf" class="cut"/>
    <path d="M0 539Q59 477 113 521Q165 482 224 524Q297 475 348 522Q419 490 500 536V600H0Z" fill="#fbf0d7"/>
    ${cloud(-34, 550, 1.9, '#e4e2c8')}${cloud(345, 542, 1.64, '#e4e2c8')}
    <path d="M48 455Q82 441 100 458M308 459Q348 438 378 454M34 537Q70 513 105 531M139 558Q163 543 188 551M301 553Q337 531 358 549" fill="none" stroke="#fffced" stroke-width="4" opacity=".82" stroke-linecap="round"/>
    <g class="cloud-holes">${cloudHole(120, 426, .78, -14)}${cloudHole(392, 420, 1.14, 5)}${cloudHole(454, 467, .86, -5)}</g>
    ${mori(190, 340, 1.17)}
    <g class="baby-cloud" transform="translate(398 435)" stroke-linejoin="round" stroke-linecap="round">
      <path d="M-21 17Q-44 24-48 10Q-56 9-54 2Q-53-2-47 0Q-45-7-39-2Q-36 0-33 9L-21 3Z" fill="#fff1d6" stroke="#b6c4b6" stroke-width="1.5"/>
      <path d="M-35 4Q-51-10-34-21Q-33-38-17-36Q-3-50 13-35Q28-39 32-22Q49-17 46-2Q44 18 14 22Q-18 29-35 4Z" fill="#fff1d6" stroke="#b3c2b4" stroke-width="1.4" class="cut"/>
      <path d="M-29-19Q-25-32-13-29M-4-36Q6-40 13-32M28-19Q39-13 37-4" stroke="#fffceb" stroke-width="3.4" fill="none"/>
      <ellipse cx="-15" cy="-8" rx="3.9" ry="6" fill="#55746e"/><ellipse cx="8" cy="-10" rx="4.1" ry="6.3" fill="#55746e"/><circle cx="-16" cy="-10" r="1.4" fill="#fff7e0"/><circle cx="7" cy="-13" r="1.4" fill="#fff7e0"/>
      <ellipse cx="-22" cy="4" rx="6.2" ry="3.7" fill="#e6b7a0"/><ellipse cx="16" cy="1" rx="6.3" ry="3.8" fill="#e6b7a0"/>
      <path d="M-8 3Q-2 11 5 2" stroke="#82938a" stroke-width="1.6" fill="none"/>
      <path d="M-30 30Q-40 47-32 47Q-24 46-30 30ZM5 31Q-2 42 5 44Q13 43 5 31Z" fill="#91b5bb"/>
    </g>
    <path d="M64 434Q85 425 99 433L112 444Q90 456 64 434ZM432 481Q453 467 478 472L484 482Q455 491 432 481Z" fill="#fff8e6" opacity=".88"/>
    <g fill="#f5db92" opacity=".9"><path d="M173 276l4 7 7 1-5 6 1 8-7-4-7 4 1-8-5-6 7-1Z"/><path d="M399 311l4 9 9 2-8 6 1 9-8-5-8 5 2-9-7-7 10-1Z"/></g>`;
}

const scenes: Record<Scene, () => string> = { hill, river, forest, night, home, cloud: clouds };
const descriptions: Record<Scene, string> = {
  hill: '햇빛이 내리는 초록 언덕의 우편함과 생쥐 모리',
  river: '돌다리와 개구리가 있는 파란 개울가의 모리',
  forest: '도토리 친구와 버섯이 있는 초록 숲의 모리',
  night: '달과 별이 반짝이는 밤길을 가는 모리',
  home: '따뜻한 집 앞 꽃밭에 돌아온 모리',
  cloud: '포근한 하늘 위의 모리와 구름 친구들',
};

export function illustration(scene: Scene, key: string): string {
  const draw = scenes[scene];
  if (!draw) throw new Error('알 수 없는 그림책 장소');
  return `<svg xmlns="http://www.w3.org/2000/svg" data-book-art="${scene}" data-art-key="${key}" viewBox="0 0 500 600" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${descriptions[scene]}" width="100%" height="100%" style="display:block;overflow:hidden">
    <defs>
      <filter id="${key}-paper" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency=".46" numOctaves="3" stitchTiles="stitch" seed="12"/>
        <feColorMatrix type="saturate" values="0"/>
      </filter>
      <filter id="${key}-cut" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB">
        <feDropShadow dx=".6" dy="1.6" stdDeviation="1.15" flood-color="#604c37" flood-opacity=".19"/>
      </filter>
      <pattern id="${key}-fibers" width="49" height="53" patternUnits="userSpaceOnUse">
        <path d="M2 6l4 1M21 3l-2 1M39 19l3-1M7 31l1 3M25 27l5 2M41 45l-2 3M13 49l3-1" fill="none" stroke="#fff5dc" stroke-width=".5"/>
        <path d="M16 12l1 3M30 42l3-1M8 21l-3 1" fill="none" stroke="#614e3c" stroke-width=".4"/>
      </pattern>
    </defs>
    <style>
      [data-book-art][data-art-key="${key}"] .cut{filter:url(#${key}-cut)}
      [data-book-art] .post-acorn,
      [data-book-art] .mori-acorn-cap,
      [data-book-art] .forest-door,
      [data-book-art] .baby-cloud{display:none}
      [data-scene="door"] [data-book-art] .acorn-friend,
      [data-scene="door"] [data-book-art] .mori-post-cap,
      [data-scene="post"] [data-book-art] .mori-post-cap,
      [data-scene="post"] [data-book-art] .shy-acorn,
      [data-scene="stars"] [data-book-art] .moon-stamp,
      [data-scene="baby"] [data-book-art] .cloud-holes{display:none}
      [data-scene="door"] [data-book-art] .forest-door,
      [data-scene="post"] [data-book-art] .post-acorn,
      [data-scene="post"] [data-book-art] .mori-acorn-cap,
      [data-scene="baby"] [data-book-art] .baby-cloud{display:inline}
    </style>
    ${draw()}
    <rect width="500" height="600" filter="url(#${key}-paper)" opacity=".22" style="mix-blend-mode:soft-light" pointer-events="none"/>
    <rect width="500" height="600" fill="url(#${key}-fibers)" opacity=".23" pointer-events="none"/>
  </svg>`;
}
