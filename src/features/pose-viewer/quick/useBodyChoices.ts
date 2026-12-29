import { useBodyControls, type BodyEntry } from "@/features/body-selection/hooks";
import { cardsOf, matchCard, useBodyPreferences } from "@/features/body-selection/preferences";
import { pickerIncludes } from "@/features/body-selection/pickerVisibility";
import { bodyKind, sortBodyLooks, BODY_KIND_LABEL } from "@/features/body-selection/bodyPanel";
import type { BodyOption, BodyChange } from "@/features/body-selection/contract";

function fullName(option: BodyOption) {
  const name = option.displayName ?? option.characterId;
  const kind = BODY_KIND_LABEL[bodyKind(option)];
  return name.startsWith(kind) ? name : kind + " " + name;
}

export interface BodyChoice {
  id: string;
  label: string;
  category: string;
  option: BodyOption;
  change: Extract<BodyChange, { intent: "manual" }>;
  current: boolean;
}

export function useBodyChoices(job: string, index: number, entry?: BodyEntry) {
  const selection = entry?.selection;
  const { options, mutation } = useBodyControls(job, { index }, selection, !!entry);
  const prefs = useBodyPreferences(!!entry).data;
  const cards = cardsOf(prefs);
  const characters = sortBodyLooks(options.data?.characters ?? []);
  const currentId = selection?.resolvedBody?.characterId;
  const current = characters.find((c) => c.characterId === currentId);
  const shape = selection?.shape;
  const card = matchCard(
    cards,
    currentId,
    shape?.controls ?? null,
    current?.shape,
    selection?.cardId,
  );
  const all: BodyChoice[] = [];
  for (const option of characters) {
    const { characterId } = option;
    const label = fullName(option);
    const category = BODY_KIND_LABEL[bodyKind(option)];
    if (pickerIncludes(prefs, "preset", characterId)) {
      all.push({
        id: characterId,
        label,
        option,
        category,
        change: { intent: "manual", characterId },
        current: option === current && !shape && !card,
      });
    }
    if (!option.shape) continue;
    for (const c of cards) {
      if (c.characterId !== characterId || !pickerIncludes(prefs, "card", c.cardId)) continue;
      all.push({
        id: "card:" + c.cardId,
        label: c.name,
        category: "내 체형",
        option,
        current: c === card,
        change: {
          intent: "manual",
          characterId,
          shape: { controls: c.controls },
          ...(prefs?.supportsCardSelection ? { cardId: c.cardId } : {}),
        },
      });
    }
  }
  const title =
    card?.name ??
    (current ? fullName(current) + (shape ? " 수정" : "") : entry?.error ? "미선택" : "확인 중");
  // Keep the current body visible even if it was hidden in preferences or edited with sliders.
  let selected = all.find((c) => c.current);
  if (current && !selected) {
    selected = {
      id: "current:" + current.characterId,
      label: title,
      category: "현재 체형",
      option: current,
      current: true,
      change: {
        intent: "manual",
        characterId: current.characterId,
        ...(shape ? { shape: { controls: shape.controls } } : {}),
        ...(card && prefs?.supportsCardSelection ? { cardId: card.cardId } : {}),
      },
    };
  }
  const available = all.filter((c) => c.option.selectable);
  const sameKind = available.filter((c) => current && bodyKind(c.option) === bodyKind(current));
  const quick = [...new Set([...sameKind, ...available])].slice(0, 5);
  if (selected && !quick.includes(selected)) quick.splice(4, 1, selected);
  return { all, quick, selected, title, options, mutation };
}
