import { useContext, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/shared/components/Button";
import { AiTokensContext, formatTokens, nextTokenReset } from "@/shared/lib/aiTokens";

export function AiTokensSection() {
  const account = useContext(AiTokensContext);
  const [refreshing, setRefreshing] = useState(false);
  if (!account) return null;

  const { role, tokens, refresh } = account;
  const reset = tokens && nextTokenReset(tokens.period);
  async function reload() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <section aria-labelledby="ai-token-heading">
      <h2 id="ai-token-heading" className="text-[15px] font-bold text-text-primary">
        AI 토큰
      </h2>
      {role === "operator" ? (
        <p className="mt-1 text-[13px] text-text-secondary">
          개발자 기기는 토큰을 차감하지 않아요.
        </p>
      ) : (
        <div className="mt-3 rounded-xl border border-border bg-surface-0 p-4">
          <div className="flex items-center justify-between gap-4">
            <div aria-live="polite" aria-atomic="true">
              {tokens ? (
                <>
                  <p className="text-[15px] font-semibold tabular-nums text-text-primary">
                    남은 토큰 {formatTokens(tokens.remaining)}개
                  </p>
                  <p className="mt-1 text-[13px] tabular-nums text-text-secondary">
                    월 기본 지급 {formatTokens(tokens.monthly)}개 · 이번 달 사용{" "}
                    {formatTokens(tokens.used)}개
                  </p>
                </>
              ) : (
                <p className="text-[14px] text-text-primary">토큰 잔액을 확인할 수 없어요.</p>
              )}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={refreshing}
              aria-label="AI 토큰 새로고침"
              onClick={reload}
            >
              {!refreshing && <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
              새로고침
            </Button>
          </div>
          {reset && (
            <div className="mt-4 border-t border-border pt-3">
              <p className="text-[13px] text-text-primary">
                다음 초기화{" "}
                <time className="ml-2 font-medium tabular-nums" dateTime={reset.iso}>
                  {reset.label}
                </time>{" "}
                (한국 시간)
              </p>
              <p className="mt-1 text-[12px] text-text-secondary">
                매월 1일에 기본 토큰이 새로 지급돼요. 남은 토큰은 다음 달로 이월되지 않아요.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
