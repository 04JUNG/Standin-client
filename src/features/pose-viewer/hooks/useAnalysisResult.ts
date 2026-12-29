import { replayObservation } from "@/shared/lib/replayBridge";
import { analysisFailureJob } from "@/features/analytics/analysisContext";
import { featureAction, failureProperties } from "@/features/analytics/featureJourney";
import { useJobSelections } from "@/features/history/hooks/useJobSelections";
import { invalidateFinalReview } from "@/features/export/lib/invalidateFinalReview";
import { canRelease } from "../api/routedSearch";
import { useBodies } from "@/features/body-selection/hooks";
import { useEffect, useMemo, useRef } from "react";
import { useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUploadStore } from "@/features/upload/store/uploadStore";
import { ApiError } from "@/shared/api/errors";
import { poseService } from "../api/pose.service";
import { AnalysisError } from "../api/pose.contract";
import { poseQueryKeys } from "../queryKeys";
import type { AnalysisProgress, AnalysisPhase } from "../lib/loadingProgress";
import { mergeAnalysisProgress } from "../lib/loadingProgress";
import type { AnalysisSnapshot } from "../api/analysisProgress";
import { isServerJobId } from "../lib/serverJobId";
import { usePoseSelectionStore } from "../store/poseSelectionStore";
import {
  currentSurface,
  trackEvent,
  rememberJobSource,
} from "@/features/analytics/analyticsClient";

/**
 * 분석 결과 조회와 선택 상태 파생(docs/03 §7).
 *
 * 앱 모드(PoseViewerPage)와 바 모드(BarCandidatesPage)가 같은 로직을 쓰고 뷰만 다르다.
 * 한 컴포넌트가 화면 전체 로직을 소유하지 않게 하는 원칙(CLAUDE.md §10)에도 맞는다.
 */

/**
 * 이미 보낸 `results_viewed`의 job+표면. 훅 안의 ref로 두면 마운트마다 초기화돼
 * 앱↔바를 오갈 때마다 같은 결과가 다시 집계된다. 모듈 스코프여야 한 번만 남는다.
 */
let lastViewedKey: string | null = null;
/** `analysis_failed`도 같은 이유로 마운트가 아니라 job 단위로 한 번만 남긴다. */
let lastFailedKey: string | null = null;

/**
 * 사용량 제한으로 거절된 코드들. 서버가 주는 코드를 그대로 지표에 실어 쿼터 초과와
 * 실제 장애를 구분한다 — 전부 REJECTED로 뭉개면 "베타 참여자가 한도에 자주 막히는가"를
 * 알 수 없다.
 */
const LIMIT_CODES = new Set([
  "WEEKLY_QUOTA_EXCEEDED",
  // 일일 코드는 서버가 주 단위로 바뀌기 전 값이다. 순차 배포 창 동안 둘 다 올 수 있다.
  "DAILY_QUOTA_EXCEEDED",
  "GLOBAL_QUOTA_EXCEEDED",
  "CONCURRENCY_LIMIT",
  "RATE_LIMITED",
  "SERVICE_PAUSED",
  "PAYLOAD_TOO_LARGE",
]);

/** 실패 사유를 지표용 코드로 분류한다. 사용자 문구는 화면이 따로 고른다(docs/06 §4). */
function failureReason(err: unknown): string {
  if (err instanceof AnalysisError) return err.code;
  if (err instanceof ApiError) {
    if (LIMIT_CODES.has(err.code)) return err.code;
    return err.status >= 500 ? "SERVER_ERROR" : "REJECTED";
  }
  if (typeof err === "object" && err !== null && "kind" in err && err.kind === "network") {
    return "NETWORK";
  }
  return "UNKNOWN";
}

