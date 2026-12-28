import { describe, expect, it } from "vitest";
import type { TourAnchorId } from "@/shared/types/tour";
import { TOUR_STEPS } from "./tourSteps";
import { resolveActiveStep } from "./resolveActiveStep";

function step(pathname: string, anchors: TourAnchorId[] = [], disabled: TourAnchorId[] = []) {
  return resolveActiveStep(TOUR_STEPS, {
    pathname,
    hasAnchor: (id) => anchors.includes(id),
    isAnchorEnabled: (id) => anchors.includes(id) && !disabled.includes(id),
  });
}
const job = "/app/jobs/abc";
describe("화면에 맞춰 진행하는 사용법", () => {
  it("입력을 바꾸거나 홈으로 돌아오면 현재 화면에서 이어간다", () => {
    expect(step("/app/home")?.anchors).toContain("home.search");
    expect(step("/app/preview")?.id).toBe("analyze");
    expect(step("/app/home")?.stage).toBe(1);
    expect(step("/app/search")?.id).toBe("search");
    expect(step("/app/search")?.stage).toBe(step("/app/preview")?.stage);
  });
  it("분석과 문장 검색에서 후보를 고르고 버튼이 활성화되어야 확정으로 넘어간다", () => {
    expect(step(job, ["jobs.pending"])?.id).toBe("waiting");
    expect(step(job, ["jobs.candidates", "jobs.switcher"])?.body).toContain("휠");
    expect(step(job, ["jobs.candidates", "jobs.confirm"], ["jobs.confirm"])?.id).toBe("choose");
    expect(step(job, ["jobs.candidates", "jobs.confirm"])?.id).toBe("confirm");
    expect(step(job, ["jobs.candidates"])?.body).not.toContain("휠");
  });
  it("다운로드 준비와 추가 확인 중에도 홈으로 안내하지 않는다", () => {
    expect(step(job + "/review", ["review.confirm"], ["review.confirm"])?.stage).toBe(4);
    expect(step(job + "/review", ["review.confirm"])?.title).toContain("다운로드");
    expect(step(job + "/save")?.id).toBe("saving");
    expect(step(job + "/save", ["save.files"])?.id).toBe("saved");
  });
  it("화면에 손이나 체형 조절이 열렸을 때만 해당 설명을 보여준다", () => {
    expect(step(job, ["jobs.body", "jobs.confirm"])?.title).toContain("체형");
    expect(step(job + "/review", ["review.confirm", "review.hands"])?.body).toContain("양손");
    expect(step(job + "/review", ["review.confirm"])?.body).not.toContain("양손");
  });
  it("분석·저장 오류를 구분하고 재시도를 따라간다", () => {
    expect(step(job, ["jobs.error"])?.terminal).toBe(true);
    expect(step(job + "/save", ["save.error"])?.terminal).toBe(true);
    expect(step(job + "/save", ["save.files"])?.stage).toBe(5);
  });
  it("다른 화면과 바 모드에서는 안내하지 않는다", () => {
    expect(step("/app/settings")).toBeNull();
    expect(step("/bar/actions")).toBeNull();
  });
});
