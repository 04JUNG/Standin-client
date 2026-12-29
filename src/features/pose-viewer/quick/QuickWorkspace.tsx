import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Home, Link2, Undo2 } from "lucide-react";
import { Link } from "react-router-dom";
import { tourAnchor } from "@/shared/lib/tourAnchor";
import { formatForJob, useExportStore } from "@/features/export/store/exportStore";
import { useHands } from "@/features/hand-selection/hooks";
import { HandThumbnail } from "@/features/hand-selection/HandThumbnail";
import { sides, type HandPreset, type Side } from "@/features/hand-selection/contract";
import type { BodyChange } from "@/features/body-selection/contract";
import { usePoseSelectionStore } from "../store/poseSelectionStore";
import { usePersonWheel } from "../hooks/usePersonWheel";
import type { useAnalysisResult } from "../hooks/useAnalysisResult";
import type { PersonResult } from "../api/pose.contract";
import { canRelease } from "../api/routedSearch";
import { SinglePoseDetail } from "@/features/body-selection/SinglePoseDetail";
import { previewScope } from "../api/outputScope";
import { presentationFor } from "../api/candidatePoster";
import { Original, PoseButton } from "./QuickPose";
import { names } from "./handNames";
import { QuickStage, type Lens } from "./QuickStage";
import { useBodyChoices, type BodyChoice } from "./useBodyChoices";
import { Catalog, BodyImage } from "./Catalog";
import "./quick.css";

export type Analysis = ReturnType<typeof useAnalysisResult>;
type Tab = "pose" | "hand" | "body";
type Undo =
  | { kind: "pose"; id: string }
  | { kind: "hand"; left: string; right: string }
  | { kind: "body"; change: BodyChange }
  | { kind: "include"; included: boolean };

interface Props {
  jobId: string;
  analysis: Analysis;
  header: HTMLDivElement | null;
  compact?: boolean;
  busy: boolean;
  error: string | null;
  confirm: () => void;
  details: () => void;
}

export function QuickWorkspace(props: Props) {
  const { analysis, jobId, busy } = props;
  const { people, selectablePeople, restoreOnly } = analysis;
  const quick = usePoseSelectionStore((s) => s.quick);
  const setQuick = usePoseSelectionStore((s) => s.setQuick);
  const person = people.find((p) => p.index === quick.index) ?? selectablePeople[0];
  const root = useRef<HTMLDivElement>(null);
  const pick = (index: number) => {
    if (!busy) setQuick({ index });
  };
  usePersonWheel(root, { people, active: person.index, onPick: pick, disabled: busy });

  useEffect(() => {
    if (restoreOnly) return;
    // Only default to a reliable match. Explicit review and manual release stay opt-in.
    const defaults: Record<number, string> = {};
    for (const p of people) {
      const first = p.candidates[0];
      if (
        p.fallbackMode === "none" &&
        p.confidence === "high" &&
        !p.posePresentation &&
        first?.matchLevel === "high" &&
        canRelease(first) &&
        !first.manualExportAllowed &&
        !first.reviewRequired &&
        !first.notExactMatch
      )
        defaults[p.index] = first.id;
    }
    usePoseSelectionStore.getState().restoreSelections(jobId, defaults);
  }, [jobId, people, restoreOnly]);

  return (
    <div ref={root} className={"sq-workspace" + (props.compact ? " sq-bar" : "")} aria-busy={busy}>
      <Original analysis={analysis} active={person.index} pick={pick} compact={props.compact} />
      <PersonEditor key={person.index} {...props} person={person} pick={pick} />
    </div>
  );
}

