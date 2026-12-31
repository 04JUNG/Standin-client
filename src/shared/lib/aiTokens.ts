import { createContext } from "react";
import { z } from "zod";

// Standin credits are metered in millionths. Preserve the server's balance,
// including manual grants and withdrawals, instead of subtracting usage locally.
const amount = z.number().finite().nonnegative();
export const aiTokensSchema = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  monthly: amount,
  remaining: amount,
  used: amount,
});

export const AiTokensContext = createContext<{
  role: "operator" | "supporter";
  tokens: z.infer<typeof aiTokensSchema> | null;
  refresh: () => Promise<void>;
} | null>(null);

export const formatTokens = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 6 }).format;

// The server's billing month is in Korea time, irrespective of the device clock.
export function nextTokenReset(period: string) {
  const [year, month] = period.split("-").map(Number);
  const date = new Date(Date.UTC(year, month, 1));
  return {
    iso: date.toISOString().slice(0, 10) + "T00:00:00+09:00",
    label: `${date.getUTCFullYear()}년 ${date.getUTCMonth() + 1}월 1일 00:00`,
    shortLabel: `${date.getUTCMonth() + 1}월 1일 00:00`,
  };
}
