import "server-only";
import { z } from "zod";
import { ApiError, available, config, get, instagramAccounts, open, type Connection } from "./providers";
import { scopeText } from "./scopes";
import { secretGet } from "./secret-get";
import { stamp } from "./studio";

type Account = Connection & { scopes: string };
const reconnect = "소유자가 다시 연결해 주세요.";
const unknown = "점검 결과를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.";
const mismatch = "저장된 연결이 지금 계정과 다릅니다. " + reconnect;

function debugThreads(token: string) {
  const { api, client_id, client_secret } = config("threads");
  return secretGet(api + "/debug_token?" + new URLSearchParams({
    access_token: ["TH", client_id, client_secret].join("|"),
    input_token: token,
  }));
}

const debugData = z.object({
  data: z.object({
    is_valid: z.boolean(),
    expires_at: z.int().nonnegative().optional(),
    user_id: z.string().optional(),
    scopes: z.array(z.string()).optional(),
  }),
});

export function threadsReport(input: unknown, remote: string, required: string[]) {
  const result = debugData.safeParse(input);
  if (!result.success) return unknown;
  const d = result.data.data;
  if (!d.is_valid || (d.expires_at && d.expires_at * 1000 <= Date.now())) return "연결이 만료됐거나 끊겼습니다. " + reconnect;
  if (!d.user_id) return unknown;
  if (d.user_id !== remote) return mismatch;
  const expiry = d.expires_at && d.expires_at <= 8640000000000 ? stamp(new Date(d.expires_at * 1000).toISOString()) + "까지, 자동 갱신" : "확인 불가";
  const valid = "연결됨 · 인증 기간 " + expiry + " · ";
  if (!d.scopes) return valid + "권한 확인 불가. 잠시 후 다시 점검해 주세요.";
  const missing = required.filter((scope) => !d.scopes?.includes(scope));
  return valid + (missing.length ? "빠진 권한 " + scopeText(missing) + ". " + reconnect : "필요한 권한이 모두 있습니다.");
}

async function instagramReport(a: Account, token: string, required: string[]) {
  const { api } = config("instagram");
  const accounts = await instagramAccounts(token);
  if (!accounts.some(({ id }) => id === a.remote)) return mismatch;
  const root = api + "/" + a.remote;
  const [publish, insights] = await Promise.allSettled([
    get(root + "/content_publishing_limit", token, { fields: "quota_usage" }),
    get(root + "/insights", token, { metric: "reach", period: "day", metric_type: "total_value" }),
  ]);
  const missing: string[] = [];
  if (publish.status !== "fulfilled" || typeof publish.value?.data?.[0]?.quota_usage !== "number") missing.push("게시 한도");
  if (insights.status !== "fulfilled" || !Array.isArray(insights.value?.data)) missing.push("인사이트");
  const report = ["연결됨 · 기본 정보 조회 성공"];
  if (missing.length) report.push(missing.join(", ") + " 조회 실패. 다시 점검한 뒤 계속 실패하면 " + reconnect);
  else report.push("게시 한도·인사이트 조회 성공");
  const checked = ["instagram_basic", "instagram_content_publish", "instagram_manage_insights"];
  const extra = required.filter((s) => !checked.includes(s));
  if (extra.length) {
    const absent = extra.filter((s) => !a.scopes.split(/[,\s]+/).includes(s));
    report.push(!a.scopes
      ? "추가 권한은 확인하지 못했습니다."
      : absent.length
      ? "연결 기록에 없는 권한 " + scopeText(absent) + ". " + reconnect
      : "추가 권한은 연결 기록으로만 확인했습니다.");
  }
  return report.join(" · ");
}

export async function diagnose(a: Account): Promise<string> {
  if (a.provider !== "instagram" && a.provider !== "threads") return unknown;
  if (!available(a.provider)) return "앱 키와 토큰 암호화 키 설정을 확인해 주세요.";
  try {
    const { access } = open(a.secret, a.brand + a.provider);
    const required = config(a.provider).scope.split(",");
    if (a.provider === "threads") return threadsReport(await debugThreads(access), a.remote, required);
    return await instagramReport(a, access, required);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.code === 190))
      return "인증이 거절됐습니다. " + reconnect;
    return unknown;
  }
}
