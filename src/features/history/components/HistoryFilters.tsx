import { Search, RotateCcw } from "lucide-react";
import { categories, emptySearch, type HistorySearch } from "../lib/historySearch";

export function HistoryFilters({
  value,
  onChange,
  filtering,
  status,
}: {
  value: HistorySearch;
  onChange: (value: HistorySearch) => void;
  filtering: boolean;
  status: string;
}) {
  return (
    <section
      aria-label="작업 기록 찾기"
      className="sticky -top-6 z-10 -mt-6 space-y-2 bg-surface-1 pb-2 pt-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-surface-0 px-3 focus-within:ring-2 focus-within:ring-brand-sky">
          <Search aria-hidden className="h-4 w-4 shrink-0 text-text-secondary" />
          <input
            type="search"
            aria-label="작업 기록 검색"
            data-replay-private
            placeholder="캡처, 2명, 어제 등으로 검색"
            value={value.text}
            onChange={(e) => onChange({ ...value, text: e.target.value })}
            className="min-w-0 flex-1 bg-transparent text-sm text-text-primary outline-none"
          />
        </label>
        <label className="flex h-10 items-center gap-2 rounded-lg border border-border bg-surface-0 px-3 text-sm text-text-secondary">
          작업일
          <input
            type="date"
            aria-label="작업일"
            value={value.date}
            onChange={(e) => onChange({ ...value, date: e.target.value })}
            className="bg-transparent text-text-primary"
          />
        </label>
        <button
          type="button"
          disabled={!filtering}
          onClick={() => onChange(emptySearch)}
          className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm text-text-primary hover:bg-surface-2 disabled:opacity-50"
        >
          <RotateCcw aria-hidden className="h-4 w-4" />
          초기화
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="기록 필터" className="flex flex-wrap gap-1">
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              aria-pressed={value.category === category}
              onClick={() =>
                onChange({ ...value, category: category === value.category ? "전체" : category })
              }
              className="min-h-9 rounded-lg px-3 text-sm font-semibold text-text-secondary hover:bg-surface-2 aria-pressed:bg-brand-ink aria-pressed:text-white"
            >
              {category}
            </button>
          ))}
        </div>
        <span role="status" className="text-xs text-text-secondary">
          {status}
        </span>
      </div>
    </section>
  );
}
