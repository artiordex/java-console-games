// 파일명: world.ts
// 경로: studio/author/world.ts
// 목적: 운동과 격자 탐색 학습 장면에 사용할 원본 우주 배경과 게임 타일을 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26

function stars(): string {
  let seed = 0x173cf421;
  const sample = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const colors = ['#d9d6ff', '#aec9ff', '#f5d9d2', '#e1f0ff'];
  return Array.from({ length: 160 }, () => {
    const x = Math.round(sample() * 900);
    const y = Math.round(sample() * 405);
    const radius = (.38 + sample() ** 4 * 1.08).toFixed(2);
    const opacity = (.19 + sample() * .60).toFixed(2);
    const color = colors[Math.floor(sample() * colors.length)];
    return `<circle cx="${x}" cy="${y}" r="${radius}" fill="${color}" opacity="${opacity}"/>`;
  }).join('');
}

function sparkle(x: number, y: number, size: number, color: string): string {
  return `<g transform="translate(${x} ${y}) scale(${size})" fill="${color}">
    <circle r="1.3" opacity=".95"/>
    <path d="M0-8Q.6-1 6 0Q.6 1 0 8Q-.6 1-6 0Q-.6-1 0-8Z" opacity=".7"/>
    <circle r="2.7" fill="none" stroke="${color}" stroke-width=".3" opacity=".5"/>
  </g>`;
}

