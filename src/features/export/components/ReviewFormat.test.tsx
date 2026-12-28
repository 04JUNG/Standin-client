import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { formatForJob, useExportStore } from "../store/exportStore";
import { savedFormats } from "../lib/formatGuide";
import { ReviewFormat } from "./ReviewFormat";

afterEach(() => {
  useExportStore.getState().reset();
  useExportStore.getState().setFormat("fbx");
});

it("offers FBX for generated poses without changing the user's BVH default", () => {
  useExportStore.getState().setFormat("bvh");
  render(
    <ReviewFormat
      jobId="job"
      options={{
        format: "bvh",
        supportsFbx: true,
        fbxOnlyReason: "새로 만든 포즈는 FBX로만 저장할 수 있어요.",
      }}
    />,
  );
  expect(screen.getByRole("button", { name: /BVH/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /FBX/ }));
  expect(formatForJob(useExportStore.getState(), "job")).toBe("fbx");
  expect(useExportStore.getState().format).toBe("bvh");
});

it("makes the effective format clear when FBX is unavailable", () => {
  render(<ReviewFormat jobId="job" options={{ format: "bvh", supportsFbx: false }} />);
  expect(screen.getByRole("button", { name: /FBX/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /BVH/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(/지금은 BVH/)).toBeVisible();
});

it("uses the actual file types after additional and replacement downloads", () => {
  expect(savedFormats(["a.BVH"], "fbx")).toEqual(["bvh"]);
  expect(savedFormats(["a.bvh", "b.FBX", "b.bvh"], "bvh")).toEqual(["fbx", "bvh"]);
  expect(savedFormats(["archive.zip"], "bvh")).toEqual(["bvh"]);
});
