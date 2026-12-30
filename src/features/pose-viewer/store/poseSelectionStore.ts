import { skinIdSchema, type SkinId } from "../skin/skinChoices";
import { useInstallationStore } from "@/features/installation/installationStore";
import { clampOutlineWidth } from "../outline/outlineSettings";
import { create } from "zustand";
import type { RefineOutcome } from "../api/refine.contract";

/**
 * 후보 선택 상태(docs/09 §4). 서버 상태(AnalysisResult)와 분리해서 관리한다.
 * 한 컷에 인물이 여러 명일 수 있어 인물 index별로 선택을 따로 관리한다.
 * 새 Job이 열리면 이전 선택을 초기화한다.
 */
type PoseSelectionState = {
  quick: { index?: number; tab?: "pose" | "hand" | "body" };
  setQuick(state: Partial<{ index: number; tab: "pose" | "hand" | "body" }>): void;
  jobId: string | null;
  serverJobId: string | null;
  selectedByPerson: Record<number, string>;
  /**
   * 선택 확정 후 받은 refine 결과. 저장 단계가 여기서 최종 다운로드 URL을 읽는다 —
   * 사용자가 미리보기에서 확인한 포즈와 실제로 저장되는 파일이 달라지면 안 된다.
   */
  refineByPerson: Record<number, RefineOutcome>;
  /**
   * 이 작업의 **기본** 체형. 흐름을 시작할 때 설정값을 여기 고정한다.
   *
   * 설정값(`useModelStore.preferredCharacterId`)을 저장 시점에 그냥 읽으면, 분석이 도는
   * 3분 동안 사용자가 모델 화면에서 다른 모델을 눌러 보기만 해도 그 작업이 조용히 다른
   * 체형으로 저장된다 — 저장은 화면에 들어오면 자동으로 시작하므로(ADR-009) 붙잡을
   * 버튼이 없다. 선택·조정본과 같은 수명을 갖는다(새 job에서 비워진다).
   */
  characterId: string | null;
  /**
   * 인물별 체형 덮어쓰기(ADR-013 개정). 한 컷에 여러 인물이 있으면 각자 다른 체형이
   * 필요할 수 있다 — 후보 화면에서 인물마다 고른다. 여기 없는 인물은 `characterId`를 쓴다.
   */
  characterByPerson: Record<number, string>;
  skinByPerson: Record<number, SkinId>;
  setPersonSkin(personIndex: number, skin: SkinId): void;
  outlineByPerson: Record<number, number>;
  outlineEditingByPerson: Record<number, boolean>;
  setOutlineEditing(personIndex: number, editing: boolean): void;
  setPersonOutline(personIndex: number, width: number): void;
  /**
   * 내보내지 않기로 한 인물. 값은 끄기 전에 골라 둔 후보다 — 다시 켜면 되살린다.
   *
   * 끈 인물은 `selectedByPerson`에서 빠진다. 확인·저장 화면은 `selectedByPerson`만 읽으므로
   * 따로 거르지 않아도 켠 인물만 넘어간다(기존 화면을 그대로 쓴다).
   */
  excludedPeople: Record<number, string | null>;
  setJobId(jobId: string): void;
  /** 새 흐름을 시작하면서 그 job의 기본 체형을 고정한다. 같은 job이면 아무것도 하지 않는다. */
  startJob(jobId: string, characterId: string | null): void;
  setCharacterId(characterId: string | null): void;
  setPersonCharacter(personIndex: number, characterId: string): void;
  setServerJobId(jobId: string): void;
  selectCandidate(personIndex: number, candidateId: string): void;
  setPersonIncluded(personIndex: number, included: boolean): void;
  setRefineOutcome(outcome: RefineOutcome): void;
  restoreSelections(jobId: string, selectedByPerson: Record<number, string>): void;
  clearSelection(): void;
};

type JobChoice = Pick<
  PoseSelectionState,
  | "serverJobId"
  | "selectedByPerson"
  | "excludedPeople"
  | "characterId"
  | "characterByPerson"
  | "outlineByPerson"
  | "skinByPerson"
