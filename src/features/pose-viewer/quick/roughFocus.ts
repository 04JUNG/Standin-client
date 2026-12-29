import type { PersonResult } from "../api/pose.contract";
import { cropRect, type ImageSize } from "../lib/roughCrop";

type Point = { x: number; y: number };
type Person = Pick<PersonResult, "index" | "box" | "facePoints">;
type Rect = Point & ImageSize;
type Head = Point & { radius: number };
export type Target = {
  index: number;
  box: Rect | null;
  face: Head | null;
  mask?: Uint8Array;
};
export type Scene = ImageSize & { targets: Target[] };

function inside(box: Rect, x: number, y: number) {
  return x >= box.x && y >= box.y && x <= box.x + box.width && y <= box.y + box.height;
}

function faceDistanceSquared(face: Head, x: number, y: number) {
  const dx = x - face.x,
    dy = (y - face.y) * 0.88;
  return (dx * dx + dy * dy) / (face.radius * face.radius);
}

// 좌표계가 어긋난 응답이나 얼굴 점이 거의 없는 그림에 얼굴을 추정해 그리지 않는다.
function locate(person: Person, size: ImageSize, scale: number): Target {
  const rect = cropRect(person.box, size);
  const box = rect && {
    x: rect.x * scale,
    y: rect.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
  const bounds = rect ?? { x: 0, y: 0, ...size };
  const points = person.facePoints?.filter(([x, y]) => inside(bounds, x, y));
  const result: Target = { index: person.index, box, face: null };
  if (!points || points.length < 2) return result;
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs),
    h = Math.max(...ys) - Math.min(...ys);
  const span = Math.max(w, h);
  const short = Math.min(bounds.width, bounds.height);
  if (span < 1 || span > short * 0.95) return result;
  result.face = {
    x: (Math.min(...xs) + w / 2) * scale,
    y: (Math.min(...ys) + h / 2) * scale,
    radius: Math.max(3, Math.min(short * 0.48, Math.max(span * 0.91, short * 0.16)) * scale),
  };
  return result;
}

// 축소한 원본의 연결된 선마다 한 번만 탐색한다. 다른 얼굴까지 연결된 큰 덩어리를
// 상자 경계에서 잘라내면 그럴듯한 오검출이 되므로 원본 전체에서 먼저 검사한다.
function assignInk(scene: Scene, ink: Uint8Array) {
  const { width, height, targets } = scene;
  const queue = new Int32Array(ink.length);
  const stats = targets.map(() => ({
    total: 0,
    kept: 0,
    top: height,
    bottom: 0,
    left: width,
    right: 0,
    nearFace: false,
  }));
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start]) continue;
    let count = 1;
    queue[0] = start;
    ink[start] = 0;
    for (let i = 0; i < count; i++) {
      const pos = queue[i],
        x = pos % width,
        y = Math.floor(pos / width);
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
          const next = row * width + col;
          if (ink[next]) {
            ink[next] = 0;
            queue[count++] = next;
          }
        }
      }
    }
    if (count < 3) continue;
    const owners: number[] = [];
    let faces = 0;
    let faceIndex = -1;
    targets.forEach(({ box, face }, j) => {
      let hits = 0,
        near = 0;
      for (let i = 0; i < count; i++) {
        const x = queue[i] % width,
          y = Math.floor(queue[i] / width);
        if (box && inside(box, x, y)) hits++;
        if (face && faceDistanceSquared(face, x, y) < 0.92 ** 2) near++;
      }
      stats[j].total += hits;
      if (hits >= count * 0.92) owners.push(j);
      if (near >= Math.min(4, count * 0.3)) {
        faces++;
        faceIndex = j;
      }
    });
    if (faces > 1) continue;
    const owner = faces === 1 ? faceIndex : owners[0];
    if (!owners.includes(owner) || (!faces && owners.length !== 1)) continue;
    const target = targets[owner],
      s = stats[owner];
    const mask = (target.mask ??= new Uint8Array(ink.length));
    s.nearFace ||= faces === 1;
    s.kept += count;
    for (let i = 0; i < count; i++) {
      const pos = queue[i],
        x = pos % width,
        y = Math.floor(pos / width);
      mask[pos] = 1;
      s.top = Math.min(s.top, y);
      s.bottom = Math.max(s.bottom, y);
      s.left = Math.min(s.left, x);
      s.right = Math.max(s.right, x);
    }
  }
  targets.forEach((target, i) => {
    const { box, face } = target,
      s = stats[i];
    if (
      !box ||
      (face && !s.nearFace) ||
      s.kept < Math.max(16, s.total * 0.74) ||
      s.kept > box.width * box.height * 0.76 ||
      s.bottom - s.top < box.height * 0.5 ||
      s.right - s.left < box.width * 0.3
    )
      delete target.mask;
  });
}

