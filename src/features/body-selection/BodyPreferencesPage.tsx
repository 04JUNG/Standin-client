import { useFeatureView } from "@/features/analytics/featureJourney";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { AppShell } from "@/shared/components/AppShell";
import { Button } from "@/shared/components/Button";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import {
  BODY_KIND_LABEL,
  bodyKind,
  bodyRoleLabel,
  initialBodyLook,
  type BodyKind,
} from "./bodyPanel";
import { NeutralImage, ShapeThumb } from "./LiveBodyView";
import { useBodyLooks } from "./looks";
import {
  CARD_NAME_MAX,
  cleanCardName,
  matchCard,
  useBodyCards,
  useBodyPickerVisibility,
} from "./preferences";
import { pickerIncludes } from "./pickerVisibility";
import { sameShape } from "./shapeValues";
import type { BodyCard, BodyLook } from "./contract";

/**
 * 체형 커스텀(모델 화면): 내 체형 카드 + 기본 모델(프리셋) + 새 작업의 시작 체형.
 *
 * - "+"를 누르면 체형 커스텀 편집 화면으로 간다. 조절 가능한 프리셋을 눌러도 그 체형에서 시작한다.
 * - 내 체형 카드는 여기서 이름을 바꾸고 지울 수 있다. 기본 모델(프리셋)은 바꾸거나 지울 수 없다.
 * - 저장한 카드는 후보 화면의 ‘체형 더보기’에 나온다. 새 작업은 마지막으로 고른 체형으로 시작한다.
 */
