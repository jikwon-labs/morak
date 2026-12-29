import { expect, test } from "vitest";
import { initial } from "./studio";
import { pageCandidates } from "./page-materials";
import { recordPage } from "./page-changes";
import { checkFacts } from "./product-facts";

const url = "https://example.com/pricing";
const brand = { id: "a", name: "모락", features: "사진 저장을 지원합니다.", mood: null, link_url: url };
const note = { kind: "참고 자료", text: "월 9,900원", reason: "", id: "1", author: "a", at: "2026-12-01", image: "" };

test("표 안의 가격과 짧은 출시 상태도 비교하고 일반 문구와 순서 변경을 무시한다", () => {
  const s = initial();
  const lines = pageCandidates("<table><tr><th>프로</th><td>월 9,900원</td></tr></table><p>베타</p><p>사진 저장</p>");
  expect(lines).toEqual(["프로 월 9,900원", "베타", "사진 저장"]);
  recordPage(s, url, lines);
  recordPage(s, url, ["다른 안내 글입니다.", ...lines.reverse()]);
  expect(s.servicePage?.changes).toEqual([]);
  expect(s.notices).toHaveLength(0);
  recordPage(s, url, ["프로 월 12,900원", "정식 출시", "동영상 저장"]);
  expect(s.servicePage?.changes.map((c) => c.kind)).toEqual(["가격", "출시", "기능"]);
  expect(s.notes).toEqual([]);
});

test("반복 확인, 원상 복귀, 닫기, 새 주소에서 제안이 중복되거나 되살아나지 않는다", () => {
  const s = initial();
  const read = (line: string) => recordPage(s, url, [line]);
  read("무료");
  read("월 5천원");
  const notice = s.notices[0];
  read("월 5천원");
  expect(s.notices[0]).toBe(notice);
  read("월 1만원");
  expect(s.servicePage?.changes).toEqual([{ kind: "가격", before: ["무료"], after: ["월 1만원"] }]);
  read("무료");
  expect(s.servicePage?.changes).toEqual([]);
  read("월 1만원");
  s.servicePage!.changes = [];
  read("월 1만원");
  expect(s.servicePage?.changes).toEqual([]);
  s.servicePage!.watching = true;
  recordPage(s, url + "/new", ["월 2만원"]);
  expect(s.servicePage).toMatchObject({ watching: false, changes: [] });
});

test("가격의 단위, 결제 주기, 요금제와 출처를 구분한다", () => {
  const s = initial();
  recordPage(s, url, ["월 12,000원", "프로 월 3만원", "사전 예약 중"]);
  s.notes.push({ ...note, reason: "서비스 페이지 · " + url });
  const inspect = (text: string) => checkFacts(text, brand, s)[0];
  expect(inspect("월 9,900원입니다.")).toMatchObject({ status: "자료와 다름", evidence: [{ quote: "월 12,000원", url }] });
  expect(inspect("월 1.2만원입니다.").status).toBe("자료와 일치");
  expect(inspect("프로는 월 30,000원이에요.").status).toBe("자료와 일치");
  expect(inspect("정식 출시했습니다.").status).toBe("자료와 다름");
  for (const value of ["연 9,900원", "라이트 월 9,900원", "월 $4", "월 3천원부터", "월 5천원 또는 1만원"])
    expect(inspect(value).status).toBe("확인할 자료 없음");
});

test("설명과 등록한 소재를 대조하고 근거가 없거나 충돌한 문장을 구분한다", () => {
  const s = initial();
  s.notes.push(note, { ...note, kind: "피드", text: "음성 인식 기능" });
  recordPage(s, url + "/old", ["음성 인식 기능"]);
  const result = checkFacts("사진 저장을 지원하지 않습니다. 월 9900원\n음성 인식 기능\n질문이 있어요.", brand, s);
  expect(result.map((r) => r.status)).toEqual(["자료와 다름", "자료와 일치", "확인할 자료 없음"]);
  expect(result[1].evidence[0].source).toContain("소재함");
  recordPage(s, url, ["월 12,000원"]);
  expect(checkFacts("월 9900원", brand, s)[0].evidence.map((e) => e.quote)).toEqual(["월 12,000원", "월 9,900원"]);
});

test("이용 안내가 붙은 가격도 비교하고 별도 기능과 할인 조건을 구분한다", () => {
  const s = initial();
  recordPage(s, url, ["월 12,000원"]);
  const inspect = (text: string) => checkFacts(text, brand, s);
  expect(inspect("월 12,000원에 이용할 수 있어요.")).toMatchObject([{ kind: "가격", status: "자료와 일치" }]);
  expect(inspect("월 9,900원에 쓸 수 있어요.")).toMatchObject([{ kind: "가격", status: "자료와 다름" }]);
  expect(inspect("월 9,900원에 사진을 저장할 수 있어요.").map((r) => r.kind)).toEqual(["가격", "기능"]);
  expect(inspect("월 9,900원부터 이용할 수 있어요.")[0].status).toBe("확인할 자료 없음");
});

