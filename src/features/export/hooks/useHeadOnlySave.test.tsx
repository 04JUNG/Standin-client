import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { AnalysisResult } from "@/features/pose-viewer/api/pose.contract";
import { usePoseSelectionStore } from "@/features/pose-viewer/store/poseSelectionStore";
import { useExportStore } from "../store/exportStore";
import { useInstallationStore } from "@/features/installation/installationStore";
import { bodyKeys } from "@/features/body-selection/api";
import { handKeys } from "@/features/hand-selection/api";
import { selection as hands } from "@/features/hand-selection/fixtures";
import type { BodySelection } from "@/features/body-selection/contract";
import { poseQueryKeys } from "@/features/pose-viewer/queryKeys";
import { env } from "@/shared/lib/env";
import { SKIN_CHOICES, type SkinId } from "@/features/pose-viewer/skin/skinChoices";
import { bvhFixture } from "@/test/humanReferenceFixture";
import { BVHLoader } from "three/addons/loaders/BVHLoader.js";
const mock = vi.hoisted(() => ({
  bytes: vi.fn(),
  body: vi.fn(),
  hand: vi.fn(),
  save: vi.fn(),
  interactiveDownload: vi.fn(),
  track: vi.fn(),
  packetCharacter: undefined as string | undefined,
  skin: "default" as string,
}));
vi.mock("@/features/pose-viewer/interactive/session", () => ({
  invalidateInteractiveJob: vi.fn(),
  interactiveController: () => ({
    snapshot: () => ({
      binding: "final-binding",
      ...(mock.packetCharacter
        ? { model: { state: { identity: { body: { characterId: mock.packetCharacter } } } } }
        : {}),
      operation: {
        candidateId: "pick0",
        fileUrl: "/fixture/final-skin.fbx",
        ...(mock.skin === "default" ? {} : { skin: { version: "fbx-skin-v1", id: mock.skin } }),
      },
    }),
    download: mock.interactiveDownload,
    ready: () => true,
  }),
}));
vi.mock("@/shared/lib/env", () => ({ env: { useMockPoseApi: false, isProduction: false } }));
vi.mock("@/shared/api/client", async (original) => ({
  ...(await original<typeof import("@/shared/api/client")>()),
  apiFetchBytes: mock.bytes,
}));
vi.mock("@/features/body-selection/review", async (original) => ({
  ...(await original<typeof import("@/features/body-selection/review")>()),
  downloadBodyReview: mock.body,
}));
vi.mock("@/features/hand-selection/api", async (original) => ({
  ...(await original<typeof import("@/features/hand-selection/api")>()),
  downloadHandReview: mock.hand,
}));
vi.mock("../api/export.service", () => ({ exportService: { saveCandidates: mock.save } }));
vi.mock("@/features/analytics/analyticsClient", () => ({
  trackEvent: mock.track,
  currentSurface: () => "app",
  resetAnalyticsQueue: vi.fn(),
}));
vi.mock("@/features/models/hooks/useModelCatalog", () => ({
  useModelCatalog: () => ({
    data: {
      defaultCharacterId: "master",
      characters: [{ characterId: "master", displayName: "Master", availability: "available" }],
    },
  }),
}));
const { useSaveFlow } = await import("./useSaveFlow");
const body = {
  resolutionStatus: "ready",
  selectionRevision: 1,
  resolvedBody: { assetSha256: "a".repeat(64), characterId: "master" },
} as BodySelection;
const url = (index: number) =>
  `/v1/pose-candidates/pose/export?jobId=job&personIndex=${index}&candidateId=pick${index}`;
