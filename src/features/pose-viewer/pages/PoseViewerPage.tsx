import { useQuickMode } from "@/features/pose-viewer/quick/useQuickMode";
import { QuickWorkspace } from "@/features/pose-viewer/quick/QuickWorkspace";
import { CandidatePreviewProvider } from "../components/CandidatePreviewContext";
import "./selectionWorkspace.css";
import { SelectionPreview } from "../components/SelectionPreview";
import { journeyExit } from "@/features/analytics/featureJourney";
import { hasPresentationCandidates } from "@/features/pose-viewer/api/presentationState";
import { SemanticSearchBar } from "@/features/semantic-search/SemanticSearchBar";
import { PosePresentationPanel } from "../components/PosePresentationPanel";
import { useExportStore } from "@/features/export/store/exportStore";
import {
  BodyCandidateCards,
  BodyChip,
  BodyExpand,
  BodyRenderStatus,
} from "@/features/body-selection/BodyCandidates";
import { useBodyPanel } from "@/features/body-selection/bodyPanel";
import { cn } from "@/shared/lib/cn";
import type { PersonResult } from "../api/pose.contract";
import { RoughOverview, RoughPanel } from "../components/RoughPanel";
import { PersonSwitcher } from "../components/PersonSwitcher";
import { PersonIndexRow } from "../components/PersonIndexRow";
import { CandidateRerunTile } from "../components/CandidateRerun";
import { useCandidateRerun } from "../hooks/useCandidateRerun";
import { usePersonScrollContinuity } from "../hooks/usePersonScrollContinuity";
import { useEffect, useState, type ReactNode } from "react";
import { useBodyOwner, type BodyEntry } from "@/features/body-selection/hooks";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ChevronLeft, Info, RotateCw } from "lucide-react";
import { AppShell } from "@/shared/components/AppShell";
import { Button } from "@/shared/components/Button";
import { useUploadStore } from "@/features/upload/store/uploadStore";
import { useAnalysisResult } from "../hooks/useAnalysisResult";
import { ShortcutKey } from "@/shared/components/ShortcutKey";
import { resolveAccelerator } from "@/shared/lib/shortcutRegistry";
import { useShortcutStore } from "@/shared/stores/shortcutStore";
import { tourAnchor } from "@/shared/lib/tourAnchor";
import { usePoseSelectionStore } from "../store/poseSelectionStore";
import { usePoseViewerShortcuts } from "../hooks/usePoseViewerShortcuts";
import { PoseCandidateCard } from "../components/PoseCandidateCard";
import { PoseSearchPending } from "../components/PoseSearchPending";
import { AnalysisResultsTransition } from "../components/AnalysisResultsTransition";
import type { AnalysisProgress } from "../lib/loadingProgress";
import { PersonFallbackNotice } from "../components/PersonFallbackNotice";
import { analysisFailure } from "../lib/analysisFailure";
import { confirmSelections } from "@/features/analytics/analyticsClient";
import { ModelSelect } from "@/features/models/components/ModelSelect";

