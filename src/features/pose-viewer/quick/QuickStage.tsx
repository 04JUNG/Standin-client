import { useRef, useState, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { HandThumbnail } from "@/features/hand-selection/HandThumbnail";
import { sides, type HandPreset, type Side } from "@/features/hand-selection/contract";
import type { BodyEntry } from "@/features/body-selection/hooks";
import { SelectionPreview, type PalmPoints } from "../components/SelectionPreview";
import { pickPoseSurface } from "../interactive/renderer";
import type { PersonResult } from "../api/pose.contract";
import { BodyImage } from "./Catalog";
import type { BodyChoice } from "./useBodyChoices";

import { names } from "./handNames";
export type Lens = { side: Side; preset: HandPreset } | { body: BodyChoice };

export function QuickStage({
  job,
  person,
  candidate,
  entry,
  hand,
  sha,
  lens,
  editHand,
  editBody,
}: {
  job: string;
  person: PersonResult;
  candidate?: string;
  entry?: BodyEntry;
  hand: Partial<Record<Side, HandPreset>>;
  sha?: string;
  lens?: Lens;
  editHand: (side: Side) => void;
  editBody?: () => void;
}) {
  const [palms, setPalms] = useState<PalmPoints>({});
  const [near, setNear] = useState<Side>();
  const down = useRef<{ x: number; y: number }>();
  const leftFirst = (palms.left?.x ?? 100) < (palms.right?.x ?? 0);
  const magnified = lens ?? (near && hand[near] ? { side: near, preset: hand[near] } : undefined);
  function closest(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    let distance = Math.min(55, Math.max(21, rect.height * 0.11)),
      result: Side | undefined;
    for (const side of sides) {
      const p = palms[side];
      if (!p || !hand[side]) continue;
      const d = Math.hypot(
        rect.left + (rect.width * p.x) / 100 - e.clientX,
        rect.top + (rect.height * p.y) / 100 - e.clientY,
      );
      if (d < distance) {
        distance = d;
        result = side;
      }
    }
    return result;
  }
  return (
    <div
      className="sq-stage"
      aria-label={"인물 " + (person.index + 1) + " 큰 미리보기"}
      onPointerDownCapture={(e) => {
        if (e.button === 0 && !(e.target as Element).closest("button"))
          down.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMoveCapture={(e) => {
        if ((e.target as Element).closest("button")) return;
        if (down.current && Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > 5)
          down.current = undefined;
        setNear(e.buttons ? undefined : closest(e));
      }}
      onPointerLeave={() => setNear(undefined)}
      onPointerCancel={() => {
        down.current = undefined;
        setNear(undefined);
      }}
      onPointerUpCapture={(e) => {
        const start = down.current;
        down.current = undefined;
        if (
          !start ||
          Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5 ||
          (e.target as Element).closest("button")
        )
          return;
        const side = closest(e);
        if (side) {
          editHand(side);
          return;
        }
        const mesh = e.currentTarget.querySelector<HTMLElement>('[role="application"]');
        if (
          mesh ? pickPoseSurface(mesh, e.clientX, e.clientY) : (e.target as Element).matches("img")
        )
          editBody?.();
      }}
    >
      <SelectionPreview
        job={job}
        person={person}
        selectedId={candidate}
        entry={entry}
        onPalms={(next) =>
          setPalms((prev) =>
            sides.every((s) => prev[s]?.x === next[s]?.x && prev[s]?.y === next[s]?.y)
              ? prev
              : next,
          )
        }
      />
      {sides.map((side) => {
        const p = palms[side],
          preset = hand[side];
        if (!preset) return null;
        const start = (side === "left") === leftFirst;
        const top = Math.max(11, Math.min(89, p?.y ?? (start ? 22 : 68)));
        const highlight = magnified && "side" in magnified && magnified.side === side;
        return (
          <div key={side} className="sq-marker" data-lit={highlight}>
            {p && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                <path
                  d={`M${start ? 18 : 82} ${top} L${p.x} ${p.y}`}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
            {p && <i style={{ top: p.y + "%", left: p.x + "%" }} />}
            <button
              type="button"
              data-start={start}
              style={{ top: top + "%" }}
              aria-label={names[side] + " " + preset.label + " 변경"}
              onMouseEnter={() => setNear(side)}
              onFocus={() => setNear(side)}
              onMouseLeave={() => setNear(undefined)}
              onBlur={() => setNear(undefined)}
              onClick={() => editHand(side)}
            >
              {names[side]}
              <strong>
                {!start && <ChevronLeft size={12} />}
                {preset.label}
                {start && <ChevronRight size={12} />}
              </strong>
            </button>
          </div>
        );
      })}
      {magnified && (
        <div
          className="sq-lens"
          data-top={"side" in magnified && (palms[magnified.side]?.y ?? 0) > 50}
          data-body={"body" in magnified}
          role="img"
          aria-label={
            "body" in magnified
              ? magnified.body.label
              : names[magnified.side] + " " + magnified.preset.label + " 확대"
          }
        >
          {"body" in magnified ? (
            <BodyImage item={magnified.body} />
          ) : (
            sha && (
              <HandThumbnail
                large
                side={magnified.side}
                preset={magnified.preset}
                librarySha={sha}
              />
            )
          )}
        </div>
      )}
    </div>
  );
}
