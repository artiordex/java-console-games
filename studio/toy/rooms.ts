/**
 * LUDUS — painted playbook scenery, drawn in SVG at 1200 × 660.
 *
 * The paper and scenery use fixed coordinates. Small local idle animations
 * are decorative. The player character and the play interactions are
 * painted in a different layer.
 */

export type Room = "bedroom" | "garden";

const WIDTH = 1200;
const HEIGHT = 660;

/** Reproducible brush marks. One path per color keeps the SVG inexpensive. */
function brushMarks(
  seed: number,
  count: number,
  bounds: readonly [number, number, number, number],
  length: number,
  color: string,
  opacity: number,
  strokeWidth = 1.2,
): string {
  let state = seed >>> 0;
  const random = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const [left, top, width, height] = bounds;
  const marks: string[] = [];
  for (let index = 0; index < count; index++) {
    const x = left + random() * width;
    const y = top + random() * height;
    const dx = (0.25 + random() * 0.75) * length;
    const dy = (random() - 0.5) * Math.min(length * 0.45, 8);
    marks.push(
      `M${x.toFixed(1)} ${y.toFixed(1)} q${(dx * 0.4).toFixed(1)} ${(dy * 0.6 - 0.7).toFixed(1)} ${dx.toFixed(1)} ${dy.toFixed(1)}`,
    );
  }
  return `<path d="${marks.join(" ")}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" opacity="${opacity}"/>`;
}

function paperFinish(id: string): string {
  return `
    <rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" fill="#978572"
      filter="url(#${id}-paper)" opacity=".10" style="mix-blend-mode:multiply" pointer-events="none"/>
    ${brushMarks(739, 385, [0, 0, WIDTH, HEIGHT], 2.8, "#fff9e8", 0.20, 1.1)}
    ${brushMarks(219, 250, [0, 0, WIDTH, HEIGHT], 2.2, "#614f3e", 0.09, 0.75)}
  `;
}

function paperDefinition(id: string): string {
  return `<filter id="${id}-paper" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".71" numOctaves="3" seed="7" stitchTiles="stitch"/>
    <feColorMatrix type="saturate" values="0"/>
    <feComponentTransfer><feFuncA type="linear" slope=".77"/></feComponentTransfer>
  </filter>`;
}

/**
 * Animate only a few local groups in the completely open spread. The copies
 * on the moving leaf hold still. These movements do not change play state.
 */
function idleMotion(): string {
  return `<style>
    @media (prefers-reduced-motion: no-preference) {
      #scene > svg [data-room-motion] {
        transform-box: fill-box;
        transform-origin: center;
        will-change: transform;
      }
      #scene > svg [data-room-motion="curtain-left"],
      #scene > svg [data-room-motion="curtain-right"] {
        transform-origin: center top;
        animation: ludus-curtain-breeze 6.8s ease-in-out infinite;
      }
      #scene > svg [data-room-motion="curtain-right"] {
        animation-duration: 7.4s;
        animation-delay: -2.2s;
        animation-direction: reverse;
      }
      #scene > svg [data-room-motion="plant"] {
        transform-origin: center bottom;
        animation: ludus-leaf-breeze 5.8s ease-in-out infinite;
      }
      #scene > svg [data-room-motion="duck-body"] {
        animation: ludus-duck-bob 3.8s ease-in-out infinite;
      }
      #scene > svg [data-room-motion="duck-ripple"] {
        animation: ludus-duck-ripple 3.8s ease-in-out infinite;
      }
      #stage.turning #scene > svg [data-room-motion] {
        animation-play-state: paused;
      }
    }
    @keyframes ludus-curtain-breeze {
      0%, 100% { transform: skewX(0deg); }
      30% { transform: skewX(.52deg); }
      76% { transform: skewX(-.34deg); }
    }
    @keyframes ludus-leaf-breeze {
      0%, 100% { transform: rotate(0deg); }
      33% { transform: rotate(-1.35deg); }
      76% { transform: rotate(.85deg); }
    }
    @keyframes ludus-duck-bob {
      0%, 100% { transform: translateY(0px) rotate(0deg); }
      32% { transform: translateY(-2.8px) rotate(-.85deg); }
      70% { transform: translateY(1px) rotate(.6deg); }
    }
    @keyframes ludus-duck-ripple {
      0%, 100% { transform: scaleX(1); opacity: .73; }
      58% { transform: scaleX(1.045); opacity: .94; }
    }
  </style>`;
}

