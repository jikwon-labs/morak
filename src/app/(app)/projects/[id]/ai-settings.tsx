"use client";
import { useOptimistic, useState, useTransition } from "react";
import { aiLabels, aiProviders, CLAUDE_CODE, DEFAULT_IDLE_DAYS, idleDays } from "@/lib/ai-providers";
import { Button, field, muted, panel, row, sub, useSpace, working } from "./shared";
import { blocked as reasonFor, Hint } from "@/app/ui/hint";
import { updateAI } from "./ai-actions";

const usd = (amount: number) => "$" + (amount / 1_000_000).toLocaleString("ko-KR", {
  minimumFractionDigits: 2, maximumFractionDigits: 6,
});

const labels = { ...aiLabels, [CLAUDE_CODE]: "이 컴퓨터의 Claude Code" };
type Choice = keyof typeof labels;

export function AiSettings() {
  const { brand, s, version, ai, aiProvider, aiManagement, name, pending } = useSpace();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [busy, start] = useTransition();
  const [replace, setReplace] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState("");
  const [period, setPeriod] = useOptimistic(idleDays.find((d) => d === s.aiIdleDays) ?? DEFAULT_IDLE_DAYS);
  const [includeTeam, setIncludeTeam] = useOptimistic(s.aiIdleTeam ?? false);
  if (!aiManagement) return (
    <section className={panel}>
      <h2 className={sub}>AI 연결</h2>
      <p>{aiProvider ? (ai ? "팀에서 함께 쓰는 인증 방식 · " + aiLabels[aiProvider] : "서버에 AI 실행 설정이 필요합니다.") : "AI 연결 전입니다. 기본 문안으로 시작할 수 있습니다."}</p>
      <p className={muted}>프로젝트 소유자가 연결과 한도를 관리합니다.</p>
    </section>
  );
  const { limit, runs, ready, codexReady, claudeCodeReady, claudeCode, oldToken, usage } = aiManagement;
  const current: Choice | null = claudeCode ? CLAUDE_CODE : aiProvider;
  const editing = !aiProvider || replace;
  const provider = editing ? choice ?? (oldToken && claudeCodeReady ? CLAUDE_CODE : current) ?? "claude" : aiProvider;
  const local = provider === CLAUDE_CODE;
  const codex = provider === "codex";
  const blocked = codex && !codexReady;
  const count = usage.reduce((sum, u) => sum + (u.provider === "codex" ? u.requests : 0), 0);
  const spent = usage.reduce((sum, u) => sum + u.spent, 0);
  const held = usage.reduce((sum, u) => sum + u.held, 0);
  const disabled = pending || busy;
  function submit(input: Parameters<typeof updateAI>[2]) {
    setMessage("");
    start(async () => {
      if (input.op === "idle") {
        setPeriod(input.days);
        if (input.team !== undefined) setIncludeTeam(input.team);
      }
      try {
        const result = await updateAI(brand.id, version, input);
        if (result.error) return setMessage(result.error);
        setChoice(null);
        setReplace(false);
        setRemoving(false);
        setMessage(input.op === "delete" ? "연결을 삭제했습니다." : input.op === "budget" ?
          "월 한도를 저장했습니다." : input.op === "idle" ? "자동 멈춤 설정을 저장했습니다." : local ? "연결을 저장했습니다. 첫 AI 요청에서 로그인 상태를 확인합니다." : "인증 정보를 저장했습니다. 첫 AI 요청에서 유효한지 확인합니다.");
      } catch {
        setMessage("저장 결과를 확인하지 못했습니다. 새로고침해 주세요.");
      }
    });
  }
  return (
    <section id="ai-settings" className={panel + " scroll-mt-20 wrap-anywhere"}>
      <h2 className={sub}>AI 연결 · {current ? labels[current] + (claudeCode ? " 사용 중" : " 등록됨") : "등록 전"}</h2>
      <p className={muted}>팀원과 자동 초안이 같은 AI를 사용합니다. 연결 전에는 기본 문안을 만듭니다.</p>
      {!ready && <p className="text-warn">서버에 암호화 키(TOKEN_KEY)를 설정해 주세요.</p>}
      {(ready || aiProvider) && (
        <form key={String(aiProvider) + limit + ":" + runs} className="space-y-3" autoComplete="off" action={(form) => {
          const budget = codex ? { runs: String(form.get("budget")) } : { dollars: String(form.get("budget")) };
          if (!editing) submit({ op: "budget", ...budget });
          else submit({ op: aiProvider ? "replace" : "create", provider, ...budget, key: String(form.get("secret") ?? "") });
        }}>
          {editing && (
            <label className="block">
              연결 방식
              <select name="provider" className={field} value={provider}
                onChange={(e) => { setChoice(e.target.value as Choice); setMessage(""); }}>
                {[...aiProviders, ...(claudeCodeReady ? [CLAUDE_CODE] as const : [])].map((p) => <option key={p} value={p}>{labels[p]}</option>)}
              </select>
            </label>
          )}
          {codex && <p className={muted}>ChatGPT Business·Enterprise에서 발급한 Codex 전용 액세스 토큰만 사용하세요. 브라우저 로그인 정보는 입력하지 마세요.</p>}
          {editing && local && <p className={muted}>터미널에서 로그인한 Claude Code를 그대로 씁니다. 키나 토큰을 넣지 않아도 됩니다. 소유자가 쓸 때만 작동하고, 아래 예산은 청구액이 아니라 API 요금으로 환산한 사용 한도입니다.</p>}
          {oldToken && !editing && <p className="text-warn">저장된 Claude 구독 토큰은 더 이상 쓰지 않습니다. ‘연결 교체’를 눌러 Claude Code로 바꾸면 저장된 토큰도 지워집니다.</p>}
          {blocked && <p className="text-warn">서버에 전용 Codex 실행 환경(MORAK_CODEX_IMAGE)을 설정해야 합니다.</p>}
          {editing && !blocked && !local && (
            <label className="block" key={provider}>
              {replace ? "새 " : ""}{labels[provider]}
              <input className={field} name="secret" type="password" autoComplete="new-password" required maxLength={codex ? 4096 : 507} />
              <span className={muted}>암호화해 저장하며 소유자도 다시 볼 수 없습니다.</span>
            </label>
          )}
          {replace && current !== provider && <p className="text-warn">저장하면 기존 연결을 교체하고 이후 요청부터 선택한 AI에 보냅니다. 이번 달 사용량은 유지됩니다.</p>}
          <label className="block" key={String(codex)}>
            {codex ? "월 실행 한도(회)" : "월 예산(미국 달러)"}
            <input className={field + " max-w-52"} name="budget" type="number" required min="0"
              step={codex ? 1 : 0.01} max={codex ? 100000 : 10000}
              defaultValue={codex ? runs ?? "" : limit === null || runs !== null ? "" : (limit / 1_000_000).toFixed(2)} />
          </label>
          <p className={muted}>0으로 설정하면 수동·자동 AI 요청이 모두 중지됩니다. 매월 1일 한국 시간 0시에 한도가 갱신됩니다.</p>
          <div className={row}>
            <Button type="submit" primary why={disabled ? working : editing && blocked && "서버에 Codex 실행 환경을 설정해야 합니다."}>
              {editing ? (replace ? "새 연결 저장" : "등록") : codex ? "한도 저장" : "예산 저장"}
            </Button>
            {aiProvider && ready && <Button why={disabled && working}
              onClick={() => { setReplace(!replace); setChoice(null); setMessage(""); }}>{replace ? "교체 취소" : "연결 교체"}</Button>}
            {aiProvider && <Button danger why={disabled && working} aria-expanded={removing} onClick={() => setRemoving(!removing)}>연결 삭제</Button>}
          </div>
          {removing && (
            <div role="group" aria-label="AI 연결 삭제" className="space-y-3 border-t border-line pt-3">
              <p>이 프로젝트에서 AI 연결을 삭제할까요? 이번 달 사용량은 유지되고, 이후 기본 문안을 만듭니다.</p>
              <div className={row}>
                <Button danger why={disabled && working} onClick={() => submit({ op: "delete" })}>연결 삭제 확인</Button>
                <Button autoFocus onClick={() => setRemoving(false)}>취소</Button>
              </div>
            </div>
          )}
        </form>
      )}
      {aiProvider && (
        <div className="space-y-2 border-t border-line pt-3">
          <label className="block" htmlFor="idle-period">접속이 없을 때 자동 AI 멈춤</label>
          <Hint text={reasonFor("자동 멈춤 설정", disabled && working)} />
          <select id="idle-period" className={field + " max-w-52"} disabled={disabled} title={disabled ? working : undefined} value={period}
            onChange={(e) => submit({ op: "idle", days: Number(e.target.value) as (typeof idleDays)[number] })}>
            {idleDays.map((days) => <option key={days} value={days}>{days ? days + "일 동안 없으면" : "멈추지 않음"}</option>)}
          </select>
          {period !== 0 && (
            <>
              <Hint text={reasonFor("팀원 포함 설정", disabled && working)} />
              <label className={row}>
                <input type="checkbox" disabled={disabled} title={disabled ? working : undefined} checked={includeTeam}
                  onChange={(e) => submit({ op: "idle", days: period, team: e.target.checked })} />
                팀원 접속도 포함
              </label>
              <p className={muted}>
                {includeTeam ? "소유자와 팀원 모두" : "소유자가"} 이 기간에 프로젝트에 들어오지 않으면 자동 초안을 멈춥니다.
                승인한 예약 글은 그대로 게시하고, 다시 접속하면 다음 예정일부터 초안을 만듭니다.
              </p>
            </>
          )}
        </div>
      )}
      <p role="status">{busy ? "저장 중입니다." : message}</p>
      {(aiProvider || usage.length > 0) && (
        <div className="space-y-2 border-t border-line pt-3">
          <h3 className={sub}>이번 달 사용량</h3>
          {(runs !== null || count > 0) && <p>Codex {count}회 실행{runs !== null && " · 남은 횟수 " + Math.max(0, runs - count) + "회"}</p>}
          {((limit !== null && runs === null) || spent + held > 0) &&
            <p>API 예상 비용 {usd(spent)} · 보류 {usd(held)}{limit !== null && runs === null && " · 남은 예산 " + usd(Math.max(0, limit - spent - held))}</p>}
          {runs !== null && runs <= count && <p className="text-warn">남은 횟수가 없어 Codex 실행을 중지했습니다.</p>}
          {limit !== null && runs === null && limit <= spent + held && <p className="text-warn">남은 예산이 없어 AI 요청을 중지했습니다.</p>}
          {usage.map((u) => (
            <div className={row + " justify-between"} key={(u.person ?? "system") + u.provider}>
              <span>{u.person ? name(u.person) : "자동 초안"} · {aiLabels[u.provider]}</span>
              <span>{u.requests}회 · {u.tokens.toLocaleString("ko-KR")}토큰
                {u.provider !== "codex" && " · " + usd(u.spent)}{u.held > 0 && " · 보류 " + usd(u.held)}</span>
            </div>
          ))}
          {(runs !== null || count > 0) && <p className={muted}>Codex는 결과를 확인하지 못한 실행도 1회로 셉니다. 실제 크레딧은 ChatGPT에서 확인하세요.</p>}
          {(runs === null || spent + held > 0) && <p className={muted}>API 요청 전에 예상 최대 비용을 확보합니다. 응답을 확인하지 못한 금액은 월말까지 보류합니다. 추정액은 실제 청구액과 다를 수 있습니다.</p>}
        </div>
      )}
    </section>
  );
}