function PersonEditor({
  analysis,
  jobId,
  person,
  header,
  compact,
  busy,
  error,
  confirm,
  details,
  pick,
}: Props & {
  person: PersonResult;
  pick: (index: number) => void;
}) {
  const {
    data,
    bodies,
    selectedByPerson,
    excludedPeople,
    setPersonIncluded,
    selectCandidate,
    pendingPeople,
    includedPeople,
    allSelected,
    people,
  } = analysis;
  const job = data!.jobId;
  const { index, candidates } = person;
  const eligible = candidates.some(canRelease);
  const included = eligible && !(index in excludedPeople);
  const disabled = busy || !included;
  const selected = selectedByPerson[index] ?? excludedPeople[index] ?? undefined;
  const [compare, setCompare] = useState<string>();
  const shown = candidates.find((c) => c.id === (compare ?? selected)) ?? candidates[0];
  const [more, setMore] = useState(false);
  const [side, setSide] = useState<Side>("left");
  const [paired, setPaired] = useState(false);
  const [lens, setLens] = useState<Lens>();
  const [changes, setChanges] = useState<Undo[]>([]);
  const entry = bodies.entries.find((e) => e.personIndex === index);
  const body = useBodyChoices(job, index, entry);
  const format = useExportStore((s) => formatForJob(s, jobId));
  const fbx = data!.capabilities.fbxExport && format === "fbx";
  const hands = useHands(data, [index], fbx && eligible);
  const handEntry = hands.entries[0];
  const selection = handEntry?.selection;
  const presets =
    hands.catalog?.categories.flatMap((c) => c.presets.map((p) => ({ ...p, category: c.label }))) ??
    [];
  const byId = (id?: string) => presets.find((p) => p.id === id);
  const current = { left: byId(selection?.left), right: byId(selection?.right) };
  const updating = busy || hands.pending || body.mutation.isPending;
  const bodyBusy = disabled || !entry?.selection || updating;
  const handBusy = disabled || !hands.ready || updating;
  const wanted = usePoseSelectionStore((s) => s.quick.tab);
  const setQuick = usePoseSelectionStore((s) => s.setQuick);
  const tab: Tab =
    wanted === "body" && entry ? "body" : wanted === "hand" && hands.enabled ? "hand" : "pose";
  const count = tab === "hand" ? presets.length : body.all.length;
  const showList = more && tab !== "pose" && count > 0;
  function switchTab(next: Tab) {
    if (next !== tab) setMore(false);
    setQuick({ tab: next });
    setCompare(undefined);
    setLens(undefined);
  }
  function editHand(s: Side) {
    setSide(s);
    switchTab("hand");
  }
  function editBody() {
    switchTab("body");
  }
  function remember(u: Undo) {
    setChanges((old) => [...old.slice(-49), u]);
  }
  function choose(id: string) {
    if (disabled || selected === id || !canRelease(candidates.find((c) => c.id === id))) return;
    if (selected) remember({ kind: "pose", id: selected });
    selectCandidate(index, id);
    setCompare(undefined);
  }
  function applyHand(s: Side, p: HandPreset) {
    if (handBusy || !selection) return;
    setSide(s);
    setLens({ side: s, preset: p });
    if (selection[s] === p.id && (!paired || selection.left === selection.right)) return;
    remember({ kind: "hand", left: selection.left, right: selection.right });
    hands.change(selection, paired ? { left: p.id, right: p.id } : { [s]: p.id });
  }
  function applyBody(item: BodyChoice) {
    if (bodyBusy || item.current || !item.option.selectable) return;
    setLens({ body: item });
    if (body.selected) remember({ kind: "body", change: body.selected.change });
    body.mutation.mutate(item.change);
  }
  const last = changes.at(-1);
  const canUndo =
    last && !updating && !(last.kind === "hand" && handBusy) && !(last.kind === "body" && bodyBusy);
  function undo() {
    if (!last || !canUndo) return;
    setChanges((old) => old.slice(0, -1));
    if (last.kind === "include") {
      setPersonIncluded(index, last.included);
      return;
    }
    switchTab(last.kind);
    if (last.kind === "pose") selectCandidate(index, last.id);
    if (last.kind === "body") body.mutation.mutate(last.change);
    if (last.kind === "hand" && selection)
      hands.change(selection, { left: last.left, right: last.right });
  }

  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        busy ||
        e.defaultPrevented ||
        e.altKey ||
        e.shiftKey ||
        document.querySelector('[aria-modal="true"]') ||
        (e.target instanceof Element &&
          e.target.closest('input,select,textarea,[contenteditable="true"]'))
      )
        return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === "z" && canUndo) {
          e.preventDefault();
          undo();
        }
        return;
      }
      if (e.key === "Escape" && showList) {
        e.preventDefault();
        e.stopPropagation();
        setMore(false);
        setLens(undefined);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = people[people.indexOf(person) + (e.key === "ArrowDown" ? 1 : -1)];
        if (next) pick(next.index);
      }
      if (tab === "pose" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        const poses = candidates.filter(canRelease);
        const next =
          poses[poses.findIndex((c) => c.id === selected) + (e.key === "ArrowRight" ? 1 : -1)];
        if (next) choose(next.id);
      }
    }
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  });

  const needsBody = bodies.entries.find((e) => e.error && !(e.personIndex in excludedPeople));
  const pending = pendingPeople.find((p) => p.index === index) ?? pendingPeople[0];
  const nextIndex = pending?.index ?? needsBody?.personIndex;
  // A review-required pose must be picked by the user before the tour can
  // offer confirmation. When already on that person, let the action pick
  // the displayed candidate instead of navigating to the same tab again.
  const shownChoice =
    tab === "pose" && pending?.index === index && canRelease(shown) ? shown : undefined;
  const action = allSelected
    ? includedPeople.length + "명 확인하기"
    : !includedPeople.length
      ? "인물 포함하기"
      : shownChoice
        ? shownChoice.rank + "번 포즈 선택"
        : pending
          ? "인물 " + (pending.index + 1) + " 포즈 선택"
          : needsBody
            ? "체형 확인"
            : "저장 중…";
  const personLabel = (
    <div className="sq-line sq-person">
      <h2 aria-live="polite">인물 {index + 1}</h2>
      {eligible ? (
        <label>
          <input
            type="checkbox"
            checked={included}
            disabled={updating}
            onChange={() => {
              remember({ kind: "include", included });
              setPersonIncluded(index, !included);
            }}
          />
          저장에 포함
        </label>
      ) : (
        <span>후보 없음</span>
      )}
    </div>
  );

  const actions = (
    <>
      {compact && (
        <>
          <Link to="/bar/actions" title="처음으로" aria-label="처음으로">
            <Home size={15} />
          </Link>
          {personLabel}
        </>
      )}
      <button
        type="button"
        aria-label="이 인물 변경 되돌리기"
        title="이 인물 변경 되돌리기 (Ctrl+Z)"
        disabled={!canUndo}
        onClick={undo}
      >
        <Undo2 size={16} />
      </button>
      <button
        type="button"
        disabled={updating}
        onClick={details}
        title="체형 수치 조절, 스킨, 포즈 세부 정보"
      >
        상세 편집
      </button>
      <button
        className="sq-next"
        data-body-next
        type="button"
        {...(allSelected ? tourAnchor("jobs.confirm") : {})}
        disabled={
          updating || (!allSelected && nextIndex === undefined && includedPeople.length > 0)
        }
        onClick={() => {
          if (allSelected) confirm();
          else if (shownChoice) choose(shownChoice.id);
          else if (!includedPeople.length) {
            const id = eligible ? index : analysis.selectablePeople[0].index;
            pick(id);
            if (id === index) remember({ kind: "include", included: false });
            setPersonIncluded(id, true);
          } else if (nextIndex !== undefined) {
            pick(nextIndex);
            switchTab(pending ? "pose" : "body");
          }
        }}
      >
        {action}
        <ArrowRight size={15} />
      </button>
    </>
  );
  const close = () => {
    setMore(false);
    setLens(undefined);
  };
  const handPreview = (s: Side, preset?: HandPreset) =>
    setLens(preset ? { side: s, preset } : undefined);
  const bodyPreview = (item?: BodyChoice) => setLens(item ? { body: item } : undefined);
  function fastHands(s: Side) {
    const list = [
      ...new Set([...["open", "relaxed", "fist", "point", "v_sign"].map(byId), ...presets]),
    ]
      .filter((p) => !!p)
      .slice(0, 5);
    const picked = current[s];
    if (picked && !list.includes(picked)) list.splice(4, 1, picked);
    return list;
  }
  const presentation = shown && presentationFor(person, shown);
  const allowDetail =
    tab === "body" &&
    entry?.ready &&
    shown &&
    (!shown.manualExportAllowed || (presentation && data?.capabilities.presentationBodyPreviews));
  const note =
    shown?.source === "generation"
      ? "생성 포즈 · FBX 전용"
      : shown?.notExactMatch || person.fallbackMode === "soft"
        ? "참고용 후보"
        : !selected
          ? "포즈를 골라 주세요"
          : compare && compare !== selected
            ? "비교 중"
            : "기본형 미리보기";
  return (
    <>
      {header && createPortal(actions, header)}
      {showList && tab === "hand" ? (
        <Catalog
          title="손 모양"
          items={presets}
          close={close}
          actions={
            <div className="sq-target" aria-label="적용할 손" role="group">
              {sides.map((s) => (
                <button
                  type="button"
                  key={s}
                  aria-pressed={!paired && side === s}
                  onClick={() => {
                    setPaired(false);
                    setSide(s);
                    setLens(undefined);
                  }}
                >
                  {names[s]}
                </button>
              ))}
              <button type="button" aria-pressed={paired} onClick={() => setPaired(true)}>
                양손
              </button>
            </div>
          }
          image={(p) => (
            <HandThumbnail
              large
              side={side}
              preset={p}
              librarySha={hands.catalog!.library_sha256}
            />
          )}
          selected={(p) =>
            selection?.[side] === p.id && (!paired || selection.left === selection.right)
          }
          disabled={() => handBusy}
          apply={(p) => applyHand(side, p)}
          preview={(p) => handPreview(side, p)}
        />
      ) : showList && tab === "body" ? (
        <Catalog
          title="체형"
          items={body.all}
          close={close}
          image={(item) => <BodyImage item={item} />}
          selected={(item) => item.current}
          disabled={(item) => bodyBusy || !item.option.selectable}
          apply={applyBody}
          preview={bodyPreview}
        />
      ) : null}
      <section className="sq-viewer" {...tourAnchor("jobs.candidates")}>
        {!compact && personLabel}
        {eligible ? (
          <QuickStage
            key={JSON.stringify([shown?.id, entry?.selection?.resolvedBody?.characterId])}
            job={job}
            person={person}
            candidate={shown?.id}
            entry={entry}
            hand={current}
            sha={hands.catalog?.library_sha256}
            lens={lens}
            editHand={editHand}
            editBody={entry ? editBody : undefined}
          />
        ) : (
          <div className="sq-stage sq-empty">
            저장할 수 있는 포즈가 없어요.{" "}
            <button type="button" onClick={details}>
              상세 보기
            </button>
          </div>
        )}
        {(error || hands.changeError || body.mutation.error || entry?.error) && (
          <div role="alert" className="sq-alert">
            {error ||
              (entry?.error ? (
                <button
                  type="button"
                  onClick={() => {
                    editBody();
                    void entry.retry();
                  }}
                >
                  체형을 다시 확인해 주세요 · 재시도
                </button>
              ) : (
                "변경을 저장하지 못했어요. 다시 선택해 주세요."
              ))}
          </div>
        )}
        {eligible && (
          <>
            <div className="sq-caption" data-detail={!!allowDetail}>
              <strong>{shown?.title}</strong>
              <span>{note}</span>
              {allowDetail && (
                <SinglePoseDetail
                  job={job}
                  selection={entry?.selection}
                  candidateId={shown.id}
                  candidate={presentation}
                  scope={previewScope(person)}
                  sourceIdentity={shown.sourceBvhSha256}
                />
              )}
            </div>
            <div className="sq-tabs">
              <button type="button" aria-pressed={tab === "pose"} onClick={() => switchTab("pose")}>
                포즈{" "}
                <small>
                  {selected ? candidates.findIndex((c) => c.id === selected) + 1 : "–"}/
                  {candidates.length}
                </small>
              </button>
              {hands.enabled && (
                <button
                  type="button"
                  aria-pressed={tab === "hand"}
                  onClick={() => switchTab("hand")}
                >
                  손 모양
                </button>
              )}
              {entry && (
                <button
                  type="button"
                  aria-pressed={tab === "body"}
                  {...(tab === "body" ? tourAnchor("jobs.body") : {})}
                  onClick={editBody}
                >
                  체형 <small>{body.title}</small>
                </button>
              )}
              {tab !== "pose" && count > 0 && (
                <button
                  type="button"
                  className="sq-more"
                  aria-expanded={showList}
                  onClick={() => (showList ? close() : setMore(true))}
                >
                  {showList ? "원본 보기" : "더보기 " + count}
                </button>
              )}
              {tab === "hand" && (
                <button
                  type="button"
                  className="sq-pair"
                  aria-label="양손 연결"
                  aria-pressed={paired}
                  onClick={() => setPaired(!paired)}
                >
                  <Link2 size={15} />
                  양손
                </button>
              )}
            </div>
            {tab === "pose" ? (
              <div className="sq-strip" data-scroll-list={candidates.length > 5 ? "" : undefined}>
                {candidates.map((c) => (
                  <PoseButton
                    key={c.id}
                    person={person}
                    item={c}
                    selected={selected === c.id}
                    disabled={disabled}
                    pick={() => choose(c.id)}
                    preview={setCompare}
                  />
                ))}
              </div>
            ) : tab === "hand" ? (
              <div className="sq-hands">
                {hands.error ? (
                  <button type="button" onClick={() => void handEntry?.retry()}>
                    손 모양을 불러오지 못했어요 · 재시도
                  </button>
                ) : !selection || !presets.length ? (
                  <span role="status">손 모양 불러오는 중…</span>
                ) : (
                  sides.map((s) => (
                    <div
                      key={s}
                      role="group"
                      aria-label={names[s]}
                      data-target={paired || side === s}
                    >
                      <b>{names[s]}</b>
                      {fastHands(s).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          disabled={handBusy}
                          aria-pressed={selection[s] === p.id}
                          title={p.label}
                          onClick={() => applyHand(s, p)}
                          onMouseEnter={() => handPreview(s, p)}
                          onMouseLeave={() => setLens(undefined)}
                          onFocus={() => handPreview(s, p)}
                          onBlur={() => setLens(undefined)}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="sq-strip">
                {body.options.isError ? (
                  <button type="button" onClick={() => void body.options.refetch()}>
                    체형 목록 다시 시도
                  </button>
                ) : body.options.isPending ? (
                  <span role="status">체형 불러오는 중…</span>
                ) : (
                  body.quick.map((i) => (
                    <button
                      type="button"
                      key={i.id}
                      disabled={bodyBusy}
                      aria-pressed={i.current}
                      title={i.label}
                      onClick={() => applyBody(i)}
                      onMouseEnter={() => bodyPreview(i)}
                      onMouseLeave={() => setLens(undefined)}
                      onFocus={() => bodyPreview(i)}
                      onBlur={() => setLens(undefined)}
                    >
                      <BodyImage item={i} />
                      <small>
                        {i.label.startsWith(i.category + " ")
                          ? i.label.slice(i.category.length + 1)
                          : i.label}
                      </small>
                    </button>
                  ))
                )}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