function bedroom(id: string): string {
  return `
    <defs>
      ${paperDefinition(id)}
      <linearGradient id="${id}-wall" x1="0" y1="0" x2=".86" y2="1" gradientUnits="objectBoundingBox">
        <stop stop-color="#ffe5b7"/><stop offset=".58" stop-color="#ffdaa9"/><stop offset="1" stop-color="#edc4a0"/>
      </linearGradient>
      <linearGradient id="${id}-floor" x2=".6" y2="1">
        <stop stop-color="#e0af76"/><stop offset=".55" stop-color="#e8bc84"/><stop offset="1" stop-color="#cc9765"/>
      </linearGradient>
      <linearGradient id="${id}-wood" x2=".72" y2="1">
        <stop stop-color="#ebb073"/><stop offset=".51" stop-color="#bc783e"/><stop offset="1" stop-color="#aa6235"/>
      </linearGradient>
      <linearGradient id="${id}-curtain" x2=".8" y2=".25">
        <stop stop-color="#397f78"/><stop offset=".55" stop-color="#569f91"/><stop offset="1" stop-color="#276a66"/>
      </linearGradient>
      <linearGradient id="${id}-right-curtain" x2=".8" y2=".35">
        <stop stop-color="#246760"/><stop offset=".6" stop-color="#72b09a"/><stop offset="1" stop-color="#478b7c"/>
      </linearGradient>
      <linearGradient id="${id}-sky" x2="0" y2="1">
        <stop stop-color="#a0cee2"/><stop offset="1" stop-color="#f5eac1"/>
      </linearGradient>
      <linearGradient id="${id}-light" x2=".9" y2="1">
        <stop stop-color="#fff6c5" stop-opacity=".84"/><stop offset="1" stop-color="#fff7d9" stop-opacity=".06"/>
      </linearGradient>
      <clipPath id="${id}-window"><path d="M105 232 V128 Q105 54 207 54 Q304 53 306 133 L307 232 Z"/></clipPath>
      <clipPath id="${id}-quilt">
        <path d="M111 332 Q159 309 215 321 Q271 320 311 341 L394 387 Q415 402 407 432 L398 471
          Q375 498 356 483 Q326 491 300 485 Q288 490 266 483 Q244 490 214 476
          Q194 482 170 469 Q151 475 127 468 Q115 465 113 453 L104 366 Q100 345 111 332 Z"/>
      </clipPath>
      <clipPath id="${id}-rug"><path d="M278 482 C296 426 391 407 521 411 C652 405 780 427 796 477
        C817 534 694 582 547 582 C400 587 253 540 278 482 Z"/></clipPath>
    </defs>

    <!-- Wall paint and the warm afternoon floor. -->
    <path fill="url(#${id}-wall)" d="M0 0H1200V375H0Z"/>
    ${brushMarks(101, 290, [17, 3, 1163, 332], 9, "#fff2d2", .24, 1.8)}
    ${brushMarks(381, 175, [0, 7, 1190, 327], 6, "#c78d67", .09, 1.1)}
    <path d="M0 337 Q241 342 521 338 T1200 337 L1200 373
      Q899 378 601 372 T0 369Z" fill="#9cbaa8"/>
    <path d="M0 341 Q267 344 556 342 T1200 342" fill="none" stroke="#d5d9b0" stroke-width="4"/>
    <path d="M0 368 Q308 375 607 370 T1200 373 L1200 384 H0Z" fill="#788d7c" opacity=".5"/>
    <path d="M0 369 Q597 377 1200 369 V660H0Z" fill="url(#${id}-floor)"/>
    <g fill="none" stroke="#b18359" stroke-width="2.2" stroke-linecap="round" opacity=".55">
      <path d="M0 405 Q264 412 600 410 T1200 404"/><path d="M0 461 Q322 470 602 461 T1200 458"/>
      <path d="M0 531 Q291 539 611 533 T1200 530"/><path d="M0 610 Q310 620 608 613 T1200 606"/>
      <path d="M126 374 70 407 M1005 374 1031 407 M370 375 361 410 M704 375 710 411"/>
      <path d="M190 408 153 462 M587 411 587 465 M931 411 958 462"/>
      <path d="M358 464 323 534 M733 463 752 534 M1121 459 1169 529"/>
      <path d="M71 536 0 607 M490 534 473 614 M913 535 969 610"/>
      <path d="M244 615 221 660 M664 613 670 660 M1020 609 1062 660"/>
    </g>
    <g fill="none" stroke="#f8d9a5" stroke-width="2" stroke-linecap="round" opacity=".69">
      <path d="M3 408 Q291 417 598 413 T1198 408"/><path d="M2 464 Q359 472 635 466 T1197 462"/>
      <path d="M4 535 Q346 543 582 537 T1197 533"/><path d="M5 612 Q281 624 608 617 T1198 610"/>
    </g>
    ${brushMarks(613, 230, [4, 380, 1190, 276], 12, "#ffe1ab", .32, 1.6)}
    ${brushMarks(77, 170, [0, 376, 1195, 283], 10, "#ab7749", .18, 1.15)}

    <!-- Left window. The shape outside matches the little garden. -->
    <path d="M86 238V126 Q86 39 207 35 Q323 38 325 130 L326 246Z"
      fill="#b49465" opacity=".43" transform="translate(4 4)"/>
    <path d="M87 236 V126 Q87 39 207 37 Q322 39 322 130 L323 242Z" fill="#b8844d"/>
    <path d="M97 236 V127 Q98 47 207 45 Q314 47 315 131 L316 236Z" fill="#f9daa0"/>
    <g clip-path="url(#${id}-window)">
      <rect x="103" y="50" width="207" height="188" fill="url(#${id}-sky)"/>
      <g fill="#fff1cc" opacity=".91">
        <path d="M124 93 Q135 78 150 89 Q164 67 183 88 Q200 91 207 107 Q167 111 124 107 Q116 102 124 93Z"/>
        <path d="M258 72 Q271 58 284 68 Q296 65 317 78 V91 Q276 94 250 86 Q248 80 258 72Z"/>
      </g>
      <path d="M99 190 Q151 144 204 169 Q257 150 311 180 V235H98Z" fill="#9db988"/>
      <path d="M99 214 Q144 176 182 199 Q245 163 309 185 V236H99Z" fill="#759e71"/>
      <path d="M103 214 Q157 188 191 216 Q250 194 310 204 V237H103Z" fill="#c4cc81"/>
      <g stroke="#4f8266" fill="none" stroke-width="2.5">
        <path d="M137 236 Q142 222 136 213 M144 230 L151 217 M294 237 Q296 226 289 221 M300 233 L307 220"/>
      </g>
      <g fill="#fbf1c2">
        <circle cx="121" cy="221" r="3"/><circle cx="164" cy="229" r="3"/>
        <circle cx="276" cy="216" r="3"/><circle cx="289" cy="209" r="2.8"/>
      </g>
    </g>
    <path d="M103 235 V127 Q103 54 207 54 Q307 54 307 133 V237
      M207 57 Q204 145 207 240 M105 147 Q208 145 305 147"
      fill="none" stroke="#fff1c6" stroke-width="9" stroke-linecap="round"/>
    <path d="M103 235 V127 Q103 55 207 54 M210 63 V237 M109 151 H305"
      fill="none" stroke="#c59158" stroke-width="2.1" opacity=".66"/>
    <path d="M74 235 Q209 239 339 235 L340 248 Q204 256 74 249Z" fill="#efc482"/>
    <path d="M76 249 Q205 256 337 248 L330 256 Q205 262 83 257Z" fill="#b88254"/>
    <path d="M82 241 Q206 244 333 240" fill="none" stroke="#fff0bc" stroke-width="3.2" opacity=".8"/>

    <!-- Light on the floor, softly broken at the window sash. -->
    <path d="M281 253 L323 236 761 554 Q682 582 619 573 L287 271Z" fill="url(#${id}-light)" opacity=".43"/>
    <path d="M262 282 289 274 541 489 496 486Z" fill="#fff2b7" opacity=".25"/>

    <!-- A small picture and the pleated lampshade. -->
    <g transform="translate(393 147) rotate(-5)">
      <path d="M43 -30 L12 2 M43 -30 L79 1" fill="none" stroke="#967e63" stroke-width="1.9"/>
      <circle cx="43" cy="-30" r="3.3" fill="#c19552"/>
      <path d="M0 0 Q45 -2 87 1 L86 102 Q40 99 0 103Z" fill="#c18b53" stroke="#b27844" stroke-width="1.1"/>
      <path d="M7 8 L79 8 79 94 7 95Z" fill="#fff5d9"/>
      <path d="M45 79 Q43 60 46 40 M45 65 Q30 51 22 57 Q23 70 45 68 M45 63 Q58 48 68 56 Q68 67 45 68"
        fill="none" stroke="#6f9b75" stroke-width="4.1" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M46 47 Q30 46 26 33 Q30 29 41 35 Q34 19 45 18 Q57 20 52 35 Q62 23 72 30 Q67 47 46 47Z"
        fill="#df7255"/>
      <path d="M31 35 Q38 41 46 43 M45 23 Q43 34 46 43 M64 32 Q58 40 46 43" fill="none"
        stroke="#f6aa78" stroke-width="2.5" stroke-linecap="round"/>
    </g>
    <g transform="translate(525 0)">
      <path d="M0 0 Q-1 25 1 71" fill="none" stroke="#9e754b" stroke-width="3.8"/>
      <circle cx="1" cy="72" r="8" fill="#c88d48"/>
      <path d="M-65 139 Q-52 78 0 76 Q52 77 67 139 Q8 153 -65 139Z" fill="#e8a34e"/>
      <path d="M-49 137 Q-39 103 -18 82 M-18 142 Q-14 103 -5 81 M18 142 Q14 106 6 82 M50 139 Q41 106 20 83"
        fill="none" stroke="#f8c978" stroke-width="2.9" opacity=".9" stroke-linecap="round"/>
      <path d="M-66 139 Q3 150 67 139 L68 143 Q4 154 -67 144Z" fill="#d8863d"/>
      <ellipse cx="1" cy="144" rx="18" ry="7" fill="#fff3bf"/>
      <path d="M-32 154 -71 207 M32 154 76 204" stroke="#fff2b4" stroke-width="2.2" stroke-linecap="round" opacity=".3"/>
    </g>

    <!-- An oval play rug, hand-drawn bands around an open central field. -->
    <ellipse cx="534" cy="573" rx="258" ry="30" fill="#a57b55" opacity=".17"/>
    <path d="M278 482 C296 426 391 407 521 411 C652 405 780 427 796 477
      C817 534 694 582 547 582 C400 587 253 540 278 482Z" fill="#f9d79d" stroke="#668c91" stroke-width="2.2"/>
    <g clip-path="url(#${id}-rug)">
      <path d="M263 484 Q347 411 522 416 Q726 409 807 475 Q834 549 546 578
        Q321 581 263 514Z" fill="#80aab1"/>
      <path d="M300 482 Q327 434 520 430 Q703 426 773 478 Q799 532 545 562
        Q340 565 300 508Z" fill="#c3d4c6" stroke="#638d98" stroke-width="2.1"/>
      <path d="M331 484 Q370 448 521 445 Q669 443 738 483 Q756 522 544 546
        Q387 548 331 506Z" fill="#f4e2ae" stroke="#e7d19d" stroke-width="2.6"/>
      <path d="M350 489 Q396 463 519 459 Q660 455 718 489 Q692 529 541 534 Q401 541 350 509Z"
        fill="#f9e9ba" opacity=".75"/>
      ${brushMarks(3817, 340, [277, 417, 523, 172], 3.5, "#fff7df", .33, 1.5)}
      ${brushMarks(182, 250, [277, 417, 523, 172], 3.5, "#47798b", .10, 1.2)}
    </g>
    <g fill="none" stroke="#f8e8c1" stroke-width="2" stroke-linecap="round">
      <path d="M294 467 312 472 M318 451 335 458 M355 437 369 446 M398 427 407 436 M447 420 451 431
      M499 417 501 428 M553 417 551 428 M606 421 601 432 M655 426 650 437 M708 438 700 447
      M752 454 739 461 M782 475 768 481 M787 503 770 504 M763 527 749 523 M724 546 713 540
      M672 560 665 551 M615 571 613 561 M555 576 555 565 M493 576 494 565 M433 567 438 558
      M377 552 385 544 M333 536 344 530 M301 518 313 514 M286 495 302 493"/>
    </g>
    <path d="M284 498 Q278 505 284 509 M289 527 L280 534 M318 548 L305 554 M357 563 L349 573 M404 577 L401 587
      M456 586 L455 595 M510 589 L508 599 M559 588 L561 598 M612 583 L615 595 M663 575 L669 587
      M710 563 L718 575 M754 545 L763 552 M781 524 L791 528 M800 500 L810 502" fill="none"
      stroke="#d1d6bc" stroke-width="3.3" stroke-linecap="round"/>

    <!-- A wooden storybook bed. Coverlet is a real patchwork, clipped to its folds. -->
    <g data-prop="bed">
      <ellipse cx="236" cy="481" rx="177" ry="29" fill="#725339" opacity=".17"/>
      <path d="M77 278 Q77 232 110 235 Q151 206 181 242 L204 338 L195 452 71 435Z"
        fill="url(#${id}-wood)" stroke="#aa6f3f" stroke-width="3"/>
      <path d="M89 280 Q90 246 115 246 Q150 222 170 244 L189 336 L179 431 84 424Z"
        fill="#d78f4c"/>
      <path d="M99 282 Q102 249 116 254 Q147 242 159 253 L176 335" fill="none"
        stroke="#f4c381" stroke-width="3" stroke-linecap="round"/>
      <path d="M81 421 81 492 97 497 105 430Z M356 452 365 507 386 504 390 452Z M183 440 184 485 197 487 205 442Z"
        fill="#975d36" stroke="#8e5634" stroke-width="2"/>
      <path d="M75 369 Q192 345 304 351 L402 407 398 460 Q256 499 81 457Z" fill="#b97a46" stroke="#9f6a3c" stroke-width="3.1"/>
      <path d="M83 430 Q255 479 397 438 L397 467 Q256 506 79 463Z" fill="url(#${id}-wood)"/>
      <path d="M90 447 Q251 488 391 453" fill="none" stroke="#e7a66a" stroke-width="3.3"/>
      <path d="M97 342 Q158 309 215 316 L305 336 398 386 Q416 398 407 422
        Q317 452 217 431 Q137 411 100 379Z" fill="#fff3ce" stroke="#dcb986" stroke-width="2.6"/>
      <path d="M98 367 Q179 405 242 411 Q314 425 409 403 L406 430
        Q330 452 247 437 Q141 427 102 390Z" fill="#e7d4ad"/>
      <path d="M111 332 Q159 309 215 321 Q271 320 311 341 L394 387 Q415 402 407 432 L398 471
        Q375 498 356 483 Q326 491 300 485 Q288 490 266 483 Q244 490 214 476
        Q194 482 170 469 Q151 475 127 468 Q115 465 113 453 L104 366 Q100 345 111 332 Z"
        fill="#e8dfb9" stroke="#708f9c" stroke-width="2.5"/>
      <g clip-path="url(#${id}-quilt)">
        <path fill="#749fad" opacity=".88" d="M108 316 143 309 249 493 207 499Z M185 302 219 306 329 498 285 497Z
          M270 305 308 326 409 478 374 493Z"/>
        <path fill="#8eb3bf" opacity=".78" d="M100 344 Q204 363 402 348 L408 380 Q255 402 102 377Z
          M99 417 Q252 450 410 417 L412 451 Q265 483 105 449Z"/>
        <g fill="none" stroke="#4a8093" stroke-width="2.8" opacity=".46">
          <path d="M107 374 Q262 403 412 374 M103 446 Q272 483 408 447"/>
          <path d="M142 313 Q167 347 198 406 L249 492 M221 311 330 494 M302 320 411 479"/>
        </g>
        <g fill="none" stroke="#f9eed3" stroke-width="2" stroke-linecap="round" stroke-dasharray="4 4" opacity=".74">
          <path d="M108 378 Q252 406 407 381 M107 448 Q274 483 404 451"/>
          <path d="M145 311 250 491 M224 311 332 496 M304 323 410 482"/>
        </g>
        ${brushMarks(358, 230, [99, 310, 314, 187], 4, "#fbf0ce", .39, 1.3)}
        ${brushMarks(159, 150, [103, 319, 309, 171], 3, "#2d7f9c", .12, 1.1)}
      </g>
      <path d="M104 368 Q195 397 223 407 Q305 435 408 410 M124 391 Q119 435 127 465 M211 408 Q215 451 214 475
        M300 429 Q294 458 300 484 M367 424 Q371 458 356 483" fill="none"
        stroke="#477b88" stroke-opacity=".34" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M106 333 Q100 315 122 292 Q152 274 187 296 L231 321
        Q236 332 214 346 Q165 362 106 343Z" fill="#fff0ca" stroke="#ceb38e" stroke-width="2.2"/>
      <path d="M117 306 Q146 290 181 302 M116 336 Q167 353 223 332 M184 303 Q206 310 217 321"
        fill="none" stroke="#e4d1a5" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M129 303 Q151 293 168 301 M119 329 Q151 339 171 335 M200 318 Q214 320 219 326"
        fill="none" stroke="#fff8de" stroke-width="2.7" stroke-linecap="round"/>
      <path d="M130 338 Q169 350 204 339" fill="none" stroke="#c9b48a" stroke-width="1.2"
        stroke-dasharray="2 4" stroke-linecap="round" opacity=".71"/>
      <path d="M95 427 Q103 436 111 436 L112 458 94 454Z" fill="#d29a60"/>
      <path d="M83 420 Q87 419 91 423 L91 496 80 493Z" fill="#e2a96c"/>
      <path d="M393 435 Q404 431 409 436 L406 504 Q401 509 394 503Z" fill="#ba7b44"/>
      <path d="M394 436 Q398 431 406 435" fill="none" stroke="#f1bd7a" stroke-width="3.2" stroke-linecap="round"/>
      <circle cx="87" cy="420" r="10" fill="#c8894f" stroke="#ac7445" stroke-width="2"/>
      <circle cx="400" cy="435" r="9" fill="#e5a665" stroke="#ac7445" stroke-width="1.8"/>
    </g>

    <!-- A little bedside cabinet and two well-read books. -->
    <g transform="translate(22 432)">
      <ellipse cx="50" cy="89" rx="54" ry="10" fill="#8b6847" opacity=".22"/>
      <path d="M10 19 15 86 24 88 30 23 M74 21 76 90 86 88 92 20Z" fill="#a87244"/>
      <path d="M5 16 Q49 6 95 16 L91 26 Q52 35 10 27Z" fill="#ddab69" stroke="#af794b" stroke-width="1.4"/>
      <path d="M17 29 Q52 36 85 29 L87 69 Q52 75 17 66Z" fill="#cb985a"/>
      <path d="M17 48 Q50 55 86 49" fill="none" stroke="#a9784c" stroke-width="1.8"/>
      <path d="M46 42 Q52 44 57 42 M46 61 Q52 63 57 61" fill="none" stroke="#f6d09c" stroke-width="3.8" stroke-linecap="round"/>
      <g transform="translate(12 -2)">
        <path d="M0 0 Q35 -6 72 -4 V10 Q38 17 0 10Z" fill="#69939b"/>
        <path d="M6 1 Q35 -3 68 -2 V7 Q36 13 6 8Z" fill="#f7e7c2"/>
        <path d="M3 -2 Q36 -8 72 -5" fill="none" stroke="#427681" stroke-width="3.3"/>
        <path d="M11 -9 64 -14 72 -8 17 -2Z" fill="#d9785b"/>
        <path d="M17 -2 72 -8 72 -4 17 4Z" fill="#f5dcb2"/>
      </g>
    </g>

    <!-- Right page: open shelf and a tall curtain to hide behind. -->
    <g>
      <path d="M677 242 Q725 239 785 242 L786 383 677 381Z" fill="#a8784a" opacity=".25" transform="translate(5 4)"/>
      <path d="M669 233 Q731 231 792 233 L793 379 670 379Z" fill="#d79e5c" stroke="#b7824c" stroke-width="2"/>
      <path d="M677 241 782 241 782 288 677 288Z M677 296 783 296 783 371 677 371Z" fill="#a87849"/>
      <g stroke="#b38353" stroke-width="2" stroke-linejoin="round">
        <path d="M684 281 687 247 706 245 710 283Z" fill="#f1d39a"/>
        <path d="M711 284 713 249 729 250 728 284Z" fill="#799fa8"/>
        <path d="M731 284 741 250 753 255 743 285Z" fill="#d67a59"/>
        <path d="M746 285 760 254 773 260 766 286Z" fill="#e8b765"/>
      </g>
      <g stroke-linecap="round" fill="none" opacity=".76">
        <path d="M693 253 692 273 M719 256 719 264 M744 258 739 277 M766 263 760 278" stroke="#fff0bc" stroke-width="2"/>
      </g>
      <path d="M686 327 Q706 323 728 326 L731 368 684 368Z" fill="#d4c399" stroke="#99764f" stroke-width="1.6"/>
      <path d="M698 340 Q709 333 718 340 L717 345 Q708 347 699 344Z" fill="#986c4a"/>
      <path d="M738 342 777 341 776 368 736 369Z" fill="#7fa9a0"/>
      <path d="M743 344 Q758 345 771 344 M743 351 H769 M742 358 771 358" stroke="#e6d1a6" stroke-width="1.6" opacity=".7"/>
      <path d="M670 291 Q737 288 793 291" stroke="#f0c57f" stroke-width="4.2" stroke-linecap="round"/>
      <path d="M672 232 Q730 227 793 232 M677 379 L678 389 M785 379 785 389" stroke="#9f7447" stroke-width="3.3" stroke-linecap="round" fill="none"/>
    </g>

    <path d="M822 366 Q822 154 823 115 Q917 71 1058 111 L1061 367Z"
      fill="#a58c6c" opacity=".32" transform="translate(7 6)"/>
    <path d="M833 360 833 108 Q943 85 1061 111 L1060 361Z" fill="#ac774b"/>
    <path d="M844 360 844 120 Q948 99 1050 121 L1049 360Z" fill="#38665e"/>
    <path d="M861 362 V136 Q945 116 1036 137 V363Z" fill="#527d6a"/>
    <path d="M860 363 Q947 342 1037 362 L1038 372 Q946 388 859 372Z" fill="#9c855c"/>
    <path d="M859 360 Q949 350 1037 359" fill="none" stroke="#c4a777" stroke-width="2.8" opacity=".67"/>

    <g data-prop="curtain">
      <path d="M816 104 Q927 91 1076 104" fill="none" stroke="#9a6e4b" stroke-width="9" stroke-linecap="round"/>
      <circle cx="811" cy="104" r="8" fill="#bd8d59" stroke="#9d734c" stroke-width="2"/>
      <circle cx="1081" cy="104" r="8" fill="#e0a86b" stroke="#9d734c" stroke-width="2"/>
      <g fill="#e1bd73" stroke="#9b784b" stroke-width="1.4">
        <circle cx="835" cy="104" r="5.6"/><circle cx="866" cy="101" r="5.6"/>
        <circle cx="895" cy="100" r="5.6"/><circle cx="923" cy="99" r="5.6"/>
        <circle cx="980" cy="100" r="5.6"/><circle cx="1009" cy="101" r="5.6"/>
        <circle cx="1039" cy="103" r="5.6"/><circle cx="1065" cy="104" r="5.6"/>
      </g>
      <g data-room-motion="curtain-left">
        <path d="M832 109 Q846 116 863 109 Q877 115 893 107 Q906 114 925 107
          Q922 187 905 239 Q923 284 933 351 Q910 366 891 358 Q871 367 851 356 Q834 364 819 353
          Q830 270 822 247 Q835 175 832 109Z" fill="url(#${id}-curtain)" stroke="#34796c" stroke-width="2.2"/>
        <path d="M845 116 Q854 202 843 241 Q852 298 839 350 M869 116 Q881 194 865 239 Q875 296 862 354
          M897 116 Q903 173 883 240 Q898 278 898 352 M912 116 Q913 176 897 224"
          fill="none" stroke="#86bea0" stroke-width="4" stroke-linecap="round" opacity=".7"/>
        <path d="M857 115 Q867 166 855 238 Q866 282 850 349 M884 115 Q889 186 875 238
          M918 119 Q920 178 900 236 Q924 300 921 350"
          fill="none" stroke="#286660" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>
        <path d="M822 242 Q867 249 904 241 M826 247 Q862 257 906 245" stroke="#e0bb78" fill="none"
          stroke-width="3" stroke-linecap="round"/>
        <path d="M857 253 q-15 24 -10 42 M859 253 q10 20 22 35" stroke="#d7b46e" fill="none"
          stroke-width="2.8" stroke-linecap="round"/>
        <g fill="#dabe76">
          <path d="M843 293 Q848 291 852 295 L855 304 842 307Z"/>
          <path d="M877 286Q883 285 885 288L889 297 877 299Z"/>
        </g>
      </g>
      <g data-room-motion="curtain-right">
        <path d="M979 109 Q991 113 1007 109 Q1023 116 1039 111 Q1051 117 1067 111
          Q1063 190 1072 246 Q1064 290 1078 353 Q1060 366 1040 360 Q1023 369 1004 360 Q985 367 969 353
          Q983 292 982 246 Q973 173 979 109Z" fill="url(#${id}-right-curtain)" stroke="#397d70" stroke-width="2.2"/>
        <path d="M989 116 Q989 198 1000 236 Q1001 282 987 351 M1014 116 Q1018 194 1024 241 Q1021 295 1017 356
          M1042 118 Q1041 197 1049 241 Q1042 296 1057 354"
          fill="none" stroke="#86bea0" stroke-width="4" stroke-linecap="round" opacity=".7"/>
        <path d="M998 116 Q1001 179 1011 238 Q1009 282 1003 349 M1027 118 Q1027 180 1038 237
          M1057 117 Q1053 184 1063 238 Q1050 297 1069 350"
          fill="none" stroke="#286660" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>
        <path d="M982 243 Q1029 251 1071 242 M983 248 Q1029 258 1070 247" stroke="#e0bb78" fill="none"
          stroke-width="3" stroke-linecap="round"/>
        <path d="M1033 253 q-11 23 -9 37 M1034 253 q17 19 18 34" stroke="#d7b46e" fill="none"
          stroke-width="2.8" stroke-linecap="round"/>
        <g fill="#dabe76">
          <path d="M1020 288Q1025 285 1029 290L1031 301 1020 302Z"/>
          <path d="M1049 287Q1053 284 1057 288L1061 300 1051 301Z"/>
        </g>
      </g>
    </g>

    <!-- Rounded clay planter. -->
    <g data-prop="plant">
      <ellipse cx="1112" cy="494" rx="54" ry="13" fill="#8a6d45" opacity=".19"/>
      <g data-room-motion="plant">
        <path d="M1115 447 Q1114 409 1104 378 M1114 440 Q1131 408 1151 390 M1114 439 Q1100 408 1081 393
          M1114 421 Q1118 393 1132 365" fill="none" stroke="#548263" stroke-width="3.7" stroke-linecap="round"/>
        <path d="M1106 407 Q1077 409 1071 382 Q1097 378 1106 407Z" fill="#72986a"/>
        <path d="M1110 394 Q1087 368 1101 348 Q1121 360 1110 394Z" fill="#97b278"/>
        <path d="M1120 403 Q1117 374 1139 353 Q1151 380 1120 403Z" fill="#648b65"/>
        <path d="M1126 419 Q1135 388 1169 380 Q1166 412 1126 419Z" fill="#7da372"/>
        <path d="M1109 431 Q1083 433 1066 410 Q1097 401 1109 431Z" fill="#558469"/>
        <path d="M1120 436 Q1147 422 1161 428 Q1147 445 1120 436Z" fill="#a2b977"/>
        <g fill="none" stroke="#d2c99a" stroke-width="1.6" stroke-linecap="round" opacity=".74">
          <path d="M1078 386 1101 404 M1103 354 1109 389 M1139 360 1123 395 M1162 385 1131 415 M1072 412 1105 429"/>
        </g>
      </g>
      <ellipse cx="1113" cy="449" rx="39" ry="9" fill="#8d6247"/>
      <path d="M1074 450 Q1114 459 1152 450 L1142 489 Q1119 505 1086 489Z" fill="#da9166" stroke="#b67b52" stroke-width="2"/>
      <path d="M1071 444 Q1112 452 1156 444 L1151 454 Q1114 465 1075 455Z" fill="#ebac77" stroke="#bf845c" stroke-width="1.4"/>
      <path d="M1084 465 Q1114 473 1140 465 M1090 484 Q1114 493 1136 485" fill="none"
        stroke="#f6bd8b" stroke-width="2.2" stroke-linecap="round"/>
    </g>
    ${paperFinish(id)}
  `;
}