export function useAnalysisResult(jobId: string | undefined, resultsVisible = false) {
  // 분석 시작 시각. 실패까지 사용자가 실제로 기다린 시간을 재려면 클라에만 있는 값이다.
  const startedAt = useRef<number | null>(null);
  const queryClient = useQueryClient();
  const draft = useUploadStore((s) => s.draft);
  const selectedByPerson = usePoseSelectionStore((s) => s.selectedByPerson);
  const selectCandidate = usePoseSelectionStore((s) => s.selectCandidate);
  const setServerJobId = usePoseSelectionStore((s) => s.setServerJobId);
  const excludedPeople = usePoseSelectionStore((s) => s.excludedPeople);
  const setIncluded = usePoseSelectionStore((s) => s.setPersonIncluded);
  const characterId = usePoseSelectionStore((s) => s.characterId);
  const characters = usePoseSelectionStore((s) => s.characterByPerson);
  const characterKey = JSON.stringify([characterId, characters]);
  const previousCharacter = useRef<{ job: string; key: string } | null>(null);

  const sourceFile = draft?.file ?? null;

  /**
   * 작업 기록에서 들어온 화면인가. 저장된 결과를 읽기만 하고 분석하지 않는다.
   *
   * ⚠ 이 판정은 **`sourceFile`보다 반드시 우선한다.** 이미지 A를 분석해 draft가 살아 있는
   * 상태에서 기록의 Job B를 열면, 파일 유무를 먼저 보는 분기는 A의 파일로 B의 쿼리 키
   * 아래 새 분석 Job을 만든다 — 쿼터 1회를 깎고 동시 분석 슬롯까지 잡는다.
   * 라이브 흐름의 라우트 jobId는 `crypto.randomUUID()`라 절대 `job_` 접두를 갖지 않으므로,
   * 이 우선순위가 라이브 경로를 가로채는 일은 없다(ADR-012).
   */
  const restoreOnly = isServerJobId(jobId);

  // A cache subscription survives app/bar handoff without creating another job.
  const progressQuery = useQuery<AnalysisProgress | null>({
    queryKey: poseQueryKeys.progress(jobId ?? ""),
    queryFn: () => null,
    enabled: false,
    initialData: null,
  });
  const reportProgress = (phase: AnalysisPhase, snapshot?: AnalysisSnapshot) => {
    queryClient.setQueryData<AnalysisProgress | null>(
      poseQueryKeys.progress(jobId ?? ""),
      (previous) => mergeAnalysisProgress(previous, phase, snapshot),
    );
  };

  const query = useQuery({
    queryKey: poseQueryKeys.result(jobId ?? ""),
    queryFn: async (context) => {
      if (restoreOnly)
        return poseService.loadResult({ jobId: jobId ?? "", signal: context.signal });
      // A live job belongs to this cache entry, not to an individual page. Reading
      // context.signal here would cancel it in the app↔bar unmount/mount gap.
      // A removed cache entry (including session end) still aborts its requests.
      const owner = queryClient.getQueryCache().find({ queryKey: context.queryKey, exact: true });
      const controller = new AbortController();
      const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
        if (event.type === "removed" && event.query === owner) controller.abort();
      });
      try {
        return await poseService.analyze({
          jobId: jobId ?? "",
          file: sourceFile!,
          source: draft!.source,
          width: draft!.width,
          height: draft!.height,
          signal: controller.signal,
          onProgress: (phase, snapshot) => {
            if (!controller.signal.aborted) reportProgress(phase, snapshot);
          },
        });
      } finally {
        unsubscribe();
      }
    },
    enabled: Boolean(jobId) && (restoreOnly || Boolean(sourceFile)),
    // queryFn이 단순 GET이 아니라 분석 Job을 생성한다. 후보→확인 화면 재마운트나
    // 네트워크 재연결이 같은 입력의 Job을 다시 만들지 않도록 route job당 한 번만 실행한다.
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnReconnect: false,
    retry: false,
    // `refetchOnMount: false`는 **결과가 있을 때만** 재실행을 막는다. 실패해서 데이터가
    // 없는 쿼리는 새 옵저버가 붙을 때마다 다시 실행되는 것이 기본값(retryOnMount)이고,
    // 여기서는 그 재실행이 곧 서버 Job 생성이다. 창 최소화가 라우트를 앱→바로 바꾸며
    // 이 훅을 다시 마운트하므로, 한 번 실패한 뒤에는 최소화·확대를 오갈 때마다 분석이
    // 조용히 다시 시작됐다. 재시도는 사용자가 새 분석을 시작할 때만 일어난다.
    retryOnMount: false,
  });

  useEffect(() => {
    const job = query.data?.jobId;
    if (!job) return;
    if (previousCharacter.current?.job === job && previousCharacter.current.key !== characterKey)
      invalidateFinalReview(queryClient, job);
    previousCharacter.current = { job, key: characterKey };
  }, [characterKey, query.data?.jobId, queryClient]);
  function setPersonIncluded(index: number, included: boolean) {
    if (query.data) invalidateFinalReview(queryClient, query.data.jobId);
    setIncluded(index, included);
  }

  const { data: savedSelections } = useJobSelections(restoreOnly ? jobId : undefined);
  const restoredJob = useRef<string | null>(null);
  useEffect(() => {
    if (!jobId || !query.data || !savedSelections || restoredJob.current === jobId) return;
    restoredJob.current = jobId;
    const picks = Object.fromEntries(
      savedSelections
        .filter((s) =>
          query
            .data!.people.find((p) => p.index === s.personIndex)
            ?.candidates.some((c) => c.id === s.candidateId && canRelease(c)),
        )
        .map((s) => [s.personIndex, s.candidateId]),
    );
    usePoseSelectionStore.getState().restoreSelections(jobId, picks);
  }, [jobId, query.data, savedSelections]);

  // hard fallback(자동 후보 없음)인 인물은 선택 대상이 아니라 안내로만 보여준다.
  // soft fallback은 다르다 — 저신뢰지만 후보가 있으므로 계속 고르고 저장할 수 있다.
  const people = useMemo(() => query.data?.people ?? [], [query.data?.people]);
  const selectablePeople = people.filter((p) => p.candidates.some(canRelease));
  const failedPeople = people.filter((p) => !p.candidates.some(canRelease));
  // 내보내기를 끈 인물은 진행 조건과 확정 요청에서 빠진다. 한 명은 남아야 한다.
  const includedPeople = selectablePeople.filter((p) => !(p.index in excludedPeople));
  const pendingPeople = includedPeople.filter(
    (p) => !canRelease(p.candidates.find((c) => c.id === selectedByPerson[p.index])),
  );
  const selectedCount = includedPeople.length - pendingPeople.length;
  const isSavingScope = useIsMutating({ mutationKey: ["output-scope", query.data?.jobId] }) > 0;
  const bodies = useBodies(query.data, excludedPeople);
  const savingHands =
    useIsMutating({
      mutationKey: ["hand-change"],
      predicate: (m) => m.options.mutationKey?.[2] === query.data?.jobId,
    }) > 0;
  const releaseReady = includedPeople.every((p) =>
    canRelease(p.candidates.find((c) => c.id === selectedByPerson[p.index])),
  );
  const allSelected =
    releaseReady &&
    bodies.ready &&
    !isSavingScope &&
    !savingHands &&
    includedPeople.length > 0 &&
    pendingPeople.length === 0;
  /** 확정 요청. 켠 인물의 선택만 싣는다(서버는 이 목록으로 확정 집합을 대체한다). */
  const confirmedSelections = includedPeople.flatMap((p) =>
    canRelease(p.candidates.find((c) => c.id === selectedByPerson[p.index]))
      ? [{ personIndex: p.index, candidateId: selectedByPerson[p.index] }]
      : [],
  );

  useEffect(() => {
    if (query.isFetching && startedAt.current === null) startedAt.current = Date.now();
  }, [query.isFetching]);

  // 분석 실패는 서버 job status에도 남지만, 사용자가 얼마나 기다리다 무엇을 봤는지는
  // 클라에만 있다. 서버 jobId를 아직 모르므로 job에 연결하지 않고 설치 단위로만 남긴다.
  useEffect(() => {
    if (!query.isError || !jobId) return;
    // 기록 조회 실패는 분석 실패가 아니다. 같이 세면 분석 실패율이 부풀려진다.
    if (restoreOnly) return;
    if (lastFailedKey === jobId) return;
    lastFailedKey = jobId;
    trackEvent(
      "analysis_failed",
      {
        ...failureProperties(query.error, "analysis"),
        source: draft?.source ?? "unknown",
        inputId: draft?.id ?? null,
        reason: failureReason(query.error),
        surface: currentSurface(),
        elapsedMs: startedAt.current ? Date.now() - startedAt.current : 0,
      },
      analysisFailureJob(query.error),
    );
  }, [query.isError, query.error, jobId, restoreOnly, draft?.id, draft?.source]);

  useEffect(() => {
    if (!query.data) return;
    rememberJobSource(
      query.data.jobId,
      query.data.source === "semantic"
        ? "semantic"
        : !restoreOnly
          ? (draft?.source ?? "unknown")
          : "unknown",
    );
    // Existing jobs are visible-page observations, distinguished by entryPoint and deduped
    // by server job/surface; loading the shared hook alone is not a result view.
    if (restoreOnly) {
      setServerJobId(query.data.jobId);
    }
    if (!resultsVisible) return;
    const surface = currentSurface();
    const viewKey = `${query.data.jobId}:${surface}`;
    if (lastViewedKey === viewKey) return;
    lastViewedKey = viewKey;
    replayObservation(
      "candidates_snapshot",
      {
        people: people.map((person) => ({
          index: person.index,
          candidates: person.candidates.map((candidate) => ({
            id: candidate.id,
            thumbnailUrl:
              candidate.thumbnailUrl ||
              candidate.quickThumbnailUrl ||
              candidate.deferredThumbnailUrl,
            rank: candidate.rank,
            poseId: candidate.poseId,
          })),
        })),
      },
      query.data.jobId,
    );
    setServerJobId(query.data.jobId);
    trackEvent(
      "results_viewed",
      {
        surface,
        ...(restoreOnly ? { telemetryVersion: 2 } : {}),
        entryPoint: restoreOnly ? "existing_job" : "live",
        inputId: restoreOnly ? null : (draft?.id ?? null),
        ...(query.data.source === "semantic"
          ? { source: "semantic" }
          : !restoreOnly
            ? { source: draft?.source ?? "unknown" }
            : {}),
        peopleCount: people.length,
        zeroCandidatePeople: people.filter((person) => person.candidates.length === 0).length,
        peopleWithCandidates: people.filter((person) => person.candidates.length > 0).length,
        candidateCount: people.reduce((sum, person) => sum + person.candidates.length, 0),
      },
      query.data.jobId,
    );
  }, [query.data, people, setServerJobId, restoreOnly, resultsVisible, draft]);

  function selectAndTrack(personIndex: number, candidateId: string) {
    const chosen = people
      .find((p) => p.index === personIndex)
      ?.candidates.find((c) => c.id === candidateId);
    if (!canRelease(chosen)) return;
    const previousCandidateId = selectedByPerson[personIndex] ?? null;
    // 이미 고른 후보를 다시 눌러도 "후보 변경"으로 세면 변경 횟수 지표가 부풀려진다.
    if (previousCandidateId === candidateId) return;

    const candidate = people
      .find((person) => person.index === personIndex)
      ?.candidates.find((item) => item.id === candidateId);
    if (query.data?.source === "semantic")
      featureAction("semantic_search", "selected", query.data.jobId, { personIndex });
    trackEvent(
      "candidate_selected",
      {
        personIndex,
        candidateId,
        previousCandidateId,
        rank: candidate?.rank ?? 0,
        surface: currentSurface(),
      },
      query.data?.jobId,
    );
    if (query.data) invalidateFinalReview(queryClient, query.data.jobId);
    selectCandidate(personIndex, candidateId);
  }

  const retryClaim = useRef<string>();
  const retryAnalysis = (startNew: () => void) => {
    if (retryClaim.current === jobId || query.isFetching) return;
    retryClaim.current = jobId;
    if (restoreOnly)
      void query.refetch().finally(() => {
        retryClaim.current = undefined;
      });
    else startNew();
  };
  return {
    ...query,
    analysisProgress: progressQuery.data,
    retryAnalysis,
    bodies,
    // 기록은 다른 live draft와 수명이 겹친다. 원본도 조회한 job에만 묶고,
    // 없거나 결과 identity가 다르면 다른 입력으로 대체하지 않는다.
    roughUrl: restoreOnly
      ? query.data && query.data.jobId === jobId
        ? query.data.inputPreviewUrl
        : undefined
      : (draft?.previewUrl ?? query.data?.inputPreviewUrl),
    /** 기록에서 열어 저장된 결과를 보고 있는가. 화면이 안내 문구를 고를 때 쓴다. */
    restoreOnly,
    draft,
    sourceFile,
    people,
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
    selectCandidate: selectAndTrack,
  };
}
