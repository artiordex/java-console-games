// 파일명: experiment.ts
// 경로: studio/author/experiment.ts
// 목적: 생성된 지레와 식물 관찰 실험을 시드와 관찰 순서에 따라 SVG로 표시함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import { generate } from '../generator.js';
import { lessonVersion, type Lesson, type Trial } from '../course.js';

const MINT = '#4bedd5';
const VIOLET = '#a48aff';
const GOLD = '#ffb85e';
const TEXT = '#f4f7ff';
const MUTED = '#aeb5ce';
const PANEL = '#171a26';
const LINE = '#3a4157';

type LeverSide = '왼쪽' | '오른쪽';
type LeverObservation = { force: number; torque: number; side: LeverSide };
type LeverModel = {
  leftDistance: number;
  rightDistance: number;
  leftForce: number;
  trials: LeverObservation[];
};
type PlantObservation = { temperature: number; lightHours: number; growth: number };
type PlantModel = { days: number; plants: PlantObservation[] };

// 문항의 ID는 복제로 바뀔 수 있으므로 생성된 내용 전체를 비교해 편집된 결과는 제외함
function matchingGenerated(item: Lesson): Lesson | undefined {
  if (item.kind !== 'quiz' || item.level !== 4 || (item.subject !== 'physics' && item.subject !== 'science')) {
    return undefined;
  }
  const generated = generate(item.subject, item.level, item.seed);
  return lessonVersion({ ...item, id: generated.id }) === lessonVersion(generated) ? generated : undefined;
}

function validObservations(observed: readonly number[], trialCount: number): boolean {
  if (!Array.isArray(observed)) return false;
  const seen = new Set<number>();
  for (const index of observed) {
    if (!Number.isInteger(index) || index < 0 || index >= trialCount || seen.has(index)) return false;
    seen.add(index);
  }
  return true;
}

function parseLever(item: Lesson): LeverModel | undefined {
  const prompt = /^수평 지레에서 마찰과 막대 무게를 무시합니다\. 받침점에서 (\d+) m 떨어진 왼쪽에 아래로 (\d+) N의 힘을 가합니다\. 오른쪽 (\d+) m 지점에서 평형을 이루려면 아래로 몇 N을 가해야 하나요\?$/.exec(item.prompt);
  if (!prompt || item.trials?.length !== 3) return undefined;
  const leftDistance = Number(prompt[1]);
  const leftForce = Number(prompt[2]);
  const rightDistance = Number(prompt[3]);
  if (rightDistance <= 0 || leftDistance <= rightDistance || leftForce <= 0) return undefined;
  const trials: LeverObservation[] = [];
  for (const trial of item.trials) {
    const label = /^오른쪽에 (\d+) N$/.exec(trial.label);
    const result = /^(왼쪽|오른쪽)이 내려가요\. 오른쪽 돌림힘은 (\d+) N·m입니다\.$/.exec(trial.result);
    if (!label || !result) return undefined;
    const force = Number(label[1]), torque = Number(result[2]);
    const leftTorque = leftDistance * leftForce;
    if (force <= 0 || torque !== force * rightDistance || torque === leftTorque) return undefined;
    const side: LeverSide = torque < leftTorque ? '왼쪽' : '오른쪽';
    if (result[1] !== side) return undefined;
    trials.push({ force, torque, side });
  }
  return { leftDistance, rightDistance, leftForce, trials };
}

function parsePlant(trial: Trial, expectedLabel: string): PlantObservation | undefined {
  if (trial.label !== expectedLabel) return undefined;
  const match = /^온도 (\d+)°C, 하루 조명 (\d+)시간, 성장량 (\d+) cm$/.exec(trial.result);
  if (!match) return undefined;
  const temperature = Number(match[1]), lightHours = Number(match[2]), growth = Number(match[3]);
  if (temperature <= 0 || lightHours <= 0 || lightHours > 24 || growth <= 0 || growth > 8) return undefined;
  return { temperature, lightHours, growth };
}

function parsePlants(item: Lesson): PlantModel | undefined {
  const prompt = /^가상 실험에서 (\d+)일 동안 식물 A와 B가 자란 길이를 비교하세요\. 두 집단의 차이가 온도 때문인지 판단할 수 있나요\?$/.exec(item.prompt);
  if (!prompt || item.trials?.length !== 2) return undefined;
  const a = parsePlant(item.trials[0], '식물 A 관찰');
  const b = parsePlant(item.trials[1], '식물 B 관찰');
  if (!a || !b) return undefined;
  return { days: Number(prompt[1]), plants: [a, b] };
}