beforeEach(() => {
  vi.clearAllMocks();
  mock.skin = "default";
  mock.packetCharacter = undefined;
  mock.interactiveDownload.mockResolvedValue({ bytes: new Uint8Array([9]) });
  mock.bytes.mockResolvedValue(new Uint8Array([1]));
  mock.body.mockResolvedValue(new Uint8Array([2]));
  mock.hand.mockResolvedValue(new Uint8Array([3]));
  mock.save.mockResolvedValue([{ path: "/fixture/result.fbx" }]);
  useExportStore.setState({
    partialConsentBinding: undefined,
    individualConsentBinding: undefined,
    jobId: "job",
    folder: "/fixture",
    format: "fbx",
    fileName: "pose.fbx",
    status: "idle",
    savedPaths: [],
    error: null,
  });
  usePoseSelectionStore.setState({
    jobId: "job",
    selectedByPerson: { 0: "pick0" },
    refineByPerson: {},
    characterId: "master",
    characterByPerson: {},
    skinByPerson: {},
    outlineByPerson: {},
    outlineEditingByPerson: {},
  });
  useInstallationStore.setState({
    credentials: { installationId: "owner", deviceToken: "fixture", consentVersion: "2026-08-02" },
  });
});
function mount(
  scopes: string[],
  bodyMode = false,
  staleBodyHands = false,
  generatedMixed = false,
  selectedBody = body,
  finalSkin?: SkinId,
) {
  const qc = new QueryClient();
  qc.setQueryData(poseQueryKeys.result("job"), {
    jobId: "job",
    capabilities: {
      fbxExport: true,
      ...(finalSkin
        ? {
            interactiveState: {
              schemaVersion: "standin.interactive-http.v1",
              available: true,
              transport: "polling",
              localHands: false,
              initialFbxRequired: true,
            },
          }
        : {}),
      outputScopeCropping: true,
      handSelection: true,
      characterSelection: true,
      bodyPreviews: bodyMode,
    },
    people: scopes.map((scope, index) => ({
      index,
      outputScope: {
        selection: scope,
        resolved: scope,
        detected: "head",
        detectionSource: "vlm_person",
        resolutionSource: "user",
      },
      candidates: [
        {
          id: `pick${index}`,
          bvhUrl: url(index),
          ...(generatedMixed
            ? {
                source: index === 0 ? "generation" : "library",
                poseId: index === 0 ? null : "pose",
                manualExportAllowed: true,
                lookupAllowed: true,
                bvhAvailable: true,
                sourceBvhSha256: "a".repeat(64),
              }
            : {}),
        },
      ],
    })),
  } as AnalysisResult);
  usePoseSelectionStore.setState({
    selectedByPerson: Object.fromEntries(scopes.map((_, i) => [i, `pick${i}`])),
    ...(finalSkin ? { skinByPerson: { 0: finalSkin } } : {}),
  });
  scopes.forEach((scope, i) => {
    qc.setQueryData(handKeys.selection("owner", "job", i), { ...hands, personIndex: i });
    if (bodyMode) {
      qc.setQueryData(bodyKeys.selection("owner", "job", i), selectedBody);
      qc.setQueryData([...bodyKeys.person("owner", "job", i), "review", `pick${i}`], {
        candidateId: `pick${i}`,
        personIndex: i,
        exportUrl: url(i),
        scope,
        selection: selectedBody,
        downloadUrl: "/fixture/paired.fbx",
        ...(staleBodyHands
          ? { hands: { revision: hands.revision, librarySha256: hands.library_sha256 } }
          : {}),
      });
    }
    if (scope === "half")
      qc.setQueryData(["framed-preview", "owner", `pick${i}`], {
        handReceipt: {
          revision: hands.revision,
          librarySha256: hands.library_sha256,
          downloadUrl:
            url(i).replace("/export", "/framed") + "&outputScope=half&characterId=master",
        },
      });
  });
  const hook = renderHook(() => useSaveFlow("job"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    ),
  });
  act(() => hook.result.current.confirmIndividual());
  return hook;
}
it.each(["head", "shoulder_head", "bust"])(
  "saves %s using the framed artifact without requiring stale cached hand receipts",
  async (scope) => {
    const hook = mount([scope]);
    await waitFor(() => expect(hook.result.current.status).toBe("saved"));
    expect(mock.bytes.mock.calls[0]?.[0]).toContain(`outputScope=${scope}`);
    expect(mock.bytes.mock.calls[0]?.[0]).not.toContain("handSelectionRevision");
    expect(mock.hand).not.toHaveBeenCalled();
  },
);
it("a head/body scene skips hands only for the head person", async () => {
  const hook = mount(["head", "half"]);
  await waitFor(() => expect(hook.result.current.status).toBe("saved"));
  expect(mock.bytes).toHaveBeenCalledTimes(1);
  expect(mock.hand).toHaveBeenCalledTimes(1);
  expect(mock.hand.mock.calls[0]?.[0].downloadUrl).toContain("personIndex=1");
});
it("head with body selection accepts the paired no-hand body receipt despite the hand capability", async () => {
  const hook = mount(["head"], true);
  await waitFor(() => expect(hook.result.current.status).toBe("saved"));
  expect(mock.body).toHaveBeenCalledTimes(1);
  expect(mock.hand).not.toHaveBeenCalled();
});
it("head rejects an old body receipt that still carries hand identity", async () => {
  const hook = mount(["head"], true, true);
  await waitFor(() => expect(hook.result.current.status).toBe("error"));
  expect(mock.body).not.toHaveBeenCalled();
  expect(mock.save).not.toHaveBeenCalled();
});