/** The flowers share the palette but are drawn with curved, unequal petals. */
function daisy(
  x: number,
  y: number,
  size: number,
  angle: number,
  petals: string,
  center: string,
): string {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})">
    <path d="M1 41 Q-3 19 0 -2 M1 24 Q-11 13 -21 16 Q-15 27 1 31 M0 15 Q9 6 20 7 Q18 18 0 20"
      fill="#6f9a5a" stroke="#5c864e" stroke-width="1.15" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M-5 -5 Q-17 -21 -8 -25 Q3 -30 5 -11 Q17 -26 24 -16 Q30 -8 10 -2
      Q29 0 25 11 Q20 20 6 7 Q12 24 1 26 Q-9 26 -7 9 Q-18 24 -26 14 Q-30 4 -13 -1
      Q-29 -4 -24 -15 Q-18 -22 -5 -5Z" fill="${petals}" stroke="#b58c5c" stroke-width=".8" stroke-opacity=".36"/>
    <path d="M-9 -2 Q-7 -11 2 -9 Q11 -8 11 0 Q11 9 2 10 Q-8 10 -9 -2Z" fill="${center}"/>
    <g fill="#fff0bf" opacity=".74">
      <circle cx="0" cy="-4" r="1.3"/><circle cx="6" cy="-1" r="1.1"/><circle cx="-3" cy="3" r="1.35"/>
      <circle cx="4" cy="5" r="1"/>
    </g>
  </g>`;
}

function poppy(x: number, y: number, size: number, angle: number): string {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})">
    <path d="M2 47 Q-4 24 0 0 M0 29 Q-11 20 -17 20 Q-19 30 -8 32 L1 34
      M0 23 Q10 10 17 16 Q15 26 0 29" fill="#759a54" stroke="#56834e" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M-1 5 Q-19 17 -24 1 Q-32 -11 -17 -18 Q-8 -22 -2 -11 Q5 -25 19 -18
      Q35 -12 25 3 Q20 17 -1 5Z" fill="#db714e"/>
    <path d="M-5 3 Q-22 -3 -13 -11 M4 3 Q20 -13 21 -6 M1 2 Q-1 -8 -3 -13" fill="none"
      stroke="#efab6c" stroke-width="2.1" stroke-linecap="round"/>
    <path d="M-7 3 Q-9 -4 -2 -6 Q10 -6 10 2 Q6 8 -7 3Z" fill="#9b684a"/>
    <circle cx="-2" cy="0" r="1.4" fill="#f5c779"/><circle cx="4" cy="1" r="1.2" fill="#f5c779"/>
  </g>`;
}

