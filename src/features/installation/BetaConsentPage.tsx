import { useId, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";
import { Button } from "@/shared/components/Button";
import { windowModeService } from "@/features/bar/api/windowMode.service";
import { captureService } from "@/features/capture/api/capture.service";
import { useInstallationStore } from "./installationStore";
import type { QualityChoices } from "./qualityConsentStore";
import { ConsentDetails, type ConsentTopic } from "./ConsentDetails";

function ConsentRow({
  title,
  summary,
  checked,
  onChange,
  required = false,
  disabled,
  details,
}: {
  title: string;
  summary: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  required?: boolean;
  disabled: boolean;
  details: Exclude<ConsentTopic, "counts">;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className="flex items-center gap-3">
      <label className="flex flex-1 cursor-pointer items-start gap-3 py-3.5 [@media(min-height:690px)]:py-4 [@media(max-height:580px)]:py-2 has-[:disabled]:cursor-wait">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.currentTarget.checked)}
          aria-labelledby={id}
          aria-describedby={id + "-summary"}
          className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-brand-ink disabled:cursor-wait"
        />
        <span>
          <span id={id} className="block text-base font-semibold leading-6">
            <span
              className={
                required
                  ? "mr-2 text-sm font-bold text-[#bc3b28] dark:text-brand-coral"
                  : "mr-2 text-sm font-medium text-text-secondary"
              }
            >
              {required ? "필수" : "선택"}
            </span>
            {title}
          </span>
          <span id={id + "-summary"} className="mt-1 block text-sm leading-5 text-text-secondary">
            {summary}
          </span>
        </span>
      </label>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={title + " 자세히 보기"}
        onClick={() => setOpen(true)}
        className="flex min-h-10 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-medium text-text-secondary hover:bg-surface-2 hover:text-text-primary"
      >
        자세히 보기 <ChevronRight aria-hidden size={16} />
      </button>
      {open && <ConsentDetails title={title} topic={details} onClose={() => setOpen(false)} />}
    </li>
  );
}