it.each([
  ["PREVIEW_UNAVAILABLE", "choose"],
  ["PREVIEW_HASH_MISMATCH", "choose"],
  ["BODY_PREVIEW_STALE", "review"],
  ["HANDS_CHANGED", "review"],
  ["OUTPUT_SCOPE_CHANGED", "review"],
  ["CONVERTER_TIMEOUT", "retry"],
])("preserves %s at save and writes no substitute", async (code, action) => {
  const { ApiError } = await import("@/shared/api/errors");
  mock.bytes.mockRejectedValueOnce(new ApiError(409, code!, "private BVH token"));
  const { result } = mount(["head"]);
  await waitFor(() => expect(result.current.status).toBe("error"));
  expect(result.current.recovery.action).toBe(action);
  expect(result.current.error).not.toContain("private");
  expect(result.current.error).not.toContain("폴더");
  expect(mock.save).not.toHaveBeenCalled();
});

it("saves generated/library mixed people as the exact individual reviewed bytes", async () => {
  mock.body.mockImplementation(async (receipt) => new Uint8Array([receipt.personIndex + 7]));
  const hook = mount(["head", "head"], true, false, true);
  await waitFor(() => expect(hook.result.current.status).toBe("saved"));
  expect(mock.body).toHaveBeenCalledTimes(2);
  const files = mock.save.mock.calls[0]?.[0].files;
  expect(files).toHaveLength(2);
  expect(files[0].content).toEqual(new Uint8Array([7]));
  expect(files[1].content).toEqual(new Uint8Array([8]));
  expect(files[0].fileName).not.toBe(files[1].fileName);
});

it("saves the reviewed male fallback when body detection failed", async () => {
  const fallback = {
    ...body,
    resolvedBody: { ...body.resolvedBody!, characterId: "male-base-v0-7-2" },
    resolvedSource: "catalog_default_fallback",
    recommendation: { status: "unavailable", body: null, reasonCodes: [] },
  } as BodySelection;
  const hook = mount(["head"], true, false, false, fallback);
  await waitFor(() => expect(hook.result.current.status).toBe("saved"));
  expect(mock.body.mock.calls[0]?.[0].selection.resolvedBody.characterId).toBe("male-base-v0-7-2");
  expect(mock.save).toHaveBeenCalledTimes(1);
});

it("a late download after another person's selection changes writes no stale file", async () => {
  const finishes: ((bytes: Uint8Array) => void)[] = [];
  mock.bytes.mockImplementation(
    () =>
      new Promise<Uint8Array>((resolve) => {
        finishes.push(resolve);
      }),
  );
  const hook = mount(["head", "head"]);
  await waitFor(() => expect(mock.bytes).toHaveBeenCalledTimes(2));
  act(() => usePoseSelectionStore.setState({ selectedByPerson: { 0: "pick0", 1: "new-pick" } }));
  // Both downloads are obsolete as a group; releasing the last one cannot save.
  await act(async () => finishes.forEach((finish) => finish(new Uint8Array([1]))));
  await waitFor(() => expect(hook.result.current.status).toBe("error"));
  expect(mock.save).not.toHaveBeenCalled();
});

it("never falls back to a legacy unoutlined file when a nonzero outline is selected", async () => {
  const hook = mount(["head"]);
  act(() => usePoseSelectionStore.getState().setPersonOutline(0, 1.2));
  await act(async () => {
    await hook.result.current.retry();
  });
  expect(mock.save).not.toHaveBeenCalled();
  expect(mock.bytes).not.toHaveBeenCalled();
  expect(mock.body).not.toHaveBeenCalled();
  expect(hook.result.current.error).toBeTruthy();
  act(() => usePoseSelectionStore.getState().setPersonOutline(0, 0));
  hook.unmount();
});

