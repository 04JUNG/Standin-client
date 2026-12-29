import { useRef } from "react";
import { Check } from "lucide-react";
import { FocusedRough } from "./FocusedRough";
import { tourAnchor } from "@/shared/lib/tourAnchor";
import { useRevealSelection } from "@/shared/hooks/useRevealSelection";
import {
  presentationFor,
  candidatePosterOptions,
  presentationPosterOptions,
} from "../api/candidatePoster";
import { useDefaultPosePoster } from "../api/posePoster";
import { previewScope } from "../api/outputScope";
import { canRelease } from "../api/routedSearch";
import type { PersonResult, PoseCandidate } from "../api/pose.contract";
import { RoughOverview } from "../components/RoughPanel";
import type { Analysis } from "./QuickWorkspace";

export function Original({
  analysis,
  active,
  compact,
  pick,
}: {
  analysis: Analysis;
  active: number;
  compact?: boolean;
  pick: (index: number) => void;
}) {
  const { roughUrl, people, excludedPeople, selectedByPerson } = analysis;
  const drag = useRef<{ x: number; y: number }>();
  const swiped = useRef(false);
  const row = useRevealSelection(active);
  const many = people.length > 1;
  return (
    <section
      className="sq-origin"
      {...(many ? tourAnchor("jobs.switcher") : {})}
      onPointerDown={(e) => {
        swiped.current = false;
        if (!many || e.pointerType === "mouse" || !e.isPrimary) return;
        drag.current = { x: e.clientX, y: e.clientY };
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }}
      onPointerCancel={() => (drag.current = undefined)}
      onPointerUp={(e) => {
        const start = drag.current;
        drag.current = undefined;
        if (!start) return;
        const dx = e.clientX - start.x;
        if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(e.clientY - start.y)) return;
        swiped.current = true;
        const next = people[people.findIndex((p) => p.index === active) - Math.sign(dx)];
        if (next) pick(next.index);
      }}
      onClickCapture={(e) => {
        if (swiped.current && e.detail) e.stopPropagation();
        swiped.current = false;
      }}
    >
      {many ? (
        <FocusedRough
          key={roughUrl}
          url={roughUrl!}
          people={people}
          current={active}
          onPick={pick}
          excluded={excludedPeople}
          compact={compact}
        />
      ) : (
        <>
          <div className="sq-line">
            <h2>원본</h2>
          </div>
          <RoughOverview
            url={roughUrl!}
            people={people}
            current={active}
            onPick={pick}
            excluded={excludedPeople}
            className="sq-rough"
          />
        </>
      )}
      {many && (
        <div ref={row} className="sq-numbers">
          {people.map(({ index, candidates }) => {
            const off = index in excludedPeople || !candidates.some(canRelease);
            const label = off ? "제외" : selectedByPerson[index] ? "고름" : "미선택";
            return (
              <button
                key={index}
                type="button"
                aria-pressed={index === active}
                data-off={off}
                aria-label={`인물 ${index + 1} 보기 · ${label}`}
                onClick={() => pick(index)}
              >
                {index + 1}
                {selectedByPerson[index] && !off && <Check size={12} aria-hidden />}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function PoseButton({
  item,
  person,
  selected,
  preview,
  pick,
  disabled,
}: {
  item: PoseCandidate;
  person: PersonResult;
  selected: boolean;
  preview: (id?: string) => void;
  pick: () => void;
  disabled: boolean;
}) {
  const match = presentationFor(person, item);
  const poster = useDefaultPosePoster(
    match
      ? presentationPosterOptions(match, previewScope(person), false)
      : candidatePosterOptions(item),
  );
  const image = poster.data?.url || (!match ? item.thumbnailUrl : undefined);
  const retry = !image && poster.isError;
  return (
    <button
      type="button"
      aria-pressed={selected}
      data-pose-candidate
      disabled={disabled || !canRelease(item)}
      aria-label={item.rank + ". " + item.title + (retry ? " 다시 시도" : "")}
      title={item.title}
      onMouseEnter={() => preview(item.id)}
      onMouseLeave={() => preview()}
      onFocus={() => preview(item.id)}
      onBlur={() => preview()}
      onClick={() => (retry ? void poster.refetch() : pick())}
    >
      {image ? (
        <img src={image} alt="" />
      ) : (
        <span>{retry ? "다시 시도" : poster.isFetching ? "로딩 중" : item.title}</span>
      )}
      <small>
        {item.rank}
        {item.source === "generation" ? " · 생성" : item.notExactMatch ? " · 참고" : ""}
      </small>
    </button>
  );
}
