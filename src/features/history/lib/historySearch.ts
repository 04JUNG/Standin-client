import type { JobHistoryItem } from "../api/history.contract";
import { calendarDaysBetween } from "./formatJobDate";
import { jobStatusDisplay, isOpenable } from "./jobStatusLabel";

export const categories = ["전체", "다인", "문장 검색", "선택 완료", "실패"] as const;
export type Category = (typeof categories)[number];
export type HistorySearch = { category: Category; date: string; text: string };
export const emptySearch: HistorySearch = { category: "전체", date: "", text: "" };

export function sourceName(source: string | null) {
  switch (source) {
    case "capture":
      return "화면 캡처";
    case "file":
      return "이미지 파일";
    case "clipboard":
      return "붙여넣기";
    case "semantic":
      return "문장 검색";
    default:
      return "이미지 분석";
  }
}

// 날짜 입력과 목록 모두 기기의 달력 기준이다. UTC 날짜로 자르면 자정 근처 기록이 빠진다.
export function localDay(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

function matchesCategory(item: JobHistoryItem, category: Category) {
  switch (category) {
    case "다인":
      return item.personCount > 1;
    case "문장 검색":
      return item.source === "semantic";
    case "선택 완료":
      return item.hasSelection;
    case "실패":
      return item.status === "failed";
    case "전체":
      return true;
  }
}

export function searchHistory(items: JobHistoryItem[], { category, date, text }: HistorySearch) {
  const terms = text
    .trim()
    .toLowerCase()
    .replace(/선택\s*(완료|없음)/g, "선택$1")
    .split(/\s+/)
    .filter(Boolean);
  const now = new Date();
  return items.filter((item) => {
    if (!matchesCategory(item, category) || (date && date !== localDay(item.createdAt)))
      return false;
    if (!terms.length) return true;
    const created = new Date(item.createdAt);
    const days = calendarDaysBetween(created, now);
    const haystack = [
      item.jobId,
      localDay(item.createdAt),
      days === 0 ? "오늘" : days === 1 ? "어제" : "",
      created.getMonth() + 1 + "월 " + created.getDate() + "일",
      sourceName(item.source),
      jobStatusDisplay(item).label,
      item.personCount > 0 ? "인물 " + item.personCount + "명" : "",
      item.personCount > 1 ? "다인" : "",
      isOpenable(item) ? (item.hasSelection ? "선택완료" : "선택없음") : "",
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => {
      if (/^\d+명$/.test(term)) return term === item.personCount + "명";
      if (/^\d+월$/.test(term)) return parseInt(term, 10) === created.getMonth() + 1;
      if (/^\d+일$/.test(term)) return parseInt(term, 10) === created.getDate();
      return haystack.includes(term);
    });
  });
}
