import { useEffect } from "react";
import { visit } from "./visit-action";

const hour = 3600000;

/**
 * 탭을 처음 열 때와 사람이 화면을 조작할 때만 접속으로 남긴다.
 * 켜 둔 탭의 자동 새로고침까지 세면 자동 AI가 멈추지 않는다.
 */
export function useVisit(id: string) {
  useEffect(() => {
    const key = "morak-visit-" + id;
    let last = Number(sessionStorage.getItem(key));
    const record = () => {
      if (Date.now() - last < hour) return;
      last = Date.now();
      sessionStorage.setItem(key, String(last));
      // 저장하지 못하면 다음 조작 때 다시 남긴다.
      visit(id).catch(() => {
        last = 0;
        sessionStorage.removeItem(key);
      });
    };
    record();
    const events = ["pointerdown", "keydown", "wheel"] as const;
    for (const event of events) addEventListener(event, record, { passive: true });
    return () => {
      for (const event of events) removeEventListener(event, record);
    };
  }, [id]);
}
