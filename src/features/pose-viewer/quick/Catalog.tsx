import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Search } from "lucide-react";
import { NeutralImage, ShapeThumb } from "@/features/body-selection/LiveBodyView";
import type { BodyChoice } from "./useBodyChoices";

export function BodyImage({ item }: { item: BodyChoice }) {
  return item.change.shape ? (
    <ShapeThumb look={item.option} controls={item.change.shape.controls} />
  ) : (
    <NeutralImage option={item.option} />
  );
}

// Avoid requesting a thumbnail for every preset when opening the list.
function VisibleImage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (visible || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
      },
      { rootMargin: "80px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible]);
  return (
    <span ref={ref} className="sq-thumb">
      {visible && children}
    </span>
  );
}

export function Catalog<
  T extends { id: string; label: string; category: string; description?: string },
>({
  title,
  items,
  actions,
  close,
  image,
  selected,
  disabled,
  apply,
  preview,
}: {
  title: string;
  items: T[];
  actions?: ReactNode;
  close: () => void;
  image: (item: T) => ReactNode;
  selected: (item: T) => boolean;
  disabled: (item: T) => boolean;
  apply: (item: T) => void;
  preview: (item?: T) => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const normalize = (s: string) => s.toLocaleLowerCase().replace(/\s/g, "");
  const visible = items.filter(
    (i) =>
      (!filter || i.category === filter) &&
      normalize([i.label, i.description, i.id].join(" ")).includes(normalize(search)),
  );
  return (
    <section className="sq-catalog" aria-label={title + " 전체"}>
      <div className="sq-line">
        <button type="button" onClick={close}>
          <ArrowLeft size={15} />
          원본
        </button>
        <h2>
          {title} <small>{visible.length}</small>
        </h2>
        {actions}
      </div>
      <div className="sq-search">
        <Search size={16} />
        <input
          type="search"
          aria-label={title + " 검색"}
          value={search}
          onChange={(e) => {
            preview();
            setSearch(e.target.value);
          }}
          placeholder={actions ? "이름이나 동작 검색" : "체형 이름 검색"}
        />
        <select
          aria-label={title + " 분류"}
          value={filter}
          onChange={(e) => {
            preview();
            setFilter(e.target.value);
          }}
        >
          <option value="">전체</option>
          {[...new Set(items.map((i) => i.category))].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="sq-grid" key={JSON.stringify([search, filter])}>
        {visible.map((i) => (
          <button
            key={i.id}
            type="button"
            aria-label={i.label}
            aria-pressed={selected(i)}
            disabled={disabled(i)}
            onClick={() => apply(i)}
            title={i.description || i.label}
            onMouseEnter={() => preview(i)}
            onMouseLeave={() => preview()}
            onFocus={() => preview(i)}
            onBlur={() => preview()}
          >
            <VisibleImage>{image(i)}</VisibleImage>
            <span className="sq-name">{i.label}</span>
            {selected(i) && <Check aria-hidden size={18} />}
          </button>
        ))}
        {!visible.length && <p role="status">일치하는 항목이 없어요.</p>}
      </div>
    </section>
  );
}
