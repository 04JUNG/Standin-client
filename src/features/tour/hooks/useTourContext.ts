import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import type { TourContext } from "../lib/resolveActiveStep";
import type { AnchorSnapshot } from "./useAnchorSnapshot";

/** 라우트와 앱 상태를 스텝 술어가 읽는 형태로 모은다. */
export function useTourContext(snapshot: AnchorSnapshot): TourContext {
  const { pathname } = useLocation();
  return useMemo(
    () => ({
      pathname,
      hasAnchor: (id) => snapshot.has(id),
      isAnchorEnabled: (id) => snapshot.get(id)?.enabled ?? false,
    }),
    [pathname, snapshot],
  );
}
