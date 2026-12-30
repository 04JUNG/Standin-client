import { useNavigate } from "react-router-dom";
import { Button } from "@/shared/components/Button";
import { useTourStore } from "@/shared/stores/tourStore";

/** 설정 > 앱 사용법. 투어를 처음부터 다시 본다. */
export function TourSettingsSection() {
  const navigate = useNavigate();
  const start = useTourStore((s) => s.start);

  return (
    <section>
      <h2 className="text-[15px] font-bold text-text-primary">앱 사용법</h2>
      <div className="mt-3 flex items-center justify-between gap-4 rounded-xl border border-border bg-surface-0 p-4">
        <div className="min-w-0">
          <p className="text-[14px] text-text-primary">튜토리얼 다시 보기</p>
          <p className="mt-1 text-[12px] text-text-secondary">
            그림이나 문장으로 포즈를 찾고 다운로드하는 과정을 5단계로 안내해요.
          </p>
        </div>
        <Button
          variant="secondary"
          size="md"
          onClick={() => {
            // 투어는 홈에서 시작한다.
            start();
            navigate("/app/home");
          }}
        >
          튜토리얼 시작
        </Button>
      </div>
    </section>
  );
}
