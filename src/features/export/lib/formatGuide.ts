import type { ExportFormat } from "../store/exportStore";

export const formatGuide = {
  fbx: {
    label: "체형과 포즈",
    description: "Standin에서 고른 체형과 손 모양을 3D 모델에 담아요.",
    usage: "FBX 파일을 클립스튜디오 캔버스로 끌어 놓으세요.",
  },
  bvh: {
    label: "동작만",
    description: "전체 동작만 저장해요. 체형, 손 모양, 출력 범위는 적용되지 않아요.",
    usage:
      "클립스튜디오 PRO·EX 3.1 이상에서 3D 데생 인형을 선택한 뒤 ‘파일 → 가져오기 → 3D 데이터’로 BVH를 여세요.",
  },
} as const;

/** 추가 저장과 대체 저장 후에는 처음 선택한 형식과 실제 파일이 다를 수 있다. */
export function savedFormats(paths: string[], fallback: ExportFormat): ExportFormat[] {
  const formats = (["fbx", "bvh"] as const).filter((format) =>
    paths.some((path) => path.toLowerCase().endsWith("." + format)),
  );
  return formats.length ? formats : [fallback];
}
