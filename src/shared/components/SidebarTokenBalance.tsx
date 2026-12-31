import { useContext } from "react";
import { Coins } from "lucide-react";
import { AiTokensContext, formatTokens, nextTokenReset } from "@/shared/lib/aiTokens";

export function SidebarTokenBalance() {
  const account = useContext(AiTokensContext);
  if (account?.role !== "supporter" || !account.tokens) return null;

  const { period, remaining } = account.tokens;
  const reset = nextTokenReset(period);
  return (
    <section aria-label="내 AI 토큰" className="mx-4 shrink-0 border-t border-white/15 py-5">
      <p className="flex items-center gap-2 text-[13px] font-medium">
        <Coins className="h-4 w-4 text-brand-sky" aria-hidden />
        남은 AI 토큰
      </p>
      <strong className="mt-1 block text-[20px] tabular-nums text-white">
        {formatTokens(remaining)}
      </strong>
      <p className="mt-1 text-[12px] tracking-tight text-white/70">
        <time dateTime={reset.iso}>{reset.shortLabel}</time> 초기화 (한국 시간)
      </p>
    </section>
  );
}