function grassTuft(x: number, y: number, size: number, color: string): string {
  return `<path transform="translate(${x} ${y}) scale(${size})"
    d="M0 0 Q-3 -12 -14 -17 M0 0 Q5 -16 16 -24 M4 0 Q13 -8 22 -9 M-7 0 Q-17 -5 -20 -3"
    fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`;
}

function garden(id: string): string {
  return `
    <defs>
      ${paperDefinition(id)}
      <linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#9dcfe0"/><stop offset=".6" stop-color="#c5e0d9"/><stop offset="1" stop-color="#f3e7bc"/>
      </linearGradient>
      <linearGradient id="${id}-meadow" x2=".8" y2="1">
        <stop stop-color="#b4ce7c"/><stop offset=".56" stop-color="#bbd189"/><stop offset="1" stop-color="#91b96b"/>
      </linearGradient>
      <linearGradient id="${id}-tree" x2="1" y2=".8">
        <stop stop-color="#b58b55"/><stop offset=".48" stop-color="#aa7848"/><stop offset="1" stop-color="#84603d"/>
      </linearGradient>
      <linearGradient id="${id}-canopy" x2=".58" y2="1">
        <stop stop-color="#acd08a"/><stop offset=".5" stop-color="#87b575"/><stop offset="1" stop-color="#608e61"/>
      </linearGradient>
      <linearGradient id="${id}-path" x2=".25" y2="1">
        <stop stop-color="#ebd9ac"/><stop offset="1" stop-color="#eed4a1"/>
      </linearGradient>
      <linearGradient id="${id}-water" x1="0" y1="0" x2=".65" y2="1">
        <stop stop-color="#79becf"/><stop offset=".57" stop-color="#79bfce"/><stop offset="1" stop-color="#579fba"/>
      </linearGradient>
      <clipPath id="${id}-meadowclip"><path d="M0 342 Q183 311 377 326 Q555 306 700 332
        Q879 309 1008 327 Q1127 316 1200 342 V660H0Z"/></clipPath>
      <clipPath id="${id}-pond"><path d="M657 483 C667 457 722 435 768 429
        Q810 417 856 426 Q902 417 944 433 C1017 445 1064 469 1054 499
        C1040 535 966 560 853 565 Q791 571 729 546 Q651 532 657 483Z"/></clipPath>
      <clipPath id="${id}-canopyclip"><path d="M0 0H354
        Q377 36 365 59 Q401 68 400 103 Q416 152 374 174 Q350 223 283 211
        Q259 246 214 226 Q173 244 137 222 Q91 237 65 215 Q28 227 0 202Z"/></clipPath>
    </defs>
    <rect width="1200" height="365" fill="url(#${id}-sky)"/>
    ${brushMarks(3672, 260, [1, 1, 1195, 338], 8, "#f7edcc", .23, 2.2)}
    ${brushMarks(283, 140, [1, 1, 1195, 338], 6, "#689bb8", .09, 1.3)}

    <!-- Mackerel clouds, with dry brushed undersides. -->
    <g fill="#fff3d0">
      <path d="M403 86 Q427 65 452 78 Q463 42 497 55 Q514 42 542 61 Q561 55 575 77
        Q600 74 616 88 Q626 105 604 111 Q512 116 431 111 Q392 106 403 86Z" opacity=".94"/>
      <path d="M731 127 Q748 109 768 117 Q777 85 809 97 Q829 92 845 116 Q869 110 888 129
        Q895 144 874 148 Q808 154 747 148 Q723 143 731 127Z" opacity=".9"/>
      <path d="M1025 52 Q1038 31 1059 43 Q1079 13 1111 35 Q1129 24 1149 44 Q1179 39 1200 62
        V78 Q1115 82 1036 76 Q1018 68 1025 52Z" opacity=".86"/>
      <path d="M323 156 Q351 133 371 153 Q389 133 415 157 Q430 155 445 165 Q449 178 429 181
        Q378 185 327 180 Q312 172 323 156Z" opacity=".67"/>
    </g>
    <g fill="none" stroke="#d2dcd0" stroke-width="2.6" stroke-linecap="round" opacity=".8">
      <path d="M429 105 Q488 109 522 105 M545 109 Q580 107 601 105"/>
      <path d="M751 141 Q801 145 837 142 M850 142 873 140"/>
      <path d="M1050 73 Q1096 75 1141 71 M1156 73 1194 72"/>
    </g>

    <!-- Layered hills: the sky still shows between the rounded tops. -->
    <path d="M0 279 Q119 209 224 236 Q272 218 324 238 Q404 155 514 190
      Q577 170 628 222 Q718 197 780 228 Q881 163 954 201 Q1074 187 1200 254 V372H0Z"
      fill="#a2bd96"/>
    <path d="M0 309 Q140 256 244 271 Q353 217 466 245 Q547 234 632 275
      Q737 233 833 265 Q946 223 1048 258 Q1139 238 1200 280 V384H0Z"
      fill="#8db386"/>
    <path d="M0 328 Q153 286 279 303 Q410 270 519 312 Q671 264 804 303
      Q939 278 1047 302 Q1114 270 1200 291 V383H0Z" fill="#9ec17c"/>
    <g fill="none" stroke-linecap="round" opacity=".59">
      <path d="M309 254 Q347 228 388 228 M514 197 Q558 184 600 207 M836 215 Q869 196 901 196
        M1107 227 Q1138 223 1180 247" stroke="#c1cfa4" stroke-width="3.7"/>
      <path d="M338 294 Q387 277 414 286 M426 292 Q454 292 481 303 M660 283 Q708 269 748 286
        M1028 294 Q1071 291 1115 278 M1143 281 Q1171 279 1193 287" stroke="#c8d792" stroke-width="3.1"/>
    </g>
    <g fill="#719e75" opacity=".9">
      <path d="M420 280 Q408 262 421 248 Q421 233 439 237 Q443 215 461 227 Q482 216 489 240
        Q503 245 499 264 Q513 271 505 283Z"/>
      <path d="M1016 276 Q1006 262 1019 250 Q1022 235 1038 238 Q1050 220 1065 237
        Q1082 239 1083 256 Q1094 260 1085 278Z"/>
      <path d="M939 274 Q930 261 944 247 Q952 233 966 244 Q979 229 994 245 Q1002 257 998 274Z"/>
    </g>
    <path d="M0 342 Q183 311 377 326 Q555 306 700 332
      Q879 309 1008 327 Q1127 316 1200 342 V660H0Z" fill="url(#${id}-meadow)"/>
    <g clip-path="url(#${id}-meadowclip)">
      <path d="M0 423 Q163 347 352 367 Q496 344 581 363 Q712 325 811 366 Q1023 340 1200 376 V447
        Q1027 396 790 412 Q609 371 472 428 Q184 372 0 480Z" fill="#d6db95" opacity=".73"/>
      <path d="M0 526 Q183 476 377 509 Q494 470 666 515 Q846 482 1009 527 Q1141 489 1200 513 V660H0Z"
        fill="#8fb673" opacity=".33"/>
      <path d="M0 594 Q151 560 265 586 Q388 554 521 590 Q687 562 828 600 Q1011 562 1200 584 V660H0Z"
        fill="#8bae6a" opacity=".55"/>
      ${brushMarks(591, 460, [0, 320, 1198, 339], 7, "#dfe6a3", .35, 2.0)}
      ${brushMarks(991, 300, [0, 342, 1197, 317], 6, "#527f53", .15, 1.4)}
      ${brushMarks(256, 190, [0, 350, 1197, 309], 4, "#f4e5ae", .28, 1.8)}
    </g>

    <!-- A little fence beside the garden path. -->
    <g stroke-linecap="round" stroke-linejoin="round">
      <path d="M876 326 Q1036 318 1200 334 L1200 347 Q1033 331 876 338Z" fill="#d6b77b"/>
      <path d="M882 355 Q1029 343 1200 360 L1200 371 Q1034 354 882 367Z" fill="#c8a365"/>
      <g fill="#ead09b" stroke="#b99862" stroke-width="1.7">
        <path d="M884 370 L882 309 896 296 907 307 909 369Z"/>
        <path d="M936 369 937 304 950 290 965 305 961 368Z"/>
        <path d="M992 369 991 305 1005 292 1018 307 1018 369Z"/>
        <path d="M1049 369 1049 306 1064 293 1076 306 1075 370Z"/>
        <path d="M1106 372 1105 308 1121 295 1133 310 1131 373Z"/>
        <path d="M1163 373 1164 312 1178 300 1191 313 1191 376Z"/>
      </g>
      <path d="M891 312 894 359 M947 306 947 357 M1003 307 1002 358 M1060 307 1060 360
        M1118 308 1117 361 M1174 314 1175 363" fill="none" stroke="#f7e2b3" stroke-width="2.3"/>
    </g>
    <g fill="#789d5f">
      <path d="M1180 384 Q1178 355 1165 349 Q1177 345 1190 355 Q1183 327 1194 321 Q1198 341 1200 341 V390Z"/>
      <path d="M1096 378 Q1097 363 1081 353 Q1101 348 1108 364 Q1113 345 1128 347 Q1120 365 1116 378Z"/>
      <path d="M890 381 Q889 366 877 360 Q889 352 899 366 Q906 345 914 351 Q912 370 910 381Z"/>
    </g>

    <!-- The ochre path meanders into an open patch suitable for a little creature. -->
    <path d="M494 313 Q486 338 534 359 Q585 385 527 420
      Q457 460 440 513 Q414 570 478 660 H764 Q692 599 639 564
      Q572 512 583 469 Q588 429 628 393 Q651 364 595 340 Q553 320 553 312Z"
      fill="#d0b67f" opacity=".48"/>
    <path d="M499 313 Q488 337 539 358 Q590 383 535 420
      Q465 460 449 510 Q425 568 494 660 H747 Q677 602 626 565
      Q558 515 573 467 Q584 426 620 391 Q644 365 589 341 Q550 320 551 313Z"
      fill="url(#${id}-path)"/>
    <path d="M503 317 Q497 338 539 354 Q590 377 545 414 Q470 463 454 509 M575 464 Q571 510 627 561
      Q684 604 732 651" fill="none" stroke="#f8e7b6" stroke-width="3.4" stroke-linecap="round" opacity=".7"/>
    <path d="M471 544 Q467 574 494 608 M496 482 Q509 464 523 455 M623 399 Q606 424 598 439"
      fill="none" stroke="#c8ab78" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>
    <g fill="#bba376" stroke="#d9c596" stroke-width="1.1" opacity=".68">
      <path d="M506 342 q6 -8 13 -2 l3 4 -14 3Z"/><path d="M586 370 q8 -6 16 1 l-2 4 -12 1Z"/>
      <path d="M484 490 q7 -6 13 3 l-2 5 -11 1Z"/><path d="M560 530 q8 -10 17 -4 l3 5 -17 3Z"/>
      <path d="M648 602 q10 -8 20 2 l-4 6 -16 -1Z"/><path d="M523 608 q7 -6 14 2 l-3 5 -12 2Z"/>
      <path d="M604 645 q8 -7 17 2 l-2 6 -17 2Z"/>
    </g>

    <!-- Left tree, with broad gouache-like paint marks and a few apples. -->
    <g data-prop="tree">
      <ellipse cx="205" cy="418" rx="190" ry="31" fill="#668d62" opacity=".20"/>
      <path d="M88 422 Q122 401 139 362 Q164 301 154 244 Q144 193 126 151
        L171 129 Q197 173 204 208 Q230 164 262 146 L291 164 Q244 211 233 263 Q222 333 248 384
        Q261 407 295 421 Q254 431 232 419 Q203 431 179 419 Q145 435 115 421Z"
        fill="url(#${id}-tree)" stroke="#896a47" stroke-width="2.6"/>
      <path d="M159 164 Q174 225 181 276 Q187 335 157 393 L144 409 M183 195 Q197 261 196 315
        Q198 380 223 407 M228 248 Q221 220 249 187" fill="none" stroke="#d1a66b" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M170 258 Q173 271 170 285 M214 306 Q221 330 216 351 M191 354 Q186 374 185 389
        M239 374 Q249 398 267 408" fill="none" stroke="#7d5d3c" stroke-width="2.7" stroke-linecap="round"/>
      <path d="M181 314 Q195 286 209 311 Q221 333 203 345 Q184 353 181 333Z" fill="#865e3d" opacity=".65"/>
      <path d="M187 317 Q196 301 203 315 Q213 335 200 337 Q189 341 187 328Z" fill="#6b543a" opacity=".68"/>
      <path d="M0 0H354 Q377 36 365 59 Q401 68 400 103 Q416 152 374 174 Q350 223 283 211
        Q259 246 214 226 Q173 244 137 222 Q91 237 65 215 Q28 227 0 202Z"
        fill="url(#${id}-canopy)"/>
      <g clip-path="url(#${id}-canopyclip)">
        <g fill="#6c9b65" opacity=".84">
          <path d="M-10 127 Q3 89 49 102 Q67 68 110 90 Q148 86 166 132 Q191 145 179 189
            Q147 214 113 202 Q83 239 49 214 Q5 230 -10 200Z"/>
          <path d="M186 141 Q201 104 240 114 Q253 87 288 102 Q329 90 345 130
            Q391 123 412 164 V236H175Z"/>
        </g>
        <g fill="#a4c68a" opacity=".93">
          <path d="M-13 3 Q38 24 67 -11 H120 Q150 5 152 38 Q190 53 174 91 Q142 127 97 112
            Q82 135 40 120 Q4 128 -13 108Z"/>
          <path d="M139 -10 H263 Q294 9 279 53 Q305 69 283 103 Q261 124 222 115
            Q199 139 167 119 Q128 122 116 90 Q112 39 139 -10Z"/>
          <path d="M292 -9H381 Q390 25 356 52 Q386 80 367 112 Q351 131 307 124
            Q269 138 247 109 Q242 72 261 54 Q259 16 292 -9Z"/>
        </g>
        <g fill="#bad194" opacity=".55">
          <path d="M20 22 Q48 -6 86 22 Q119 16 128 41 Q101 64 69 59 Q37 78 15 55Z"/>
          <path d="M192 25 Q209 3 237 23 Q266 17 276 42 Q248 63 221 54 Q194 69 184 48Z"/>
          <path d="M275 74 Q300 47 332 70 Q348 65 360 88 Q338 111 312 99 Q286 109 275 94Z"/>
        </g>
        ${brushMarks(723, 450, [0, 0, 410, 244], 6, "#d6dd9d", .33, 2.1)}
        ${brushMarks(872, 295, [0, 0, 398, 239], 5, "#4d8964", .23, 1.8)}
      </g>
      <g fill="none" stroke="#b7cf91" stroke-width="3" stroke-linecap="round" opacity=".9">
        <path d="M40 120 q14 -13 30 -3 M106 83 q17 -11 33 0 M179 147 q17 -16 35 -2
          M237 73 q13 -7 24 4 M306 148 q15 -17 30 -8 M349 68 q16 0 17 11
          M87 194 q20 -10 31 -1 M223 185 q14 -12 25 -5"/>
      </g>
      <g fill="#c4d498" opacity=".79">
        <path d="M26 46 Q38 33 53 38 Q50 47 26 46Z M62 54 Q73 41 85 46 Q82 58 62 54Z
          M124 26 Q136 13 151 18 Q146 30 124 26Z M190 92 Q199 80 214 84 Q213 95 190 92Z
          M244 39 Q258 27 273 31 Q269 43 244 39Z M289 63 Q301 51 316 57 Q312 66 289 63Z
          M334 142 Q348 129 362 134 Q361 142 334 142Z M194 177 Q207 163 224 168 Q222 179 194 177Z
          M28 163 Q41 149 55 154 Q52 166 28 163Z M274 199 Q286 187 301 192 Q300 202 274 199Z"/>
      </g>
      <g fill="#57855d" opacity=".53">
        <path d="M37 67 Q50 62 56 73 Q45 79 37 67Z M133 63 Q147 55 158 66 Q149 77 133 63Z
          M197 115 Q212 110 219 119 Q209 128 197 115Z M260 83 Q273 77 282 88 Q269 96 260 83Z
          M306 167 Q318 160 330 171 Q317 180 306 167Z M88 183 Q99 173 113 181 Q105 194 88 183Z"/>
      </g>
      <g transform="translate(76 93) rotate(-14)">
        <path d="M-13 -1 Q-14 -16 -1 -16 Q6 -13 9 -17 Q23 -14 19 1 Q13 10 5 9 Q-6 14 -13 -1Z" fill="#d77852"/>
        <path d="M3 -16 Q0 -25 5 -28" fill="none" stroke="#8f6940" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M5 -22 Q12 -31 23 -24 Q14 -16 5 -22Z" fill="#547f56"/>
        <path d="M-7 -10 Q-11 -5 -7 -1" stroke="#f2b177" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      </g>
      <g transform="translate(162 148) rotate(9) scale(.9)">
        <path d="M-13 -1 Q-14 -16 -1 -16 Q6 -13 9 -17 Q23 -14 19 1 Q13 10 5 9 Q-6 14 -13 -1Z" fill="#e28d54"/>
        <path d="M3 -16 Q0 -25 5 -28" stroke="#8f6940" fill="none" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M5 -22 Q12 -31 23 -24 Q14 -16 5 -22Z" fill="#5b8b58"/>
        <path d="M-7 -10 Q-11 -5 -7 -1" stroke="#f4c378" fill="none" stroke-width="2.2" stroke-linecap="round"/>
      </g>
      <g transform="translate(304 105) rotate(12) scale(1.06)">
        <path d="M-13 -1 Q-14 -16 -1 -16 Q6 -13 9 -17 Q23 -14 19 1 Q13 10 5 9 Q-6 14 -13 -1Z" fill="#dc7751"/>
        <path d="M3 -16 Q0 -25 5 -28" stroke="#8f6940" fill="none" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M5 -22 Q12 -31 23 -24 Q14 -16 5 -22Z" fill="#557c52"/>
        <path d="M-7 -10 Q-11 -5 -7 -1" stroke="#f5c281" fill="none" stroke-width="2.2" stroke-linecap="round"/>
      </g>
      <g transform="translate(235 190) rotate(-9) scale(.8)">
        <path d="M-13 -1 Q-14 -16 -1 -16 Q6 -13 9 -17 Q23 -14 19 1 Q13 10 5 9 Q-6 14 -13 -1Z" fill="#e1a258"/>
        <path d="M3 -16 Q0 -25 5 -28" stroke="#8f6940" fill="none" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M5 -22 Q12 -31 23 -24 Q14 -16 5 -22Z" fill="#548553"/>
      </g>
    </g>

    <!-- Soft grasses and small flowers, leaving the middle path clear. -->
    <g>
      ${grassTuft(76, 423, 1.05, "#719956")}
      ${grassTuft(124, 452, .72, "#739954")}
      ${grassTuft(292, 408, .92, "#628b55")}
      ${grassTuft(309, 414, .65, "#83a15b")}
      ${grassTuft(381, 395, .73, "#7fa260")}
      ${grassTuft(422, 455, .59, "#729a5b")}
      ${grassTuft(81, 535, .84, "#6f9555")}
      ${grassTuft(206, 577, 1.2, "#6b9758")}
      ${grassTuft(347, 573, .78, "#759958")}
      ${grassTuft(411, 612, .92, "#719852")}
      ${grassTuft(862, 398, .61, "#6f9859")}
      ${grassTuft(906, 389, .7, "#6f9859")}
      ${grassTuft(1153, 429, 1.31, "#668a53")}
      ${grassTuft(1112, 541, .82, "#638b56")}
      ${grassTuft(1090, 612, 1.08, "#648954")}
      ${grassTuft(966, 616, .8, "#648b52")}
      ${grassTuft(817, 600, .91, "#648b52")}
      ${grassTuft(743, 377, .46, "#8ba467")}
      ${grassTuft(457, 351, .44, "#759e60")}
    </g>
    <g>
      ${daisy(95, 437, .57, -14, "#f9efd0", "#dda755")}
      ${daisy(119, 420, .47, 9, "#f9edd0", "#e2b35c")}
      ${poppy(144, 444, .69, 16)}
      ${daisy(308, 378, .50, -14, "#f8ecd0", "#d9a14b")}
      ${daisy(333, 388, .44, 9, "#fcdb9e", "#cd9550")}
      ${daisy(368, 367, .39, -9, "#f9f0cf", "#e2b560")}
      ${poppy(349, 405, .53, 10)}
      ${daisy(730, 354, .34, -10, "#faf0ce", "#d9ab58")}
      ${daisy(758, 359, .39, 14, "#faf0d0", "#d9aa51")}
      ${daisy(782, 368, .33, -10, "#f9d99f", "#d7a149")}
      ${daisy(950, 363, .50, -12, "#f8edc9", "#e4b05b")}
      ${poppy(982, 371, .55, 14)}
      ${daisy(1010, 363, .53, 6, "#fcdd9e", "#dda34f")}
      ${poppy(1088, 396, .77, -11)}
      ${daisy(1121, 404, .66, 8, "#f8edd0", "#d9a34a")}
    </g>

    <!-- Right page: a broad puddle for splashing, with a small painted duck. -->
    <g data-prop="puddle">
      <path d="M635 482 Q664 433 767 417 Q809 406 857 416 Q907 405 965 424
        C1038 440 1084 472 1069 506 C1051 551 970 577 850 580 Q785 588 719 561
        Q634 541 635 482Z" fill="#70985e" opacity=".56"/>
      <path d="M643 479 C655 445 719 424 766 420 Q819 409 856 420 Q907 409 952 427
        C1022 439 1074 469 1066 500 C1053 541 964 572 853 572 Q789 578 722 552
        Q642 540 643 479Z" fill="#d5caa1" stroke="#9ca777" stroke-width="2.1"/>
      <path d="M657 483 C667 457 722 435 768 429 Q810 417 856 426 Q902 417 944 433
        C1017 445 1064 469 1054 499 C1040 535 966 560 853 565
        Q791 571 729 546 Q651 532 657 483Z" fill="url(#${id}-water)" stroke="#5698ac" stroke-width="2"/>
      <g clip-path="url(#${id}-pond)">
        <path d="M635 474 Q773 430 861 443 Q980 436 1077 482 L1058 504
          Q931 476 856 485 Q760 474 635 512Z" fill="#b6d9cf" opacity=".41"/>
        <path d="M647 527 Q750 494 840 507 Q963 492 1074 531 L1070 562H644Z" fill="#609fb7" opacity=".55"/>
        ${brushMarks(942, 220, [647, 422, 419, 155], 13, "#d9ebd5", .30, 1.65)}
        ${brushMarks(197, 100, [646, 422, 420, 155], 8, "#408da9", .17, 1.35)}
        <g fill="none" stroke-linecap="round">
          <path d="M675 479 Q700 466 739 466 M678 494 Q691 489 714 490 M726 435 Q763 428 787 430
            M818 440 Q844 434 869 438 M991 462 Q1013 468 1027 477 M1004 523 Q982 531 959 537"
            stroke="#e9eed2" stroke-width="2.7" opacity=".85"/>
          <path d="M703 521 Q763 549 853 546 Q917 551 987 526 M690 517 Q757 559 851 558
            Q960 559 1027 520" stroke="#bcded3" stroke-width="3.2" opacity=".91"/>
          <path d="M769 493 Q811 485 837 490 M774 501 Q812 493 853 497
            M746 482 Q788 473 821 478 M890 532 Q924 534 949 524"
            stroke="#edf0d0" stroke-width="2.6" opacity=".8"/>
        </g>
      </g>
      <g fill="#9bb17c" stroke="#648d69" stroke-width="1.4">
        <path d="M664 506 Q650 485 662 471 Q672 487 670 506 Q684 484 694 488 Q687 503 670 511Z"/>
        <path d="M1031 456 Q1012 442 1017 429 Q1032 433 1036 454 Q1046 436 1056 439 Q1053 452 1037 461Z"/>
      </g>
      <g fill="#7da36a" stroke="#5f9164" stroke-width="1.2">
        <path d="M989 497 Q972 491 977 480 Q995 471 1012 482 L999 488 1015 495 Q1006 507 989 497Z"/>
        <path d="M734 538 Q719 529 725 519 Q742 516 754 525 L745 532 755 538 Q746 546 734 538Z"/>
      </g>
      <path d="M1000 488 987 481 M744 532 732 524" stroke="#bfd49a" stroke-width="1.4" fill="none"/>
      <g data-prop="duck" transform="translate(920 471)">
        <ellipse cx="1" cy="22" rx="48" ry="12" fill="#5c93af" opacity=".28"/>
        <g data-room-motion="duck-body">
          <path d="M-48 3 Q-27 15 -8 -2 Q5 -12 14 -6 Q31 -4 39 9 Q40 20 22 24
            Q-8 34 -33 20 Q-43 15 -48 3Z" fill="#eac163" stroke="#c3964b" stroke-width="2"/>
          <path d="M10 -5 Q-1 -16 7 -31 Q14 -47 30 -39 Q46 -33 44 -15 Q42 1 27 2 Q16 2 10 -5Z"
            fill="#efc963" stroke="#ce9f4f" stroke-width="1.7"/>
          <path d="M36 -24 Q53 -25 60 -18 Q53 -10 39 -13 Q34 -17 36 -24Z" fill="#df8952" stroke="#c17d48" stroke-width="1.2"/>
          <path d="M-20 4 Q-2 -9 15 5 Q11 17 -7 19 Q-12 18 -13 14 Q4 13 4 8Z" fill="#daaa55"/>
          <path d="M-21 2 Q-4 -8 11 3" fill="none" stroke="#f9de8a" stroke-width="2.8" stroke-linecap="round"/>
          <path d="M13 -34 Q20 -41 30 -35" fill="none" stroke="#f8e39b" stroke-width="2.5" stroke-linecap="round"/>
          <circle cx="32" cy="-27" r="3" fill="#68543a"/><circle cx="32.8" cy="-27.8" r=".9" fill="#fff5d5"/>
        </g>
        <path data-room-motion="duck-ripple" d="M-53 25 Q-31 40 10 35 Q30 35 47 27 M-64 31 Q-36 46 9 42 Q35 42 55 31"
          stroke="#d5e5d0" stroke-width="2.1" fill="none" stroke-linecap="round" opacity=".83"/>
      </g>
    </g>

    <!-- A few smooth pebbles and nearer flowers give the meadow depth. -->
    <g>
      <path d="M1038 545 Q1048 531 1064 537 Q1076 541 1073 551 Q1052 557 1038 550Z" fill="#b5b39b" stroke="#919a86" stroke-width="1.3"/>
      <path d="M1059 556 Q1070 546 1083 552 Q1092 558 1085 564 Q1069 569 1059 562Z" fill="#cbc5a5"/>
      <path d="M683 548 Q692 535 708 541 Q717 548 710 554 Q694 560 683 553Z" fill="#a6b09b" stroke="#829888" stroke-width="1.2"/>
      <path d="M715 566 Q727 555 738 559 Q746 565 739 571 Q727 575 715 571Z" fill="#c9c4a3"/>
      <path d="M292 448 Q303 432 322 438 Q337 449 327 457 Q306 464 293 456Z" fill="#aab69a" stroke="#899d85" stroke-width="1.6"/>
      <path d="M321 464 Q333 453 345 459 Q357 465 348 471 Q334 477 323 471Z" fill="#c4c5a2"/>
      <path d="M1039 545 Q1050 539 1061 540 M685 548 Q692 541 703 543 M296 450 Q305 440 319 443"
        stroke="#e2dcba" fill="none" stroke-width="2" stroke-linecap="round"/>
    </g>
    <g>
      ${poppy(43, 551, 1.08, -12)}
      ${daisy(77, 572, 1.03, 15, "#fbefcd", "#dfab55")}
      ${daisy(112, 537, .92, -7, "#f9eccb", "#dca34c")}
      ${poppy(144, 582, 1.12, 17)}
      ${daisy(187, 548, .79, -9, "#f8daa1", "#d59a4f")}
      ${daisy(209, 591, .85, 5, "#f9edcc", "#d8ac52")}
      ${daisy(270, 562, .69, -15, "#faedd0", "#dcaf60")}
      ${poppy(291, 582, .69, 7)}
      ${daisy(322, 543, .52, -5, "#fae9bf", "#daab57")}
      ${poppy(1156, 557, 1.13, 12)}
      ${daisy(1111, 583, 1.16, -11, "#fff0cd", "#dda653")}
      ${daisy(1083, 553, .78, 6, "#f9e7b6", "#d8a84d")}
      ${poppy(1030, 594, .93, -12)}
      ${daisy(980, 572, .68, 13, "#faebcf", "#dca74f")}
      ${daisy(926, 596, .65, -12, "#f9edd0", "#dda952")}
    </g>
    ${paperFinish(id)}
  `;
}

/**
 * A standalone illustration at fixed logical coordinates.
 * Pass a distinct instance ID if turning a second copy of the same room.
 */
export function roomArt(room: Room, instanceId = "page"): string {
  const safeInstanceId = instanceId.replace(/[^a-zA-Z0-9_-]/g, "-");
  const id = `ludus-${room}-${safeInstanceId}`;
  const art = room === "bedroom" ? bedroom(id) : garden(id);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}"
    width="${WIDTH}" height="${HEIGHT}" data-art-room="${room}" aria-hidden="true" focusable="false"
    preserveAspectRatio="xMidYMid meet">&#10;${idleMotion()}${art}</svg>`;
}
