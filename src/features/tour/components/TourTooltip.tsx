import { X } from "lucide-react";
import { Button } from "@/shared/components/Button";
import type { TourStep } from "../lib/resolveActiveStep";

/** 데스크톱의 빈 사이드바 공간에서 안내해 후보, 손 선택과 다운로드 버튼을 가리지 않는다. */
export function TourTooltip({
  step,
  onFinish,
  onDismiss,
}: {
  step: TourStep;
  onFinish(): void;
  onDismiss(): void;
}) {
  return (
    <div className="pointer-events-none fixed bottom-14 left-0 top-[256px] z-[92] flex w-sidebar items-end px-3">
      <div
        role="dialog"
        aria-live="polite"
        aria-label="앱 사용법 튜토리얼"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onDismiss();
          }
        }}
        className="pointer-events-auto flex max-h-full w-full flex-col gap-2 overflow-auto rounded-xl bg-surface-0 p-3 text-text-primary"
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-xs font-semibold text-text-secondary">
            사용법 · {step.stage} / 5
          </span>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="튜토리얼 그만두기"
            title="튜토리얼 그만두기"
            className="inline-flex min-h-8 items-center gap-1 rounded-md px-1 text-xs text-text-secondary hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-brand-sky"
          >
            그만보기 <X aria-hidden className="h-3.5 w-3.5" />
          </button>
        </div>
        <h2 className="text-sm font-bold">{step.title}</h2>
        <p className="break-keep text-[13px] leading-5 text-text-secondary">{step.body}</p>
        {step.id === "saved" && (
          <Button size="sm" onClick={onFinish}>
            완료
          </Button>
        )}
        {step.terminal && (
          <Button size="sm" variant="secondary" onClick={onDismiss}>
            튜토리얼 종료
          </Button>
        )}
      </div>
    </div>
  );
}
