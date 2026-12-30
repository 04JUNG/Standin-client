import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePoseSelectionStore } from "../store/poseSelectionStore";
import { useInstallationStore } from "@/features/installation/installationStore";
import { useUploadStore } from "@/features/upload/store/uploadStore";
import { useExportStore } from "@/features/export/store/exportStore";
import { catalog, selection } from "@/features/hand-selection/fixtures";
import { putHandSelection } from "@/features/hand-selection/api";
import { getOptions, putSelection } from "@/features/body-selection/api";
import { poseQueryKeys } from "../queryKeys";
import { useAnalysisResult } from "../hooks/useAnalysisResult";
import { useQuickMode } from "./useQuickMode";
import { QuickWorkspace } from "./QuickWorkspace";
import type { AnalysisResult, PersonResult } from "../api/pose.contract";

vi.mock("@/features/hand-selection/api", async (original) => ({
  ...(await original<typeof import("@/features/hand-selection/api")>()),
  getHandCatalog: async () => ({
    ...catalog,
    categories: [
      ...catalog.categories,
      {
        id: "other",
        label: "기타",
        presets: ["a", "b", "c"].map((id) => ({
          id,
          label: "동작 " + id,
          description: "검색어 " + id,
          thumbnails: null,
        })),
      },
    ],
  }),
  getHandSelection: async (_: string, personIndex: number) => ({ ...selection, personIndex }),
  putHandSelection: vi.fn(async (_job, value, patch) => ({
    ...value,
    ...patch,
    revision: value.revision + 1,
  })),
}));
vi.mock("@/features/body-selection/api", async (original) => ({
  ...(await original<typeof import("@/features/body-selection/api")>()),
  getSelection: async (_: string, personIndex: number) => ({
    personIndex,
    selectionRevision: 1,
    cardId: null,
    resolutionStatus: "ready",
    resolvedBody: { characterId: "male-0" },
  }),
  getOptions: vi.fn(async () => ({
    characters: Array.from({ length: 7 }, (_, i) => ({
      characterId: "male-" + i,
      selectable: true,
      displayName: "종류 " + i,
    })),
  })),
  getPreferences: async () => ({ cards: [] }),
  putSelection: vi.fn(async (_job, personIndex, change) => ({
    personIndex,
    selectionRevision: 2,
    resolutionStatus: "ready",
    resolvedBody: { characterId: change.characterId },
  })),
}));
vi.mock("@/features/body-selection/LiveBodyView", () => ({
  NeutralImage: () => null,
  ShapeThumb: () => null,
}));
const jobId = "quick-route";
function person(index: number): PersonResult {
  return {
    index,
    confidence: "high",
    skeletonState: "valid",
    skeletonSource: "full_image",
    coverageClass: "full",
    fallbackMode: "none",
    refineAllowed: false,
    refinableLimbs: [],
    candidates: [1, 2].map((rank) => ({
      id: index + "-" + rank,
      poseId: null,
      rank,
      title: "포즈 " + rank,
      tags: [],
      matchLevel: "high",
      reviewRequired: index === 4,
      thumbnailUrl: "data:image/png;base64,AA==",
      previewImages: [],
      bvhAvailable: true,
    })),
  };
}
function Viewer({ compact }: { compact: boolean }) {
  const analysis = useAnalysisResult(jobId);
  const mode = useQuickMode(analysis);
  return (
    <>
      {mode.actions}
      {mode.quick && (
        <QuickWorkspace
          analysis={analysis}
          header={mode.header}
          jobId={jobId}
          compact={compact}
          busy={false}
          error={null}
          details={() => {}}
          confirm={() => {}}
        />
      )}
    </>
  );
}
function mount(compact = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData<AnalysisResult>(poseQueryKeys.result(jobId), {
    jobId: "job_42",
    people: [person(0), person(4)],
    capabilities: {
      handSelection: true,
      fbxExport: true,
      refine: false,
      characterSelection: false,
      bodyPreviews: true,
    },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <Viewer compact={compact} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  usePoseSelectionStore.getState().clearSelection();
  usePoseSelectionStore.getState().startJob(jobId, null);
  useInstallationStore.setState({
    credentials: { installationId: "quick", deviceToken: "test", consentVersion: "test" },
  });
  useExportStore.setState({ format: "fbx", jobFormat: undefined });
  useUploadStore.getState().setDraft({
    id: "rough",
    source: "file",
    file: new File(["png"], "rough.png"),
    previewUrl: "data:image/png;base64,AA==",
    originalName: "rough.png",
    mimeType: "image/png",
    width: 100,
    height: 100,
    createdAt: "",
  });
});
const button = (name: string | RegExp) => screen.getByRole("button", { name });
it.each([false, true])(
  "uses the original person indexes, guards review-only poses and scrolls the catalog locally (compact=%s)",
  async (compact) => {
    mount(compact);
    await screen.findByRole("button", { name: /체형 남성 종류 0/ });
    const label = await screen.findByRole("button", { name: "오른손 편 손 변경" });
    expect(usePoseSelectionStore.getState().selectedByPerson).toEqual({ 0: "0-1" });
    fireEvent.mouseOver(label);
    expect(screen.getByRole("img", { name: "오른손 편 손 확대" })).toBeTruthy();
    fireEvent.click(label);
    fireEvent.click(button("더보기 6"));
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "검색어 c" } });
    const card = button("동작 c");
    fireEvent.wheel(card, { deltaY: 120 });
    expect(usePoseSelectionStore.getState().quick.index).toBeUndefined();
    fireEvent.click(card);
    await waitFor(() =>
      expect(putHandSelection).toHaveBeenCalledWith(
        "job_42",
        expect.objectContaining({ personIndex: 0 }),
        { right: "c" },
      ),
    );
    await screen.findByRole("button", { name: "오른손 동작 c 변경" });
    const right = within(screen.getByRole("group", { name: "오른손" }));
    expect(right.getByRole("button", { name: "동작 c" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button("양손 연결"));
    fireEvent.click(right.getByRole("button", { name: "주먹" }));
    await waitFor(() =>
      expect(putHandSelection).toHaveBeenLastCalledWith(
        "job_42",
        expect.objectContaining({ revision: 1 }),
        { left: "fist", right: "fist" },
      ),
    );
    await screen.findByRole("button", { name: "왼손 주먹 변경" });
    fireEvent.wheel(button("손 모양"), { deltaY: 120 });
    expect(usePoseSelectionStore.getState().quick.index).toBe(4);
    expect(usePoseSelectionStore.getState().quick.tab).toBe("hand");
    fireEvent.click(button(/^포즈/));
    const explicitPick = button("1번 포즈 선택");
    expect(explicitPick.hasAttribute("data-tour")).toBe(false);
    expect(usePoseSelectionStore.getState().selectedByPerson[4]).toBeUndefined();
    fireEvent.click(explicitPick);
    expect(usePoseSelectionStore.getState().selectedByPerson[4]).toBe("4-1");
    expect(await screen.findByRole("button", { name: "2명 확인하기" })).toHaveAttribute(
      "data-tour",
      "jobs.confirm",
    );
    fireEvent.click(button("2. 포즈 2"));
    expect(usePoseSelectionStore.getState().selectedByPerson).toEqual({ 0: "0-1", 4: "4-2" });
    fireEvent.click(screen.getByLabelText("저장에 포함"));
    expect(usePoseSelectionStore.getState().selectedByPerson).toEqual({ 0: "0-1" });
    fireEvent.click(button("이 인물 변경 되돌리기"));
    expect(usePoseSelectionStore.getState().selectedByPerson[4]).toBe("4-2");
  },
  20_000,
);
it("keeps an out-of-strip body in the quick choices and skips hand requests for BVH", async () => {
  useExportStore.setState({ format: "bvh" });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: /체형 남성 종류 0/ }));
  expect(screen.queryByRole("button", { name: "손 모양" })).toBeNull();
  expect(getOptions).toHaveBeenCalled();
  fireEvent.click(button("더보기 7"));
  fireEvent.click(button("남성 종류 6"));
  await screen.findByRole("button", { name: /체형 남성 종류 6/ });
  expect(putSelection).toHaveBeenCalledWith(
    "job_42",
    0,
    { intent: "manual", characterId: "male-6" },
    1,
  );
  fireEvent.click(button("원본 보기"));
  expect(button("종류 6").getAttribute("aria-pressed")).toBe("true");
});
