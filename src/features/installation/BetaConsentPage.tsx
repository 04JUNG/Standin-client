import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Button } from "@/shared/components/Button";
import { windowModeService } from "@/features/bar/api/windowMode.service";
import { captureService } from "@/features/capture/api/capture.service";
import { useInstallationStore } from "./installationStore";
import { QualityConsentFields } from "./QualityConsentFields";
import type { QualityChoices } from "./qualityConsentStore";
import { env } from "@/shared/lib/env";
import { openExternal } from "@/shared/lib/openExternal";
import { AcquisitionConsentFields } from "./AcquisitionConsentFields";

export function BetaConsentPage() {
  const navigate = useNavigate();
  const status = useInstallationStore((state) => state.status);
  const error = useInstallationStore((state) => state.error);
  const register = useInstallationStore((state) => state.register);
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

  return (
    <main data-replay-private className="flex h-full flex-col bg-brand-paper text-text-primary">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1100px] px-5 py-3 min-[1100px]:py-5">
          <h1 className="text-xl font-bold">Standin 오픈베타 시작하기</h1>
          <p className="mt-1 text-sm text-text-secondary">
            필수 항목 1개만 동의해도 분석과 내보내기를 이용할 수 있어요.
          </p>
          <div className="mt-3 grid items-start gap-4 min-[1100px]:mt-5 min-[880px]:grid-cols-2">
            <section
              aria-labelledby="required-title"
              className="rounded-xl border border-border bg-surface-0 p-4"
            >
              <h2 id="required-title" className="mb-2 text-base font-bold">
                필수 약관과 기본 서비스 안내
              </h2>
              <div className="space-y-2 text-sm leading-5 min-[1100px]:leading-6 text-text-secondary">
                <p>
                  분석을 요청하면 선택한 이미지가 서버와 외부 AI 제공자에게 전송됩니다. 기본 분석용
                  원본은 업로드 후 최대 90일 또는 개별·전체 삭제 요청 처리 시점 중 먼저 도래하는
                  때까지 보관합니다. 작업 결과와 이력도 최대 90일 보관하며 원본의 만료일을 연장하지
                  않습니다.
                </p>
                <p>
                  품질 검토에 동의하지 않아도 기본 분석·내보내기를 이용할 수 있으며, 담당자의 품질
                  검토에는 사용하지 않습니다. 이용 권한이 있는 이미지만 제출해 주세요.
                </p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
                  {[
                    ["terms", "이용약관"],
                    ["content-license", "콘텐츠 라이선스"],
                    ["privacy", "개인정보처리방침"],
                    ["beta", "오픈베타 운영정책"],
                  ].map(([slug, label]) => (
                    <button
                      key={slug}
                      type="button"
                      className="underline underline-offset-2"
                      onClick={() => void openExternal(`${env.webBaseUrl}/legal/${slug}/`)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <aside
                aria-label="소재별 건수 통계 안내"
                className="mt-3 rounded-lg bg-surface-1 p-2.5 text-[13px] leading-5 text-text-secondary"
              >
                <p>
                  광고 소재별 첫 실행·첫 분석 성공 건수는 선택 동의와 별개로 집계해요. 설치·작업
                  식별자와 원고는 보내지 않아요.
                </p>
                <details className="mt-2">
                  <summary className="cursor-pointer font-semibold text-text-primary">
                    소재별 건수 통계 안내
                  </summary>
                  <p className="mt-2">
                    광고 랜딩에서 받은 전용 설치 파일은 포스터·영상 구분을 포함하므로, 새로 설치해
                    그냥 실행해도 등록 후 첫 실행·첫 이미지 분석 성공 건수를 선택 동의와 별개로
                    집계합니다. 일반 설치 파일은 등록 후 24시간 안에 광고의 앱 열기 링크를 누른
                    경우에만 구분합니다. 설치·작업 식별자, 원고, 쿠키는 이 집계에 보내지 않으며
                    Google·Meta에도 보내지 않습니다. 서버에는 날짜·소재·이벤트별 합계만 최대 90일
                    보관합니다. 설치 파일의 소재 구분은 등록 전에는 첫 실행부터 최대 7일, 등록
                    후에는 첫 분석 성공 또는 등록 후 7일까지 보관하고 만료 후 다음 실행 시
                    삭제합니다.
                  </p>
                  <p className="mt-2">
                    설치별 이용 이력을 광고와 연결하는 아래 선택 항목과는 별개입니다. 이미 합산한
                    건수는 개인을 구분할 수 없어 개별 삭제할 수 없습니다. 자세한 처리 범위는{" "}
                    <button
                      type="button"
                      className="underline underline-offset-2"
                      onClick={() =>
                        void openExternal(`${env.webBaseUrl}/legal/measurement/#campaign-counts`)
                      }
                    >
                      측정 고지
                    </button>
                    에서 확인할 수 있습니다.
                  </p>
                </details>
              </aside>
              <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm font-semibold text-text-primary has-[:checked]:border-brand-ink">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(event) => setAccepted(event.target.checked)}
                  disabled={busy}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-brand-ink"
                />
                [필수] 이용약관·콘텐츠 라이선스 약관에 동의하고 기본 서비스 처리 안내를
                확인했습니다.
              </label>
            </section>
            <section aria-labelledby="optional-title" className="min-w-0 space-y-3">
              <h2 id="optional-title" className="text-base font-bold">
                선택 항목{" "}
                <span className="ml-2 text-sm font-normal text-text-secondary">
                  나중에 설정에서 변경할 수 있어요.
                </span>
              </h2>
              <QualityConsentFields compact value={quality} onChange={setQuality} disabled={busy} />
              <AcquisitionConsentFields
                compact
                value={acquisition}
                onChange={setAcquisition}
                disabled={busy}
              />
            </section>
          </div>
        </div>
      </div>
      <footer className="shrink-0 border-t border-border bg-surface-0">
        <div className="mx-auto max-w-[1100px] space-y-2 px-5 py-3">
          {error && (
            <p role="alert" className="text-sm text-brand-coral">
              {error}
            </p>
          )}
          <p className="text-xs leading-5 text-text-secondary" id="all-notice">
            전체 동의에는 필수 약관과 선택 항목인 품질 검토용 개인정보·원고 이용, 설치별 광고
            유입·사용 이력 연결이 모두 포함됩니다.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <p role="status" className="mr-auto text-sm font-semibold">
              {accepted ? "필수 동의 완료" : "필수 항목을 확인해 주세요"} · 선택 {optionalCount}/3
            </p>
            <Button variant="ghost" size="md" onClick={decline}>
              종료
            </Button>
            <Button
              variant="secondary"
              aria-describedby="all-notice"
              disabled={busy}
              onClick={() => void submit(true)}
            >
              전체 동의하고 시작
            </Button>
            <Button disabled={!accepted || busy} onClick={() => void submit()}>
              {busy ? "등록 중…" : "선택한 항목만 동의하고 시작"}
            </Button>
          </div>
        </div>
      </footer>
    </main>
  );
}