test("기능을 지원한다는 말과 뒤에 붙은 효과 설명의 부정을 구분한다", () => {
  const s = initial();
  const quote = "PDF 내보내기를 지원합니다.";
  recordPage(s, url, [quote]);
  const inspect = (text: string) => checkFacts(text, brand, s)[0];
  expect(inspect("PDF 내보내기를 지원해 번거로움이 없습니다.")).toMatchObject({
    status: "자료와 일치", evidence: [{ quote, url }],
  });
  expect(inspect("PDF 내보내기를 지원해서 복잡하지 않아요.").status).toBe("자료와 일치");
  for (const claim of ["PDF 내보내기를 지원하지 않습니다.", "PDF 내보내기 미지원", "PDF 내보내기 지원이 종료됐습니다."])
    expect(inspect(claim).status).toBe("자료와 다름");
  expect(inspect("PDF 내보내기를 지원할 예정입니다.").status).toBe("확인할 자료 없음");
  expect(inspect("PDF 내보내기를 지원하지만 인쇄는 지원하지 않습니다.").status).toBe("확인할 자료 없음");
  recordPage(s, url, ["사진을 저장할 수 있습니다."]);
  expect(inspect("사진을 저장할 수 없습니다.").status).toBe("자료와 다름");
});

test("출시 대상의 조사가 달라도 같은 제품의 출시 상태를 비교한다", () => {
  const s = initial();
  recordPage(s, url, ["iOS 앱은 출시 예정입니다.", "웹 서비스는 출시 예정입니다."]);
  for (const claim of ["iOS 앱이 출시됐습니다.", "iOS 앱을 출시했습니다.", "웹 서비스를 출시했습니다."])
    expect(checkFacts(claim, brand, s)[0].status).toBe("자료와 다름");
  expect(checkFacts("다른 앱을 출시했습니다.", brand, s)[0].status).toBe("확인할 자료 없음");
});

test("가격 뒤에 시작이나 이용을 권하는 말이 와도 요금과 결제 주기를 확인한다", () => {
  const s = initial();
  recordPage(s, url, ["월 3,900원"]);
  for (const suffix of ["으로 시작하세요", "이면 충분해요"]) {
    const inspect = (value: string) => checkFacts(value + suffix, brand, s)[0].status;
    expect(inspect("월 3,900원")).toBe("자료와 일치");
    expect(inspect("월 5,900원")).toBe("자료와 다름");
    expect(inspect("연 3,900원")).toBe("확인할 자료 없음");
    expect(inspect("할인 가격 월 3,900원")).toBe("확인할 자료 없음");
  }
});

test("금액 뒤의 월·연·주 표기를 앞의 결제 주기와 비교하고 중복 주기는 보류한다", () => {
  const s = initial();
  recordPage(s, url, ["월 5,900원", "매주 1,500원", "연 6만원"]);
  const inspect = (text: string) => checkFacts(text, brand, s)[0].status;
  for (const text of ["5,900원/월", "5,900원(월)", "1,500원/주", "60,000원/년"]) expect(inspect(text)).toBe("자료와 일치");
  expect(inspect("3,900원/월")).toBe("자료와 다름");
  expect(inspect("월 5,900원/연")).toBe("확인할 자료 없음");
});

test.each([22, 130])("기능 %i개 앞에 한 줄을 추가해도 기존 문장은 삭제로 표시되지 않는다", (count) => {
  const s = initial();
  const html = Array.from({ length: count }, (_, i) => "<p>항목" + i + " 저장 기능</p>").join("");
  recordPage(s, url, pageCandidates(html));
  recordPage(s, url, pageCandidates("<p>새 연동 기능</p>" + html));
  expect(s.servicePage?.lines).toHaveLength(count + 1);
  expect(s.servicePage?.changes).toEqual([{ kind: "기능", before: [], after: ["새 연동 기능"] }]);
});

test.each(["PDF로 내보낼", "표를 만들", "사진을 볼", "파일을 읽을", "메모를 작성할"])(
  "%s 수 있다는 주장과 반대 표현을 자료 유무에 따라 구분한다",
  (verb) => {
    const s = initial();
    const yes = verb + " 수 있습니다";
    const no = verb + " 수 없습니다";
    for (const claim of [yes, no])
      expect(checkFacts(claim, brand, s)).toMatchObject([{ kind: "기능", status: "확인할 자료 없음" }]);
    recordPage(s, url, [yes]);
    expect(checkFacts(yes, brand, s)).toMatchObject([{ status: "자료와 일치" }]);
    expect(checkFacts(no, brand, s)).toMatchObject([{ status: "자료와 다름", evidence: [{ quote: yes, url }] }]);
    recordPage(s, url, [no]);
    expect(checkFacts(yes, brand, s)).toMatchObject([{ status: "자료와 다름" }]);
  },
);

test("이용 가격과 일반 명사는 기능으로 중복 표시하지 않는다", () => {
  expect(checkFacts("월 3,900원에 쓸 수 있어요", brand, initial())).toMatchObject([{ kind: "가격" }]);
  expect(checkFacts("모임에 실수 없이 참여하세요", brand, initial())).toEqual([]);
});