>;
// Only explicit choices, never downloaded files or review receipts. Bounded and session-local.
const jobChoices = new Map<string, JobChoice>();
const owner = () => useInstallationStore.getState().credentials?.installationId;
useInstallationStore.subscribe((next, previous) => {
  if (next.credentials?.installationId !== previous.credentials?.installationId) {
    jobChoices.clear();
    usePoseSelectionStore.setState({
      selectedByPerson: {},
      excludedPeople: {},
      refineByPerson: {},
      characterId: null,
      characterByPerson: {},
      outlineByPerson: {},
      skinByPerson: {},
      outlineEditingByPerson: {},
      serverJobId: null,
    });
  }
});
function rememberChoice(state: PoseSelectionState) {
  if (!owner() || !state.jobId) return;
  const key = `${owner()}:${state.jobId}`;
  jobChoices.delete(key);
  jobChoices.set(
    key,
    structuredClone({
      serverJobId: state.serverJobId,
      selectedByPerson: state.selectedByPerson,
      excludedPeople: state.excludedPeople,
      characterId: state.characterId,
      characterByPerson: state.characterByPerson,
      outlineByPerson: state.outlineByPerson,
      skinByPerson: state.skinByPerson,
    }),
  );
  // History opens by the server ID while the live route uses a local UUID.
  if (state.serverJobId && state.serverJobId !== state.jobId)
    jobChoices.set(`${owner()}:${state.serverJobId}`, jobChoices.get(key)!);
  while (jobChoices.size > 20) jobChoices.delete(jobChoices.keys().next().value!);
}
function priorChoice(job: string) {
  return owner() ? jobChoices.get(`${owner()}:${job}`) : undefined;
}

