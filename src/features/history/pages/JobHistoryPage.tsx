import {
  featureAction,
  useFeatureView,
  useFeatureFailure,
  journeyExit,
} from "@/features/analytics/featureJourney";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useImageInput } from "@/features/upload/hooks/useImageInput";
import { History, Loader2 } from "lucide-react";
import { AppShell } from "@/shared/components/AppShell";
import { Button } from "@/shared/components/Button";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { toAppError } from "@/shared/api/errors";
import type { JobHistoryItem } from "../api/history.contract";
import { JobHistoryRow } from "../components/JobHistoryRow";
import { useDeleteJob } from "../hooks/useDeleteJob";
import { HistoryFilters } from "../components/HistoryFilters";
import { emptySearch, localDay, searchHistory, type HistorySearch } from "../lib/historySearch";
import { PAGE_SIZE, useJobHistory } from "../hooks/useJobHistory";
import { formatJobDate } from "../lib/formatJobDate";

/**
 * 작업 기록(docs/09 §5).
 *
 * 서버가 단일 진실 공급원이다. 로컬 캐시를 두지 않으므로 오프라인에서는 목록이 비는
 * 것이 아니라 오류와 재시도를 보여준다 — 빈 목록으로 보이면 "작업이 지워졌다"로 읽힌다.
 */
export function JobHistoryPage() {
  const navigate = useNavigate();
  const retryInput = useRef<HTMLInputElement>(null);
  const { acceptFile, error: inputError, isProcessing } = useImageInput();
  useFeatureView("history", true, "exposure");
  useFeatureView("history", true, "open");
  const {
    items,
    isPending,
    isError,
    error,
    refetch,
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    isFetchingNextPage,
    fetchNextPage,
  } = useJobHistory();
  useFeatureFailure("history", error);
  const deleteJob = useDeleteJob();
  const [pendingDelete, setPendingDelete] = useState<JobHistoryItem | null>(null);

  const [filter, setFilter] = useState<HistorySearch>(emptySearch);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const filtering = !!filter.text.trim() || !!filter.date || filter.category !== "전체";
  const matches = filtering ? searchHistory(items, filter) : items;
  const visible = matches.slice(0, limit);
  // 기록은 최신순이다. 날짜를 지나면 더 오래된 페이지는 조회하지 않는다.
  const oldest = localDay(items.at(-1)?.createdAt ?? "");
  const canSearchMore = hasNextPage && !(filter.date && oldest && oldest < filter.date);
  const searching = filtering && canSearchMore && matches.length < limit && !isError;
  const end = useRef<HTMLDivElement>(null);
  const more = matches.length > limit || canSearchMore;
  const changeFilter = (next: HistorySearch) => {
    setLimit(PAGE_SIZE);
    setFilter(next);
    const main = end.current?.closest("main");
    if (main) main.scrollTop = 0;
  };

  // 검색어는 서버로 보내지 않는다. 일치하는 기록이 화면을 채울 때까지 이어서 찾는다.
  useEffect(() => {
    if (!searching || isFetching) return;
    const timer = window.setTimeout(() => void fetchNextPage({ cancelRefetch: false }), 160);
    return () => window.clearTimeout(timer);
  }, [searching, isFetching, fetchNextPage, filter]);

  const loadMore = useCallback(() => {
    if (matches.length <= limit && canSearchMore && !isFetching)
      void fetchNextPage({ cancelRefetch: false });
    setLimit((n) => n + PAGE_SIZE);
  }, [matches.length, limit, canSearchMore, isFetching, fetchNextPage]);
  // 목록 끝에 닿으면 자동으로 이어 보여 주고 키보드 사용자를 위한 버튼도 유지한다.
  useEffect(() => {
    const target = end.current;
    if (
      !target ||
      !more ||
      isFetching ||
      searching ||
      isError ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          observer.disconnect();
          loadMore();
        }
      },
      { root: target.closest("main"), rootMargin: "120px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [more, isFetching, searching, isError, loadMore]);

  function confirmDelete() {
    if (!pendingDelete) return;
    deleteJob.mutate(pendingDelete.jobId, { onSettled: () => setPendingDelete(null) });
  }

  return (
    <AppShell title="작업 기록">
      <input
        ref={retryInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        aria-label="다시 분석할 원본"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file && !isProcessing) void acceptFile(file);
        }}
      />
      {inputError && <p role="alert">{inputError}</p>}
      {isPending ? (
        <div className="flex h-full items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand-sky" aria-hidden />
          <span className="sr-only">작업 기록을 불러오는 중</span>
        </div>
      ) : isError && !items.length ? (
        <div role="alert" className="flex h-full flex-col items-center justify-center gap-3">
          <p className="text-[14px] text-text-secondary">{toAppError(error).message}</p>
          <Button variant="secondary" size="md" onClick={() => void refetch()}>
            다시 시도
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
          <History className="h-8 w-8 text-text-secondary" aria-hidden />
          <p className="text-[14px] text-text-secondary">아직 분석한 작업이 없습니다.</p>
          <Button
            variant="primary"
            size="md"
            onClick={() => {
              journeyExit("history", "history", "home");
              navigate("/app/home");
            }}
          >
            새 분석 시작
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <HistoryFilters
            value={filter}
            onChange={changeFilter}
            filtering={filtering}
            status={
              searching
                ? "이전 기록에서 찾는 중…"
                : (filtering ? "검색 결과 " : "") + visible.length + "건" + (more ? " 이상" : "")
            }
          />
          {isError && (
            <div role="alert" className="flex items-center gap-3 text-sm text-text-secondary">
              기록을 더 불러오지 못했어요.
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void (isFetchNextPageError ? fetchNextPage() : refetch())}
              >
                다시 시도
              </Button>
            </div>
          )}
          {!visible.length && !searching && !isError && (
            <p className="py-10 text-center text-sm text-text-secondary">
              조건에 맞는 작업이 없어요. 날짜나 검색어를 바꿔 보세요.
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {visible.map((item) => (
              <JobHistoryRow
                key={item.jobId}
                onRetry={() => retryInput.current?.click()}
                retrying={isProcessing}
                item={item}
                // 기록 상세는 **서버 jobId를 라우트 jobId로 그대로** 쓴다. 라우트를 나누지
                // 않은 덕분에 선택 상태·저장 흐름·바 모드 전환이 그대로 성립한다(ADR-012).
                onOpen={(jobId) => {
                  featureAction("history", "reused", jobId);
                  navigate(`/app/jobs/${jobId}`);
                }}
                onRequestDelete={setPendingDelete}
                isDeleting={deleteJob.isPending && deleteJob.variables === item.jobId}
              />
            ))}
          </ul>

          <div ref={end} className="flex justify-center">
            {more && !isError && (
              <Button
                variant="secondary"
                size="md"
                disabled={isFetching || searching}
                loading={isFetchingNextPage || searching}
                onClick={loadMore}
              >
                더 보기
              </Button>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="이 작업을 삭제할까요?"
        description={
          pendingDelete
            ? `${formatJobDate(pendingDelete.createdAt)} 작업의 원본 이미지와 분석 결과가 서버에서 지워지며 되돌릴 수 없습니다.`
            : ""
        }
        confirmLabel="삭제"
        destructive
        loading={deleteJob.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </AppShell>
  );
}