export function BetaConsentPage() {
  const navigate = useNavigate();
  const status = useInstallationStore((state) => state.status);
  const error = useInstallationStore((state) => state.error);
  const register = useInstallationStore((state) => state.register);
  const [showCounts, setShowCounts] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [acquisition, setAcquisition] = useState(false);
  const [quality, setQuality] = useState<QualityChoices>({
    personalData: false,
    contentLicense: false,
  });

  if (status === "registered") return <Navigate to="/app/home" replace />;

  async function submit(all = false) {
    if (all) {
      setAccepted(true);
      setQuality({ personalData: true, contentLicense: true });
      setAcquisition(true);
    }
    await register(
      all ? { personalData: true, contentLicense: true } : quality,
      all || acquisition,
    );
    if (useInstallationStore.getState().status !== "registered") return;

    // macOS 화면 기록 권한은 켠 뒤 앱을 다시 실행해야 반영된다. 첫 캡처 시점에 요구하면
    // 작가가 캡처하려는 순간에 앱을 껐다 켜게 만드므로, 잃을 작업이 없는 지금 물어본다
    // (ADR-003 2026-08-28 정정). 권한이 있거나 Windows면 이 단계는 건너뛴다.
    const permission = await captureService.screenPermissionStatus();
    navigate(permission === "denied" ? "/app/screen-permission" : "/app/home", { replace: true });
  }

  function decline() {
    void windowModeService.control("close");
  }

  const busy = status === "initializing";
  const optionalCount =
    Number(quality.personalData) + Number(quality.contentLicense) + Number(acquisition);

  const partialReview = quality.personalData !== quality.contentLicense;
  return (
    <main
      data-replay-private
      className="flex h-full flex-col overflow-hidden bg-surface-0 text-text-primary [word-break:keep-all]"
    >
      <div className="mx-auto my-auto flex max-h-full w-full max-w-[760px] flex-col px-6 py-5 [@media(max-height:580px)]:py-3">
        <div className="min-h-0 overflow-y-auto px-1">
          <header className="border-b border-border pb-5 [@media(max-height:580px)]:pb-3">
            <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight">
              <img src="/favicon_circle.svg" className="h-7 w-7" alt="" />
              약관 및 개인정보 동의
            </h1>
            <p className="mt-2 text-[15px] leading-6 text-text-secondary">
              필수 항목만 동의해도 분석과 내보내기를 쓸 수 있어요. 선택 동의는 설정에서 바꿀 수
              있어요.
            </p>
          </header>
          <ul aria-label="동의 항목" className="divide-y divide-border border-b border-border">
            <ConsentRow
              required
              title="이용약관·콘텐츠 라이선스 동의 및 서비스 안내 확인"
              summary="분석 시 서버와 외부 AI에 이미지를 보내요. 원본과 작업 이력은 최대 90일 보관해요."
              checked={accepted}
              onChange={setAccepted}
              disabled={busy}
              details="service"
            />
            <ConsentRow
              title="품질 검토용 개인정보 수집·이용"
              summary="원본은 최대 90일, 작업 기록 등 평가 정보는 최대 365일 보관해요."
              checked={quality.personalData}
              onChange={(personalData) => setQuality({ ...quality, personalData })}
              disabled={busy}
              details="personal"
            />
            <ConsentRow
              title="품질 검토용 입력 원고 이용 허락"
              summary="품질 검토 두 항목에 모두 동의해야 담당자가 원고를 열람·복제·분석할 수 있어요."
              checked={quality.contentLicense}
              onChange={(contentLicense) => setQuality({ ...quality, contentLicense })}
              disabled={busy}
              details="license"
            />
            <ConsentRow
              title="광고 유입 경로와 앱 이용 기록 연결"
              summary="광고 효과 측정을 위해 설치별 이용 기록을 최대 90일간 집계해요."
              checked={acquisition}
              onChange={setAcquisition}
              disabled={busy}
              details="acquisition"
            />
          </ul>
          <aside
            aria-label="소재별 건수 통계 안내"
            className="flex flex-wrap items-center gap-x-2 pt-3 [@media(max-height:580px)]:pt-2 text-[13px] leading-5 text-text-secondary"
          >
            광고별 첫 실행·첫 분석 성공 건수는 동의 여부와 관계없이 집계해요. 원고와 설치 ID는
            제외해요.
            <button
              type="button"
              aria-haspopup="dialog"
              className="py-1 font-medium text-text-primary underline underline-offset-4"
              onClick={() => setShowCounts(true)}
            >
              집계 안내
            </button>
          </aside>
          {showCounts && (
            <ConsentDetails
              title="광고 소재별 건수 집계"
              topic="counts"
              onClose={() => setShowCounts(false)}
            />
          )}
        </div>
        <footer className="mt-5 shrink-0 space-y-3 px-1 [@media(max-height:580px)]:mt-3">
          {error && (
            <p role="alert" className="text-sm text-[#bc3b28] dark:text-brand-coral">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p role="status" className="font-semibold">
              {accepted ? "필수 동의 완료" : "필수 동의 필요"} · 선택 {optionalCount}/3
              {partialReview && (
                <span className="ml-2 text-[13px] font-medium">
                  한 항목만 선택해 품질 검토는 꺼져 있어요.
                </span>
              )}
            </p>
            <p className="text-[13px] text-text-secondary" id="all-notice">
              전체 동의 시 선택 항목 3개 포함
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              className="mr-auto -ml-3 focus-visible:ring-2 focus-visible:ring-brand-sky"
              onClick={decline}
            >
              종료
            </Button>
            <Button
              variant="secondary"
              className="focus-visible:ring-2 focus-visible:ring-brand-sky"
              aria-describedby="all-notice"
              disabled={busy}
              onClick={() => void submit(true)}
            >
              전체 동의하고 시작
            </Button>
            <Button
              className="bg-brand-ink hover:bg-brand-canvas disabled:bg-surface-2 disabled:text-text-secondary disabled:opacity-100 focus-visible:ring-2 focus-visible:ring-brand-sky focus-visible:ring-offset-2"
              disabled={!accepted || busy}
              onClick={() => void submit()}
            >
              {busy ? "등록 중…" : "선택한 항목만 동의하고 시작"}
            </Button>
          </div>
        </footer>
      </div>
    </main>
  );
}
