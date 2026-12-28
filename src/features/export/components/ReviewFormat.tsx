import { Check } from "lucide-react";
import { useExportStore, type ExportFormat } from "../store/exportStore";
import { formatGuide } from "../lib/formatGuide";

export function ReviewFormat({
  jobId,
  options,
  compact,
  disabled,
}: {
  jobId: string;
  options: { format: ExportFormat; supportsFbx: boolean; fbxOnlyReason?: string };
  compact?: boolean;
  disabled?: boolean;
}) {
  const setJobFormat = useExportStore((s) => s.setJobFormat);
  const { format, supportsFbx, fbxOnlyReason } = options;
  return (
    <section className="shrink-0 space-y-1.5" aria-label="이번 작업의 저장 형식">
      <div role="group" aria-label="저장 형식" className="grid grid-cols-2 gap-2">
        {(["fbx", "bvh"] as const).map((value) => {
          const selected = format === value && !(value === "bvh" && fbxOnlyReason);
          const unavailable = value === "fbx" ? !supportsFbx : !!fbxOnlyReason;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              disabled={disabled || unavailable}
              onClick={() => setJobFormat(jobId, value)}
              className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs focus-visible:ring-2 focus-visible:ring-brand-sky disabled:cursor-not-allowed disabled:opacity-60 ${selected ? "border-brand-ink bg-brand-ink text-white" : "border-border bg-surface-0 text-text-primary enabled:hover:bg-surface-2"}`}
            >
              {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
              <strong>{value.toUpperCase()}</strong> {formatGuide[value].label}
            </button>
          );
        })}
      </div>
      <p className="break-keep text-xs leading-5 text-text-secondary" aria-live="polite">
        {!supportsFbx ? (
          fbxOnlyReason ? (
            "이 포즈는 FBX가 필요하지만 지금은 FBX를 사용할 수 없어요."
          ) : (
            "지금은 BVH로 전체 동작만 저장할 수 있어요."
          )
        ) : fbxOnlyReason ? (
          fbxOnlyReason + (format === "bvh" ? " FBX를 선택하세요." : "")
        ) : compact ? (
          formatGuide[format].description
        ) : format === "fbx" ? (
          "고른 체형과 손 모양이 포함돼요. 내 3D 인형에 동작만 적용하려면 BVH를 고르세요."
        ) : (
          <>
            {formatGuide.bvh.description}
            <br />
            {formatGuide.bvh.usage}
          </>
        )}
      </p>
    </section>
  );
}
