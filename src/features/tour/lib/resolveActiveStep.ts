import type { TourAnchorId, TourStepId } from "@/shared/types/tour";

export type TourContext = {
  pathname: string;
  hasAnchor(id: TourAnchorId): boolean;
  isAnchorEnabled(id: TourAnchorId): boolean;
};

export type TourStep = {
  id: TourStepId;
  stage: 1 | 2 | 3 | 4 | 5;
  anchors: readonly TourAnchorId[];
  title: string;
  body: string;
  match(ctx: TourContext): boolean;
  terminal?: boolean;
};

/** 화면과 실제 버튼 상태가 곧 진행 상태다. 뒤로 가거나 다른 입력 경로를 선택해도 그대로 따라간다. */
export function resolveActiveStep(steps: readonly TourStep[], ctx: TourContext) {
  return steps.find((step) => step.match(ctx)) ?? null;
}