// SVG에는 검증된 수치와 내부 고정 문구만 넣음
function svg(kind: 'lever' | 'plants', accessible: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 145" role="img" aria-label="${accessible}" data-experiment="${kind}" width="500" height="145" style="display:block;width:100%;height:auto" font-family="system-ui, sans-serif" fill="${TEXT}">
  <rect x=".5" y=".5" width="499" height="144" rx="12" fill="${PANEL}" stroke="#30374b"/>${body}</svg>`;
}

function forceBlock(x: number, y: number, color: string, hidden = false): string {
  const top = y - 22;
  return `<rect x="${x - 13}" y="${top}" width="26" height="18" rx="3" fill="${hidden ? PANEL : color}" fill-opacity="${hidden ? 1 : .22}" stroke="${color}" stroke-width="1.3"${hidden ? ' stroke-dasharray="3 3"' : ''}/>
    ${hidden
      ? `<text x="${x}" y="${top + 13}" text-anchor="middle" fill="${MUTED}" font-size="11">?</text>`
      : `<path d="M${x} ${top - 12}v13m-4 -4 4 4 4 -4" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`}`;
}

function renderLever(model: LeverModel, observed: readonly number[]): string {
  const lastIndex = observed.at(-1);
  const last = lastIndex === undefined ? undefined : model.trials[lastIndex];
  const tilt = last?.side === '왼쪽' ? 'left' : last?.side === '오른쪽' ? 'right' : 'none';
  const status = last ? `${last.side}이 내려감` : '조건 선택 대기';
  // 기울기는 방향만 표현하는 모식도이며 실제 회전 각도를 계산하지 않음
  const angle = tilt === 'left' ? -7 : tilt === 'right' ? 7 : 0;
  const radians = angle * Math.PI / 180;
  const pivotX = 258, pivotY = 86, leftArm = 146;
  const rightArm = leftArm * model.rightDistance / model.leftDistance;
  const leftX = Math.round(pivotX - leftArm * Math.cos(radians));
  const leftY = Math.round(pivotY - leftArm * Math.sin(radians));
  const rightX = Math.round(pivotX + rightArm * Math.cos(radians));
  const rightY = Math.round(pivotY + rightArm * Math.sin(radians));
  return svg('lever', `지레 모식도 · ${status}`, `
    <g data-tilt="${tilt}">
      <text x="16" y="21" font-size="13" font-weight="700">지레 실험대</text>
      <text x="484" y="21" text-anchor="end" fill="${last ? GOLD : MUTED}" font-size="12" font-weight="700">${status}</text>
      <line x1="16" y1="30" x2="484" y2="30" stroke="${LINE}"/>
      <text x="16" y="50" fill="${MUTED}" font-size="11">왼쪽 힘</text>
      <text x="16" y="70" fill="${MINT}" font-size="19" font-weight="700">${model.leftForce} N</text>
      <text x="484" y="50" text-anchor="end" fill="${MUTED}" font-size="11">오른쪽 힘</text>
      <text x="484" y="70" text-anchor="end" fill="${last ? GOLD : MUTED}" font-size="19" font-weight="700">${last ? `${last.force} N` : '? N'}</text>
      ${last ? `<text x="484" y="87" text-anchor="end" fill="${TEXT}" font-size="11">${last.torque} N·m</text>` : ''}
      <text x="484" y="114" text-anchor="end" fill="${MUTED}" font-size="10">${observed.length} / ${model.trials.length} 조건 관찰</text>
      <path d="M98 115H360" stroke="${LINE}" stroke-width="2" stroke-linecap="round"/>
      <path d="M108 ${pivotY}H344" stroke="#6a728a" stroke-dasharray="3 5" stroke-opacity=".7"/>
      <path d="M${pivotX} ${pivotY}l-15 27h30Z" fill="#414961" stroke="${VIOLET}" stroke-width="1.4" stroke-linejoin="round"/>
      <line x1="${leftX}" y1="${leftY}" x2="${rightX}" y2="${rightY}" stroke="${VIOLET}" stroke-width="6" stroke-linecap="round"/>
      <circle cx="${pivotX}" cy="${pivotY}" r="4.5" fill="${TEXT}" stroke="${PANEL}" stroke-width="1.5"/>
      ${forceBlock(leftX, leftY, MINT)}
      ${forceBlock(rightX, rightY, last ? GOLD : MUTED, !last)}
      <path d="M${pivotX - leftArm} 122H${pivotX}m-146 -3v6m146 -6v6M${pivotX} 122h${rightArm}m0 -3v6" fill="none" stroke="${LINE}" stroke-width="1"/>
      <text x="${pivotX - leftArm / 2}" y="135" text-anchor="middle" fill="${MUTED}" font-size="10">${model.leftDistance} m</text>
      <text x="${pivotX + rightArm / 2}" y="135" text-anchor="middle" fill="${MUTED}" font-size="10">${model.rightDistance} m</text>
      <text x="16" y="135" fill="${MUTED}" font-size="10">기울기 모식도</text>
    </g>`);
}

function plantCard(x: number, name: 'A' | 'B', color: string, plant: PlantObservation | undefined, latest: boolean): string {
  const stemX = x + 69, base = 113;
  const top = plant ? base - plant.growth * 8 : base;
  const plantDrawing = plant
    ? `<path d="M${stemX} ${base}V${top}" stroke="${color}" stroke-width="2.5" stroke-linecap="round"/>
       <path d="M${stemX} ${top + 10}q-19 -19 -23 -6q-2 10 23 6Z M${stemX} ${top + 3}q19 -19 21 -7q1 11 -21 7Z" fill="${color}" fill-opacity=".72" stroke="${color}" stroke-width=".8"/>`
    : `<path d="M${stemX} ${base - 4}V${base - 48}" stroke="${LINE}" stroke-dasharray="3 4"/><text x="${stemX}" y="${base - 50}" text-anchor="middle" fill="${MUTED}" font-size="14">?</text>`;
  return `<g data-plant="${name}" data-observed="${plant ? 'true' : 'false'}">
    <rect x="${x}" y="33" width="232" height="100" rx="9" fill="#202434" stroke="${latest ? GOLD : LINE}" stroke-width="${latest ? 1.6 : 1}"/>
    <path d="M${x + 25} ${base}V${base - 64} M${x + 21} ${base}h7 M${x + 21} ${base - 32}h7 M${x + 21} ${base - 64}h7" fill="none" stroke="#626b84"/>
    <g fill="${MUTED}" font-size="8" text-anchor="end"><text x="${x + 18}" y="${base + 3}">0</text><text x="${x + 18}" y="${base - 29}">4</text><text x="${x + 18}" y="${base - 61}">8</text></g>
    ${plantDrawing}
    <path d="M${stemX - 17} 111h34l-5 15h-24Z" fill="${color}" fill-opacity=".24" stroke="${color}" stroke-width="1.3" stroke-linejoin="round"/><path d="M${stemX - 18} 111h36" stroke="${color}" stroke-width="2.5" stroke-linecap="round"/>
    <text x="${x + 111}" y="49" fill="${color}" font-size="11" font-weight="700">식물 ${name} · 성장량</text>
    <text x="${x + 111}" y="73" fill="${plant ? color : MUTED}" font-size="19" font-weight="700">${plant ? `${plant.growth} cm` : '? cm'}</text>
    ${plant
      ? `<text x="${x + 111}" y="91" font-size="11">온도 ${plant.temperature}°C</text><text x="${x + 111}" y="107" font-size="11">조명 ${plant.lightHours}시간</text>`
      : `<text x="${x + 111}" y="94" fill="${MUTED}" font-size="11">아직 관찰하지 않음</text>`}
    <text x="${x + 111}" y="122" fill="${latest ? GOLD : MUTED}" font-size="10">${latest ? '최근 관찰' : plant ? '관찰 완료' : '조건 선택 대기'}</text>
  </g>`;
}

function renderPlants(model: PlantModel, observed: readonly number[]): string {
  const last = observed.at(-1);
  const visible = (index: number) => observed.includes(index) ? model.plants[index] : undefined;
  return svg('plants', `식물 성장 실험 · ${observed.length}개 조건 관찰`, `
    <text x="16" y="21" font-size="13" font-weight="700">식물 성장 관찰</text>
    <text x="484" y="21" text-anchor="end" fill="${MUTED}" font-size="11">${model.days}일 · ${observed.length} / 2 조건 관찰</text>
    ${plantCard(12, 'A', MINT, visible(0), last === 0)}
    ${plantCard(256, 'B', VIOLET, visible(1), last === 1)}`);
}

export function experiment(item: Lesson, observed: readonly number[]): string {
  try {
    const generated = matchingGenerated(item);
    if (!generated?.trials || !validObservations(observed, generated.trials.length)) return '';
    if (generated.subject === 'physics') {
      const model = parseLever(generated);
      return model ? renderLever(model, observed) : '';
    }
    const model = parsePlants(generated);
    return model ? renderPlants(model, observed) : '';
  } catch {
    return '';
  }
}
