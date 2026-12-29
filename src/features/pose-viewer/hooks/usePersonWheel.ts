import { useEffect, useRef } from "react";
import type { PersonResult } from "../api/pose.contract";
interface Params {
  people: PersonResult[];
  active: number;
  onPick: (index: number) => void;
  disabled?: boolean;
}
export function usePersonWheel(
  zone: React.RefObject<HTMLElement>,
  { people, active, onPick, disabled }: Params,
) {
  const motion = useRef({ amount: 0, last: 0, moved: false, stepped: false });
  const at = people.findIndex((p) => p.index === active);

  useEffect(() => {
    const target = zone.current;
    if (!target) return;
    function wheel(event: WheelEvent) {
      if (
        disabled ||
        (event.target instanceof Element &&
          event.target.closest(".sq-catalog, input, select, [data-scroll-list]")) ||
        (event.target instanceof Element &&
          event.target.closest(".sq-catalog, input, select, [data-scroll-list]")) ||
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
  }, [zone, at, people, onPick, disabled]);
}