export const usePoseSelectionStore = create<PoseSelectionState>((set, get) => ({
  quick: {},
  setQuick: (patch) => set((s) => ({ quick: { ...s.quick, ...patch } })),
  jobId: null,
  serverJobId: null,
  selectedByPerson: {},
  refineByPerson: {},
  characterId: null,
  characterByPerson: {},
  outlineByPerson: {},
  skinByPerson: {},
  outlineEditingByPerson: {},
  excludedPeople: {},
  setJobId(jobId) {
    if (get().jobId !== jobId) {
      rememberChoice(get());
      set({
        quick: {},
        jobId,
        serverJobId: null,
        selectedByPerson: {},
        refineByPerson: {},
        // 앞 job의 모델이 새 job으로 새면 안 된다. 고정은 startJob이 다시 한다.
        characterId: null,
        characterByPerson: {},
        outlineByPerson: {},
        skinByPerson: {},
        outlineEditingByPerson: {},
        excludedPeople: {},
        ...priorChoice(jobId),
      });
    }
  },
  startJob(jobId, characterId) {
    if (get().jobId === jobId) return;
    rememberChoice(get());
    set({
      quick: {},
      jobId,
      serverJobId: null,
      selectedByPerson: {},
      refineByPerson: {},
      characterId,
      characterByPerson: {},
      outlineByPerson: {},
      skinByPerson: {},
      outlineEditingByPerson: {},
      excludedPeople: {},
      ...priorChoice(jobId),
    });
  },
  setCharacterId(characterId) {
    set({ characterId });
  },
  setPersonCharacter(personIndex, characterId) {
    set((state) => ({
      characterByPerson: { ...state.characterByPerson, [personIndex]: characterId },
    }));
  },
  setPersonSkin(personIndex, skin) {
    if (
      !Number.isSafeInteger(personIndex) ||
      personIndex < 0 ||
      !skinIdSchema.safeParse(skin).success
    )
      return;
    if ((get().skinByPerson[personIndex] ?? "default") === skin) return;
    set((state) => {
      const skinByPerson = { ...state.skinByPerson };
      if (skin === "default") delete skinByPerson[personIndex];
      else skinByPerson[personIndex] = skin;
      return { skinByPerson };
    });
  },
  setOutlineEditing(personIndex, editing) {
    if (!Number.isSafeInteger(personIndex) || personIndex < 0) return;
    if ((get().outlineEditingByPerson[personIndex] ?? false) === editing) return;
    set((state) => {
      const outlineEditingByPerson = { ...state.outlineEditingByPerson };
      if (editing) outlineEditingByPerson[personIndex] = true;
      else delete outlineEditingByPerson[personIndex];
      return { outlineEditingByPerson };
    });
  },
  setPersonOutline(personIndex, width) {
    if (!Number.isSafeInteger(personIndex) || personIndex < 0) return;
    const value = clampOutlineWidth(width);
    if ((get().outlineByPerson[personIndex] ?? 0) === value) return;
    set((state) => {
      const outlineByPerson = { ...state.outlineByPerson };
      if (value === 0) delete outlineByPerson[personIndex];
      else outlineByPerson[personIndex] = value;
      return { outlineByPerson };
    });
  },
  setServerJobId(serverJobId) {
    if (get().serverJobId !== serverJobId) {
      // 같은 화면 키에서 서버 분석 결과가 바뀌더라도 이전 job의 조정본을 섞지 않는다.
      set({ serverJobId, refineByPerson: {} });
    }
  },
  setPersonIncluded(personIndex, included) {
    set((state) => {
      const isExcluded = personIndex in state.excludedPeople;
      if (included === !isExcluded) return state;
      const excludedPeople = { ...state.excludedPeople };
      const selectedByPerson = { ...state.selectedByPerson };
      const refineByPerson = { ...state.refineByPerson };
      if (included) {
        const previous = excludedPeople[personIndex];
        delete excludedPeople[personIndex];
        if (previous && !(personIndex in selectedByPerson))
          selectedByPerson[personIndex] = previous;
      } else {
        excludedPeople[personIndex] = selectedByPerson[personIndex] ?? null;
        delete selectedByPerson[personIndex];
        delete refineByPerson[personIndex];
      }
      return { excludedPeople, selectedByPerson, refineByPerson };
    });
  },
  selectCandidate(personIndex, candidateId) {
    set((state) => {
      // 끈 인물은 고를 수 없다. 화면이 막지만 단축키·늦은 클릭도 여기서 막는다.
      if (personIndex in state.excludedPeople) return state;
      // 후보를 바꾸면 이전 후보의 조정 결과는 더 이상 이 선택의 것이 아니다.
      // 남겨 두면 저장 단계가 고르지 않은 포즈의 exportUrl을 내려받는다.
      const refineByPerson = { ...state.refineByPerson };
      delete refineByPerson[personIndex];
      return {
        selectedByPerson: { ...state.selectedByPerson, [personIndex]: candidateId },
        refineByPerson,
      };
    });
  },
  /**
   * 작업 기록에서 연 작업의 지난 선택을 되살린다.
   *
   * `setRefineOutcome`과 같은 이유로 job을 확인한다 — 화면을 떠난 뒤 늦게 도착한 응답이
   * 다음 job의 선택을 덮어쓰면 안 된다. 이미 고른 것이 있으면 손대지 않는다: 사용자가
   * 응답을 기다리는 사이에 후보를 바꿨다면 그 선택이 우선이다.
   */
  restoreSelections(jobId, selectedByPerson) {
    set((state) => {
      if (state.jobId !== jobId) return state;
      if (Object.keys(state.selectedByPerson).length > 0) return state;
      return {
        selectedByPerson: Object.fromEntries(
          Object.entries(selectedByPerson).filter(
            ([index]) => !(Number(index) in state.excludedPeople),
          ),
        ),
      };
    });
  },
  setRefineOutcome(outcome) {
    set((state) => {
      // 화면을 떠난 뒤 늦게 도착한 응답은 새 job/새 후보의 저장 대상을 덮어쓰면 안 된다.
      if (
        state.serverJobId !== outcome.jobId ||
        state.selectedByPerson[outcome.personIndex] !== outcome.candidateId
      ) {
        return state;
      }
      return {
        refineByPerson: { ...state.refineByPerson, [outcome.personIndex]: outcome },
      };
    });
  },
  clearSelection() {
    jobChoices.clear();
    set({
      quick: {},
      selectedByPerson: {},
      refineByPerson: {},
      excludedPeople: {},
      outlineByPerson: {},
      skinByPerson: {},
      outlineEditingByPerson: {},
    });
  },
}));
