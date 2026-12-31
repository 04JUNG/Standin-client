import { type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Home,
  History,
  UserRound,
  Settings,
  Keyboard,
  PictureInPicture2,
  HelpCircle,
} from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { env } from "@/shared/lib/env";
import { barRouteForAppPath } from "@/shared/lib/modeRoutes";
import { useAppShortcuts } from "@/shared/hooks/useAppShortcuts";
import { useShortcutStore } from "@/shared/stores/shortcutStore";
import { useTourStore } from "@/shared/stores/tourStore";
import { tourAnchor } from "@/shared/lib/tourAnchor";
import { GlobalShortcutAlert } from "./GlobalShortcutAlert";
import { ShortcutCheatSheet } from "./ShortcutCheatSheet";
import { SidebarTokenBalance } from "./SidebarTokenBalance";

type NavItem = {
  to: string;
  label: string;
  icon: typeof Home;
  disabled?: boolean;
  /** 하위 경로에서도 활성으로 볼 것인가. NavLink 기본값(end: false)을 끌 때 쓴다. */
  end?: boolean;
};

const navItems: NavItem[] = [
  { to: "/app/home", label: "홈", icon: Home },
  // end를 켜지 않는다. /app/models/<id>(에셋 스토어 상세)는 모델의 하위 화면이라
  // 활성으로 보이는 것이 맞다 — 작업 기록과 사정이 다르다.
  //
  // 아이콘은 PersonStanding이 아니라 UserRound다. 사이드바의 나머지(집·시계·톱니)가
  // 상자를 채우는 둥근 도형인데 PersonStanding은 획이 가늘고 여백이 많아 혼자 떠 보였다.
  // 전신 실루엣이 필요한 자리는 미리보기 플레이스홀더이고, 거기는 PersonStanding 그대로다.
  // 체형 커스텀(/app/models/custom…)도 이 항목의 하위 화면이다.
  { to: "/app/models", label: "체형 커스텀", icon: UserRound },
  // end를 켜지 않으면 라이브 분석 중(/app/jobs/<uuid>)에도 "작업 기록"이 활성으로 보인다.
  { to: "/app/jobs", label: "작업 기록", icon: History, end: true },
  { to: "/app/settings", label: "설정", icon: Settings },
];

type AppShellProps = {
  title: string;
  focusMode?: boolean;
  headerRight?: ReactNode;
  children: ReactNode;
};

/**
 * 앱 셸: Ink 사이드바 + 상단 앱 바(docs/03 §3, docs/04 §6).
 *
 * 라우터가 flat 구조라 layout route가 없으므로 여기가 앱 전역 단축키와 치트시트의
 * 유일한 마운트 지점이다. LoginPage·CaptureOverlayPage는 AppShell을 쓰지 않아
 * 구조적으로 제외된다 — 의도한 동작이다.
 */
export function AppShell({ title, headerRight, children, focusMode }: AppShellProps) {
  useAppShortcuts();
  const openCheatSheet = useShortcutStore((s) => s.openCheatSheet);
  const startTour = useTourStore((s) => s.start);
  // 바 전환은 경로 이동이면 충분하다. shared에서 features를 import하지 않기 위해
  // navigate만 쓴다(인증 가드는 /bar 라우트의 RequireAuth가 담당).
  const navigate = useNavigate();
  const { pathname, state: routeState } = useLocation();

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      {!focusMode && (
        <aside
          {...tourAnchor("shell.sidebar")}
          className="flex w-sidebar flex-col bg-brand-ink text-white/90"
        >
          <div className="flex h-topbar items-center px-4 text-[18px] font-bold">Standin</div>
          <nav className="flex flex-1 flex-col gap-1 px-2">
            {navItems.map(({ to, label, icon: Icon, disabled, end }) =>
              disabled ? (
                <span
                  key={to}
                  aria-disabled
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-[14px] text-white/40"
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {label}
                </span>
              ) : (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-2 rounded-lg px-3 py-2 text-[14px] transition-colors",
                      isActive
                        ? "bg-white/10 font-semibold text-white"
                        : "text-white/70 hover:bg-white/5 hover:text-white",
                    )
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {label}
                </NavLink>
              ),
            )}
          </nav>
          <SidebarTokenBalance />
          {env.useMockApi && (
            <div className="px-4 py-3">
              <span className="rounded bg-brand-coral/20 px-2 py-1 text-[11px] font-semibold text-brand-coral">
                체험 모드 · 실제 분석 아님
              </span>
            </div>
          )}
        </aside>
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-topbar shrink-0 items-center justify-between border-b border-border bg-surface-0 px-6">
          <h1 className="flex items-center text-[16px] font-bold text-text-primary">
            {focusMode && (
              <NavLink
                to="/app/home"
                title="홈으로"
                className="mr-5 border-r border-border pr-5 text-xl tracking-tight"
              >
                Standin
              </NavLink>
            )}
            {title}
          </h1>
          <div className="flex items-center gap-3">
            <button
              type="button"
              // 지금 단계를 바에서 그대로 이어간다 — 흐름 도중에 눌러도 처음으로 돌아가지 않는다.
              onClick={() =>
                navigate(barRouteForAppPath(pathname, "/bar/actions"), {
                  state: pathname === "/app/search" ? routeState : undefined,
                })
              }
              aria-label="플로팅 바로 전환"
              title="플로팅 바로 전환 — 작업 화면 위에 작게 띄웁니다"
              className={cn(
                "flex h-11 items-center gap-1.5 rounded-lg px-3 transition-colors",
                "text-[13px] font-semibold text-text-secondary",
                "hover:bg-surface-2 hover:text-text-primary",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sky",
              )}
            >
              <PictureInPicture2 className="h-4 w-4" aria-hidden />
              플로팅 바
            </button>
            <button
              type="button"
              // 투어는 홈에서 시작한다. 어느 화면에서 눌렀든 첫 스텝부터 보여준다.
              onClick={() => {
                startTour();
                navigate("/app/home");
              }}
              aria-label="앱 사용법 튜토리얼 다시 보기"
              title="앱 사용법 튜토리얼 — 처음부터 다시 봅니다"
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-lg transition-colors",
                "text-text-secondary hover:bg-surface-2 hover:text-text-primary",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sky",
              )}
            >
              <HelpCircle className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={openCheatSheet}
              aria-label="단축키 도움말 (?)"
              title="단축키 도움말 (?)"
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-lg transition-colors",
                "text-text-secondary hover:bg-surface-2 hover:text-text-primary",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sky",
              )}
            >
              <Keyboard className="h-4 w-4" aria-hidden />
            </button>
            {headerRight}
          </div>
        </header>
        {/* 전역 단축키가 죽어 있으면 모든 앱 화면에서 보이게 한다. 설정 화면에만 두면
            시연 중에 아무도 모른 채 지나간다(작가 인터뷰). */}
        <GlobalShortcutAlert />
        {/* sr-only처럼 absolute인 자식도 이 스크롤 영역 안에 둔다. */}
        <main
          className={cn("relative min-h-0 flex-1 overflow-auto bg-surface-1", !focusMode && "p-6")}
        >
          {children}
        </main>
      </div>

      <ShortcutCheatSheet />
    </div>
  );
}
