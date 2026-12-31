// studio/toy/hamster.ts · 색연필 선으로 그린 햄스터 밑그림
import type { Stroke } from './model.js';

// Ordinary editable strokes, just like a child's drawing. There is no image
// recognition step, and no separate path for rendering the suggested friend.
export function hamster(): Stroke[] {
  const ink: Stroke[] = [];
  const cocoa = '#73442e', caramel = '#e9a457', milk = '#fff2d5';
  const pink = '#fb9789', eyes = '#412f29';
  function line(color: string, width: number, ...points: number[][]) {
    ink.push({ color, width, points: points.map(([x, y]) => ({ x, y })) });
  }
  function oval(color: string, width: number, cx: number, cy: number, rx: number, ry: number) {
    const points = Array.from({ length: 49 }, (_, index) => {
      const t = index * Math.PI / 24;
      return [Math.round(cx + rx * Math.cos(t)), Math.round(cy + ry * Math.sin(t))];
    });
    line(color, width, ...points);
  }
  function fill(color: string, cx: number, cy: number, rx: number, ry: number) {
    const half = Math.min(18, rx, ry);
    for (let offset = half; offset < Math.max(rx, ry) + half; offset += 1.65 * half) {
      oval(color, half * 2, cx, cy, Math.max(0, rx - offset), Math.max(0, ry - offset));
    }
  }
  for (const x of [107, 289]) {
    fill(caramel, x, 102, 43, 41);
    oval(cocoa, 9, x, 102, 43, 41);
    fill(pink, x, 104, 24, 22);
  }
  for (const x of [140, 260]) {
    fill(pink, x, 317, 27, 14);
    oval(cocoa, 8, x, 317, 27, 14);
  }
  fill(caramel, 200, 206, 136, 112);
  oval(cocoa, 10, 200, 206, 136, 112);
  fill(milk, 200, 252, 89, 60);
  for (const x of [147, 253]) {
    line(eyes, 20, [x, 172], [x, 180]);
    line('#ffffff', 6, [x - 3, 169]);
    line(pink, 17, [x < 200 ? 100 : 282, 204], [x < 200 ? 118 : 300, 201]);
  }
  line(cocoa, 7, [178, 206], [181, 212], [190, 214], [200, 206], [209, 214], [218, 212], [222, 206]);
  line(eyes, 10, [194, 195], [206, 195], [200, 201], [194, 195]);
  line(cocoa, 8, [121, 243], [132, 255], [146, 261], [154, 257], [155, 249], [144, 239]);
  line(cocoa, 8, [279, 243], [268, 255], [254, 261], [246, 257], [245, 249], [256, 239]);
  line('#fff2c5', 8, [164, 124], [174, 118], [186, 116]);
  return ink;
}
