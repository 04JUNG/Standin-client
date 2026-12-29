import { useState } from "react";
import type { Analysis } from "./QuickWorkspace";
export function useQuickMode(analysis: Analysis) {
  const [header, setHeader] = useState<HTMLDivElement | null>(null);
  const [details, setDetails] = useState(false);
  const enabled =
    !!analysis.data &&
    !analysis.isError &&
    analysis.data.source !== "semantic" &&
    !!analysis.roughUrl &&
    analysis.selectablePeople.length > 0;
  return {
    quick: enabled && !details,
    header,
    setDetails,
    actions: !enabled ? null : details ? (
      <button type="button" className="sq-return" onClick={() => setDetails(false)}>
        빠른 편집
      </button>
    ) : (
      <div ref={setHeader} className="sq-actions" />
    ),
  };
}