export function focusSize(size: ImageSize) {
  const scale = Math.min(1, 288 / Math.max(size.width, size.height));
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
    scale,
  };
}

export function focusScene(people: Person[], size: ImageSize, rgba?: Uint8ClampedArray): Scene {
  const { width, height, scale } = focusSize(size);
  const targets = people.map((person) => locate(person, size, scale));
  const scene = { width, height, targets };
  if (rgba && rgba.length === width * height * 4) {
    const ink = new Uint8Array(width * height);
    const rows = new Uint16Array(height),
      cols = new Uint16Array(width);
    for (let i = 0; i < ink.length; i++) {
      const j = i * 4;
      // 투명 배경은 흰 종이와 동일하게 취급한다.
      if ((255 - Math.min(rgba[j], rgba[j + 1], rgba[j + 2])) * rgba[j + 3] > 18 * 255) {
        ink[i] = 1;
        rows[Math.floor(i / width)]++;
        cols[i % width]++;
      }
    }
    // 컷 테두리를 따라 서로 다른 인물의 선이 하나로 이어지는 것을 막는다.
    for (let i = 0; i < ink.length; i++) {
      if (rows[Math.floor(i / width)] >= width * 0.96 || cols[i % width] >= height * 0.96)
        ink[i] = 0;
    }
    assignInk(scene, ink);
  }
  return scene;
}

// 얼굴을 직접 누르면 그 사람을 우선하고, 선이 없는 겹친 부분은 같은 자리에서 순환한다.
export function pickTarget(scene: Scene, x: number, y: number, current: number) {
  if (x < 0 || x >= scene.width || y < 0 || y >= scene.height) return;
  const distance = (t: Target) => (t.face ? faceDistanceSquared(t.face, x, y) : Infinity);
  const near = scene.targets
    .filter((t) => distance(t) <= 1)
    .sort((a, b) => distance(a) - distance(b));
  if (near.length) return near[0].index;
  const pos = Math.floor(y) * scene.width + Math.floor(x);
  const hit = scene.targets.find((t) => t.mask?.[pos]);
  if (hit) return hit.index;
  const boxes = scene.targets.filter((t) => t.box && inside(t.box, x, y));
  if (!boxes.length) return;
  return boxes[(boxes.findIndex((t) => t.index === current) + 1) % boxes.length]?.index;
}

function ramp(a: number, b: number, value: number) {
  const k = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

// 세 번의 분리형 상자 흐림을 알파에만 적용한다. 클릭 판정과 원본 선의 해상도는 유지한다.
function soften(data: Float32Array, w: number, h: number, radius: number) {
  const temp = new Float32Array(w * h);
  function pass(
    src: Float32Array,
    dst: Float32Array,
    count: number,
    len: number,
    stride: number,
    step: number,
  ) {
    for (let l = 0; l < count; l++) {
      const offset = l * step;
      let sum = 0;
      for (let k = -radius; k <= radius; k++)
        sum += src[offset + Math.min(len - 1, Math.max(0, k)) * stride];
      for (let x = 0; x < len; x++) {
        dst[offset + x * stride] = sum / (radius * 2 + 1);
        sum +=
          src[offset + Math.min(len - 1, x + radius + 1) * stride] -
          src[offset + Math.max(0, x - radius) * stride];
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    pass(data, temp, h, w, 1, w);
    pass(temp, data, w, h, w, 1);
  }
}

export function focusAlpha(scene: Scene, active: Target) {
  const { width, height } = scene;
  const { mask, face, box } = active;
  const field = new Float32Array(width * height);
  if (mask) {
    field.set(mask);
    soften(field, width, height, Math.min(9, Math.max(2, Math.round((face?.radius ?? 12) * 0.29))));
  }
  const others = scene.targets.flatMap((t) => (t !== active && t.face ? [t.face] : []));
  const alpha = new Uint8ClampedArray(field.length);
  for (let i = 0; i < field.length; i++) {
    const x = (i % width) + 0.5,
      y = Math.floor(i / width) + 0.5;
    let light = ramp(0.004, 0.105, field[i]);
    if (face) {
      const d = faceDistanceSquared(face, x, y);
      light = Math.max(light, 1 - ramp(0.84, mask ? 1.86 : 2.46, d));
      for (const other of others) {
        const e = faceDistanceSquared(other, x, y);
        if (e < 1.8 && e < d) light *= 1 - (1 - ramp(0.6, 1.8, e)) * ramp(0, 0.74, d - e);
      }
    } else if (!mask && box) {
      const dx = (x - box.x) / box.width - 0.5,
        dy = (y - box.y) / box.height - 0.5;
      light = 1 - ramp(0.12, 0.36, dx * dx + dy * dy);
    }
    alpha[i] = 255 * (1 - light);
  }
  return alpha;
}
