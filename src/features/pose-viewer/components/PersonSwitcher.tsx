import { useRevealSelection } from "@/shared/hooks/useRevealSelection";
import { tourAnchor } from "@/shared/lib/tourAnchor";
import { useEffect, useRef } from "react";
import { Check, Mouse } from "lucide-react";
import type { PersonResult } from "../api/pose.contract";

type Props = {
  people: PersonResult[];
  active: number;
  selected: Record<number, string>;
  excluded: Record<number, string | null>;
  onPick(index: number): void;
};

/** 휠은 이 줄에서만 인물을 바꾼다. 포즈 선택과 내보내기 포함 여부는 그대로 둔다. */
export function PersonSwitcher({ people, active, selected, excluded, onPick }: Props) {
  const row = useRevealSelection(active);
  const zone = useRef<HTMLDivElement>(null);
  const motion = useRef({ amount: 0, last: 0, stepped: 0 });
  const at = people.findIndex((p) => p.index === active);

  useEffect(() => {
    const target = zone.current;
    if (!target) return;
    function wheel(event: WheelEvent) {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !event.deltaY ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
      )
        return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 80 : 1);
      const next = people[at + Math.sign(delta)];
      // 양 끝에서는 원래 페이지를 계속 스크롤할 수 있다.
      if (!next) return;
      event.preventDefault();
      const now = performance.now();
      const m = motion.current;
      if (now - m.last > 180 || Math.sign(m.amount) !== Math.sign(delta)) m.amount = 0;
      m.last = now;
      // 트랙패드의 작은 떨림과 관성 이벤트를 걸러낸다.
      if (m.stepped && now - m.stepped < 160 && Math.abs(delta) < 80) return;
      m.amount += delta;
      if (Math.abs(m.amount) < 36) return;
      m.amount = 0;
      m.stepped = now;
      onPick(next.index);
    }
    target.addEventListener("wheel", wheel, { passive: false });
    return () => target.removeEventListener("wheel", wheel);
  }, [at, people, onPick]);

  return (
    <div
      ref={zone}
      {...tourAnchor("jobs.switcher")}
      className="flex min-w-0 flex-1 flex-col gap-1.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
        <strong aria-live="polite" className="text-text-primary">
          인물 {active + 1} · 총 {people.length}명
        </strong>
        <span className="inline-flex items-center gap-1 text-text-secondary">
          <Mouse aria-hidden className="h-3.5 w-3.5" />
          여기서 휠로 인물 전환
        </span>
      </div>
      <div
        ref={row}
        role="group"
        aria-label="인물 전환"
        className="horizontal-scroll flex min-w-0 gap-1.5 overflow-x-auto"
        onKeyDown={(e) => {
          if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          const from = Array.from(e.currentTarget.children).indexOf(e.target as Element);
          const to = e.key === "ArrowRight" ? from + 1 : e.key === "ArrowLeft" ? from - 1 : -1;
          const person = people[to];
          if (!person) return;
          e.preventDefault();
          onPick(person.index);
          (e.currentTarget.children[to] as HTMLElement).focus({ preventScroll: true });
        }}
      >
        {people.map((person) => {
          const id = person.index;
          const status =
            !person.candidates.length || person.fallbackMode === "hard"
              ? "후보 없음"
              : id in excluded
                ? "제외"
                : selected[id]
                  ? "고름"
                  : "미선택";
          return (
            <button
              type="button"
              key={id}
              aria-pressed={active === id}
              aria-label={`인물 ${id + 1} 보기 · ${status}`}
              onClick={() => onPick(id)}
              className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-sky ${active === id ? "bg-brand-ink text-white" : "bg-surface-1 text-text-primary hover:bg-surface-2"}`}
            >
              인물 {id + 1}
              {status === "고름" ? (
                <Check aria-hidden className="h-4 w-4" />
              ) : (
                status !== "미선택" && <span className="font-normal">{status}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
