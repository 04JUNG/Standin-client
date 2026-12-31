import { Modal } from "@/shared/components/Modal";
import { env } from "@/shared/lib/env";
import { openExternal } from "@/shared/lib/openExternal";
import { qualityInfo } from "./qualityInfo";

const review = {
  "검토 목적": qualityInfo.purpose,
  "수집 항목": qualityInfo.data,
  "보관 기간": qualityInfo.retention,
};
const license = {
  "원고 이용 범위": qualityInfo.license,
};
const withdrawal = {
  "거절 및 철회": qualityInfo.choice,
  "동의 증빙": qualityInfo.evidence,
  "철회 문의": qualityInfo.email,
};

const notices = {
  service: {
    "이미지 전송":
      "분석을 요청하면 선택한 이미지가 서버와 외부 AI 제공자에게 전송됩니다. 이용 권한이 있는 이미지만 제출해 주세요.",
    "원본 보관":
      "업로드 후 최대 90일 또는 개별·전체 삭제 요청 처리 시점 중 먼저 도래하는 때까지 보관합니다.",
    "작업 결과와 이력":
      "최대 90일 보관합니다. 작업 결과와 이력을 보관해도 원본의 만료일은 연장되지 않습니다.",
    "품질 검토":
      "선택 동의가 없으면 담당자의 품질 검토에 사용하지 않습니다. 기본 분석과 내보내기는 그대로 이용할 수 있습니다.",
  },
  personal: { ...review, ...license, ...withdrawal },
  license: { ...license, ...review, ...withdrawal },
  acquisition: {
    "측정 목적": "어떤 광고가 실제 이용에 도움이 되는지 확인합니다.",
    "연결 항목":
      "광고 전용 설치 파일이나 앱 열기 링크의 구분값을 이 설치의 식별자·동의 확인 시각과 연결합니다. 원고는 사용하지 않으며 앱 이용 기록을 Google·Meta에 보내지 않습니다.",
    "연결 시점":
      "동의하면 새로 등록할 때 설치 파일의 광고 정보를 연결합니다. 일반 설치 파일은 등록 후 24시간 이내에 받은 광고 링크를 추가 팝업 없이 연결합니다.",
    "집계 및 보관":
      "연결 후 활성 이용·분석 성공·후보 선택·저장 완료 여부를 최대 90일간 집계합니다. 선택은 이 기기에 최대 90일 저장됩니다.",
    "거절 및 철회":
      "거절해도 기본 기능을 이용할 수 있습니다. 설정에서 철회하면 광고 구분값은 삭제하며 재연결 방지용 동의 확인 시각은 설치 기록 삭제까지 남습니다.",
    "운영 및 문의": "Standin · standin.asm@gmail.com",
  },
  counts: {
    "집계 항목":
      "광고 소재별 첫 실행·첫 이미지 분석 성공 건수를 광고 유입 경로와 앱 이용 기록 연결에 동의하지 않아도 집계합니다.",
    "집계 대상":
      "광고 페이지에서 받은 전용 설치 파일은 등록 후 포스터·영상별로 자동 집계합니다. 일반 설치 파일은 등록 후 24시간 안에 광고의 앱 열기 링크를 누른 경우에만 구분합니다.",
    "보내지 않는 정보":
      "설치·작업 식별자, 원고, 쿠키는 이 집계에 보내지 않습니다. Google·Meta에도 보내지 않습니다.",
    "서버 보관":
      "날짜·소재·이벤트별 합계만 최대 90일 보관합니다. 이미 합산한 건수는 개인을 구분할 수 없어 개별 삭제할 수 없습니다.",
    "기기 보관":
      "설치 파일의 소재 구분은 등록 전에는 첫 실행부터 최대 7일, 등록 후에는 첫 분석 성공 또는 등록 후 7일까지 보관하고 만료 후 다음 실행 시 삭제합니다.",
  },
};

export type ConsentTopic = keyof typeof notices;

const privacy = ["privacy/", "개인정보처리방침"] as const;
const documents = {
  service: [
    ["terms/", "이용약관"],
    ["content-license/", "콘텐츠 라이선스"],
    privacy,
    ["beta/", "오픈베타 운영정책"],
  ],
  personal: [privacy],
  license: [privacy],
  acquisition: [["measurement/", "측정 고지"]],
  counts: [["measurement/#campaign-counts", "측정 고지"]],
} as const;

export function ConsentDetails({
  title,
  topic,
  onClose,
}: {
  title: string;
  topic: ConsentTopic;
  onClose: () => void;
}) {
  return (
    <Modal open width="lg" title={title} onClose={onClose}>
      <div
        data-replay-private
        className="text-sm leading-6 text-text-primary [word-break:keep-all]"
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-3 max-[540px]:block">
          {Object.entries(notices[topic]).map(([heading, text]) => (
            <div key={heading} className="contents">
              <dt className="font-semibold max-[540px]:mt-3">{heading}</dt>
              <dd className="text-text-secondary">{text}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-3">
          {documents[topic].map(([path, label]) => (
            <button
              key={path}
              type="button"
              className="py-1 font-medium underline underline-offset-4"
              onClick={() => void openExternal(`${env.webBaseUrl}/legal/${path}`)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