/** 포즈 후보 뷰어(docs/03 §7). 실제 분석 진행 정보를 결과 화면으로 이어 준다. */
export function PoseViewerPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const previewOwner = useBodyOwner();
  const navigate = useNavigate();
  const draft = useUploadStore((s) => s.draft);
  const setJobId = usePoseSelectionStore((s) => s.setJobId);
  const jobCharacterId = usePoseSelectionStore((s) => s.characterId);
  const characterByPerson = usePoseSelectionStore((s) => s.characterByPerson);
  const setPersonCharacter = usePoseSelectionStore((s) => s.setPersonCharacter);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  /** 펼친 인물(서버 index). 나머지는 한 줄로 접는다. */
  const [bodyEditing, setBodyEditing] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const bindings = useShortcutStore((s) => s.bindings);

  useEffect(() => {
    if (jobId) setJobId(jobId);
  }, [jobId, setJobId]);

  // 조회·파생은 바 모드와 공유한다(뷰만 다르다).
  const analysis = useAnalysisResult(jobId, true);
  const mode = useQuickMode(analysis);
  const {
    data,
    bodies,
    isPending,
    analysisProgress,
    isError,
    error,
    restoreOnly,
    roughUrl,
    retryAnalysis,
    sourceFile,
    selectablePeople,
    includedPeople,
    pendingPeople,
    excludedPeople,
    setPersonIncluded,
    failedPeople,
    selectedByPerson,
    selectedCount,
    allSelected,
    confirmedSelections,
    selectCandidate,
  } = analysis;

  const telemetryJob = data?.jobId;
  const people = data?.people ?? [];
  const active =
    people.find((p) => p.index === activeIndex) ??
    people.find((p) => p.fallbackMode !== "hard") ??
    people[0];
  const panel = useBodyPanel(data?.jobId ?? "", active?.index ?? -1);
  const expanded =
    bodies.enabled &&
    panel.open &&
    (active?.candidates.length ?? 0) > 0 &&
    active?.fallbackMode !== "hard";
  const onRerun = useCandidateRerun(data, active);
  const continuity = usePersonScrollContinuity(data?.jobId ?? jobId ?? "", active?.index);

  usePoseViewerShortcuts({
    canConfirm: allSelected && !bodyEditing,
    onConfirm: () => void confirmAndContinue(),
  });

  if (!jobId) return <Navigate to="/app/home" replace />;

  async function confirmAndContinue() {
    if (!data || !allSelected || isConfirming || bodyEditing) return;
    setIsConfirming(true);
    setConfirmError(null);
    try {
      // 선택을 끈 인물은 싣지 않는다. 서버는 이 목록으로 확정 집합을 대체한다.
      await confirmSelections(data.jobId, confirmedSelections);
      // 저장 화면은 진입 즉시 자동 저장한다(ADR-009). 사용자가 고른 포즈와 실제 저장되는
      // 포즈가 달라질 수 있으므로 확인 단계를 사이에 둔다(ADR-010).
      if (bodies.enabled) useExportStore.getState().clearError();
      navigate(`/app/jobs/${jobId}/review`);
    } catch {
      setConfirmError("선택 결과를 저장하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setIsConfirming(false);
    }
  }

  // 기록에서 연 작업은 원본 파일이 없는 것이 정상이다 — 서버에 저장된 결과를 읽는다.
  if (!sourceFile && !restoreOnly) {
    return (
      <AppShell title="포즈 후보">
        <div className="flex h-full flex-col items-center justify-center gap-4 text-text-secondary">
          <p>분석할 그림을 찾지 못했어요. 파일을 다시 올려 주세요.</p>
          <Button
            variant="secondary"
            onClick={() => {
              journeyExit("pose_selection", "results", "home", telemetryJob);
              navigate("/app/home");
            }}
          >
            홈으로 돌아가기
          </Button>
        </div>
      </AppShell>
    );
  }

  const renderPending = (completed: boolean, capturedProgress?: AnalysisProgress | null) => (
    <div
      {...tourAnchor("jobs.pending")}
      className="flex min-h-full flex-col items-center justify-center gap-4"
    >
      <PoseSearchPending
        preview={restoreOnly ? null : draft}
        restoring={restoreOnly}
        progress={capturedProgress}
        completed={completed}
      />
      {/* 분석은 서버에서 계속 진행되고 결과는 작업 기록에서 다시 열 수 있다.
              기다리는 것 말고 할 수 있는 일이 없는 화면을 만들지 않는다. */}
      {!completed && (
        <Button
          variant="secondary"
          onClick={() => {
            journeyExit("pose_selection", "results", "home", telemetryJob);
            navigate("/app/home");
          }}
        >
          홈으로 돌아가기
        </Button>
      )}
    </div>
  );
  if (isPending) {
    return (
      <AppShell title="포즈 후보">
        <AnalysisResultsTransition
          key={jobId}
          jobKey={jobId}
          pending
          ready={false}
          enabled={!restoreOnly}
          progress={analysisProgress}
          renderPending={renderPending}
        />
      </AppShell>
    );
  }

  if (isError || !data) {
    const failure = analysisFailure(error);
    return (
      <AppShell title="포즈 후보">
        <div
          {...tourAnchor("jobs.error")}
          className="flex h-full flex-col items-center justify-center gap-4 text-text-secondary"
        >
          <p>{failure.message}</p>
          <div className="flex items-center gap-2">
            {/* 기록은 같은 job 조회만 재시도한다. live 재분석만 새 화면 job을 만든다. */}
            {failure.retryable && (
              <Button
                onClick={() => {
                  retryAnalysis(() =>
                    navigate(`/app/jobs/${crypto.randomUUID()}`, { replace: true }),
                  );
                }}
              >
                다시 시도
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                journeyExit("pose_selection", "results", "home", telemetryJob);
                navigate("/app/home");
              }}
            >
              홈으로 돌아가기
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  const largePreviewEnabled =
    !!active &&
    ((data.capabilities.selectionPreview === true &&
      bodies.enabled &&
      active.candidates.length > 0) ||
      active.candidates.some(
        (candidate) => candidate.posterUrl || candidate.interactivePreview?.asset,
      ) ||
      (data.source === "semantic" && active.candidates.length > 0 && !!active.posePresentation));

  if (data.source === "semantic")
    return (
      <AppShell title="문장 검색 결과">
        <div className={largePreviewEnabled ? "selection-workspace" : "flex flex-col gap-4 p-4"}>
          <div className="sticky -top-6 z-10 border-b border-border bg-surface-0 p-3">
            <SemanticSearchBar resultKey={data.jobId} initialQuery={data.semantic?.query ?? ""} />
          </div>
          <div className={largePreviewEnabled ? "selection-split" : undefined}>
            <div
              {...tourAnchor("jobs.candidates")}
              className={largePreviewEnabled ? "selection-list" : "flex flex-col gap-4"}
            >
              {data.people.map((person) => (
                <CandidatePreviewProvider
                  key={person.index}
                  job={data.jobId}
                  person={person}
                  presentationPosters
                  entry={bodies.entries.find((e) => e.personIndex === person.index)}
                >
                  <div className="flex flex-col gap-3">
                    {person.posePresentation ? (
                      <PosePresentationPanel
                        persistentPreview={largePreviewEnabled}
                        telemetryJob={data.jobId}
                        presentation={person.posePresentation}
                        bodyPreviewJob={
                          data.capabilities.bodyPreviews ||
                          data.capabilities.presentationBodyPreviews
                            ? data.jobId
                            : undefined
                        }
                        selection={{
                          candidates: person.candidates,
                          selected: selectedByPerson[person.index],
                          onSelect: (id) => selectCandidate(person.index, id),
                        }}
                      />
                    ) : (
                      <PersonFallbackNotice person={person} />
                    )}
                  </div>
                </CandidatePreviewProvider>
              ))}
            </div>
            {largePreviewEnabled && active && active.candidates.length > 0 && (
              <SelectionPreview
                key={`${previewOwner}:${data.jobId}:${active.index}`}
                job={data.jobId}
                person={active}
                selectedId={selectedByPerson[active.index]}
                presentationPosters
                entry={bodies.entries.find((e) => e.personIndex === active.index)}
              />
            )}
          </div>
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3",
              largePreviewEnabled
                ? "selection-footer"
                : "sticky bottom-0 border-t border-border bg-surface-0 p-3",
            )}
          >
            <p className="text-sm" aria-live="polite">
              포즈 선택 {selectedCount}/{includedPeople.length} · 저장 전 확인
            </p>
            <Button
              {...tourAnchor("jobs.confirm")}
              disabled={!allSelected || isConfirming || bodyEditing}
              loading={isConfirming}
              onClick={() => void confirmAndContinue()}
            >
              이 포즈 사용하기 ({selectedCount}/{includedPeople.length})
            </Button>
          </div>
          {confirmError && (
            <p role="alert" className="text-sm text-brand-coral">
              {confirmError}
            </p>
          )}
        </div>
      </AppShell>
    );

  const pick = (index: number) => {
    if (index === active?.index || bodyEditing) return;
    continuity.beforeSwitch(index);
    // 후보가 없어 체형을 표시하지 못하는 인물도 보기 모드는 기억한다.
    panel.setOpenForPerson(index, panel.open);
    usePoseSelectionStore.getState().setQuick({ index });
    setActiveIndex(index);
  };
  const progressText =
    includedPeople.length === 0
      ? "저장할 인물을 한 명 이상 선택해 주세요"
      : pendingPeople.length > 0
        ? `포즈를 고를 인물: ${pendingPeople.map((p) => p.index + 1).join(", ")}`
        : `선택한 인물 ${includedPeople.length}명의 포즈를 모두 골랐어요`;
  const activeNeedsPick = pendingPeople.some((person) => person.index === active?.index);
  const nextPending = !activeNeedsPick ? pendingPeople[0] : undefined;
  // 이전 인물: 인물 순서에서 지금 펼친 인물 바로 앞. 맨 앞이면 버튼을 끈다.
  const activeAt = active ? people.findIndex((p) => p.index === active.index) : -1;
  const prevPerson = activeAt > 0 ? people[activeAt - 1] : undefined;

  return (
    <AppShell
      title={mode.quick ? "포즈 선택" : "포즈 후보"}
      focusMode={mode.quick}
      headerRight={bodyEditing ? null : mode.actions}
    >
      <AnalysisResultsTransition
        key={jobId}
        jobKey={jobId}
        pending={false}
        ready
        enabled={!restoreOnly}
        fill={mode.quick || largePreviewEnabled}
        progress={analysisProgress}
        renderPending={renderPending}
      >
        {mode.quick ? (
          <QuickWorkspace
            jobId={jobId}
            analysis={analysis}
            header={mode.header}
            busy={isConfirming}
            error={confirmError}
            details={() => {
              setActiveIndex(usePoseSelectionStore.getState().quick.index ?? null);
              mode.setDetails(true);
            }}
            confirm={confirmAndContinue}
          />
        ) : (
          <div
            className={
              largePreviewEnabled ? "selection-workspace" : "flex min-h-full flex-col gap-3"
            }
          >
            <div className={largePreviewEnabled ? "selection-split" : undefined}>
              <div
                ref={continuity.contentRef}
                className={cn(
                  "[overflow-anchor:none]",
                  largePreviewEnabled ? "selection-list" : "flex flex-col gap-3",
                )}
              >
                {restoreOnly && (
                  <div className="flex items-start gap-2 rounded-xl border border-brand-sky/40 bg-brand-sky/10 p-3">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-sky" aria-hidden />
                    <p className="text-[13px] text-text-primary">
                      이전 분석 결과입니다. 다른 후보를 고르면 포즈 파일을 다시 저장할 수 있습니다.
                    </p>
                  </div>
                )}

                {/* 원본: 인물 상자를 함께 그린다. 상자를 누르면 그 인물이 펼쳐진다. */}
                <div
                  className={cn(
                    "flex shrink-0 items-center gap-3 rounded-xl border border-border bg-surface-0 p-3",
                    people.length > 1 && "sticky top-0 z-20",
                  )}
                >
                  <div
                    className={cn(
                      "flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-surface-2 bg-white",
                      people.length > 1 ? "h-[72px] w-[104px]" : "h-[90px] w-[132px]",
                    )}
                  >
                    {roughUrl ? (
                      <RoughOverview
                        url={roughUrl}
                        people={people}
                        current={active?.index}
                        excluded={excludedPeople}
                        onPick={pick}
                        className="h-full w-full"
                      />
                    ) : (
                      <p className="p-3 text-center text-[12px] text-text-secondary">
                        {restoreOnly
                          ? "이 작업의 원본 이미지가 없거나 보관 기간이 지나 제공되지 않습니다."
                          : "원본 미리보기가 없습니다."}
                      </p>
                    )}
                  </div>
                  {people.length > 1 && active ? (
                    <PersonSwitcher
                      disabled={bodyEditing}
                      people={people}
                      active={active.index}
                      selected={selectedByPerson}
                      excluded={excludedPeople}
                      onPick={pick}
                    />
                  ) : (
                    <p className="text-sm text-text-primary">
                      {active ? "원본과 비교하며 포즈를 골라 주세요." : "인물을 찾지 못했어요."}
                    </p>
                  )}
                </div>

                {active && (
                  <CandidatePreviewProvider
                    job={data.jobId}
                    person={active}
                    entry={bodies.entries.find((e) => e.personIndex === active.index)}
                  >
                    <ActivePersonCard
                      key={active.index}
                      jobId={data.jobId}
                      person={active}
                      people={people}
                      excluded={excludedPeople}
                      onPick={pick}
                      persistentPreview={largePreviewEnabled}
                      roughUrl={roughUrl}
                      bodiesEnabled={bodies.enabled}
                      presentationBodyPreviews={data.capabilities.presentationBodyPreviews}
                      entry={bodies.entries.find((e) => e.personIndex === active.index)}
                      expanded={expanded}
                      bodyEditing={bodyEditing}
                      onBodyEditing={setBodyEditing}
                      included={!(active.index in excludedPeople)}
                      onInclude={() => setPersonIncluded(active.index, true)}
                      selectedId={selectedByPerson[active.index]}
                      onSelect={(id) => selectCandidate(active.index, id)}
                      onRerun={onRerun}
                      modelSelect={
                        <ModelSelect
                          variant="compact"
                          label={`인물 ${active.index + 1}의 모델`}
                          value={characterByPerson[active.index] ?? jobCharacterId}
                          onChange={(characterId) => setPersonCharacter(active.index, characterId)}
                        />
                      }
                      characterId={characterByPerson[active.index] ?? jobCharacterId}
                    />
                  </CandidatePreviewProvider>
                )}

                {failedPeople.length > 0 && selectablePeople.length === 0 && (
                  <p className="flex items-center gap-2 text-[13px] text-brand-coral">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />이 장면에서 저장할 수
                    있는 포즈를 찾지 못했어요. 다른 러프로 다시 시도해 주세요.
                  </p>
                )}

                <nav
                  ref={continuity.indexRef}
                  aria-label="인물 목록"
                  className="rounded-xl border border-border bg-surface-0 px-4 py-1.5"
                >
                  {people.map((person, i) => (
                    <PersonIndexRow
                      key={person.index}
                      first={i === 0}
                      jobId={data.jobId}
                      person={person}
                      roughUrl={roughUrl}
                      bodiesEnabled={bodies.enabled}
                      entry={bodies.entries.find((entry) => entry.personIndex === person.index)}
                      active={person.index === active?.index}
                      included={!(person.index in excludedPeople)}
                      onIncluded={(value) => setPersonIncluded(person.index, value)}
                      selectedTitle={
                        person.candidates.find(
                          (candidate) => candidate.id === selectedByPerson[person.index],
                        )?.title
                      }
                      onOpen={() => pick(person.index)}
                    />
                  ))}
                </nav>
              </div>
              {largePreviewEnabled && active && active.fallbackMode !== "hard" && (
                <SelectionPreview
                  key={`${previewOwner}:${data.jobId}:${active.index}`}
                  job={data.jobId}
                  person={active}
                  selectedId={selectedByPerson[active.index]}
                  entry={bodies.entries.find((e) => e.personIndex === active.index)}
                />
              )}
            </div>
            <div
              className={
                largePreviewEnabled
                  ? "selection-footer"
                  : "sticky -bottom-6 z-20 border-t border-border bg-surface-1 py-3"
              }
            >
              <div className="flex items-center justify-between gap-2">
                {/* "다른 후보 찾기"가 있던 자리다. 서버 rerun이 없어 누르면 "지원하지 않는다"는
              안내만 나왔다 — 없는 기능을 버튼으로 보여주지 않는다(CLAUDE.md §10).
              대신 후보가 마음에 들지 않거나 전원 검색 실패일 때 빠져나갈 길을 둔다. */}
                <div className="flex min-w-0 items-center gap-2">
                  <Button
                    className="shrink-0"
                    variant="ghost"
                    onClick={() => {
                      journeyExit("pose_selection", "results", "home", telemetryJob);
                      navigate("/app/home");
                    }}
                  >
                    <span className="min-[1100px]:hidden">홈</span>
                    <span className="hidden min-[1100px]:inline">홈으로 돌아가기</span>
                  </Button>
                  <span
                    className="min-w-0 break-keep text-xs text-text-secondary"
                    aria-live="polite"
                  >
                    {bodyEditing ? "체형을 저장하고 있어요…" : progressText}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {people.length > 1 && (
                    <Button
                      variant="secondary"
                      size="md"
                      data-body-prev
                      disabled={!prevPerson || bodyEditing}
                      onClick={() => prevPerson && pick(prevPerson.index)}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden />
                      이전 인물
                    </Button>
                  )}
                  {nextPending ? (
                    <Button
                      data-body-next
                      disabled={bodyEditing}
                      size="lg"
                      onClick={() => pick(nextPending.index)}
                    >
                      다음 인물로 · 인물 {nextPending.index + 1}
                    </Button>
                  ) : (
                    <Button
                      data-body-next
                      {...tourAnchor("jobs.confirm")}
                      size="lg"
                      disabled={!allSelected || isConfirming || bodyEditing}
                      loading={isConfirming}
                      onClick={() => void confirmAndContinue()}
                    >
                      이 포즈 사용하기 ({selectedCount}/{includedPeople.length})
                      <ShortcutKey
                        accelerator={resolveAccelerator("poseViewer.confirm", bindings)!}
                        className="ml-1"
                      />
                    </Button>
                  )}
                </div>
              </div>
              {confirmError && (
                <p role="alert" className="mt-2 text-[12px] text-brand-coral">
                  {confirmError}
                </p>
              )}
            </div>
          </div>
        )}
      </AnalysisResultsTransition>
    </AppShell>
  );
}

