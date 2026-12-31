import type { QualityChoices } from "./qualityConsentStore";
import { qualityInfo } from "./qualityInfo";
import { env } from "@/shared/lib/env";
import { openExternal } from "@/shared/lib/openExternal";

export function QualityConsentFields({
  value,
  onChange,
  disabled = false,
}: {
  value: QualityChoices;
  onChange(value: QualityChoices): void;
  disabled?: boolean;
}) {
  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-3 rounded-xl border border-border bg-surface-0 p-4 text-sm text-text-primary"
    >
      <legend className="px-1 font-bold">품질 검토 참여 (선택)</legend>
      <div className="space-y-3 leading-6 text-text-secondary">
        <p>
          {qualityInfo.purpose} {qualityInfo.data} {qualityInfo.retention}
        </p>
        <p>
          {qualityInfo.license} {qualityInfo.choice}
        </p>
      </div>
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 shrink-0 accent-brand-ink"
          checked={value.personalData}
          onChange={(e) => onChange({ ...value, personalData: e.target.checked })}
        />
        [선택] 위 목적·항목·기간에 따른 개인정보 수집·이용에 동의합니다.
      </label>
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 shrink-0 accent-brand-ink"
          checked={value.contentLicense}
          onChange={(e) => onChange({ ...value, contentLicense: e.target.checked })}
        />
        [선택] 제가 권한을 가진 입력 원고를 위 품질 검토 범위에서 열람·복제·분석하도록 허락합니다.
      </label>
      <p className="text-xs leading-5 text-text-secondary">
        {qualityInfo.evidence} 철회 문의는 {qualityInfo.email}로 보내 주세요.
      </p>
      <button
        type="button"
        className="underline underline-offset-2"
        onClick={() => void openExternal(`${env.webBaseUrl}/legal/privacy/`)}
      >
        개인정보처리방침 보기
      </button>
    </fieldset>
  );
}
