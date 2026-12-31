// 그림책과 게임북의 배경. 캐릭터는 같은 원본 스티커를 별도로 얹는다.
export const star = `<svg aria-hidden="true" viewBox="0 0 84 80" stroke-linejoin="round" stroke-linecap="round" stroke="#935831">
  <path d="M37 8Q42-2 49 10L57 25L75 28Q86 29 77 39L64 51L67 68Q69 79 58 74L42 66L23 74Q14 78 17 66L20 51L6 37Q-1 30 10 28L28 25Z" fill="#ffc341" stroke-width="3"/>
  <path d="M42 10L54 31L74 33L57 47L60 65L41 57L24 66L27 46L11 32L33 30Z" fill="#ffe770" stroke="none"/>
  <path d="M32 39v3M52 39v3" stroke="#593628" stroke-width="5"/><path d="M38 46q4 5 8 0" fill="none" stroke-width="2.5"/>
  <path d="M25 47h4m26 0h4" stroke="#ff9865" stroke-width="4"/>
  <path d="M35 26l5-10" stroke="white" stroke-width="4"/>
</svg>`;

const speck = '<path d="M0-12Q1-1 9 0Q1 1 0 12Q-1 1-9 0Q-1-1 0-12Z" fill="#fff9b7"/>';
const stars = [[34,60,1],[104,125,.55],[249,86,.9],[301,28,.5],[402,113,1],[197,22,.5],[63,176,.8],[383,37,.6],[163,84,.4],[272,190,.75],[43,248,.45],[342,175,1.1]]
  .map(([x,y,k]) => `<g transform="translate(${x} ${y}) scale(${k})">${speck}</g>`).join('');
const cloud = '<path d="M2 45C-9 21 22 13 36 24C43-15 99-2 99 24C119 19 142 25 135 46Q76 56 2 45Z" fill="#fff6dd" opacity=".84"/>';
const leaf = `<path d="M-64-15Q10 9 65-33Q48 12 0 12T-64-15Z" stroke="#3c7865" fill="#85ca83" stroke-width="3"/>`;
function tree(x: number, y: number, scale: number, color: string) {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M-4-6L-9-53L-34-77L-41-108L-31-149L-12-172L10-170Q36-160 42-117T15-55L7-51L6-6Z"
   fill="${color}" stroke="${color}" stroke-width="9" stroke-linejoin="round"/>
   <path d="M1 0L-2-130M1-78L23-108M-1-65L-26-95" stroke="#644d48" stroke-opacity=".56" stroke-width="7" stroke-linecap="round"/>
   <path d="M-26-133l7-11m33 22l6-13M-34-103l4-10" stroke="#fcfbac" stroke-opacity=".5" stroke-width="6" stroke-linecap="round"/></g>`;
}
const waves = `<path d="M-2 279Q142 245 244 248T442 240V390H-2Z" fill="#6dbbc4"/>
  <path d="M0 319Q97 298 240 313T445 280V380H0Z" fill="#4282a8" opacity=".7"/>
  <path d="M12 302h70m200-22h50m18-10h70m-177 44h93m40-12h50m-172 36h48m85-5h34m-232-61h70"
    stroke="#ccf2dd" stroke-width="5" opacity=".7" stroke-linecap="round"/>
  <path d="M-10 250Q217 228 263 328Q172 339 96 384H-10Z" fill="#7aaf78"/>
  <path d="M-15 277Q146 258 201 300Q92 295-3 337Z" fill="#b6d77c"/>`;
const flowers = Array.from({length: 9}, (_, i) => {
  const x = [12,41,81,119,42,173,245,304,398][i];
  return `<g transform="translate(${x} ${326+(i*47)%40}) rotate(${(i%3-1)*18})">
    <path d="M0 20V-5m0 17l-9-6m9 2l6-8" stroke="#436e59" stroke-width="3" stroke-linecap="round"/>
    <path d="M0-3Q-19-2-8-11Q-9-21 0-15Q10-21 8-11Q19-3 0-3" fill="${i%2 ? '#ff9b7c' : '#fff8d5'}"/><circle cy="-8" r="4" fill="#ffbf50"/></g>`;
}).join('');

export function landscape(scene: string, portrait: string, prefix = 'tale'): string {
  const day = ['dawn','meadow'].includes(scene);
  const water = ['pond', 'moon', 'leaf'].includes(scene);
  const sky = scene === 'sky', home = scene === 'home';
  const moon = scene === 'moon';
  const sunset = scene === 'dawn';
  return `<div class="tale-picture" data-scene="${scene}">
    <svg class="tale-land" aria-hidden="true" viewBox="0 0 440 372" preserveAspectRatio="xMidYMid slice">
      <defs><linearGradient id="${prefix}-sky" x2="0" y2="1">
        <stop stop-color="${sunset ? '#f7ab86' : day ? '#73cfcf' : '#343664'}"/>
        <stop offset="1" stop-color="${day ? '#fff5b9' : '#da97aa'}"/>
      </linearGradient></defs>
      <rect width="440" height="372" fill="url(#${prefix}-sky)"/>
      ${day ? `<circle cx="323" cy="83" r="46" fill="#ffe889"/><g transform="translate(18 45)">${cloud}</g>
        <g transform="translate(282 105) scale(.8)">${cloud}</g>` : stars +
      '<path d="M330 30A53 53 0 1 0 393 108Q318 118 330 30Z" fill="#ffe597"/>'}
      ${sky ? `<g transform="translate(47 246) scale(2.7)">${cloud}</g><g transform="translate(320 200)">${cloud}</g>` :
        `<path d="M0 214Q90 121 201 235Q339 75 440 171V372H0Z" fill="${day ? '#7ec4aa' : '#496b85'}"/>
        <path d="M0 254Q148 192 299 260Q372 205 440 203V372H0Z" fill="${day ? '#a1c970' : '#659786'}"/>
        ${tree(414,258,1.1,day?'#4c9c78':'#315c68')}${tree(18,272,.87,day?'#62b67a':'#387272')}
        ${water ? waves : `<path d="M0 302Q102 241 440 291V373H0Z" fill="${day ? '#d6df7c' : '#83b476'}"/>`}
        ${moon ? '<path d="M354 111Q368 219 201 269" fill="none" stroke="#ffe78a" stroke-width="24" opacity=".6"/>' : ''}
        ${scene === 'leaf' ? '<g transform="translate(318 281)">' + leaf + '</g>' : ''}
        ${home ? `<path d="M271 302V197L336 141L403 197V302Z" fill="#ffe6b7" stroke="#914c46" stroke-width="4"/>
        <path d="M253 205L336 115L421 205H397L336 151L279 205Z" fill="#e66950" stroke="#893d44" stroke-width="5"/>
        <rect x="305" y="206" width="60" height="55" rx="8" fill="#ffc959" stroke="#925941" stroke-width="5"/>
        <path d="M335 206v55m-30-28h60" stroke="#925941" stroke-width="4"/>` : ''}
        ${flowers}`}
      <ellipse cx="${day||sky ? 220 : 148}" cy="297" rx="76" ry="13" fill="#59402c" opacity=".19"/>
    </svg>
    <div class="tale-hero">${portrait}</div>
    ${day ? '' : `<div class="tale-star">${star}</div>`}
  </div>`;
}