export function BodyPreferencesPage() {
  const navigate = useNavigate();
  const { prefs, catalog, looks, find, name } = useBodyLooks();
  const { cards, change, supported } = useBodyCards();
  const picker = useBodyPickerVisibility();
  useFeatureView("body_custom", supported, "exposure");
  const [kindView, setKindView] = useState<BodyKind | "all">("all");
  const [deleting, setDeleting] = useState<BodyCard | null>(null);

  const value = prefs.data;
  const kinds = (["male", "female", "child"] as const).filter((k) =>
    looks.some((l) => bodyKind(l) === k),
  );
  const presets = looks.filter((l) => kindView === "all" || bodyKind(l) === kindView);
  const last = value?.lastUsed;
  const auto = value?.mode === "auto" && !last;
  const start = auto ? undefined : last ? find(last.characterId) : initialBodyLook(looks, "male");
  const startCard =
    last && matchCard(cards, last.characterId, last.controls, start?.shape, last.cardId);
  const adjusted =
    !!last?.controls && (!start?.shape || !sameShape(start.shape, last.controls, null));
  const baseLabel = start
    ? [BODY_KIND_LABEL[bodyKind(start)], start.displayName ?? "기본형"].join(" · ")
    : last
      ? "이전 체형"
      : "남성 기본형";
  const label = auto
    ? "인물에 맞춰 자동 추천"
    : (startCard?.name ?? (adjusted ? baseLabel + " (수정됨)" : baseLabel));
  const visibility = picker.mutation;
  function visibilityToggle(kind: "card" | "preset", id: string, label: string) {
    if (!picker.supported) return undefined;
    const request = visibility.variables;
    const matchingRequest = request?.kind === kind && request.id === id ? request : undefined;
    return (
      <PickerToggle
        name={label}
        checked={pickerIncludes(value, kind, id)}
        pendingIncluded={visibility.isPending ? matchingRequest?.included : undefined}
        saveFailed={visibility.isError && !!matchingRequest}
        disabled={visibility.isPending || change.isPending}
        onChange={(included) => visibility.mutate({ kind, id, included })}
      />
    );
  }

  return (
    <AppShell title="체형 커스텀">
      <div className="mx-auto max-w-[880px] space-y-6">
        <div>
          <h2 className="text-[22px] font-bold text-text-primary">체형 커스텀</h2>
          <p className="mt-1 text-sm text-text-secondary">
            저장한 체형은 포즈 후보 화면의 ‘체형 더보기’에서 인물별로 적용할 수 있어요.
          </p>
        </div>

        {prefs.isPending && <p role="status">체형 설정을 불러오는 중…</p>}
        {prefs.isError && (
          <div role="alert" className="flex items-center gap-2">
            <p>체형 설정을 불러오지 못했습니다.</p>
            <Button variant="secondary" size="sm" onClick={() => void prefs.refetch()}>
              다시 시도
            </Button>
          </div>
        )}

        {value && (
          <section
            aria-labelledby="new-work-body-title"
            className="flex items-center gap-4 rounded-xl border border-border bg-surface-0 p-3"
          >
            {start && (
              <div className="flex h-24 w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2">
                {last?.controls ? (
                  <ShapeThumb look={start} controls={last.controls} />
                ) : (
                  <NeutralImage option={start} />
                )}
              </div>
            )}
            <div className="min-w-0">
              <h3 id="new-work-body-title" className="text-xs font-semibold text-text-secondary">
                {value.mode === "auto" && last ? "마지막으로 고른 체형" : "새 작업의 시작 체형"}
              </h3>
              <p
                className="my-1 break-words text-lg font-bold text-text-primary"
                aria-live="polite"
              >
                {label}
                {startCard && (
                  <span className="ml-2 text-sm font-normal text-text-secondary">
                    {baseLabel} 기반
                  </span>
                )}
              </p>
              <p className="text-xs text-text-secondary">
                {auto
                  ? "후보 화면에서 인물마다 체형을 바꿀 수 있어요."
                  : last && !start
                    ? "이전 체형의 모델 정보를 확인할 수 없어요. 후보 화면에서 적용된 체형을 확인하세요."
                    : last
                      ? "마지막으로 사용한 체형이에요. 후보 화면의 ‘체형 더보기’에서 바꿀 수 있어요."
                      : "다음부터는 후보 화면에서 마지막으로 고른 체형을 사용해요."}
              </p>
            </div>
          </section>
        )}

        {value && (
          <section aria-labelledby="my-bodies-title">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id="my-bodies-title" className="text-[15px] font-bold text-text-primary">
                내 체형
              </h3>
              <span className="text-[12px] text-text-secondary">
                {cards.length ? `${cards.length}장` : "아직 없어요"}
              </span>
            </div>
            {!supported && cards.length > 0 && (
              <p role="status" className="mt-1 text-[12px] text-text-secondary">
                이 버전에서는 저장한 체형의 이름을 바꾸거나 카드를 지울 수 없어요.
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-3">
              <button
                type="button"
                onClick={() => navigate("/app/models/custom")}
                aria-label="새 체형 만들기"
                className={cn(
                  "flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface-0 p-3 text-center transition-colors",
                  "hover:border-brand-coral hover:text-brand-coral",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sky",
                )}
              >
                <Plus className="h-10 w-10" aria-hidden />
                <span className="text-[14px] font-semibold">새 체형 만들기</span>
                <span className="text-[12px] text-text-secondary">
                  남성·여성 체형을 세밀하게 조절해 카드로 저장해요
                </span>
              </button>
              {cards.map((card) => (
                <CardTile
                  key={card.cardId}
                  card={card}
                  current={value.mode === "last_used" && card.cardId === startCard?.cardId}
                  look={find(card.characterId)}
                  baseName={name(card.characterId)}
                  editable={supported}
                  busy={change.isPending || picker.mutation.isPending}
                  onOpen={() => navigate(`/app/models/custom/${encodeURIComponent(card.cardId)}`)}
                  onRename={(next) =>
                    change.mutateAsync({ op: "update", cardId: card.cardId, name: next })
                  }
                  onDelete={() => setDeleting(card)}
                  pickerToggle={visibilityToggle("card", card.cardId, card.name)}
                />
              ))}
            </div>
            {change.isError && !deleting && (
              <p role="alert" className="mt-2 text-[12px] text-brand-coral">
                카드를 저장하지 못했어요. 최신 목록을 다시 불러왔으니 확인한 뒤 다시 시도해 주세요.
              </p>
            )}
          </section>
        )}

        {looks.length > 0 && (
          <section aria-labelledby="preset-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="preset-title" className="text-[15px] font-bold text-text-primary">
                기본 모델
              </h3>
              <div
                role="group"
                aria-label="기본 모델 종류"
                className="inline-flex rounded-full border border-border bg-surface-0 p-0.5"
              >
                {(["all", ...kinds] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={kindView === k}
                    onClick={() => setKindView(k)}
                    className={cn(
                      "rounded-full px-3 py-0.5 text-[12px] font-semibold transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sky",
                      kindView === k
                        ? "bg-brand-ink text-white"
                        : "text-text-secondary hover:text-text-primary",
                    )}
                  >
                    {k === "all" ? "전체" : BODY_KIND_LABEL[k]}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-1 text-[12px] text-text-secondary">
              모델을 눌러 새 체형을 만들어 보세요. 기본 모델은 그대로 유지돼요.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-3">
              {presets.map((look) => (
                <PresetTile
                  key={look.characterId}
                  look={look}
                  current={
                    value?.mode === "last_used" &&
                    !startCard &&
                    !adjusted &&
                    look.characterId === start?.characterId
                  }
                  pickerToggle={visibilityToggle(
                    "preset",
                    look.characterId,
                    look.displayName ?? "기본 체형",
                  )}
                  onCustomize={
                    look.shape
                      ? () =>
                          navigate(
                            `/app/models/custom?base=${encodeURIComponent(look.characterId)}`,
                          )
                      : undefined
                  }
                />
              ))}
            </div>
          </section>
        )}
        {(catalog.isError || catalog.data?.origin === "fallback") && (
          <p role="alert" className="text-xs text-text-secondary">
            사용 가능한 체형 목록을 확인하지 못했습니다.
          </p>
        )}
      </div>
      <ConfirmDialog
        open={!!deleting}
        title="체형 카드를 삭제할까요?"
        description={
          deleting
            ? `‘${deleting.name}’ 카드를 지웁니다. 이미 이 체형으로 고른 인물은 그대로예요.`
            : ""
        }
        confirmLabel="삭제"
        destructive
        loading={change.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          change.mutate(
            { op: "delete", cardId: deleting.cardId },
            { onSettled: () => setDeleting(null) },
          )
        }
      />
    </AppShell>
  );
}

function StartMarker() {
  return (
    <span className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-1 rounded-md bg-brand-ink px-2 py-1 text-xs font-semibold text-white">
      <Check className="h-3.5 w-3.5" aria-hidden />
      시작 체형
    </span>
  );
}

/** 내 체형 카드는 편집, 이름 변경, 삭제를 지원한다. */
function CardTile({
  current,
  card,
  look,
  baseName,
  editable,
  busy,
  onOpen,
  onRename,
  onDelete,
  pickerToggle,
}: {
  current: boolean;
  card: BodyCard;
  look?: BodyLook;
  baseName: string;
  editable: boolean;
  busy: boolean;
  onOpen(): void;
  onRename(name: string): Promise<unknown>;
  onDelete(): void;
  pickerToggle?: React.ReactNode;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const kind = look ? BODY_KIND_LABEL[bodyKind(look)] : null;
  async function commit() {
    if (renaming === null) return;
    const next = cleanCardName(renaming);
    if (!next) {
      setInvalid(true);
      return;
    }
    if (next !== card.name) {
      try {
        await onRename(next);
      } catch {
        return; // 오류는 목록 아래에 한 줄로 알린다. 입력은 그대로 둔다.
      }
    }
    setRenaming(null);
  }
  return (
    <div
      className={cn(
        "relative flex flex-col gap-2 rounded-xl border bg-surface-0 p-3",
        current ? "border-brand-ink" : "border-border",
      )}
    >
      {current && <StartMarker />}
      <button
        type="button"
        onClick={onOpen}
        disabled={!editable || !look?.shape}
        aria-label={`${card.name} 편집`}
        className={cn(
          "flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-lg bg-surface-2",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sky",
          "enabled:hover:ring-2 enabled:hover:ring-brand-sky/60 disabled:cursor-default",
        )}
      >
        {look ? (
          <ShapeThumb look={look} controls={card.controls} />
        ) : (
          <span className="p-2 text-center text-[12px] text-text-secondary">
            기준 체형을 찾을 수 없어요
          </span>
        )}
      </button>
      {renaming !== null ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            void commit();
          }}
        >
          <input
            autoFocus
            aria-label="카드 이름"
            aria-invalid={invalid || undefined}
            value={renaming}
            maxLength={CARD_NAME_MAX}
            disabled={busy}
            onChange={(e) => {
              setInvalid(false);
              setRenaming(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setRenaming(null);
            }}
            className={cn(
              "h-8 min-w-0 flex-1 rounded-md border bg-surface-0 px-2 text-[13px]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sky",
              invalid ? "border-brand-coral" : "border-border",
            )}
          />
          <IconButton type="submit" label="이름 저장" disabled={busy}>
            <Check className="h-4 w-4" aria-hidden />
          </IconButton>
          <IconButton label="이름 변경 취소" disabled={busy} onClick={() => setRenaming(null)}>
            <X className="h-4 w-4" aria-hidden />
          </IconButton>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-1">
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold text-text-primary">{card.name}</div>
            <div className="truncate text-[12px] text-text-secondary">
              {[kind, `${baseName} 기반`].filter(Boolean).join(" · ")}
            </div>
          </div>
          {editable && (
            <div className="flex shrink-0 items-center">
              <IconButton
                label={`${card.name} 이름 변경`}
                disabled={busy}
                onClick={() => setRenaming(card.name)}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden />
              </IconButton>
              <IconButton label={`${card.name} 삭제`} disabled={busy} onClick={onDelete}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </IconButton>
            </div>
          )}
        </div>
      )}
      {pickerToggle}
    </div>
  );
}

/** 기본 모델은 유지하고, 선택창에 표시할지는 별도로 정한다. */
function PresetTile({
  current,
  look,
  onCustomize,
  pickerToggle,
}: {
  current: boolean;
  look: BodyLook;
  onCustomize?: () => void;
  pickerToggle?: React.ReactNode;
}) {
  const kind = BODY_KIND_LABEL[bodyKind(look)];
  const body = (
    <>
      <span className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-lg bg-surface-2">
        <NeutralImage option={look} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[14px] font-semibold text-text-primary">
          {look.displayName ?? "기본 체형"}
        </span>
        {bodyRoleLabel(look) && (
          <span className="text-[11px] font-semibold text-brand-coral">{bodyRoleLabel(look)}</span>
        )}
        <span className="text-[12px] text-text-secondary">
          {kind} · {onCustomize ? "눌러서 커스텀" : "고정 체형"}
        </span>
      </span>
    </>
  );
  const box = "relative flex flex-col gap-2 rounded-xl border bg-surface-0 p-3 text-left";
  return (
    <div
      className={cn(
        box,
        current ? "border-brand-ink" : "border-border",
        onCustomize && "transition-colors hover:border-brand-sky/60",
      )}
    >
      {current && <StartMarker />}
      {onCustomize ? (
        <button
          type="button"
          onClick={onCustomize}
          className={cn(
            "flex flex-col gap-2 text-left",
            "transition-colors hover:border-brand-sky/60",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sky",
          )}
        >
          {body}
        </button>
      ) : (
        <div className="flex flex-col gap-2">{body}</div>
      )}
      {pickerToggle}
    </div>
  );
}

function PickerToggle({
  name,
  checked,
  pendingIncluded,
  saveFailed,
  disabled,
  onChange,
}: {
  name: string;
  checked: boolean;
  pendingIncluded?: boolean;
  saveFailed: boolean;
  disabled: boolean;
  onChange(included: boolean): void;
}) {
  return (
    <div className="mt-auto min-h-9 border-t border-border pt-2 text-xs text-text-secondary">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={pendingIncluded ?? checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          aria-label={`${name} 체형 더보기에 표시`}
          className="h-4 w-4 shrink-0 accent-brand-coral"
        />
        체형 더보기에 표시
      </label>
      {pendingIncluded !== undefined && (
        <p role="status" className="mt-1">
          저장 중…
        </p>
      )}
      {saveFailed && (
        <p role="alert" className="mt-1 text-brand-coral">
          표시 설정을 저장하지 못했어요. 다시 시도해 주세요.
        </p>
      )}
    </div>
  );
}

function IconButton({
  label,
  children,
  type = "button",
  ...rest
}: {
  label: string;
  children: React.ReactNode;
  type?: "button" | "submit";
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      {...rest}
      className={cn(
        "inline-flex h-7 w-7 items-center justify-center rounded-md text-text-secondary transition-colors",
        "hover:bg-surface-2 hover:text-text-primary",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sky",
        "disabled:cursor-not-allowed disabled:opacity-40",
      )}
    >
      {children}
    </button>
  );
}