function crystals(x: number, y: number, scale: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <ellipse cx="1" cy="6" rx="43" ry="15" fill="#38bcdf" opacity=".07"/>
    <ellipse cx="1" cy="6" rx="27" ry="6" fill="#030d25" opacity=".72"/>
    <path d="M-29 4-36-15-29-24-17-19-11 0Z" fill="#285b8e" stroke="#2f7ea5" stroke-width=".8"/>
    <path d="M-36-15-29-24-26-11-29 4Z" fill="#89d6de"/>
    <path d="M-29-24-17-19-26-11Z" fill="#c6f2e8"/>
    <path d="M-26-11-17-19-11 0-29 4Z" fill="#3d90a8"/>
    <path d="M-11 4-19-33-10-45 2-37 8 3Z" fill="#275c85" stroke="#58b8cc" stroke-width=".8"/>
    <path d="M-19-33-10-45-6-28-11 4Z" fill="#78d5db"/>
    <path d="M-10-45 2-37-6-28Z" fill="#b9ffea"/>
    <path d="M-6-28 2-37 8 3-11 4Z" fill="#346d9c"/>
    <path d="M4 6 8-46 20-59 31-42 21 2Z" fill="#276586" stroke="#76c7d2" stroke-width=".9"/>
    <path d="M8-46 20-59 17-40 4 6Z" fill="#7de5df"/>
    <path d="M20-59 31-42 17-40Z" fill="#e0fff2"/>
    <path d="M17-40 31-42 21 2 4 6Z" fill="#347fa0"/>
    <path d="M17-40 13-22 10-6" fill="none" stroke="#b6ffec" stroke-width="1.1" opacity=".8"/>
    <path d="M23 4 35-21 46-25 49-13 41 4Z" fill="#275479" stroke="#4b92ac" stroke-width=".8"/>
    <path d="M35-21 46-25 40-12 23 4Z" fill="#81c9d0"/>
    <path d="M46-25 49-13 40-12Z" fill="#c6fbed"/>
    <path d="M40-12 49-13 41 4 23 4Z" fill="#317ca0"/>
    <path d="M-38 7H-21M1 8H17M30 6h21" stroke="#83e7d9" stroke-width=".8" opacity=".5"/>
  </g>`;
}

export function landscape(): string {
  return `<svg class="landscape" viewBox="0 0 900 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="ludus-world-sky" x1="0" y1="0" x2=".16" y2="1">
        <stop stop-color="#090d25"/>
        <stop offset=".44" stop-color="#191d43"/>
        <stop offset=".72" stop-color="#303567"/>
        <stop offset="1" stop-color="#76628e"/>
      </linearGradient>
      <radialGradient id="ludus-world-nebula">
        <stop stop-color="#8174bd" stop-opacity=".22"/>
        <stop offset=".55" stop-color="#655ba9" stop-opacity=".10"/>
        <stop offset="1" stop-color="#393d79" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="ludus-world-horizon">
        <stop stop-color="#b992df" stop-opacity=".34"/>
        <stop offset=".48" stop-color="#656ec6" stop-opacity=".16"/>
        <stop offset="1" stop-color="#5366a4" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="ludus-world-planet-halo">
        <stop offset=".61" stop-color="#a1b9ff" stop-opacity=".22"/>
        <stop offset=".8" stop-color="#898be0" stop-opacity=".12"/>
        <stop offset="1" stop-color="#8e96df" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="ludus-world-planet" x1="0" y1="0" x2=".8" y2="1">
        <stop stop-color="#fff0cf"/>
        <stop offset=".24" stop-color="#bfb9df"/>
        <stop offset=".51" stop-color="#91b0d8"/>
        <stop offset=".74" stop-color="#a289bf"/>
        <stop offset="1" stop-color="#514975"/>
      </linearGradient>
      <radialGradient id="ludus-world-planet-shade" cx=".28" cy=".22" r=".95">
        <stop offset=".15" stop-color="#fff9e4" stop-opacity=".20"/>
        <stop offset=".44" stop-color="#2b2e67" stop-opacity="0"/>
        <stop offset=".75" stop-color="#221e4b" stop-opacity=".24"/>
        <stop offset="1" stop-color="#0c0c29" stop-opacity=".74"/>
      </radialGradient>
      <linearGradient id="ludus-world-ring" x1="0" y1="0" x2="1" y2=".9">
        <stop stop-color="#a7baf5"/>
        <stop offset=".34" stop-color="#e7d5e8"/>
        <stop offset=".63" stop-color="#f8c5a2"/>
        <stop offset="1" stop-color="#8f82bc"/>
      </linearGradient>
      <radialGradient id="ludus-world-moon" cx=".27" cy=".26" r=".86">
        <stop stop-color="#e8e5f5"/>
        <stop offset=".44" stop-color="#a6add7"/>
        <stop offset="1" stop-color="#4f547e"/>
      </radialGradient>
      <clipPath id="ludus-world-planet-clip"><circle cx="117" cy="152" r="78"/></clipPath>
      <clipPath id="ludus-world-moon-clip"><circle cx="788" cy="110" r="24"/></clipPath>
      <linearGradient id="ludus-world-ridge" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#494675"/>
        <stop offset="1" stop-color="#232b4c"/>
      </linearGradient>
      <linearGradient id="ludus-world-ground" x1="0" y1="0" x2=".1" y2="1">
        <stop stop-color="#222c53"/>
        <stop offset=".53" stop-color="#171e39"/>
        <stop offset="1" stop-color="#0a1026"/>
      </linearGradient>
      <linearGradient id="ludus-world-cliff" x1=".2" y1="0" x2=".7" y2="1">
        <stop stop-color="#35466e"/>
        <stop offset=".55" stop-color="#263455"/>
        <stop offset="1" stop-color="#101a32"/>
      </linearGradient>
      <radialGradient id="ludus-world-mineral-glow">
        <stop stop-color="#2dc7da" stop-opacity=".19"/>
        <stop offset=".45" stop-color="#48b9df" stop-opacity=".08"/>
        <stop offset="1" stop-color="#38a4cd" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="ludus-world-vignette" cx=".5" cy=".43" r=".75">
        <stop offset=".45" stop-color="#060a20" stop-opacity="0"/>
        <stop offset="1" stop-color="#05081b" stop-opacity=".6"/>
      </radialGradient>
    </defs>

    <rect width="900" height="700" fill="#111a38"/>
    <rect width="900" height="496" fill="url(#ludus-world-sky)"/>
    <ellipse cx="420" cy="62" rx="525" ry="145" transform="rotate(-19 420 62)" fill="url(#ludus-world-nebula)"/>
    <ellipse cx="795" cy="233" rx="283" ry="106" transform="rotate(-30 795 233)" fill="url(#ludus-world-nebula)"/>
    <ellipse cx="450" cy="391" rx="520" ry="149" fill="url(#ludus-world-horizon)"/>
    <g>${stars()}</g>
    ${sparkle(261, 46, .8, '#c6d9ff')}
    ${sparkle(44, 274, .85, '#d4dcff')}
    ${sparkle(698, 81, 1.08, '#c4d5ff')}
    ${sparkle(854, 221, .84, '#fee7cf')}
    ${sparkle(741, 307, .48, '#b9ceff')}
    <g fill="none" stroke="#9fa7df" stroke-linecap="round" opacity=".35">
      <path d="M568 47 583 36" stroke-width=".75"/>
      <path d="M571 48 577 44" stroke-width=".35"/>
    </g>

    <circle cx="117" cy="152" r="109" fill="url(#ludus-world-planet-halo)"/>
    <g transform="translate(117 152) rotate(-22)" fill="none">
      <ellipse rx="136" ry="30" stroke="#706aa4" stroke-width="5" opacity=".7"/>
      <ellipse rx="124" ry="25" stroke="url(#ludus-world-ring)" stroke-width="12" opacity=".63"/>
      <ellipse rx="124" ry="29" stroke="#f2d7da" stroke-width="1" opacity=".66"/>
      <ellipse rx="113" ry="19" stroke="#a2bce0" stroke-width="5" opacity=".6"/>
      <ellipse rx="143" ry="33" stroke="#9e9de0" stroke-width=".9" opacity=".58"/>
    </g>
    <g clip-path="url(#ludus-world-planet-clip)">
      <circle cx="117" cy="152" r="78" fill="url(#ludus-world-planet)"/>
      <g transform="rotate(-21 117 152)">
        <path d="M20 111Q59 100 94 104T157 100T216 91V76H20Z" fill="#d6b0bc"/>
        <path d="M20 111Q58 95 101 108T215 96V111Q166 130 128 117T20 124Z" fill="#f1dcc7"/>
        <path d="M20 125Q56 114 103 124T215 113V135Q177 150 129 137T20 142Z" fill="#ad8cbe"/>
        <path d="M20 145Q75 128 113 141T215 136V157Q169 169 132 159T20 165Z" fill="#7099b9"/>
        <path d="M20 163Q59 147 119 165T215 154V169Q181 186 128 176T20 184Z" fill="#b0c6d5"/>
        <path d="M20 182Q69 165 116 182T215 174V195Q178 205 125 194T20 203Z" fill="#d6a7b8"/>
        <path d="M20 204Q76 183 121 206T215 193V209Q165 229 122 216T20 224Z" fill="#826ba5"/>
        <path d="M20 119Q63 105 107 118T215 109M20 154Q62 139 113 153T215 144M20 190Q65 175 119 193T215 185" fill="none" stroke="#e8ddde" stroke-width="1.15" opacity=".60"/>
        <path d="M22 128Q81 120 133 132T214 127M21 169Q61 156 116 170T216 162M21 213Q65 202 107 215" stroke="#697baf" fill="none" stroke-width="2" opacity=".37"/>
        <path d="M63 145C78 134 102 138 113 145S121 160 92 161 49 157 63 145Z" fill="#e9c5bf" opacity=".42"/>
        <path d="M69 148Q90 139 108 147Q119 153 101 156T66 152" fill="none" stroke="#e9d2d4" stroke-width="1.4" opacity=".67"/>
      </g>
      <circle cx="117" cy="152" r="78" fill="url(#ludus-world-planet-shade)"/>
    </g>
    <circle cx="117" cy="152" r="78" fill="none" stroke="#cccef0" stroke-width="1.2" opacity=".6"/>
    <path d="M41 148A76 76 0 0 1 119 75" stroke="#f1e5f8" stroke-width="1.5" fill="none" opacity=".8" stroke-linecap="round"/>
    <g transform="translate(117 152) rotate(-22)" fill="none">
      <path d="M-136 0A136 30 0 0 0 136 0" stroke="#716b9d" stroke-width="9" opacity=".73"/>
      <path d="M-124 0A124 25 0 0 0 124 0" stroke="url(#ludus-world-ring)" stroke-width="12" opacity=".93"/>
      <path d="M-113 0A113 19 0 0 0 113 0" stroke="#bfd3ee" stroke-width="5" opacity=".88"/>
      <path d="M-124 0A124 29 0 0 0 124 0" stroke="#ffddb8" stroke-width="1.1" opacity=".83"/>
      <path d="M-138 0A138 32 0 0 0 138 0" stroke="#d7bfe4" stroke-width="1.1" opacity=".68"/>
      <path d="M-119 0A119 23 0 0 0 119 0" stroke="#756ea8" stroke-width="1.2" opacity=".75"/>
      <path d="M-143 0A143 33 0 0 0 143 0" stroke="#b3baf0" stroke-width=".65" opacity=".62"/>
    </g>

    <circle cx="788" cy="110" r="35" fill="url(#ludus-world-planet-halo)"/>
    <circle cx="788" cy="110" r="24" fill="url(#ludus-world-moon)" stroke="#b3bde2" stroke-width=".7" stroke-opacity=".53"/>
    <g clip-path="url(#ludus-world-moon-clip)">
      <ellipse cx="781" cy="103" rx="6" ry="4" transform="rotate(-26 781 103)" fill="#747aa9" opacity=".56"/>
      <ellipse cx="781" cy="102" rx="5.5" ry="3" transform="rotate(-26 781 102)" stroke="#d6d8e7" stroke-width=".65" fill="none" opacity=".52"/>
      <ellipse cx="799" cy="114" rx="8" ry="5" transform="rotate(25 799 114)" fill="#696e98" opacity=".6"/>
      <ellipse cx="799" cy="113" rx="7" ry="4" transform="rotate(25 799 113)" stroke="#bac2dc" stroke-width=".5" fill="none"/>
      <circle cx="790" cy="123" r="3" fill="#6a709d" opacity=".5"/>
      <circle cx="774" cy="115" r="2" fill="#8990b9"/>
      <path d="M768 99A24 24 0 0 1 788 86" fill="none" stroke="#f3f0e8" stroke-width="1" opacity=".75"/>
    </g>

    <path d="M0 383 55 339 94 359 155 315 203 346 236 331 303 381 348 370 395 404 462 388 511 406 572 367 608 377 672 322 711 345 770 299 819 339 855 318 900 343V502H0Z" fill="#474775"/>
    <path d="m0 383 55-44 39 20 61-44 48 31 33-15 67 50 45-11 47 34 67-16 49 18 61-39 36 10 64-55 39 23 59-46 49 40 36-21 45 25" fill="none" stroke="#8582b2" stroke-width="1.35" opacity=".38"/>
    <path d="m155 315 48 31-17 10-31-41M236 331l67 50-53-19ZM672 322l39 23-24 17ZM770 299l49 40-35-14-26 19Z" fill="#5b5881" opacity=".68"/>
    <path d="M0 425 70 372 116 396 174 361 216 392 265 366 335 427 382 407 429 433 485 406 530 422 596 387 631 393 702 365 735 379 817 347 873 375 900 351V548H0Z" fill="url(#ludus-world-ridge)"/>
    <path d="m70 372 46 24-10 25-40-15-34 26 38-60ZM174 361l42 31-23 11-29-15ZM265 366l70 61-35-9-24-18ZM702 365l33 14-16 27-26-3ZM817 347l56 28-33 22-13-26-42 20Z" fill="#565780" opacity=".43"/>
    <path d="M0 454 74 437 139 452 221 430 296 459 359 447 448 461 518 442 590 459 660 432 741 446 817 427 900 439V700H0Z" fill="url(#ludus-world-ground)"/>
    <path d="M0 454 74 437 139 452 221 430 296 459 359 447 448 461 518 442 590 459 660 432 741 446 817 427 900 439" fill="none" stroke="#7d81ad" stroke-opacity=".25" stroke-width="1"/>
    <path d="M0 574 219 515 424 486 216 578 82 700H0ZM900 584 671 516 492 486 683 587 824 700H900Z" fill="#19213e" opacity=".63"/>
    <g fill="none" stroke="#64799e" stroke-width=".7" opacity=".17">
      <path d="m17 699 293-198M216 699l185-203M884 699 583 501M703 699 507 496"/>
      <path d="m0 616 92-22 130-12 126 6M900 622l-119-31-118-13-89 9"/>
      <path d="M266 658h92l88-19 79 15h115"/>
    </g>

    <path d="M0 336 36 322 68 351 87 389 127 406 149 468 121 488 146 524 120 559 95 583 124 619 96 654 118 700H0Z" fill="url(#ludus-world-cliff)" stroke="#394b70" stroke-width="1"/>
    <path d="M0 336 36 322 68 351 42 364 0 351Z" fill="#586487"/>
    <path d="m42 364 26-13 19 38-25 16ZM0 351l42 13 20 41-28 47L0 452Z" fill="#3f5376"/>
    <path d="m62 405 25-16 40 17 22 62-38 10-23-27Z" fill="#4c587d"/>
    <path d="m62 405 26 46 23 27-38 24-39-50Z" fill="#2c3d5e"/>
    <path d="m111 478 38-10-28 20 25 36-29 25-44-47Z" fill="#394d72"/>
    <path d="m117 549 29-25-26 35-25 24-39-6-20-28Z" fill="#46577b"/>
    <path d="m0 452 34 0 39 50-37 47L0 568ZM0 568l36-19 20 28 39 6-19 31L0 636Z" fill="#1c2a47"/>
    <path d="m95 583 29 36-28 35-29-25 9-15ZM0 636l76-22-9 15 29 25 22 46H0Z" fill="#1d2b49"/>
    <path d="m36 322 32 29 19 38 40 17M127 406l22 62-28 20M146 524l-26 35-25 24M124 619l-28 35" fill="none" stroke="#8196c5" stroke-width="1.4" opacity=".59"/>
    <path d="m5 382 37 10 8 25m24 38 9 19 27 15M10 538l21 11 16-4m17 69 26 20" fill="none" stroke="#94a6c9" stroke-width=".85" opacity=".34"/>
    <path d="m12 346 20-5 21 16M91 412l28 14 12 29" fill="none" stroke="#a9b2d8" stroke-width="2" opacity=".31"/>

    <path d="M900 331 868 316 839 337 820 371 785 381 761 433 780 458 749 480 759 522 794 543 772 580 804 612 780 647 810 700H900Z" fill="url(#ludus-world-cliff)" stroke="#364b71" stroke-width="1"/>
    <path d="m900 331-32-15-29 21 25 18 36-9Z" fill="#626c94"/>
    <path d="m864 355-25-18-19 34 21 33 35-13Z" fill="#3e5276"/>
    <path d="m841 404-21-33-35 10-24 52 33 21 25-24Z" fill="#4d5c82"/>
    <path d="m900 346-36 9 12 36-35 13 18 39 41 20Z" fill="#293b5d"/>
    <path d="m819 430 22-26 18 39-21 35-44-24Z" fill="#33476b"/>
    <path d="m794 454-33-21 19 25-31 22 34 30 55-32Z" fill="#40567c"/>
    <path d="m783 510-34-30 10 42 35 21 19-3 25-62Z" fill="#33486a"/>
    <path d="m900 463-41-20-21 35-25 62 43 31 44-16Z" fill="#202f4e"/>
    <path d="m794 543-22 37 32 32 52-41-43-31ZM900 555l-44 16-52 41-24 35 30 53H900Z" fill="#1c2946"/>
    <path d="m868 316-29 21-19 34-35 10-24 52M780 458l-31 22 10 42 35 21M772 580l32 32-24 35" stroke="#8d9ac3" stroke-width="1.35" fill="none" opacity=".58"/>
    <path d="m885 362-22 8-5 18m-35 17-23 15-15 24m48 60-34 12-13 24m37 66-16 29" fill="none" stroke="#9aaacf" stroke-width=".85" opacity=".32"/>
    <ellipse cx="77" cy="570" rx="116" ry="49" fill="url(#ludus-world-mineral-glow)"/>
    <ellipse cx="825" cy="586" rx="116" ry="49" fill="url(#ludus-world-mineral-glow)"/>
    ${crystals(69, 568, 1.07)}
    ${crystals(111, 626, .47)}
    ${crystals(33, 464, .49)}
    ${crystals(830, 593, 1.22)}
    ${crystals(864, 542, .48)}
    ${crystals(790, 662, .46)}

    <g opacity=".68">
      <path d="M5 679 32 651 68 656 88 678 70 700H5ZM859 675l23-21 18 5v41h-47Z" fill="#26354f"/>
      <path d="m5 679 27-28 36 5 20 22-21 2-23-12ZM859 675l23-21 18 5v11l-18-2Z" fill="#405477"/>
      <path d="m32 651 36 5 20 22m794-24 18 5" stroke="#8299bd" fill="none" stroke-width="1.1" opacity=".66"/>
      <path d="m140 659 10-8 17 3 6 9-24 3ZM741 633l17-7 14 8-11 7Z" fill="#394964"/>
      <path d="m140 659 10-8 17 3m574-21 17-7 14 8" fill="none" stroke="#7187a8" stroke-width=".85"/>
      <circle cx="155" cy="637" r="1.4" fill="#72ded2"/><circle cx="764" cy="616" r="1.5" fill="#73e5e0"/>
    </g>
    <rect width="900" height="700" fill="url(#ludus-world-vignette)" pointer-events="none"/>
  </svg>`;
}

const pieces = {
  S: `
    <ellipse cx="32" cy="56" rx="23" ry="5" fill="#0b1026" opacity=".66"/>
    <ellipse cx="32" cy="55" rx="15" ry="3" fill="#7668c6" opacity=".20"/>
    <g stroke="#26334e" stroke-width="1" stroke-linejoin="round">
      <path d="M20 44h10v9l-3 3h-9l-2-3Z" fill="#6b60a0"/>
      <path d="M34 44h10l4 9-3 3h-9l-2-3Z" fill="#6c61a4"/>
      <path d="M17 51h12v4H16v-2Z" fill="#a1b0d3"/>
      <path d="M35 51h12l1 3-2 1H35Z" fill="#a1b0d3"/>
      <path d="M17 34 10 37 8 46l5 4 5-4 3-10Z" fill="#c4cde1"/>
      <path d="m47 34 7 3 2 9-5 4-5-4-3-10Z" fill="#a7b2d2"/>
      <path d="M10 42h6l-1 5-4 2-3-3Z" fill="#7868be"/>
      <path d="M48 42h6l2 4-5 3-3-2Z" fill="#7868be"/>
      <path d="M19 36q3-4 8-4h10q5 0 8 4l-2 11-4 4H25l-4-4Z" fill="#e0e6f1"/>
      <path d="m21 45 4 2h14l4-2-1 4-4 2H25Z" fill="#a3b0d0"/>
      <rect x="27" y="40" width="10" height="6" rx="2" fill="#6b60a9"/>
      <path d="M29.5 43h5" stroke="#8df4ef" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M30 11V5h3v6" fill="#8897ba"/>
      <circle cx="31.5" cy="4.8" r="2.8" fill="#9f8af0"/>
      <circle cx="31.3" cy="4.2" r=".9" fill="#e0d3ff" stroke="none"/>
      <path d="M12 23q0-10 9-12 5-2 11-2t11 2q9 2 9 12v10q0 7-8 9-5 1-12 1t-12-1q-8-2-8-9Z" fill="#e9eef7"/>
      <path d="M12 29q3 9 10 10l20 1 7-4-4 5q-13 4-25 1-8-2-8-9Z" fill="#a7b6d7" stroke="none"/>
      <path d="M16 19q2-6 12-8 12-1 19 5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M12 23H9q-2 0-2 3v6q0 3 3 4h3" fill="#806cc1"/>
      <path d="M52 23h3q2 0 2 3v6q0 3-3 4h-3" fill="#806cc1"/>
      <path d="M9 26h3M52 26h3" stroke="#d0c7f2" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M17 24q1-6 8-7 7-2 14 0 8 1 8 7v8q0 6-7 7H24q-7-1-7-7Z" fill="#152745"/>
      <path d="M19 25q1-5 7-6 7-2 14 0 5 1 5 4" fill="none" stroke="#4c658e" stroke-width="1.25" stroke-linecap="round"/>
      <path d="M21 26q1-4 5-5" stroke="#7e9fc4" fill="none" stroke-width="1.1" opacity=".8" stroke-linecap="round"/>
      <path d="M39 34h4l2-2" stroke="#365474" fill="none" stroke-width=".75" stroke-linecap="round"/>
      <rect x="23" y="25" width="6" height="9" rx="2.5" fill="#1d697f" stroke="none"/>
      <rect x="35" y="25" width="6" height="9" rx="2.5" fill="#1d697f" stroke="none"/>
      <rect x="24" y="25" width="4" height="8" rx="2" fill="#7efced" stroke="none"/>
      <rect x="36" y="25" width="4" height="8" rx="2" fill="#7efced" stroke="none"/>
      <path d="M25 26h2m10 0h2" stroke="#d6fff5" stroke-width=".85" stroke-linecap="round"/>
    </g>
    <path d="M14 34v2M49 34v2" stroke="#b7aff0" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M23 39h18" stroke="#f7f8ff" stroke-width=".9" opacity=".7" stroke-linecap="round"/>
  `,
  G: `
    <ellipse cx="32" cy="56" rx="24" ry="5" fill="#0a1127" opacity=".65"/>
    <ellipse cx="32" cy="51.5" rx="25" ry="8" fill="#17253d" stroke="#334b66" stroke-width="1.2"/>
    <path d="M7 49v4c0 4 11 8 25 8s25-4 25-8v-4" fill="#293851" stroke="#51637d" stroke-width="1"/>
    <ellipse cx="32" cy="49" rx="25" ry="8" fill="#516178" stroke="#c2a562" stroke-width="1.2"/>
    <ellipse cx="32" cy="49" rx="21.2" ry="6.2" fill="#273b52" stroke="#ffc35b" stroke-width="1.4" stroke-dasharray="10 2.2"/>
    <ellipse cx="32" cy="49" rx="13.5" ry="4.3" fill="#38434b" stroke="#e1a94d" stroke-width=".9"/>
    <path d="M22 49h20M32 45v8" stroke="#f6c56b" stroke-width=".8" opacity=".5"/>
    <path d="M17 44h10l3 4-3 3H17l-3-3Z" fill="#a57836" stroke="#f0b95b" stroke-width=".9"/>
    <path d="M18 8h4v39l-2 2-2-2Z" fill="#e6bd68" stroke="#654321" stroke-width="1.1"/>
    <path d="M19 11v35" stroke="#fff1ad" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M22 12q7-3 13 0 8 4 17-1l6 2-3 20q-5 4-12 1-9-5-21-1Z" fill="#da7b2d" stroke="#713d28" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M22 12q7-3 13 0 8 4 17-1l6 2-2 8q-8 4-16 0-9-4-18 0Z" fill="#ffc35b"/>
    <path d="M22 21q9-4 18 0 8 4 16 0l-1 12q-5 4-12 1-9-5-21-1Z" fill="#f09437"/>
    <path d="M23 13q6-2 12 1 9 4 17-1" stroke="#ffe5a4" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    <path d="M42 13q3 3 3 7l-2 14 4 1 4-19Z" fill="#c86b2d" opacity=".34"/>
    <path d="m31 23 5 5 10-10" fill="none" stroke="#9a5d2c" stroke-width="4.1" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="m31 22 5 5 10-10" fill="none" stroke="#fff0bf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="20" cy="7.5" r="4" fill="#e5a53c" stroke="#87522d" stroke-width=".9"/>
    <circle cx="19" cy="6.2" r="1.6" fill="#fff0aa"/>
    <path d="M13 51h3m31 0h4" stroke="#ffd17b" stroke-width="1" stroke-linecap="round"/>
  `,
  '#': `
    <path d="M4 53 16 45h31l15 5-3 10H14Z" fill="#080e23" opacity=".72"/>
    <g stroke="#202e47" stroke-width="1.1" stroke-linejoin="round">
      <path d="M4 15 17 5h39l5 5v39L48 59H9l-5-5Z" fill="#30415f"/>
      <path d="M4 15 17 5h39l5 5-13 9H9Z" fill="#8191ad"/>
      <path d="m9 15 10-7h35l-9 7Z" fill="#5c7193"/>
      <path d="m19 8 35 0-9 7-26 0Z" fill="#7184a4"/>
      <path d="M4 15 9 19h39v40H9l-5-5Z" fill="#455876"/>
      <path d="M48 19 61 10v39L48 59Z" fill="#263853"/>
      <path d="M9 19h39v5H9Z" fill="#7085a7"/>
      <path d="M48 19 61 10v5l-13 9Z" fill="#5c7093"/>
      <path d="M4 15 9 19v40l-5-5Z" fill="#63799b"/>
      <path d="M9 54h39v5H9Z" fill="#31435e"/>
      <path d="M48 54 61 45v4L48 59Z" fill="#1a2b45"/>
      <path d="M13 24h30v27H13Z" fill="#344761"/>
      <path d="M14 25h28v23H14Z" fill="#415570"/>
      <path d="M16 27h24v19H16Z" fill="#283b56"/>
      <path d="M17 28h22v17H17Z" fill="#3e5371"/>
      <path d="M17 28h22v4H17Z" fill="#607493"/>
      <path d="M17 41h22v4H17Z" fill="#303f5a"/>
      <path d="M51 25 58 20v23l-7 6Z" fill="#1b2c47"/>
      <path d="M52 27 57 23v8l-5 4Zm0 11 5-4v7l-5 4Z" fill="#465d7c"/>
      <path d="M19 33h6v6h-6Zm9 0h8v6h-8Z" fill="#24344f"/>
      <path d="M9 23h5v30H9Zm34 0h5v30h-5Z" fill="#7489ab"/>
      <path d="M10 43h3v9h-3Zm34 0h3v9h-3Z" fill="#e7b94e" stroke="#aa7535" stroke-width=".7"/>
      <path d="M10 45l3 3m-3 1 3 3m31-7 3 3m-3 1 3 3" stroke="#47433f" stroke-width="1.15"/>
      <path d="M17 21h12v2H17Zm24 0h4v2h-4Z" fill="#93a7c4" stroke="none"/>
      <path d="M11 27h1m33 0h1M11 51h1m33 0h1" stroke="#c6d3e5" stroke-width="1.25" stroke-linecap="round"/>
    </g>
    <path d="M5 15 17 5h39M9 19h39l13-9M9 20v30" fill="none" stroke="#b4c3da" stroke-width="1.15" opacity=".87" stroke-linejoin="round"/>
    <path d="M13 55h30M48 54V24" stroke="#98abc8" stroke-width=".85" opacity=".5"/>
    <circle cx="21" cy="36" r="1" fill="#6fc4cd"/><circle cx="24" cy="36" r=".8" fill="#8fa8ba"/>
  `,
  '.': `
    <rect x="5" y="5" width="54" height="54" rx="10" fill="#101b32" stroke="#4b5d7a" stroke-width="1.6"/>
    <rect x="8" y="8" width="48" height="48" rx="7" fill="#202d46" stroke="#334762" stroke-width=".9"/>
    <path d="M12 23v-6q0-5 5-5h6m18 0h6q5 0 5 5v6M52 41v6q0 5-5 5h-6m-18 0h-6q-5 0-5-5v-6" stroke="#6982a4" stroke-width="1.1" opacity=".74" fill="none" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="9" fill="#18253e" stroke="#465c7b" stroke-width="1" opacity=".89"/>
    <circle cx="32" cy="32" r="2" fill="#607b9c" opacity=".8"/>
  `,
};

export function piece(type: 'S' | 'G' | '#' | '.'): string {
  return `<svg class="piece" aria-hidden="true" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${pieces[type]}</svg>`;
}
