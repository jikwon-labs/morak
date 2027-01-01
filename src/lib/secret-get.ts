import "server-only";
import { get } from "node:https";

// 주소에 토큰이나 앱 시크릿이 들어가는 GET 요청은 Next.js의 fetch URL 기록을 거치지 않는다.
export function secretGet(url: string) {
  return new Promise<unknown>((resolve, reject) => {
    const fail = () => reject(new Error("인증 요청 실패"));
    const req = get(url, { signal: AbortSignal.timeout(12000) }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("error", fail);
      res.on("data", (chunk) => {
        body += chunk;
        if (body.length > 65536) res.destroy(new Error());
      });
      res.on("end", () => {
        try {
          if (res.statusCode !== 200) return fail();
          resolve(JSON.parse(body));
        } catch {
          fail();
        }
      });
    });
    req.on("error", fail);
  });
}