it("drops a late zero download when width changes before the native write", async () => {
  let finish!: (bytes: Uint8Array) => void;
  mock.bytes.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const hook = mount(["head"]);
  let saving!: Promise<unknown>;
  act(() => {
    saving = hook.result.current.retry();
  });
  await waitFor(() => expect(mock.bytes).toHaveBeenCalledOnce());
  act(() => usePoseSelectionStore.getState().setPersonOutline(0, 0.65));
  await act(async () => {
    finish(new Uint8Array([1]));
    await saving;
  });
  expect(mock.save).not.toHaveBeenCalled();
  act(() => usePoseSelectionStore.getState().setPersonOutline(0, 0));
  hook.unmount();
});

it("reports the downloaded interactive body instead of the pinned default character", async () => {
  const previous = env.interactivePreview;
  Object.defineProperty(env, "interactivePreview", { value: true, configurable: true });
  try {
    mock.packetCharacter = "female-base-lod-v4-20261118";
    const selectedBody = {
      ...body,
      resolvedBody: { ...body.resolvedBody!, characterId: mock.packetCharacter },
    };
    const hook = mount(["head"], true, false, false, selectedBody, "default");
    await waitFor(() => expect(hook.result.current.status).toBe("saved"));
    expect(mock.track).toHaveBeenCalledWith(
      "export_completed",
      expect.objectContaining({
        characterId: "female-base-lod-v4-20261118",
      }),
      "job",
    );
    hook.unmount();
  } finally {
    Object.defineProperty(env, "interactivePreview", { value: previous, configurable: true });
  }
});

it.each(SKIN_CHOICES)(
  "saves $label from final operations when static Top5 assets are absent",
  async ({ id }) => {
    const previous = env.interactivePreview;
    Object.defineProperty(env, "interactivePreview", { value: true, configurable: true });
    try {
      mock.skin = id;
      const hook = mount(["head"], false, false, false, body, id);
      await waitFor(() => expect(hook.result.current.status).toBe("saved"));
      expect(mock.interactiveDownload).toHaveBeenCalledWith(
        "final-binding",
        expect.any(AbortSignal),
      );
      expect(mock.save.mock.calls[0]?.[0].files[0].content).toEqual(new Uint8Array([9]));
      expect(mock.bytes).not.toHaveBeenCalled();
      expect(mock.body).not.toHaveBeenCalled();
      expect(mock.hand).not.toHaveBeenCalled();
      hook.unmount();
    } finally {
      Object.defineProperty(env, "interactivePreview", { value: previous, configurable: true });
    }
  },
);

it.each(["default format", "additional download"])(
  "saves the selected BVH with interactive FBX available (%s)",
  async (mode) => {
    const previous = env.interactivePreview;
    Object.defineProperty(env, "interactivePreview", { value: true, configurable: true });
    try {
      mock.skin = "flesh";
      const bvh = bvhFixture(35);
      const bytes = new TextEncoder().encode(bvh);
      mock.bytes.mockResolvedValue(bytes);
      const additional = mode === "additional download";
      if (!additional) {
        useExportStore.setState({ format: "bvh" });
        usePoseSelectionStore.setState({ outlineByPerson: { 0: 1 } });
      }
      mock.save.mockImplementation(async ({ files }) =>
        files.map(({ fileName }: { fileName: string }) => ({ path: `/fixture/${fileName}` })),
      );
      const hook = mount(["head"], true, false, false, body, "flesh");
      try {
        if (additional) {
          await waitFor(() => expect(hook.result.current.status).toBe("saved"));
          await act(() => hook.result.current.saveAlsoAs("bvh"));
          expect(hook.result.current.savedPaths.some((path) => path.endsWith(".fbx"))).toBe(true);
        }
        await waitFor(() => expect(hook.result.current.status).toBe("saved"));
        expect(mock.bytes).toHaveBeenCalledTimes(1);
        expect(mock.bytes).toHaveBeenCalledWith(`${url(0)}&format=bvh`, {
          auth: false,
          signal: expect.any(AbortSignal),
        });
        expect(mock.interactiveDownload).toHaveBeenCalledTimes(additional ? 1 : 0);
        const [file] = mock.save.mock.lastCall?.[0].files ?? [];
        expect(file.fileName).toMatch(/\.bvh$/);
        expect(file.content).toEqual(bytes);
        const parsed = new BVHLoader().parse(new TextDecoder().decode(file.content));
        expect(
          parsed.clip.tracks.find((track) => track.name === "upperarm.L.quaternion")?.values[2],
        ).toBeCloseTo(Math.sin((35 * Math.PI) / 360));
      } finally {
        hook.unmount();
      }
    } finally {
      Object.defineProperty(env, "interactivePreview", { value: previous, configurable: true });
    }
  },
);
