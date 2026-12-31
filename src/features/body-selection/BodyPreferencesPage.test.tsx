import { createElement, type ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { BodyPreferencesPage } from "./BodyPreferencesPage";
import type { BodyPreferences, ShapeSpec } from "./contract";
import { useInstallationStore } from "@/features/installation/installationStore";

/**
 * 체형 커스텀(모델 화면): 내 체형 카드(이름 변경·삭제) · 기본 모델(바꿀 수 없음) · 새 작업의 시작 방식.
 * #84의 9종 기본 체형 카드는 "기본 모델" 줄로, "내 기본값으로 시작"은 "마지막으로 쓴 체형"으로 바뀌었다.
 */
const putPreferences = vi.hoisted(() => vi.fn());
const changeCard = vi.hoisted(() => vi.fn());
const navigate = vi.hoisted(() => vi.fn());
const prefs = vi.hoisted(() => ({ current: null as BodyPreferences | null }));
const spec: ShapeSpec = {
  schemaVersion: "body-shape.v1",
  controls: [{ key: "height", min: 150, max: 190, step: 1, default: 175 }],
};

vi.mock("./hooks", () => ({ useBodyOwner: () => "preview-test" }));
vi.mock("./api", () => ({
  bodyKeys: { preferences: () => ["body-preferences"] },
  putPreferences,
  changeCard,
  getPreferences: async () => prefs.current,
}));
vi.mock("./LiveBodyView", () => ({
  NeutralImage: () => createElement("span"),
  ShapeThumb: () => createElement("span"),
}));
vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));
vi.mock("@/features/models/hooks/useModelCatalog", () => ({
  useModelCatalog: () => ({
    data: {
      origin: "server",
      characters: [
        {
          characterId: "child",
          displayName: "아동형",
          availability: "available",
          bodyRef: { characterId: "child" },
        },
        ...["female", "male"].flatMap((gender) =>
          ["athletic", "base", "muscular"].map((preset) => ({
            characterId: `body-${gender}-${preset}`,
            displayName: `구형 성인 ${gender} ${preset}`,
            availability: "available",
            bodyRef: { characterId: `body-${gender}-${preset}` },
          })),
        ),
      ],
    },
  }),
}));
vi.mock("@/shared/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => createElement("div", null, children),
}));

const base = (over: Partial<BodyPreferences> = {}): BodyPreferences => ({
  version: "body-preferences.v1",
  scope: "installation",
  mode: "last_used",
  cards: [
    {
      cardId: "card_1",
      name: "주인공 A",
      characterId: "female-base",
      controls: { height: 168 },
      createdAt: "",
      updatedAt: "",
    },
  ],
  lastUsed: null,
  shapeEditable: [{ characterId: "female-base", displayName: "기본형", shape: spec }],
  revision: 2,
  ...over,
});
function show() {
  const client = new QueryClient();
  client.setQueryData(["body-preferences"], prefs.current);
  render(
    createElement(
      QueryClientProvider,
      { client },
      createElement(BodyPreferencesPage),
    ),
  );
}

it("offers separate visibility controls for saved cards and presets without deleting or opening them", async () => {
  useInstallationStore.setState({
    credentials: { installationId: "preview-test", deviceToken: "test", consentVersion: "test" },
  });
  prefs.current = base({ pickerVisibility: { hiddenPresetIds: [], hiddenCardIds: [] } });
  putPreferences.mockResolvedValue(
    base({ revision: 3, pickerVisibility: { hiddenPresetIds: [], hiddenCardIds: ["card_1"] } }),
  );
  show();
  expect(await screen.findByRole("checkbox", { name: "기본형 체형 더보기에 표시" })).toBeChecked();
  const toggle = screen.getByRole("checkbox", { name: "주인공 A 체형 더보기에 표시" });
  fireEvent.click(toggle);
  await waitFor(() =>
    expect(putPreferences).toHaveBeenCalledWith(
      { pickerVisibility: { hiddenPresetIds: [], hiddenCardIds: ["card_1"] } },
      2,
    ),
  );
  expect(changeCard).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "주인공 A 삭제" })).toBeInTheDocument();
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked();
});

