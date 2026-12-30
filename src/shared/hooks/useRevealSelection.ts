import { useLayoutEffect, useRef } from "react";

/** 가로 목록 안에서만 선택을 드러낸다. 바깥 세로 스크롤과 키보드 포커스는 유지한다. */
export function useRevealSelection(key: string | number) {
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const strip = row.current;
    const current = strip?.querySelector<HTMLElement>(
      '[aria-pressed="true"],[aria-checked="true"]',
    );
    if (!strip || !current) return;
    const item = current.getBoundingClientRect();
    const view = strip.getBoundingClientRect();
    if (item.left < view.left) strip.scrollLeft += item.left - view.left;
    else if (item.right > view.right) strip.scrollLeft += item.right - view.right;
  }, [key]);
  return row;
}