/** 펼친 인물 카드: [원본 | 후보 5개], 또는 체형 더보기를 열면 비교 줄과 조절 바. */
function ActivePersonCard({
  jobId,
  person,
  people,
  excluded,
  onPick,
  persistentPreview,
  roughUrl,
  bodiesEnabled,
  presentationBodyPreviews,
  entry,
  expanded,
  bodyEditing,
  onBodyEditing,
  included,
  onInclude,
  selectedId,
  onSelect,
  onRerun,
  modelSelect,
  characterId,
}: {
  jobId: string;
  person: PersonResult;
  people: PersonResult[];
  excluded: Readonly<Record<number, unknown>>;
  onPick(index: number): void;
  persistentPreview: boolean;
  roughUrl?: string;
  bodiesEnabled: boolean;
  presentationBodyPreviews?: boolean;
  entry?: BodyEntry;
  expanded: boolean;
  bodyEditing: boolean;
  onBodyEditing(editing: boolean): void;
  included: boolean;
  onInclude(): void;
  selectedId?: string;
  onSelect(id: string): void;
  onRerun: (() => void) | null;
  modelSelect: ReactNode;
  characterId: string | null;
}) {
  const hard = person.fallbackMode === "hard";
  const gridCandidates = person.candidates.filter((c) => !c.manualExportAllowed);
  const selectedCandidate = person.candidates.find((c) => c.id === selectedId) ?? null;
  return (
    <section
      {...tourAnchor("jobs.candidates")}
      aria-label={`인물 ${person.index + 1} 후보`}
      className={cn(
        "flex min-w-0 shrink-0 flex-col gap-3 rounded-xl border bg-surface-0 p-4",
        hard ? "border-brand-coral/40" : "border-border",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="text-[13px] font-semibold text-text-primary">
            인물 {person.index + 1}
          </span>
          {/* 인물마다 다른 체형이 필요할 수 있다(ADR-013 개정). 고르지 않으면
              이 작업의 기본 체형으로 저장된다. */}
          {!hard &&
            person.candidates.length > 0 &&
            (bodiesEnabled ? (
              <BodyChip job={jobId} person={person} entry={entry} editing={bodyEditing} />
            ) : (
              modelSelect
            ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-text-secondary">
            {hasPresentationCandidates(person.posePresentation) &&
            person.candidates.length === 0 ? (
              "참고용 미리보기"
            ) : person.candidates.length === 0 ? (
              "후보 없음"
            ) : !included ? (
              <Button size="sm" variant="secondary" onClick={onInclude}>
                저장에 다시 포함
              </Button>
            ) : selectedCandidate ? (
              `선택됨: ${selectedCandidate.title}`
            ) : (
              "후보를 선택하세요"
            )}
          </span>
          {onRerun && !expanded && !hard && !person.posePresentation && (
            <Button variant="secondary" size="sm" onClick={onRerun} disabled={!included}>
              <RotateCw className="h-3.5 w-3.5" aria-hidden />
              후보 다시 찾기
            </Button>
          )}
        </div>
      </div>
      {expanded ? (
        <BodyExpand
          job={jobId}
          person={person}
          entry={entry}
          rough={{ url: roughUrl, box: person.box }}
          variant="app"
          hideLivePreview={persistentPreview}
          onEditing={onBodyEditing}
        />
      ) : (
        <>
          {bodiesEnabled && !hard && <BodyRenderStatus entry={entry} />}
          {/* soft·hard fallback 안내. */}
          <PersonFallbackNotice
            bodyPreviewJob={
              (!bodiesEnabled || !person.candidates.length) && presentationBodyPreviews
                ? jobId
                : undefined
            }
            person={person}
            selection={{
              candidates: person.candidates,
              selected: selectedId,
              onSelect,
              disabled: !included,
              hiddenCandidateIds: gridCandidates.map((c) => c.id),
            }}
          />
          {!hard && gridCandidates.length > 0 && (
            <div
              className={
                persistentPreview
                  ? "min-w-0"
                  : "grid grid-cols-[160px_minmax(0,1fr)] gap-3 min-[1180px]:grid-cols-[190px_minmax(0,1fr)]"
              }
            >
              {!persistentPreview && (
                <RoughPanel
                  url={roughUrl}
                  people={people}
                  person={person}
                  excluded={excluded}
                  onPick={onPick}
                  showCaption={false}
                />
              )}
              <div className="relative">
                <div
                  className={cn(
                    persistentPreview
                      ? "selection-candidates"
                      : "grid grid-cols-3 gap-3 min-[1180px]:grid-cols-5",
                    !included && "pointer-events-none opacity-40 grayscale",
                  )}
                >
                  {bodiesEnabled ? (
                    <BodyCandidateCards
                      job={jobId}
                      person={{ ...person, candidates: gridCandidates }}
                      entry={entry}
                      selected={selectedId}
                      onSelect={onSelect}
                      disabled={!included}
                    />
                  ) : (
                    gridCandidates.map((candidate) => (
                      <PoseCandidateCard
                        jobId={jobId}
                        key={candidate.id}
                        candidate={candidate}
                        characterId={characterId}
                        isSelected={candidate.id === selectedId}
                        onSelect={() => onSelect(candidate.id)}
                        disabled={!included}
                      />
                    ))
                  )}
                </div>
                {onRerun && included && (
                  <CandidateRerunTile onRerun={onRerun} className="mt-3 h-14 w-full" />
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
