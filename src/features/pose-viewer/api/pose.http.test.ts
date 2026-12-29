import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetApiClient, setAccessToken, setInstallationCredentials } from "@/shared/api/client";
import { env } from "@/shared/lib/env";
import { __resetAnalysisJobs, poseHttp } from "./pose.http";
import { campaignCounter } from "@/features/installation/campaignCounts";

vi.mock("@/features/installation/campaignCounts", () => ({
  campaignCounter: { analysisStarted: vi.fn(), analysisSucceeded: vi.fn() },
}));
import { exampleSnapshot } from "@/dev/analysis-progress-fixture";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("poseHttp", () => {
  it("retains only reliable original face coordinates on each indexed result", async () => {
    const skeleton = {
      schemaVersion: "coco17-v1",
      keypoints: Array.from({ length: 17 }, (_, i) => [i + 20, 32]),
      scores: [1.08, 0.1, 0.8, 0, 0, ...Array(12).fill(1)],
    };
    const person = { tags: {}, candidates: [], skeletonState: "partial", skeleton };
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        jobId: "job_faces",
        notes: [],
        candidatesByPerson: [
          { ...person, personIndex: 4 },
          { ...person, personIndex: 2, skeletonState: "suspect" },
          { ...person, personIndex: 8, skeleton: { ...skeleton, scores: [1] } },
          { ...person, personIndex: 9, skeleton: null },
        ],
      }),
    );
    const result = await poseHttp.loadResult({ jobId: "job_faces" });
    expect(result.people.map((p) => [p.index, p.facePoints])).toEqual([
      [
        4,
        [
          [20, 32],
          [22, 32],
        ],
      ],
      [2, undefined],
      [8, undefined],
      [9, undefined],
    ]);
  });

  it.each([true, false])(
    "accepts optional progress (%s) and completes without an animation delay",
    async (valid) => {
      vi.useFakeTimers();
      const onProgress = vi.fn();
      const snapshot = exampleSnapshot("understanding");
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ jobId: "job_live", status: "queued" }, 202))
        .mockResolvedValueOnce(
          jsonResponse({
            jobId: "job_live",
            status: "running",
            progress: valid ? snapshot : { ...snapshot, version: "unknown" },
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse({
            jobId: "job_live",
            status: "completed",
            progress: exampleSnapshot("refining"),
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse({
            jobId: "job_live",
            notes: [],
            candidatesByPerson: [{ personIndex: 0, tags: {}, candidates: [] }],
          }),
        );
      const request = poseHttp.analyze({
        jobId: `client_live_${valid}`,
        file: new File(["png"], "rough.png", { type: "image/png" }),
        source: "file",
        width: 250,
        height: 315,
        onProgress,
      });
      await vi.advanceTimersByTimeAsync(800);
      await expect(request).resolves.toMatchObject({ jobId: "job_live" });
      expect(onProgress.mock.calls.map(([phase]) => phase)).toEqual([
        "uploading",
        valid ? "understanding" : "running",
        "preparing",
      ]);
      expect(onProgress.mock.calls[1][1]).toEqual(valid ? snapshot : undefined);
      expect(fetchMock).toHaveBeenCalledTimes(4);
    },
  );
  it("a failed Job wins over a late progress payload", async () => {
    const onProgress = vi.fn();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ jobId: "job_fail", status: "queued" }, 202))
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "job_fail",
          status: "failed",
          error: "INFERENCE_FAILED",
          progress: exampleSnapshot("ranking"),
        }),
      );
    await expect(
      poseHttp.analyze({
        jobId: "client_fail_progress",
        file: new File(["png"], "rough.png", { type: "image/png" }),
        source: "file",
        width: 250,
        height: 315,
        onProgress,
      }),
    ).rejects.toMatchObject({ code: "JOB_FAILED" });
    expect(onProgress.mock.calls.map(([phase]) => phase)).toEqual(["uploading"]);
  });

  it.each(["analyzing", "extracting", "searching", "refining", "ranking", "unknown-stage"])(
    "passes the integrated %s stage through only while the job is running",
    async (stage) => {
      vi.useFakeTimers();
      const onProgress = vi.fn();
      fetchMock
        .mockResolvedValueOnce(
          jsonResponse({ jobId: "stage-job", status: "queued", createdAt: "now" }, 202),
        )
        .mockResolvedValueOnce(jsonResponse({ jobId: "stage-job", status: "running", stage }))
        .mockResolvedValueOnce(
          jsonResponse({ jobId: "stage-job", status: "completed", stage: "refining" }),
        )
        .mockResolvedValueOnce(
          jsonResponse({
            jobId: "stage-job",
            notes: [],
            candidatesByPerson: [{ personIndex: 0, tags: {}, candidates: [] }],
          }),
        );
      const request = poseHttp.analyze({
        jobId: "stage-client",
        file: new File(["png"], "rough.png", { type: "image/png" }),
        source: "file",
        width: 100,
        height: 100,
        onProgress,
      });
      await vi.advanceTimersByTimeAsync(800);
      await expect(request).resolves.toMatchObject({ jobId: "stage-job" });
      expect(onProgress.mock.calls.map(([value]) => value)).toEqual([
        "uploading",
        stage === "unknown-stage" ? "running" : stage,
        "preparing",
      ]);
    },
  );
  it("reports observed milestones without reporting completion before fetching results", async () => {
    vi.useFakeTimers();
    const onProgress = vi.fn();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ jobId: "progress-job", status: "queued", createdAt: "now" }, 202),
      )
      .mockResolvedValueOnce(jsonResponse({ jobId: "progress-job", status: "queued" }))
      .mockResolvedValueOnce(jsonResponse({ jobId: "progress-job", status: "running" }))
      .mockResolvedValueOnce(jsonResponse({ jobId: "progress-job", status: "completed" }))
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "progress-job",
          notes: [],
          candidatesByPerson: [{ personIndex: 0, tags: {}, candidates: [] }],
        }),
      );
    const request = poseHttp.analyze({
      jobId: "progress-client",
      file: new File(["png"], "rough.png", { type: "image/png" }),
      source: "file",
      width: 100,
      height: 100,
      onProgress,
    });
    await vi.advanceTimersByTimeAsync(1_600);
    await expect(request).resolves.toMatchObject({ jobId: "progress-job" });
    expect(onProgress.mock.calls.map(([phase]) => phase)).toEqual([
      "uploading",
      "queued",
      "running",
      "preparing",
    ]);
  });

  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    __resetApiClient();
    __resetAnalysisJobs();
    setAccessToken("access-token");
    setInstallationCredentials({ installationId: "inst_1", deviceToken: "device-token" });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    __resetApiClient();
    __resetAnalysisJobs();
  });

  it.each([true, false])(
    "preserves explicit dynamic library refine only with its bound camera (%s)",
    async (validCamera) => {
      const hash = "a".repeat(64);
      fetchMock.mockResolvedValueOnce(
        jsonResponse({
          jobId: "job_saved",
          notes: [],
          capabilities: { refine: true },
          candidatesByPerson: [
            {
              personIndex: 0,
              tags: {},
              confidence: "low",
              fallbackMode: "soft",
              refineAllowed: true,
              refinableLimbs: ["left_arm"],
              posePresentation: { version: "dynamic-pose-presentation-v1" },
              candidates: [
                {
                  id: "qualified",
                  poseId: "registered",
                  rank: 1,
                  view: "front",
                  tags: [],
                  matchLevel: "low",
                  source: "library",
                  manualExportAllowed: true,
                  lookupAllowed: true,
                  releaseAllowed: false,
                  refineAllowed: true,
                  presentationKind: "library_match",
                  notExactMatch: false,
                  sourceBvhSha256: hash,
                  bvhAvailable: true,
                  camera: validCamera
                    ? {
                        version: "candidate-camera-v2",
                        source_bvh_sha256: hash,
                        rotation: [
                          [1, 0, 0],
                          [0, 1, 0],
                          [0, 0, 1],
                        ],
                      }
                    : undefined,
                },
              ],
            },
          ],
        }),
      );
      const result = await poseHttp.loadResult({ jobId: "job_saved" });
      expect(result.people[0].refineAllowed).toBe(validCamera);
      expect(result.people[0].candidates[0].refineAllowed).toBe(validCamera);
      expect(result.people[0].candidates[0].releaseAllowed).toBe(false);
      expect(result.people[0].candidates[0].bvhAvailable).toBe(true);
      expect(campaignCounter.analysisSucceeded).not.toHaveBeenCalled();
    },
  );

  it.each([null, "pretend-library-id"])(
    "reads generated identity without inventing a library ID (%s)",
    async (poseId) => {
      const id = "preview_" + "a".repeat(64),
        hash = "b".repeat(64);
      fetchMock.mockResolvedValueOnce(
        jsonResponse({
          jobId: "job_saved",
          notes: [],
          capabilities: { sceneExport: true, sceneRefinement: true, fbxExport: true },
          candidatesByPerson: [
            {
              personIndex: 0,
              tags: {},
              candidates: [
                {
                  id,
                  poseId,
                  rank: 1,
                  view: "front",
                  tags: ["새로 만든 포즈"],
                  matchLevel: "low",
                  source: "generation",
                  bvhAvailable: true,
                  manualExportAllowed: true,
                  lookupAllowed: true,
                  releaseAllowed: false,
                  sourceBvhSha256: hash,
                },
              ],
            },
          ],
        }),
      );
      const result = await poseHttp.loadResult({ jobId: "job_saved" });
      const c = result.people[0].candidates[0];
      expect(c.id).toBe(id);
      expect(c.poseId).toBe(poseId);
      expect(c.source).toBe("generation");
      expect(c.releaseAllowed).toBe(false);
      expect(c.refineAllowed).toBe(false);
      expect(c.bvhAvailable).toBe(poseId === null);
      if (poseId === null) {
        expect(c.bvhUrl).toContain(`/pose-candidates/${id}/export?`);
        expect(c.posterUrl).toContain(`/people/0/pose-previews/${id}/${hash}/poster`);
      } else expect(c.bvhUrl).toBeUndefined();
      expect(result.capabilities.sceneExport).toBe(true);
    },
  );

  it.each([undefined, false, true])(
    "honors explicit read-only selection capability without enabling interactive operations (%s)",
    async (selectionPreview) => {
      const flag = env.interactivePreview;
      Object.defineProperty(env, "interactivePreview", { value: false, configurable: true });
      try {
        fetchMock.mockResolvedValueOnce(
          jsonResponse({
            jobId: "job_saved",
            notes: [],
            candidatesByPerson: [{ personIndex: 0, tags: {}, candidates: [] }],
            capabilities: { selectionPreview },
          }),
        );
        const result = await poseHttp.loadResult({ jobId: "job_saved" });
        expect(result.capabilities.selectionPreview).toBe(
          selectionPreview === true ? true : undefined,
        );
        expect(result.capabilities.interactivePreview).toBeUndefined();
      } finally {
        Object.defineProperty(env, "interactivePreview", { value: flag, configurable: true });
      }
    },
  );

  it("accepts a validated per-candidate static preview without requiring full Top-5 coverage", async () => {
    const source = "a".repeat(64),
      character = "b".repeat(64);
    const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const asset = {
      schemaVersion: "interactive-static-asset-v1",
      url: "/v1/analysis/jobs/job_partial/people/0/interactive-static/a/artifact",
      sha256: "c".repeat(64),
      bytes: 5000,
      sourceSha256: source,
      characterId: "male-default83-v0-7-6-p1",
      characterSha256: character,
      revision: "static-v1",
      scope: "full",
      modelVersion: "posed-mesh-v1",
      camera: {
        schemaVersion: "interactive-camera-v1",
        projection: "orthographic",
        viewMatrix: matrix,
        projectionMatrix: matrix,
        matrixLayout: "column-major",
        basis: "right-handed-Y-up",
        clipSpace: "webgl-minus-one-to-one",
        origin: "hips",
        units: "meters",
        distanceTorso: 12,
        torsoReferenceSha256: character,
        target: [0, 0, 0],
        referenceAspect: 1,
        framing: "projection-includes-center-scale-crop",
        baked: "none",
      },
    };
    const candidates = ["a", "b", "c"].map((id, index) => ({
      id,
      poseId: id,
      rank: index + 1,
      tags: [],
      matchLevel: "high",
      source: "library",
      lookupAllowed: true,
      releaseAllowed: true,
      bvhAvailable: true,
      sourceBvhSha256: source,
      interactivePreview:
        index === 0 ? asset : index === 1 ? { ...asset, sourceSha256: "d".repeat(64) } : undefined,
    }));
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        jobId: "job_partial",
        notes: [],
        candidatesByPerson: [{ personIndex: 0, tags: {}, candidates }],
        capabilities: { selectionPreview: true },
      }),
    );
    const result = await poseHttp.loadResult({ jobId: "job_partial" });
    expect(result.capabilities.interactivePreview).toBeUndefined();
    expect(
      result.people[0].candidates.map((candidate) => candidate.interactivePreview?.asset),
    ).toEqual([asset, undefined, undefined]);
  });

  function semanticPayload(thumbnailUrl?: string) {
    return {
      jobId: "job_saved",
      source: "semantic",
      semantic: { query: "공을 던지는 자세", index: {} },
      notes: [],
      candidatesByPerson: [
        {
          personIndex: 0,
          box: null,
          tags: {},
          refineAllowed: false,
          candidates: Array.from({ length: 38 }, (_, i) => ({
            id: `candidate-${i}`,
            poseId: `throw-${i}`,
            rank: i + 1,
            view: "front",
            tags: [],
            matchLevel: "low",
            bvhAvailable: true,
            source: "semantic",
            manualExportAllowed: true,
            releaseAllowed: false,
            semantic: { familyId: `throw-${i}`, alternate: false, description: "던지는 자세" },
            thumbnailUrl:
              i === 0 && thumbnailUrl !== undefined
                ? thumbnailUrl
                : `/v1/pose-candidates/throw-${i}/thumbnail?view=front&revision=${"a".repeat(40)}`,
          })),
        },
      ],
    };
  }

  it("loads all 38 semantic results with deployed revisioned thumbnails without rendering", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(semanticPayload()));
    const result = await poseHttp.loadResult({ jobId: "job_saved" });
    expect(result.people[0].candidates).toHaveLength(38);
    expect(result.people[0].candidates[37].quickThumbnailUrl).toContain("&revision=");
    expect(result.people[0].candidates[37].posterUrl).toContain("/throw-37/poster?");
    expect(result.people[0].candidates[37].releaseAllowed).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    "/v1/pose-candidates/throw-0/thumbnail?view=front",
    `/v1/pose-candidates/throw-0/thumbnail?revision=${"b".repeat(64)}&view=front`,
  ])("accepts the legacy path and reordered revision parameters: %s", async (thumbnailUrl) => {
    fetchMock.mockResolvedValueOnce(jsonResponse(semanticPayload(thumbnailUrl)));
    await expect(poseHttp.loadResult({ jobId: "job_saved" })).resolves.toMatchObject({
      source: "semantic",
    });
  });

  it.each([
    "/v1/pose-candidates/other/thumbnail?view=front",
    "https://other.example/v1/pose-candidates/throw-0/thumbnail?view=front",
    "/v1/pose-candidates/throw-0/thumbnail?view=back",
    "/v1/pose-candidates/throw-0/thumbnail?view=front&revision=not-a-hash",
    "/v1/pose-candidates/throw-0/thumbnail?view=front&view=front",
    "/v1/pose-candidates/throw-0/thumbnail?view=front&revision=abcdef1&revision=abcdef2",
    "/v1/pose-candidates/throw-0/thumbnail?view=front&format=glb",
    "/v1/pose-candidates/throw-0/thumbnail?view=front#fragment",
  ])("still rejects foreign or malformed semantic thumbnail %s", async (thumbnailUrl) => {
    fetchMock.mockResolvedValueOnce(jsonResponse(semanticPayload(thumbnailUrl)));
    await expect(poseHttp.loadResult({ jobId: "job_saved" })).rejects.toMatchObject({
      code: "SEMANTIC_CONTRACT",
    });
  });

  it.each(["library", "semantic"])(
    "loads owned manual %s assets for save without upgrading search validation",
    async (source) => {
      fetchMock.mockResolvedValueOnce(
        jsonResponse({
          jobId: "job_saved",
          ...(source === "semantic" ? { source, semantic: { query: "던지기", index: {} } } : {}),
          notes: [],
          capabilities: { bodyPreviews: true, refine: true },
          candidatesByPerson: [
            {
              personIndex: 0,
              box: null,
              tags: {},
              fallbackMode: "hard",
              refineAllowed: false,
              routedSearch: {
                status: "partial_error",
                reason: "hand_skin_screen_unavailable_no_generation",
              },
              candidates: [
                {
                  id: "preview-owned",
                  poseId: "real-mirror",
                  rank: 1,
                  view: "front",
                  tags: [],
                  matchLevel: "low",
                  source,
                  manualExportAllowed: true,
                  releaseAllowed: false,
                  lookupAllowed: true,
                  sourceBvhSha256: "f".repeat(64),
                  bvhAvailable: true,
                  presentationKind: "mirror_reference",
                  ...(source === "semantic"
                    ? { semantic: { familyId: "pose", alternate: true, description: "반대 방향" } }
                    : {}),
                },
              ],
            },
          ],
        }),
      );
      const result = await poseHttp.loadResult({ jobId: "job_saved" });
      const person = result.people[0],
        candidate = person.candidates[0];
      expect(candidate).toMatchObject({
        manualExportAllowed: true,
        releaseAllowed: false,
        actualMeshValidated: false,
        refineAllowed: false,
        bvhAvailable: true,
        source,
        sourceBvhSha256: "f".repeat(64),
        presentationKind: "mirror_reference",
      });
      expect(candidate.bvhUrl).toContain(
        "real-mirror/export?jobId=job_saved&personIndex=0&candidateId=preview-owned",
      );
      expect(person.fallbackMode).toBe("soft");
      expect(person.routedSearch?.status).toBe("partial_error");
      expect(result.capabilities.bodyPreviews).toBe(true);
      expect(person.refineAllowed).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("preserves routed results but refuses refined/export URLs despite contradictory legacy permissions", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        jobId: "job_saved",
        notes: [],
        candidatesByPerson: [
          {
            personIndex: 0,
            box: null,
            tags: {},
            confidence: "low",
            fallbackMode: "soft",
            refineAllowed: true,
            routedSearch: {
              version: "fullbody-dynamic-v1",
              route: "hybrid",
              status: "ok",
              nearCandidateCount: 2,
            },
            candidates: [
              {
                id: "dynamic::pose",
                poseId: "pose",
                rank: 1,
                view: "front",
                tags: [],
                matchLevel: "low",
                source: "dynamic",
                rankScore: 0.01,
                releaseAllowed: true,
                refineAllowed: true,
                bvhAvailable: true,
              },
            ],
          },
        ],
      }),
    );
    const result = await poseHttp.loadResult({ jobId: "job_saved" });
    expect(result.people[0].routedSearch).toMatchObject({
      route: "hybrid",
      status: "ok",
      nearCandidateCount: 2,
    });
    expect(result.people[0].refineAllowed).toBe(false);
    expect(result.people[0].candidates[0]).toMatchObject({
      source: "dynamic",
      releaseAllowed: false,
      refineAllowed: false,
      rankScore: 0.01,
      bvhAvailable: false,
    });
    expect(result.people[0].candidates[0].bvhUrl).toBeUndefined();
  });

  it("camera rendering does not block an already completed analysis result", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        jobId: "job_saved",
        notes: [],
        candidatesByPerson: [
          {
            personIndex: 0,
            box: null,
            tags: {},
            candidates: [
              {
                id: "pose::back",
                poseId: "pose",
                rank: 1,
                view: "back",
                tags: ["front"],
                matchLevel: "medium",
                bvhAvailable: true,
                camera: { version: "candidate-camera-v1" },
                thumbnailUrl: "/v1/pose-candidates/pose/aligned?jobId=job_saved",
                quickThumbnailUrl: "/v1/pose-candidates/pose/thumbnail?view=back",
              },
            ],
          },
        ],
      }),
    );
    const result = await poseHttp.loadResult({ jobId: "job_saved" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.people[0]?.candidates[0]?.thumbnailUrl).toBe("");
    expect(result.people[0]?.candidates[0]?.deferredThumbnailUrl).toContain("/aligned?");
    expect(result.people[0]?.candidates[0]?.quickThumbnailUrl).toContain("/thumbnail?view=back");
  });

  it("인증된 multipart Job을 만들고 완료 결과를 클라이언트 후보로 변환한다", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ jobId: "server-job", status: "queued", createdAt: "now" }, 202),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "server-job",
          status: "completed",
          createdAt: "now",
          updatedAt: "now",
          error: null,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "server-job",
          notes: [],
          candidatesByPerson: [
            {
              personIndex: 0,
              box: [0, 0, 100, 100],
              tags: { shot: "full" },
              candidates: [
                {
                  id: "wave pose",
                  poseId: "wave pose",
                  rank: 1,
                  view: "front",
                  tags: ["standing", "solo"],
                  matchLevel: "high",
                  bvhAvailable: true,
                  thumbnailUrl: "/v1/pose-candidates/wave%20pose/thumbnail?view=front",
                },
              ],
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([137, 80, 78, 71]), {
          headers: { "Content-Type": "image/png" },
        }),
      );

    const file = new File(["image"], "rough.png", { type: "image/png" });
    const result = await poseHttp.analyze({
      jobId: "client-route-job",
      file,
      source: "file",
      width: 1,
      height: 1,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(campaignCounter.analysisStarted).toHaveBeenCalledWith("server-job");
    expect(campaignCounter.analysisSucceeded).toHaveBeenCalledWith("server-job");
    expect(fetchMock.mock.calls[0][0]).toBe(`${env.apiBaseUrl}/v1/analysis/jobs`);
    const createInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect(createInit.body).toBeInstanceOf(FormData);
    expect((createInit.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
    expect((createInit.headers as Record<string, string>)["Authorization"]).toBeUndefined();
    expect((createInit.headers as Record<string, string>)["X-Installation-Id"]).toBe("inst_1");
    expect(fetchMock.mock.calls[1][0]).toBe(`${env.apiBaseUrl}/v1/analysis/jobs/server-job`);
    expect(fetchMock.mock.calls[2][0]).toBe(`${env.apiBaseUrl}/v1/analysis/jobs/server-job/result`);
    expect(result.people[0].candidates[0].posterUrl).toContain("/poster?jobId=server-job");
    const requestSignals = fetchMock.mock.calls.map(
      (call) => (call[1] as RequestInit).signal as AbortSignal,
    );
    expect(requestSignals.every((signal) => signal instanceof AbortSignal)).toBe(true);
    // 폴링·결과·썸네일은 하나의 signal을 공유한다 — deadline 하나로 전부 끊긴다.
    const [creation, ...rest] = requestSignals;
    expect(rest.every((signal) => signal === rest[0])).toBe(true);
    // Job 생성만 별도 signal이다. 화면 이탈로 이 요청을 끊으면 서버가 이미 만든 Job의
    // jobId를 영영 모르게 되고, 그 Job이 동시 분석 슬롯을 잡은 채 남는다.
    expect(creation).not.toBe(rest[0]);
    // 이 fixture에는 품질 필드가 없다 = 구 BFF와의 순차 배포 창(E2E-12).
    // 그때 낙관적으로 해석하면 저정보 결과가 경고 없이 일반 후보처럼 보인다.
    expect(result).toEqual({
      sourceImage: {
        identity: "server-job:input",
        originalName: "rough.png",
        sha256: null,
        width: 1,
        height: 1,
        captureMapping: { status: "unavailable", reason: "not_recorded" },
      },
      jobId: "server-job",
      capabilities: {
        handSelection: false,
        semanticBodySelection: false,
        refine: false,
        refineRelease: false,
        fbxExport: false,
        sceneExport: false,
        characterSelection: false,
        outputScopeSelection: false,
        outputScopeCropping: false,
        bodyPreviews: false,
        presentationBodyPreviews: false,
        bodyPreviewAssets: false,
        modelPreview: false,
        candidateRerun: false,
      },
      people: [
        {
          index: 0,
          box: [0, 0, 100, 100],
          candidateShortfallReason: null,
          outputScope: {
            selection: "auto",
            detected: null,
            detectionSource: "unknown",
            resolved: "full",
            resolutionSource: "fallback",
          },
          confidence: "low",
          skeletonState: "invalid",
          skeletonSource: "none",
          coverageClass: "insufficient",
          fallbackMode: "soft",
          refineAllowed: false,
          refinableLimbs: [],
          candidates: [
            {
              id: "wave pose",
              poseId: "wave pose",
              rank: 1,
              title: "포즈 wave pose",
              tags: ["standing", "solo"],
              matchLevel: "high",
              thumbnailUrl: "",
              posterUrl:
                "/v1/pose-candidates/wave%20pose/poster?jobId=server-job&personIndex=0&candidateId=wave+pose",
              posterScope: "full",
              quickThumbnailUrl: "/v1/pose-candidates/wave%20pose/thumbnail?view=front",
              previewImages: [],
              modelUrl: null,
              bvhAvailable: true,
              bvhUrl:
                "/v1/pose-candidates/wave%20pose/export?jobId=server-job&personIndex=0&candidateId=wave+pose",
            },
          ],
        },
      ],
    });
  });

  it("품질 신호와 refine capability를 그대로 읽는다", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ jobId: "server-job", status: "queued", createdAt: "now" }, 202),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "server-job",
          status: "completed",
          createdAt: "now",
          updatedAt: "now",
          error: null,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "server-job",
          notes: [],
          capabilities: { refine: true },
          candidatesByPerson: [
            {
              personIndex: 0,
              box: null,
              tags: {},
              confidence: "high",
              skeletonState: "valid",
              skeletonSource: "full_image",
              coverageClass: "full",
              fallbackMode: "none",
              refineAllowed: true,
              refinableLimbs: ["left_arm"],
              candidates: [
                {
                  id: "p::front",
                  poseId: "p",
                  rank: 1,
                  view: "front",
                  tags: [],
                  matchLevel: "high",
                  bvhAvailable: true,
                },
              ],
            },
            // hard fallback — 후보가 없는 인물. 위 인물의 흐름은 계속 진행돼야 한다.
            {
              personIndex: 1,
              box: null,
              tags: {},
              confidence: "low",
              skeletonState: "missing",
              skeletonSource: "none",
              coverageClass: "insufficient",
              fallbackMode: "hard",
              refineAllowed: false,
              refinableLimbs: [],
              candidates: [],
            },
          ],
        }),
      );

    const result = await poseHttp.analyze({
      jobId: "client-route-job",
      file: new File(["image"], "rough.png", { type: "image/png" }),
      source: "file",
      width: 1,
      height: 1,
    });

    expect(result.capabilities.refine).toBe(true);
    // capabilities에 characterSelection이 통째로 없는 응답(구 BFF)은 false로 좁힌다.
    // 낙관적으로 읽으면 고른 체형과 다른 FBX가 저장된다.
    expect(result.capabilities.characterSelection).toBe(false);
    expect(result.people[0]).toMatchObject({
      confidence: "high",
      skeletonState: "valid",
      skeletonSource: "full_image",
      coverageClass: "full",
      fallbackMode: "none",
      refineAllowed: true,
      refinableLimbs: ["left_arm"],
    });
    expect(result.people[1]).toMatchObject({ fallbackMode: "hard", refineAllowed: false });
    // 서버 personIndex를 그대로 쓴다 — 화면에서 탐지 순서로 다시 번호를 매기지 않는다.
    expect(result.people.map((p) => p.index)).toEqual([0, 1]);
  });

  it("모르는 값은 안전한 쪽으로 좁힌다", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ jobId: "server-job", status: "queued", createdAt: "now" }, 202),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "server-job",
          status: "completed",
          createdAt: "now",
          updatedAt: "now",
          error: null,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "server-job",
          notes: [],
          candidatesByPerson: [
            {
              personIndex: 0,
              box: null,
              tags: {},
              confidence: "excellent",
              coverageClass: "mostly",
              // 후보가 있는데 hard라고 오면 화면이 후보를 통째로 숨긴다 → soft로 낮춘다.
              fallbackMode: "hard",
              candidates: [
                {
                  id: "p::front",
                  poseId: "p",
                  rank: 1,
                  view: "front",
                  tags: [],
                  matchLevel: "high",
                  bvhAvailable: true,
                },
              ],
            },
          ],
        }),
      );

    const result = await poseHttp.analyze({
      jobId: "client-route-job",
      file: new File(["image"], "rough.png", { type: "image/png" }),
      source: "file",
      width: 1,
      height: 1,
    });

    expect(result.people[0]).toMatchObject({
      confidence: "low",
      coverageClass: "insufficient",
      fallbackMode: "soft",
      refineAllowed: false,
    });
  });

  it("서버 Job이 실패하면 사용자용 분석 오류를 반환한다", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ jobId: "failed-job", status: "queued", createdAt: "now" }, 202),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "failed-job",
          status: "failed",
          createdAt: "now",
          updatedAt: "now",
          error: "INFERENCE_FAILED",
        }),
      );

    await expect(
      poseHttp.analyze({
        jobId: "client-route-job",
        file: new File(["image"], "rough.png", { type: "image/png" }),
        source: "file",
        width: 1,
        height: 1,
      }),
    ).rejects.toThrow("포즈 분석에 실패했습니다");
    expect(campaignCounter.analysisSucceeded).not.toHaveBeenCalled();
  });

  it("응답이 없는 HTTP 요청을 전체 Job deadline에 실제로 중단한다", async () => {
    vi.useFakeTimers();
    let requestSignal: AbortSignal | undefined;
    fetchMock.mockImplementation((_input: RequestInfo | URL, init?: RequestInit) => {
      requestSignal = init?.signal as AbortSignal;
      return new Promise<Response>((_resolve, reject) => {
        requestSignal?.addEventListener(
          "abort",
          () => reject(requestSignal?.reason ?? new DOMException("Aborted", "AbortError")),
          { once: true },
        );
      });
    });

    const pending = poseHttp.analyze({
      jobId: "client-route-job",
      file: new File(["image"], "rough.png", { type: "image/png" }),
      source: "file",
      width: 1,
      height: 1,
    });
    const assertion = expect(pending).rejects.toMatchObject({ code: "TIMEOUT" });

    await vi.advanceTimersByTimeAsync(180_000);
    expect(requestSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(30_000);

    await assertion;
    expect(requestSignal?.aborted).toBe(true);
  });

  // 취소는 폴링을 끊는다. 다만 Job 생성 요청은 끊지 않는다 — 끊으면 서버가 이미 만든
  // Job의 jobId를 모르게 되고, 그 Job이 동시 분석 슬롯을 잡은 채 남아 다음 시도를 막는다.
  it("React Query가 취소하면 진행 중인 폴링을 즉시 중단한다", async () => {
    const controller = new AbortController();
    let createSignal: AbortSignal | undefined;
    let pollSignal: AbortSignal | undefined;
    fetchMock.mockImplementation((_input: RequestInfo | URL, init?: RequestInit) => {
      const signal = init?.signal as AbortSignal;
      if (init?.method === "POST") {
        createSignal = signal;
        return Promise.resolve(
          jsonResponse({ jobId: "server-job", status: "queued", createdAt: "now" }, 202),
        );
      }
      pollSignal = signal;
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener(
          "abort",
          () => reject(signal?.reason ?? new DOMException("Aborted", "AbortError")),
          { once: true },
        );
      });
    });

    const pending = poseHttp.analyze({
      jobId: "client-route-job",
      file: new File(["image"], "rough.png", { type: "image/png" }),
      source: "file",
      width: 1,
      height: 1,
      signal: controller.signal,
    });
    const assertion = expect(pending).rejects.toMatchObject({ name: "AbortError" });

    // 폴링이 시작될 때까지 기다린 뒤 취소한다(= 사용자가 화면을 떠난다).
    await vi.waitFor(() => expect(pollSignal).toBeDefined());
    controller.abort();

    await assertion;
    expect(pollSignal?.aborted).toBe(true);
    expect(createSignal?.aborted).toBe(false);
  });

  it("배포로 유실된 Job(ABANDONED)은 별도 사유로 갈라낸다", async () => {
    // 러너가 프로세스 내 fire-and-forget이라 배포 중 Job이 유실될 수 있다. 서버가
    // 스위퍼로 ABANDONED를 남기므로, 추론 실패와 같은 사유로 뭉개지 않는다.
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ jobId: "abandoned-job", status: "queued", createdAt: "now" }, 202),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "abandoned-job",
          status: "failed",
          createdAt: "now",
          updatedAt: "now",
          error: "ABANDONED",
        }),
      );

    await expect(
      poseHttp.analyze({
        jobId: "client-route-job",
        file: new File(["image"], "rough.png", { type: "image/png" }),
        source: "file",
        width: 1,
        height: 1,
      }),
    ).rejects.toMatchObject({ code: "ABANDONED" });
  });

  // 2026-08-21 장애: 상류(Gemini) 혼잡으로 실패한 분석이 일반 실패로 뭉개져 화면이
  // "다른 이미지로 다시 시도해 주세요"라고 안내했다. 그 시간에는 어떤 이미지도 실패한다.
  it("상류 혼잡(ANALYSIS_UNAVAILABLE)은 별도 사유로 갈라낸다", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ jobId: "busy-job", status: "queued", createdAt: "now" }, 202),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          jobId: "busy-job",
          status: "failed",
          createdAt: "now",
          updatedAt: "now",
          error: "ANALYSIS_UNAVAILABLE",
        }),
      );

    await expect(
      poseHttp.analyze({
        jobId: "client-route-job",
        file: new File(["image"], "rough.png", { type: "image/png" }),
        source: "file",
        width: 1,
        height: 1,
      }),
    ).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
  });

  it.each([
    ["ANALYSIS_RATE_LIMITED", "UPSTREAM_RATE_LIMITED", "잠시 사용할 수 있는 분석 횟수"],
    [
      "ANALYSIS_DAILY_QUOTA_EXHAUSTED",
      "UPSTREAM_DAILY_QUOTA_EXHAUSTED",
      "오늘 사용할 수 있는 분석 횟수",
    ],
    ["ANALYSIS_UPSTREAM_TIMEOUT", "UPSTREAM_TIMEOUT", "시간이 너무 오래"],
    ["ANALYSIS_TIMEOUT", "TIMEOUT", "분석 시간이 너무 오래"],
    ["ANALYSIS_UPSTREAM_ERROR", "UPSTREAM_ERROR", "분석 중 잠시 문제"],
  ])("Job 실패 %s의 원인을 유지한다", async (error, code, message) => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ jobId: "failed-job", status: "queued", createdAt: "now" }, 202),
      )
      .mockResolvedValueOnce(jsonResponse({ jobId: "failed-job", status: "failed", error }));
    await expect(
      poseHttp.analyze({
        jobId: "client-route-job",
        file: new File(["image"], "rough.png", { type: "image/png" }),
        source: "file",
        width: 1,
        height: 1,
      }),
    ).rejects.toMatchObject({ code, message: expect.stringContaining(message) });
    expect(fetchMock).toHaveBeenCalledTimes(2); // 자동 재분석 호출 없음
  });

  it("쿼터 초과(429)는 원인과 다음 사용 가능 시점을 담은 오류로 올라간다", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "DAILY_QUOTA_EXCEEDED",
            message: "daily quota exceeded",
            details: {
              limit: 10,
              retryAfterSeconds: 39600,
              retryAt: "2026-08-15T00:00:00.000+09:00",
            },
            requestId: "req_1",
          },
        }),
        {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "39600" },
        },
      ),
    );

    await expect(
      poseHttp.analyze({
        jobId: "client-route-job",
        file: new File(["image"], "rough.png", { type: "image/png" }),
        source: "file",
        width: 1,
        height: 1,
      }),
    ).rejects.toMatchObject({
      status: 429,
      code: "DAILY_QUOTA_EXCEEDED",
      retryAfterSeconds: 39600,
      details: { limit: 10 },
    });
  });
  // 릴리스 버그: 업로드 뒤 창을 최소화하면 "이미 진행 중인 분석이 있습니다"가 떴다.
  // 최소화는 작업 표시줄로 숨는 대신 라우트를 앱(/app/jobs/:id)에서 바(/bar/candidates)로
  // 바꾸고(ADR-008), 그 전환에서 React Query가 진행 중인 요청을 끊은 뒤 새 옵저버로
  // 다시 실행한다. 그때 Job을 새로 만들면 앞선 Job이 아직 동시 분석 슬롯을 쥐고 있어
  // 사용자가 자기 분석에 자기가 막힌다. 화면 job 하나에 서버 Job은 하나여야 한다.
  it("취소 뒤 같은 화면 job으로 다시 요청해도 Job을 새로 만들지 않고 이어서 폴링한다", async () => {
    const responses = [
      () => jsonResponse({ jobId: "server-job", status: "queued", createdAt: "now" }, 202),
      () =>
        jsonResponse({
          jobId: "server-job",
          status: "completed",
          createdAt: "now",
          updatedAt: "now",
          error: null,
        }),
      () =>
        jsonResponse({
          jobId: "server-job",
          notes: [],
          capabilities: { refine: false },
          candidatesByPerson: [
            { personIndex: 0, box: null, tags: {}, fallbackMode: "hard", candidates: [] },
          ],
        }),
    ];
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      // 실제 fetch처럼 취소된 요청은 보내지 않는다.
      if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const next = responses.shift();
      if (!next) throw new Error("예상하지 못한 요청");
      return next();
    });

    const input = {
      jobId: "client-route-job",
      file: new File(["image"], "rough.png", { type: "image/png" }),
      source: "file" as const,
      width: 1,
      height: 1,
    };

    // 최소화 = 라우트 전환 = 쿼리 취소. 생성 요청은 이미 나갔고 서버는 Job을 만들었다.
    const cancelled = new AbortController();
    const interrupted = poseHttp.analyze({ ...input, signal: cancelled.signal });
    cancelled.abort(new DOMException("Aborted", "AbortError"));
    await expect(interrupted).rejects.toThrow();

    // 바 화면이 마운트되며 같은 화면 job으로 다시 분석을 요청한다.
    const result = await poseHttp.analyze({ ...input, signal: new AbortController().signal });

    expect(result.jobId).toBe("server-job");
    const created = fetchMock.mock.calls.filter(
      (call) => (call[1] as RequestInit | undefined)?.method === "POST",
    );
    expect(created).toHaveLength(1);
  });
  // Regression: semantic jobs expose final operations without Top5 static coverage.
  it.each([true, false])(
    "reads final interactive support independently of Top5 coverage (%s)",
    async (available) => {
      const flag = env.interactivePreview;
      Object.defineProperty(env, "interactivePreview", { value: true, configurable: true });
      try {
        fetchMock.mockResolvedValueOnce(
          jsonResponse({
            ...semanticPayload(),
            capabilities: {
              interactiveState: {
                schemaVersion: "standin.interactive-http.v1",
                available,
                transport: "polling",
                localHands: false,
                initialFbxRequired: true,
              },
            },
          }),
        );
        const result = await poseHttp.loadResult({ jobId: "job_saved" });
        expect(result.capabilities.interactiveState?.available).toBe(available);
        expect(result.capabilities.interactivePreview).toBeUndefined();
        expect(result.people[0].candidates.every((c) => !c.interactivePreview)).toBe(true);
      } finally {
        Object.defineProperty(env, "interactivePreview", { value: flag, configurable: true });
      }
    },
  );
});