it("shows the requested visibility immediately and restores the last saved value on failure", async () => {
  useInstallationStore.setState({
    credentials: { installationId: "preview-test", deviceToken: "test", consentVersion: "test" },
  });
  prefs.current = base({ pickerVisibility: { hiddenPresetIds: [], hiddenCardIds: ["card_1"] } });
  let rejectSave!: (error: Error) => void;
  putPreferences.mockReturnValue(
    new Promise((_resolve, reject) => {
      rejectSave = reject;
    }),
  );
  show();
  const toggle = await screen.findByRole("checkbox", { name: "주인공 A 체형 더보기에 표시" });
  expect(toggle).not.toBeChecked();

  fireEvent.click(toggle);
  expect(await screen.findByText("저장 중…")).toBeVisible();
  expect(toggle).toBeChecked();

  await act(async () => rejectSave(new Error("timeout")));
  expect(
    await screen.findByText("표시 설정을 저장하지 못했어요. 다시 시도해 주세요."),
  ).toBeVisible();
  expect(toggle).not.toBeChecked();
  expect(toggle).toBeEnabled();
});

it("removes internal CSP presets from management but retains saved personal cards based on them", async () => {
  prefs.current = base({
    cards: [{ ...base().cards![0]!, characterId: "female-base-v0-3-9" }],
    shapeEditable: [
      ...base().shapeEditable!,
      { characterId: "female-base-v0-3-9", displayName: "여성 · 기본형 · CSP", shape: spec },
    ],
  });
  show();
  expect(screen.queryByRole("button", { name: /여성 · 기본형 · CSP/ })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "주인공 A 편집" }));
  expect(navigate).toHaveBeenCalledWith("/app/models/custom/card_1");
});

beforeEach(() => {
  useInstallationStore.setState({ credentials: null });
  putPreferences.mockReset();
  changeCard.mockReset();
  navigate.mockReset();
  prefs.current = base();
});

it("+ opens the custom editor; an adjustable preset starts from itself; presets have no rename/delete", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "새 체형 만들기" }));
  expect(navigate).toHaveBeenCalledWith("/app/models/custom");
  fireEvent.click(screen.getByRole("button", { name: /기본형/ }));
  expect(navigate).toHaveBeenCalledWith("/app/models/custom?base=female-base");
  // 고정 체형(아동형)은 눌러서 커스텀할 수 없다.
  expect(screen.queryByRole("button", { name: /아동형/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /기본형 이름 변경|기본형 삭제/ })).toBeNull();
});

it("keeps adjustable bodies and child while excluding the six retired fixed adult models", () => {
  show();
  expect(screen.getByRole("button", { name: /기본형/ })).toBeTruthy();
  expect(screen.getByText("아동형")).toBeTruthy();
  expect(screen.queryByText(/구형 성인/)).toBeNull();
});

it("renames a card in place and deletes it after confirming", async () => {
  changeCard.mockImplementation(async (change) =>
    change.op === "delete"
      ? base({ cards: [], revision: 4 })
      : base({ cards: [{ ...base().cards![0]!, name: change.name }], revision: 3 }),
  );
  show();
  fireEvent.click(await screen.findByRole("button", { name: "주인공 A 이름 변경" }));
  const input = screen.getByRole("textbox", { name: "카드 이름" });
  fireEvent.change(input, { target: { value: "  민준 " } });
  fireEvent.submit(input.closest("form")!);
  await waitFor(() =>
    expect(changeCard).toHaveBeenCalledWith({ op: "update", cardId: "card_1", name: "민준" }, 2),
  );

  fireEvent.click(screen.getByRole("button", { name: "주인공 A 삭제" }));
  fireEvent.click(await screen.findByRole("button", { name: "삭제" }));
  await waitFor(() =>
    expect(changeCard).toHaveBeenCalledWith({ op: "delete", cardId: "card_1" }, 2),
  );
});

