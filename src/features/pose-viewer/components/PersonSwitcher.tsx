import { useRevealSelection } from "@/shared/hooks/useRevealSelection";
import { tourAnchor } from "@/shared/lib/tourAnchor";
import { useEffect, useRef } from "react";
import { Check, Mouse } from "lucide-react";
import type { PersonResult } from "../api/pose.contract";

type Props = {
  people: PersonResult[];
  active: number;
  disabled?: boolean;
  selected: Record<number, string>;
  excluded: Record<number, string | null>;
  onPick(index: number): void;
};

/** 휠은 이 줄에서만 인물을 바꾼다. 포즈 선택과 내보내기 포함 여부는 그대로 둔다. */
export function PersonSwitcher({ people, active, selected, excluded, onPick, disabled }: Props) {
  const row = useRevealSelection(active);
  const zone = useRef<HTMLDivElement>(null);
  const motion = useRef({ amount: 0, last: 0, moved: false, stepped: false });
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const skipClick = useRef(false);
  const at = people.findIndex((p) => p.index === active);

  useEffect(() => {
    const target = zone.current;
    if (!target) return;
    function wheel(event: WheelEvent) {
      if (
        disabled ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !event.deltaY ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
      )
        return;
      const delta = event.deltaY;
      const next = people[at + Math.sign(delta)];
      const now = performance.now();
      const m = motion.current;
      // 한 번의 트랙패드 동작에 큰 신호와 작은 관성 신호가 섞여 들어온다.
      // 휠의 일반적인 한 칸(줄, 페이지, 100/120px)은 연속 입력을 허용한다.
      const discrete = event.deltaMode !== 0 || Math.abs(delta) === 100 || Math.abs(delta) === 120;
      if (now - m.last > 150 || Math.sign(m.amount) !== Math.sign(delta)) {
        m.amount = 0;
        m.moved = false;
      }
      m.last = now;
      if (m.moved && !(m.stepped && discrete)) {
        event.preventDefault();
        return;
      }
      // 양 끝에서 새로 스크롤하면 바깥 목록으로 돌려준다.
      if (!next) return;
      event.preventDefault();
      m.amount += delta;
      if (!discrete && Math.abs(m.amount) < 40) return;
      m.moved = true;
      m.stepped = discrete;
      onPick(next.index);
    }
    target.addEventListener("wheel", wheel, { passive: false });
    return () => target.removeEventListener("wheel", wheel);
  }, [at, people, onPick, disabled]);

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
          휠로 전환 · 펜은 좌우로
        </span>
      </div>
      <div
        ref={row}
        role="group"
        aria-label="인물 전환"
        className="horizontal-scroll flex min-w-0 touch-pan-y touch-pinch-zoom select-none gap-1.5 overflow-x-auto"
        onPointerDown={(e) => {
          skipClick.current = false;
          if (
            disabled ||
            !e.isPrimary ||
            e.button !== 0 ||
            (e.pointerType !== "pen" && e.pointerType !== "touch")
          )
            return;
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          // 탭은 버튼으로 그대로 전달하고, 줄 밖으로 나간 펜의 끝점도 받는다.
          (e.target as Element).setPointerCapture?.(e.pointerId);
        }}
        onPointerCancel={(e) => {
          if (drag.current?.id === e.pointerId) drag.current = null;
        }}
        onPointerUp={(e) => {
          const start = drag.current;
          if (!start || start.id !== e.pointerId) return;
          drag.current = null;
          const dx = e.clientX - start.x,
            dy = e.clientY - start.y;
          if (Math.hypot(dx, dy) < 12) return;
          skipClick.current = true;
          if (disabled || Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
          const next = people[at - Math.sign(dx)];
          if (next) onPick(next.index);
        }}
        onClickCapture={(e) => {
          if (skipClick.current && e.detail > 0) {
            e.preventDefault();
            e.stopPropagation();
          }
          skipClick.current = false;
        }}
        onKeyDown={(e) => {
          if (disabled || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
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
              disabled={disabled}
              aria-pressed={active === id}
              aria-label={`인물 ${id + 1} 보기 · ${status}`}
              onClick={() => onPick(id)}
              className={`inline-flex min-h-10 min-w-[76px] justify-center shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-sky ${active === id ? "bg-brand-ink text-white" : "bg-surface-1 text-text-primary hover:bg-surface-2"}`}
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
