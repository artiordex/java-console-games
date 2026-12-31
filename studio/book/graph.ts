// 파일명: graph.ts
// 경로: studio/book/graph.ts
// 목적: 편집 중인 게임북의 쪽수와 선택 관계를 연결도로 표시함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import type { Book, Choice, Page } from '../gamebook.js';

type Node = {
  number: number; page?: Page; x: number; y: number; level: number;
  reachable: boolean; incoming: Link[]; outgoing: Link[];
};
type Link = { from: Node; to: Node; choice: Choice };

const NODE_WIDTH = 144;
const NODE_HEIGHT = 76;
const COLUMN = 164;
const ROW = 138;
const MARGIN = 36;

function escape(value: string | number): string {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function makeNode(number: number, page?: Page): Node {
  return {
    number, ...(page ? { page } : {}), x: 0, y: 0, level: 0,
    reachable: false, incoming: [], outgoing: [],
  };
}

function condition(choice: Choice): string {
  const parts = [];
  if (choice.requires !== undefined) parts.push(`조건 «${choice.requires}»`);
  if (choice.need !== undefined) parts.push(`${choice.need.name} ${choice.need.min} 이상`);
  return parts.join(' · ');
}

function describe(link: Link): string {
  const need = condition(link.choice);
  return `${link.from.number}쪽에서 ${link.to.number}쪽으로 · ${link.choice.label}` +
    (need ? ` · ${need}` : '') + (link.to.page ? '' : ' · 없는 쪽');
}

function place(nodes: Node[], start: Node | undefined): { width: number; height: number } {
  // 순환이 있는 원고도 시작 쪽으로부터 처음 발견한 깊이로 표시할 수 있음
  const reached: Node[] = [];
  if (start) { start.reachable = true; reached.push(start); }
  for (let index = 0; index < reached.length; index++) {
    const node = reached[index];
    for (const { to } of node.outgoing) {
      if (to.reachable) continue;
      to.reachable = true;
      to.level = node.level + 1;
      reached.push(to);
    }
  }

  // 비순환 연결은 모든 부모보다 한 층 아래 배치함
  const remaining = new Map(nodes.map(node => [node, node.incoming.length]));
  const ready = nodes.filter(node => node.incoming.length === 0);
  for (let index = 0; index < ready.length; index++) {
    const node = ready[index];
    for (const { to } of node.outgoing) {
      to.level = Math.max(to.level, node.level + 1);
      const left = remaining.get(to)! - 1;
      remaining.set(to, left);
      if (left === 0) ready.push(to);
    }
  }
  const levels: Node[][] = Array.from(
    { length: 1 + Math.max(0, ...nodes.map(node => node.level)) }, () => [],
  );
  for (const node of nodes) levels[node.level].push(node);
  const width = Math.max(340, Math.max(...levels.map(level => level.length)) * COLUMN - 20 + 2 * MARGIN);
  for (const [index, level] of levels.entries()) {
    const average = (node: Node): number => {
      const parents = node.incoming.map(link => link.from).filter(parent => parent.level < node.level);
      return parents.length ? parents.reduce((sum, parent) => sum + parent.x, 0) / parents.length : width / 2;
    };
    level.sort((a, b) => Number(b.reachable) - Number(a.reachable) || average(a) - average(b) || a.number - b.number);
    const left = (width - ((level.length - 1) * COLUMN + NODE_WIDTH)) / 2;
    for (const [column, node] of level.entries()) {
      node.x = left + column * COLUMN;
      node.y = MARGIN + index * ROW;
    }
  }
  return { width, height: 2 * MARGIN + (levels.length - 1) * ROW + NODE_HEIGHT };
}

function drawLink(link: Link, index: number, width: number): string {
  const { from, to, choice } = link;
  const port = (node: Node, links: Link[]): number =>
    node.x + 12 + (NODE_WIDTH - 24) * (links.indexOf(link) + 1) / (links.length + 1);
  const x1 = port(from, from.outgoing), x2 = port(to, to.incoming);
  const y1 = from.y + NODE_HEIGHT, y2 = to.y - 2;
  let path: string;
  if (to.level === from.level + 1) {
    const middle = (y1 + y2) / 2;
    path = `M ${x1} ${y1} C ${x1} ${middle}, ${x2} ${middle}, ${x2} ${y2}`;
  } else {
    // 여러 층을 건너거나 뒤로 돌아가는 선은 카드 바깥 여백을 따라 그림
    const lane = 8 + (index % 4) * 6;
    const side = x1 + x2 < width ? lane : width - lane;
    const offset = 10 + (index % 4) * 5;
    path = `M ${x1} ${y1} V ${y1 + offset} H ${side} V ${y2 - offset} H ${x2} V ${y2}`;
  }
  const invalid = !to.page || to.level <= from.level;
  const conditional = choice.requires !== undefined || choice.need !== undefined;
  const kind = invalid ? 'fault' : conditional ? 'conditional' : 'ordinary';
  return `<path class="${kind}" d="${path}" marker-end="url(#gb-map-${kind})"><title>${escape(describe(link))}</title></path>`;
}

function drawNode(node: Node, start: number, current: number): string {
  const style = `left:${node.x}px;top:${node.y}px`;
  if (!node.page) {
    return `<div class="gb-map-node missing" style="${style}"><strong>${escape(node.number)}쪽</strong><span>없는 쪽</span></div>`;
  }
  const page = node.page;
  const classes = ['gb-map-node'];
  if (node.number === current) classes.push('current');
  if (node.number === start) classes.push('start');
  if (page.ending !== undefined) classes.push('ending');
  if (!node.reachable) classes.push('unlinked');
  const status = [
    node.number === start ? '시작' : '',
    page.ending !== undefined ? '결말' : '',
    !node.reachable ? '미연결' : '',
  ].filter(Boolean).join(' · ');
  const title = page.title.trim() || '제목 없는 쪽';
  const summary = [`${node.number}쪽 ${title}`, status, ...node.outgoing.map(describe)].filter(Boolean).join(' / ');
  return `<button type="button" class="${classes.join(' ')}" data-jump="${escape(node.number)}" style="${style}"
    ${node.number === current ? 'aria-current="page"' : ''} aria-label="${escape(summary)}" title="${escape(summary)}">
    <span class="node-top"><strong>${escape(node.number)}쪽</strong><small>${escape(status)}</small></span>
    <span class="node-title">${escape(title)}</span>
    <span class="node-count">${node.outgoing.length ? `${node.outgoing.length}개 선택` : '선택 없음'}</span>
  </button>`;
}

export function graph(book: Book, current: number): string {
  const nodes = new Map(book.pages.map(page => [page.page, makeNode(page.page, page)]));
  const links: Link[] = [];
  for (const from of [...nodes.values()]) {
    for (const choice of from.page!.choices) {
      const to = nodes.get(choice.to) ?? makeNode(choice.to);
      nodes.set(choice.to, to);
      const link = { from, to, choice };
      links.push(link); from.outgoing.push(link); to.incoming.push(link);
    }
  }
  const items = [...nodes.values()];
  const { width, height } = place(items, nodes.get(book.start));
  const arrows = Object.entries({ ordinary: '#85978e', conditional: '#216456', fault: '#8c3032' })
    .map(([kind, color]) => `<marker id="gb-map-${kind}" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto" viewBox="0 0 7 7"><path d="M0 0 L7 3.5 L0 7 Z" fill="${color}"/></marker>`).join('');
  return `<div class="gb-map"><div class="gb-map-key">
    <span><i class="here"></i> 편집 중</span><span><i class="end"></i> 결말</span>
    <span><i class="line"></i> 연결</span><span><i class="line gated"></i> 조건부</span>
    <span><i class="line fault"></i> 되돌림·없는 쪽</span><span><i class="orphan"></i> 미연결</span>
  </div><div class="gb-map-scroll" tabindex="0" role="region" aria-label="게임북 쪽과 선택 연결도">
    <div class="gb-map-sheet" style="width:${width}px;height:${height}px">
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><defs>${arrows}</defs>
      ${links.map((link, index) => drawLink(link, index, width)).join('')}</svg>
    ${items.map(node => drawNode(node, book.start, current)).join('')}</div>
  </div><p class="gb-map-tip">쪽을 누르면 원고를 편집할 수 있어요. 연결선에 마우스를 올리면 선택 내용과 조건을 확인할 수 있어요.</p></div>`;
}

export const graphStyles = `
.gb-map{min-width:0;color:#252d32}
.gb-map-key{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:13px;margin:0 0 12px}
.gb-map-key span{display:inline-flex;align-items:center;gap:5px}
.gb-map-key i{display:inline-block;width:17px;height:13px;border-radius:3px}
.gb-map-key .here{background:#216456}.gb-map-key .end{border:2px solid #8c3032}.gb-map-key .orphan{border:1px dashed #85978e}
.gb-map-key .line{height:0;border-top:2px solid #85978e;border-radius:0}.gb-map-key .gated{border-top:2px dashed #216456}.gb-map-key .fault{border-top:2px dashed #8c3032}
.gb-map-scroll{overflow:auto;max-height:min(560px,65dvh);background:#fffaf0;border:1px solid #d6cbb8;border-radius:10px;overscroll-behavior:contain}
.gb-map-scroll:focus-visible{outline:2px solid #216456;outline-offset:2px}
.gb-map-sheet{position:relative;background:radial-gradient(#c4bba870 .8px,transparent .9px) 0 0/16px 16px;margin-inline:auto}
.gb-map-sheet svg{position:absolute;inset:0}
.gb-map-sheet svg>path{fill:none;stroke:#85978e;stroke-width:1.6}.gb-map-sheet svg>path.conditional{stroke:#216456;stroke-width:2;stroke-dasharray:6 4}.gb-map-sheet svg>path.fault{stroke:#8c3032;stroke-width:2;stroke-dasharray:4 4}
.gb-map .gb-map-node{position:absolute;display:flex;flex-direction:column;align-items:stretch;justify-content:center;gap:4px;width:${NODE_WIDTH}px;height:${NODE_HEIGHT}px;min-height:0;padding:7px 9px;text-align:left;background:#fffdf5;border:1px solid #b9c3b6;border-radius:7px;color:#252d32;box-shadow:0 2px 3px #252d3210;line-height:1.3}
.gb-map button.gb-map-node:hover,.gb-map button.gb-map-node:focus-visible{border-color:#216456;box-shadow:0 0 0 2px #21645690}
.gb-map .node-top{display:flex;justify-content:space-between;gap:4px;align-items:center;color:#216456}.gb-map .node-top strong{font-size:13px;white-space:nowrap}.gb-map .node-top small{font-size:10px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.gb-map .node-title{font-size:13px;font-weight:bold;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gb-map .node-count{font-size:10px;color:#6d766d}
.gb-map .gb-map-node.start{border:2px solid #216456}.gb-map .gb-map-node.ending{border:1.5px solid #8c3032}.gb-map .gb-map-node.ending .node-top{color:#8c3032}
.gb-map .gb-map-node.unlinked{border-style:dashed}.gb-map .gb-map-node.current{background:#216456;color:#fffaf0;border-color:#216456;box-shadow:0 0 0 3px #21645630}
.gb-map .gb-map-node.current .node-top,.gb-map .gb-map-node.current .node-count{color:#fffaf0}
.gb-map .gb-map-node.missing{border:1.5px dashed #8c3032;color:#8c3032;background:#fbebe8;font-size:13px;align-items:center}
.gb-map .gb-map-tip{margin:12px 0 0;font-size:13px;color:#6a716b}
`;