it("shows the last used body without offering automatic recommendation for a legacy setting", async () => {
  prefs.current = base({
    mode: "auto",
    lastUsed: { characterId: "female-base", controls: { height: 168 }, usedAt: "" },
  });
  show();
  await waitFor(() =>
    expect(screen.getByRole("region", { name: "마지막으로 고른 체형" })).toHaveTextContent(
      "주인공 A",
    ),
  );
  expect(screen.queryByText("자동 추천")).not.toBeInTheDocument();
  expect(putPreferences).not.toHaveBeenCalled();
});

it("marks only the matching saved card, even if hidden in the picker", async () => {
  prefs.current = base({
    lastUsed: { characterId: "female-base", controls: { height: 168 }, usedAt: "" },
    pickerVisibility: { hiddenPresetIds: [], hiddenCardIds: ["card_1"] },
  });
  show();
  await waitFor(() =>
    expect(screen.getByRole("region", { name: "새 작업의 시작 체형" })).toHaveTextContent(
      "주인공 A",
    ),
  );
  expect(screen.getAllByText("시작 체형")).toHaveLength(1);
  expect(screen.getByText("시작 체형").parentElement).toHaveTextContent("주인공 A");
  expect(screen.getByRole("checkbox", { name: "주인공 A 체형 더보기에 표시" })).not.toBeChecked();
});
it("does not mark an unmodified preset for a custom height without a matching card", async () => {
  prefs.current = base({
    lastUsed: { characterId: "female-base", controls: { height: 169 }, usedAt: "" },
  });
  show();
  expect(await screen.findByText(/기본형 \(수정됨\)/)).toBeVisible();
  expect(screen.queryByText("시작 체형")).toBeNull();
});

it("shows separate new and previous presets while preserving the personal card and last-used mode", async () => {
  prefs.current = base({
    shapeEditable: [
      {
        characterId: "female-base",
        displayName: "기존 기본형",
        gender: "female",
        role: "previous_default",
        order: 30,
        shape: spec,
      },
      {
        characterId: "new-female",
        displayName: "기본형 · 8등신",
        gender: "female",
        role: "default",
        order: 20,
        shape: spec,
      },
      {
        characterId: "new-male",
        displayName: "기본형 · 8.3등신",
        gender: "male",
        role: "default",
        order: 10,
        shape: spec,
      },
    ],
  });
  show();
  expect(screen.getByText("남성 · 기본형 · 8.3등신")).toBeInTheDocument();
  expect(screen.getByText("시작 체형")).toBeVisible();
  expect(await screen.findByRole("button", { name: "주인공 A 이름 변경" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "여성" }));
  expect(screen.queryByRole("button", { name: /8.3등신/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /기존 기본형.*여성/ }));
  expect(navigate).toHaveBeenCalledWith("/app/models/custom?base=female-base");
  fireEvent.click(screen.getByRole("button", { name: /8등신/ }));
  expect(navigate).toHaveBeenCalledWith("/app/models/custom?base=new-female");
  expect(putPreferences).not.toHaveBeenCalled();
  expect(changeCard).not.toHaveBeenCalled();
});

it.each(["card_b", undefined, null, "removed"])(
  "resolves duplicate card names only by exact identity %s",
  async (cardId) => {
    const original = base({});
    const a = original.cards![0]!;
    prefs.current = {
      ...original,
      cards: [a, { ...a, cardId: "card_b", name: "주인공 B" }],
      lastUsed: { characterId: a.characterId, controls: a.controls, usedAt: "", cardId },
    };
    show();
    await screen.findByRole("button", { name: "주인공 B 삭제" });
    const start = await screen.findByRole("region", { name: "새 작업의 시작 체형" });
    if (cardId === "card_b") {
      expect(start).toHaveTextContent("주인공 B");
      expect(screen.getByText("시작 체형").parentElement).toHaveTextContent("주인공 B");
    } else {
      expect(start).not.toHaveTextContent(/주인공/);
      expect(screen.queryByText("시작 체형")).toBeNull();
    }
  },
);
