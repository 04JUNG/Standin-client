import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Mouse } from "lucide-react";
import type { PersonResult } from "../api/pose.contract";
import { focusAlpha, focusScene, focusSize, pickTarget, type Scene } from "./roughFocus";

function sample(img: HTMLImageElement) {
  const size = { width: img.naturalWidth, height: img.naturalHeight };
  const { width, height } = focusSize(size);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    try {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, width, height);
      return { size, rgba: ctx.getImageData(0, 0, width, height).data };
    } catch {
      // 일부 기록의 서명 URL은 표시만 허용한다. 이때도 좌표로 전환할 수 있다.
    }
  }
  return { size };
}

function layout(scene: Scene, width: number, height: number, diameter: number) {
  const scale = Math.min(width / scene.width, height / scene.height);
  const left = (width - scene.width * scale) / 2,
    top = (height - scene.height * scale) / 2;
  const pins: { index: number; x: number; y: number }[] = [];
  const margin = diameter / 2 + 2;
  for (const { index, box, face } of scene.targets) {
    if (!face && !box) continue;
    const cx = left + (face?.x ?? box!.x + box!.width / 2) * scale;
    const cy = top + (face?.y ?? box!.y) * scale;
    const offset = (face?.radius ?? 0) * scale + margin;
    // 윗부분이 잘린 두상과 서로 가까운 얼굴은 좌우 빈자리부터 찾는다.
    for (const [dx, dy] of [
      [0, -1.15],
      [-0.85, -0.8],
      [0.85, -0.8],
      [-1, 0],
      [1, 0],
      [0, 1.15],
    ]) {
      const x = Math.max(margin, Math.min(width - margin, cx + dx * offset));
      const y = Math.max(margin, Math.min(height - margin, cy + dy * offset));
      if (pins.some((p) => Math.hypot(x - p.x, y - p.y) < diameter + 2)) continue;
      if (
        scene.targets.some(
          (t) =>
            t.face &&
            Math.hypot(x - left - t.face.x * scale, y - top - t.face.y * scale) <
              t.face.radius * scale * 0.7 + margin,
        )
      )
        continue;
      pins.push({ index, x, y });
      break;
    }
  }
  return { pins, left, top, scale };
}

export function FocusedRough({
  url,
  people,
  current,
  excluded,
  onPick,
  compact,
}: {
  url: string;
  people: PersonResult[];
  current: number;
  excluded: Readonly<Record<number, unknown>>;
  onPick: (index: number) => void;
  compact?: boolean;
}) {
  const [image, setImage] = useState<ReturnType<typeof sample>>();
  const [anonymous, setAnonymous] = useState(/^https?:/.test(url));
  const [failed, setFailed] = useState(false);
  const scene = useMemo(() => image && focusScene(people, image.size, image.rgba), [image, people]);
  const active = scene?.targets.find((t) => t.index === current);
  const kind = active?.mask
    ? "마스크 강조"
    : active?.face
      ? "얼굴 중심"
      : active?.box
        ? "인물 위치"
        : null;
  const veil = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const ctx = veil.current?.getContext("2d");
    if (!scene || !active || !ctx) return;
    const data = ctx.createImageData(scene.width, scene.height);
    data.data.fill(255);
    const alpha = focusAlpha(scene, active);
    for (let i = 0; i < alpha.length; i++) data.data[i * 4 + 3] = alpha[i];
    ctx.putImageData(data, 0, 0);
  }, [scene, active]);

  const positions =
    scene && size.width && size.height
      ? layout(scene, size.width, size.height, compact ? 24 : 32)
      : null;
  return (
    <>
      <div className="sq-line">
        <h2>원본 {kind && <small aria-live="polite">{kind}</small>}</h2>
        <span>
          <Mouse size={15} /> 휠로 인물 전환
        </span>
      </div>
      <div
        className="sq-rough sq-focus"
        role="group"
        aria-label="원본과 인물 위치"
        ref={frame}
        onClick={(e) => {
          if (!scene || !positions) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = (e.clientX - rect.left - positions.left) / positions.scale;
          const y = (e.clientY - rect.top - positions.top) / positions.scale;
          const id = pickTarget(scene, x, y, current);
          if (id !== undefined) onPick(id);
        }}
      >
        {failed ? (
          <p role="status">원본 이미지를 불러올 수 없습니다.</p>
        ) : (
          <img
            key={String(anonymous)}
            crossOrigin={anonymous ? "anonymous" : undefined}
            src={url}
            alt="분석에 사용한 원본"
            draggable={false}
            onLoad={(e) => setImage(sample(e.currentTarget))}
            onError={() => (anonymous ? setAnonymous(false) : setFailed(true))}
          />
        )}
        {scene && kind && (
          <canvas ref={veil} width={scene.width} height={scene.height} aria-hidden />
        )}
        {positions?.pins.map(({ index, x, y }) => {
          const off =
            index in excluded || people.find((p) => p.index === index)?.fallbackMode === "hard";
          return (
            <button
              type="button"
              key={index}
              style={{ left: x, top: y }}
              aria-label={`인물 ${index + 1}${off ? " · 내보내기 제외" : ""}`}
              aria-pressed={index === current}
              onClick={(e) => {
                e.stopPropagation();
                onPick(index);
              }}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
    </>
  );
}
