import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/api/errors";
import type { JobHistoryItem } from "../api/history.contract";

const list = vi.fn();
const remove = vi.fn();
vi.mock("../api/history.service", () => ({
  historyService: {
    list: (...args: unknown[]) => list(...args),
    remove: (...args: unknown[]) => remove(...args),
    selections: vi.fn(),
  },
}));

// 썸네일은 인증이 필요한 경로라 blob으로 받는다. 화면 테스트에서는 대상이 아니다.
vi.mock("../hooks/useAuthedImage", () => ({ useAuthedImage: () => null }));

const navigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => navigate };
});

const { JobHistoryPage } = await import("./JobHistoryPage");

function itemFixture(overrides: Partial<JobHistoryItem> = {}): JobHistoryItem {
  return {
    jobId: "job_00000000-0000-4000-8000-000000000001",
    status: "completed",
    createdAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    errorCode: null,
    source: "capture",
    personCount: 2,
    selectionCount: 2,
    hasSelection: true,
    thumbnailUrl: null,
    inputAvailable: true,
    inputWidth: 1920,
    inputHeight: 1080,
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      QueryClientProvider,
      { client },
      createElement(MemoryRouter, null, children),
    );
  }
  return render(createElement(JobHistoryPage), { wrapper: Wrapper });
}

