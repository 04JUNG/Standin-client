import { tourAnchor } from "@/shared/lib/tourAnchor";
import {
  featureAction,
  useFeatureView,
  useFeatureFailure,
  journeyExit,
} from "@/features/analytics/featureJourney";
import { messageOf } from "@/shared/api/errors";
import { transientPollError } from "@/features/pose-viewer/interactive/pollRecovery";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, RotateCcw } from "lucide-react";
import { Button } from "@/shared/components/Button";
import { Modal } from "@/shared/components/Modal";
import { HandThumbnail } from "./HandThumbnail";
import { handThumbnailKeys } from "./thumbnail";
import { useInstallationStore } from "@/features/installation/installationStore";
import type { HandsState } from "./hooks";
import { sides, type Side, type HandPreset } from "./contract";
const labels = { left: "왼손", right: "오른손" };
export function HandChips({
  state,
  personIndex,
  compact = false,
}: {
  state: HandsState;
  personIndex: number;
  compact?: boolean;
}) {
  const qc = useQueryClient();
  const owner = useInstallationStore((s) => s.credentials?.installationId ?? "");
  const [side, setSide] = useState<Side | null>(null);
  const [both, setBoth] = useState(false);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const entry = state.entries.find((e) => e.personIndex === personIndex);
  useFeatureFailure("hand_library", state.enabled ? entry?.error : null, state.jobId);
  useFeatureView(
    "hand_library",
    state.enabled && !!state.catalog && !!entry?.selection && !entry.error && !state.pending,
    "exposure",
    state.jobId,
    String(personIndex),
  );
  if (!state.enabled) return null;
  if (!entry) return null;
  if (entry.error)
    return (
      <div role="alert" className="p-2 text-[12px] text-brand-coral">
        손 선택을 불러오지 못했습니다.{" "}
        {transientPollError(entry.error) ? "잠시 후 자동으로 다시 불러옵니다. " : null}
        <button className="underline" onClick={() => void entry.retry()}>
          다시 시도
        </button>
      </div>
    );
  const selection = entry.selection,
    catalog = state.catalog;
  if (!selection || !catalog)
    return (
      <p role="status" className="p-2 text-[12px] text-text-secondary">
        손 선택을 불러오는 중…
      </p>
    );
  const presets = catalog.categories.flatMap((c) => c.presets);
  const byId = new Map(presets.map((p) => [p.id, p]));
  const status = (s: Side) =>
    selection[s] === "source_pose"
      ? "선택한 포즈의 손 모양 유지"
      : selection.changed.includes(s)
        ? "고른 손 모양"
        : selection.observation[s].source === "vlm"
          ? selection.observation[s].confidence === "low"
            ? "확인 필요"
            : "추천"
          : selection.observation[s].visible === false
            ? "기본 · 러프에서 안 보임"
            : "기본";
  const filter = query.trim().toLocaleLowerCase();
  const displayed = (
    filter
      ? presets
      : category === "all"
        ? presets
        : (catalog.categories.find((c) => c.id === category)?.presets ??
          catalog.categories[0]?.presets ??
          [])
  ).filter((p) => !filter || `${p.label} ${p.description}`.toLocaleLowerCase().includes(filter));
  const selected = (id: string) =>
    both ? sides.every((s) => selection[s] === id) : !!side && selection[side] === id;
  const recommendations = side
    ? selection.observation[side].candidates
        .map((id) => byId.get(id))
        .filter((p): p is HandPreset => !!p)
    : [];
  const suggested = !filter && !category && !both ? recommendations : [];
  const remaining = displayed.filter((p) => !suggested.includes(p));
  const presetName = (s: Side) =>
    byId.get(selection[s])?.label ?? (selection[s] === "source_pose" ? "원본 손" : selection[s]);
  const select = (id: string) => {
    if (side && !state.pending && !selected(id)) {
      featureAction("hand_library", "selected", state.jobId, { personIndex });
      state.change(selection, both ? { left: id, right: id } : { [side]: id });
    }
  };
  const tile = (p: HandPreset) => (
    <button
      type="button"
      key={p.id}
      aria-label={p.label}
      disabled={state.pending}
      aria-pressed={selected(p.id)}
      onClick={() => select(p.id)}
      className={`relative flex min-h-[136px] flex-col items-center justify-center gap-1 rounded-lg border p-2 text-[12px] text-text-primary hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-brand-sky disabled:opacity-50 ${selected(p.id) ? "border-brand-ink bg-surface-2" : "border-border"}`}
    >
      {selected(p.id) && (
        <Check aria-hidden className="absolute right-1.5 top-1.5 h-4 w-4 text-text-primary" />
      )}
      {side && <HandThumbnail preset={p} side={side} librarySha={catalog.library_sha256} large />}
      <span>{p.label}</span>
    </button>
  );
  return (
    <section
      {...tourAnchor("review.hands")}
      aria-label={`인물 ${personIndex + 1} 손 선택`}
      className={`flex flex-col gap-2 border-t border-border ${compact ? "p-2" : "p-3"}`}
    >
      <div className="flex items-center justify-between gap-2 text-[12px] text-text-secondary">
        <span>인물 {personIndex + 1}의 손 · 인물 기준</span>
        <button
          type="button"
          disabled={state.pending || !selection.changed.length}
          onClick={() => {
            featureAction("hand_library", "reset", state.jobId, { personIndex });
            state.change(selection, selection.recommended);
          }}
          className="inline-flex items-center gap-1 underline disabled:opacity-40"
        >
          <RotateCcw className="h-3 w-3" aria-hidden />
          {selection.recommended.left === "source_pose" &&
          selection.recommended.right === "source_pose"
            ? "원본 손으로 되돌리기"
            : "추천으로 되돌리기"}
        </button>
      </div>
      {selection.observation.status === "unavailable" && (
        <p className="text-[12px] text-text-secondary">손 모양을 확인하고 골라 주세요.</p>
      )}
      <div className="grid grid-cols-2 gap-2">
        {sides.map((s) => (
          <button
            type="button"
            key={s}
            disabled={state.pending}
            onClick={() => {
              featureAction("hand_library", "open", state.jobId, { personIndex });
              setSide(s);
              setBoth(false);
              setCategory("");
              setQuery("");
            }}
            className="flex min-h-[52px] items-center gap-2 rounded-lg border border-border p-2 text-left hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-brand-sky disabled:opacity-50"
          >
            {byId.get(selection[s]) && (
              <HandThumbnail
                preset={byId.get(selection[s])!}
                side={s}
                librarySha={catalog.library_sha256}
              />
            )}
            <span className="min-w-0 text-[12px] text-text-primary">
              <span className="block">
                {labels[s]} · {presetName(s)}
              </span>
              <span className="text-text-secondary">{status(s)}</span>
            </span>
          </button>
        ))}
      </div>
      {state.pending && (
        <p role="status" className="text-[12px] text-text-secondary">
          손 선택 저장 중…
        </p>
      )}
      {state.changeError && (
        <p role="alert" className="text-[12px] text-brand-coral">
          {messageOf(
            state.changeError,
            "손 선택을 저장하지 못했습니다. 현재 선택을 확인하고 다시 시도해 주세요.",
          )}
        </p>
      )}
      <Modal
        open={side !== null}
        onClose={() => {
          journeyExit("hand_library", "hand_selection", "close", state.jobId);
          setSide(null);
        }}
        title={`인물 ${personIndex + 1}의 ${both ? "양손" : side ? labels[side] : "손"} · 그림 속 인물 기준`}
        width="lg"
      >
        <div className="flex flex-col gap-3">
          <div
            role="group"
            aria-label="손 모양을 적용할 곳"
            className="sticky -top-4 z-20 grid grid-cols-3 gap-1 border-b border-border bg-surface-0 py-2"
          >
            {([...sides, "both"] as const).map((s) => {
              const active = both ? s === "both" : s === side;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={active}
                  className={`min-w-0 rounded-lg px-1 py-2 text-xs focus-visible:ring-2 focus-visible:ring-brand-sky ${active ? "bg-brand-ink text-white" : "bg-surface-1 text-text-primary hover:bg-surface-2"}`}
                  onClick={() => {
                    setBoth(s === "both");
                    if (s !== "both") setSide(s);
                  }}
                >
                  <span className="block font-semibold">{s === "both" ? "양손" : labels[s]}</span>
                  <span className="mt-1 block truncate">
                    {s === "both" ? "같은 모양" : presetName(s)}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-text-secondary">
            <span role="status">
              {state.pending
                ? "손 모양 적용 중…"
                : both
                  ? "고르면 양손에 바로 적용돼요."
                  : `고르면 ${side ? labels[side] : "손"}에 바로 적용돼요.`}
            </span>
            <button
              type="button"
              className="shrink-0 underline focus-visible:ring-2 focus-visible:ring-brand-sky"
              onClick={() =>
                void qc.refetchQueries({ queryKey: handThumbnailKeys.root(owner), type: "active" })
              }
            >
              이미지 다시 불러오기
            </button>
          </div>
          {!catalog.thumbnails_available && (
            <p role="status" className="text-[12px] text-text-secondary">
              손 이미지가 아직 준비되지 않았습니다.{" "}
              <button type="button" className="underline" onClick={() => void entry.retry()}>
                목록 다시 불러오기
              </button>
            </p>
          )}
          <label className="flex flex-col gap-1 text-[12px] text-text-secondary">
            손 모양 검색
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="컵, 주먹, 가리키기…"
              className="h-10 rounded-lg border border-border bg-surface-0 px-3 text-[14px] text-text-primary"
            />
          </label>
          {suggested.length > 0 && (
            <div>
              <p className="mb-2 text-[12px] text-text-secondary">추천 후보</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{suggested.map(tile)}</div>
            </div>
          )}
          <div aria-label="손 분류" className="flex flex-wrap gap-1">
            <button
              type="button"
              aria-pressed={category === "all"}
              onClick={() => {
                setCategory("all");
                setQuery("");
              }}
              className={`rounded px-2 py-1.5 text-[12px] focus-visible:ring-2 focus-visible:ring-brand-sky ${category === "all" ? "bg-brand-ink text-white" : "bg-surface-2 text-text-primary"}`}
            >
              전체 {presets.length}
            </button>
            {catalog.categories.map((c, i) => (
              <button
                type="button"
                key={c.id}
                aria-pressed={category === c.id || (!category && i === 0)}
                onClick={() => {
                  setCategory(c.id);
                  setQuery("");
                }}
                className={`rounded px-2 py-1.5 text-[12px] focus-visible:ring-2 focus-visible:ring-brand-sky ${category === c.id || (!category && i === 0) ? "bg-brand-ink text-brand-paper" : "bg-surface-2 text-text-primary"}`}
              >
                {c.label}
              </button>
            ))}
          </div>
          {remaining.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{remaining.map(tile)}</div>
          )}
          {!remaining.length && !suggested.length && (
            <p className="text-[12px] text-text-secondary">해당하는 손 모양이 없습니다.</p>
          )}
          {state.changeError && (
            <p role="alert" className="text-[12px] text-brand-coral">
              {messageOf(state.changeError, "선택을 저장하지 못했습니다. 다시 선택해 주세요.")}
            </p>
          )}
          <div className="sticky -bottom-4 z-10 border-t border-border bg-surface-0 py-2">
            <Button className="w-full" disabled={state.pending} onClick={() => setSide(null)}>
              {state.pending ? "저장 중…" : "완료"}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