describe("JobHistoryPage", () => {
  it("analysis timeout offers an explicit original-file picker and never starts from another draft", async () => {
    list.mockResolvedValue({
      items: [itemFixture({ status: "failed", errorCode: "ANALYSIS_TIMEOUT", personCount: 0 })],
      nextCursor: null,
    });
    renderPage();
    const retry = await screen.findByRole("button", { name: "원본 다시 선택" });
    const input = screen.getByLabelText("다시 분석할 원본");
    const picker = vi.spyOn(input, "click");
    await userEvent.click(retry);
    expect(picker).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.getByText(/분석 시간이 너무 오래/)).toBeVisible();
  });
  beforeEach(() => {
    list.mockReset();
    remove.mockReset();
    navigate.mockReset();
  });

  it("기록이 없으면 새 분석으로 안내한다", async () => {
    list.mockResolvedValue({ items: [], nextCursor: null });
    renderPage();

    expect(await screen.findByText("아직 분석한 작업이 없습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "새 분석 시작" })).toBeInTheDocument();
  });

  it("조회에 실패하면 빈 목록이 아니라 오류와 재시도를 보여준다", async () => {
    // 서버가 단일 진실 공급원이라 로컬 캐시가 없다. 빈 목록으로 보이면 "작업이
    // 지워졌다"로 읽힌다.
    list.mockRejectedValue(new ApiError(500, "SERVER_ERROR", "boom"));
    renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toBeInTheDocument();

    list.mockResolvedValue({ items: [itemFixture()], nextCursor: null });
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("완료 항목을 열면 서버 jobId를 그대로 라우트에 쓴다", async () => {
    const item = itemFixture();
    list.mockResolvedValue({ items: [item], nextCursor: null });
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: /인물 2명/ }));

    expect(navigate).toHaveBeenCalledWith(`/app/jobs/${item.jobId}`);
  });

  it("실패한 작업은 열 수 없고 사유를 밝힌다", async () => {
    list.mockResolvedValue({
      items: [
        itemFixture({
          status: "failed",
          errorCode: "ANALYSIS_UNAVAILABLE",
          personCount: 0,
          selectionCount: 0,
          hasSelection: false,
        }),
      ],
      nextCursor: null,
    });
    renderPage();

    expect(await screen.findByRole("listitem")).toHaveTextContent("실패");
    // 상류 혼잡은 "다른 이미지로"가 아니라 "같은 이미지로 다시"가 맞는 안내다.
    expect(screen.getByText(/같은 이미지로 다시 시도/)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("삭제는 확인을 거친 뒤에만 실행된다", async () => {
    const item = itemFixture();
    list.mockResolvedValue({ items: [item], nextCursor: null });
    remove.mockResolvedValue(undefined);
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: /작업 삭제$/ }));
    expect(remove).not.toHaveBeenCalled();

    expect(await screen.findByText("이 작업을 삭제할까요?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "삭제" }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith({ jobId: item.jobId }));
  });

  it("finds a later page by date and input without sending the search text or loading older days", async () => {
    const day = (n: number) => new Date(2026, 2, n, 0, 5).toISOString();
    list
      .mockResolvedValueOnce({ items: [itemFixture({ createdAt: day(3) })], nextCursor: "two" })
      .mockResolvedValueOnce({
        items: [
          itemFixture({ jobId: "two", createdAt: day(2), source: "file", personCount: 3 }),
          itemFixture({ jobId: "three", createdAt: day(1), source: "file", personCount: 3 }),
        ],
        nextCursor: "older",
      });
    renderPage();
    const box = await screen.findByRole("searchbox");
    fireEvent.change(screen.getByLabelText("작업일"), { target: { value: "2026-03-02" } });
    fireEvent.change(box, { target: { value: "파일 3명" } });
    expect(screen.queryByText(/조건에 맞는 작업이 없어요/)).toBeNull();
    expect(await screen.findByText("이미지 파일")).toBeVisible();
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith({ limit: 20, cursor: "two", signal: expect.anything() });
    expect(screen.queryByText("화면 캡처")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "초기화" }));
    expect(box).toHaveValue("");
    expect(screen.getByText("화면 캡처")).toBeVisible();
  });
  it("keeps results visible after a later page fails and can retry", async () => {
    list
      .mockResolvedValueOnce({ items: [itemFixture()], nextCursor: "more" })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({
        items: [itemFixture({ jobId: "extra", personCount: 4 })],
        nextCursor: null,
      });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "다인" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("기록을 더 불러오지 못했어요");
    expect(screen.getByText("인물 2명")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("인물 4명")).toBeVisible();
    expect(list).toHaveBeenCalledTimes(3);
  });
  it("combines quick filters with search and distinguishes empty matches from no history", async () => {
    list.mockResolvedValue({
      items: [itemFixture(), itemFixture({ jobId: "search", source: "semantic", personCount: 1 })],
      nextCursor: null,
    });
    renderPage();
    const filter = await screen.findByRole("button", { name: "문장 검색" });
    await userEvent.click(filter);
    expect(screen.queryByText("화면 캡처")).toBeNull();
    await userEvent.type(screen.getByRole("searchbox"), "캡처");
    expect(screen.getByText(/조건에 맞는 작업이 없어요/)).toBeVisible();
    await userEvent.click(filter);
    expect(screen.getByText("화면 캡처")).toBeVisible();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("fetches the next page at the list end without clicking", async () => {
    let intersect!: () => void;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: (entries: Partial<IntersectionObserverEntry>[]) => void) {
          intersect = () => cb([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    list
      .mockResolvedValueOnce({ items: [itemFixture()], nextCursor: "next" })
      .mockResolvedValueOnce({
        items: [itemFixture({ jobId: "job_other", personCount: 12 })],
        nextCursor: null,
      });
    renderPage();
    await screen.findByRole("button", { name: "더 보기" });
    await waitFor(() => expect(intersect).toBeDefined());
    intersect();
    expect(await screen.findByText("인물 12명")).toBeVisible();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "오늘 2명" } });
    expect(screen.queryByText("인물 12명")).toBeNull();
    expect(screen.getByText("인물 2명")).toBeVisible();
  });
  it("다음 페이지가 있을 때만 더 보기를 낸다", async () => {
    list.mockResolvedValueOnce({ items: [itemFixture()], nextCursor: "cursor-2" });
    renderPage();

    const more = await screen.findByRole("button", { name: "더 보기" });

    list.mockResolvedValueOnce({
      items: [itemFixture({ jobId: "job_00000000-0000-4000-8000-000000000002" })],
      nextCursor: null,
    });
    await userEvent.click(more);

    await waitFor(() => expect(screen.queryByRole("button", { name: "더 보기" })).toBeNull());
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: "cursor-2" }));
  });
});
