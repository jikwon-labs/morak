import { DomUtils, parseDocument } from "htmlparser2";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DEMO_STEPS } from "@/lib/demo";
import AppError from "./(app)/error";
import NoProject from "./(app)/not-found";
import NewProjectPage from "./(app)/projects/new/page";
import { StudioApp } from "./(app)/projects/[id]/space";
import { pageNames } from "./(app)/projects/[id]/pages";
import DemoPage from "./demo/[step]/page";
import { DemoProvider } from "./demo/store";
import Join from "./join/[token]/page";
import { LoginForm } from "./login/login-form";
import LoginPage from "./login/page";
import NotFound from "./not-found";
import Profile from "./profile/[id]/page";
import Review from "./review/[token]/page";
import { example } from "./screens.fixture";

/**
 * AI 브라우저와 화면 낭독기는 그림이 아니라 이름, 역할, 상태로 화면을 읽는다(DECISIONS 21차 81번).
 * 모든 화면을 예시 데이터로 그려서 이름 없는 칸과 구별되지 않는 버튼이 생기지 않는지 본다.
 */
const server = vi.hoisted(() => ({ rows: [] as object[][], email: "" }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}), useParams: () => ({}), usePathname: () => "/", notFound: () => { throw Error("없는 화면"); }, redirect: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  requireUser: vi.fn(),
  createClient: async () => ({ auth: {
    getClaims: async () => ({ data: { claims: { amr: ["oauth"] } } }),
    getUser: async () => ({ data: { user: { id: "me", email: server.email, email_confirmed_at: "2027-01-01", app_metadata: { provider: "google" } } } }),
  } }),
}));
vi.mock("@/lib/projects", () => ({ listProjects: async () => example.projects }));
// 화면이 묻는 순서대로 rows 를 하나씩 돌려준다.
vi.mock("@/lib/db", () => ({ db: () => async () => server.rows.shift() ?? [] }));
vi.mock("@/lib/project-action", () => ({}));

const { findAll, getElementsByTagName } = DomUtils;
type El = ReturnType<typeof findAll>[number];
type Child = El["children"][number];
const isTag = (node: object): node is El => "attribs" in node;

const FIELDS = ["input", "select", "textarea"];
/** 이름을 붙일 수 없는 역할이다. 여기에 aria-label 을 달면 읽는 도구마다 결과가 다르다. */
const NAMELESS = ["div", "span", "p", "strong", "code"];
const squash = (text: string) => text.replace(/\s+/g, " ").trim();

function problemsIn(html: string) {
  const root = parseDocument(html);
  const all = findAll(() => true, root.children);
  const ids = new Map(all.filter((el) => el.attribs.id).map((el) => [el.attribs.id, el]));
  const isHidden = (el: El): boolean => el.attribs["aria-hidden"] === "true" || "hidden" in el.attribs || "inert" in el.attribs;
  const parents = (el: El) => {
    const list: El[] = [];
    for (let p = el.parent; p; p = p.parent) if (isTag(p)) list.push(p);
    return list;
  };
  const textOf = (nodes: Child[], skip?: El): string => squash(nodes.map((node) => {
    if (node.type === "text") return node.data;
    if (!isTag(node) || node === skip || isHidden(node)) return "";
    return node.attribs["aria-label"] ?? node.attribs.alt ?? " " + textOf(node.children, skip) + " ";
  }).join(""));
  const refs = (el: El, name: string) => el.attribs[name]?.split(" ") ?? [];
  const given = (el: El) => textOf(refs(el, "aria-labelledby").flatMap((id) => ids.get(id) ?? [])) || squash(el.attribs["aria-label"] ?? "");
  function nameOf(el: El) {
    if (given(el)) return given(el);
    if (!FIELDS.includes(el.name)) return textOf(el.children) || squash(el.attribs.title ?? "");
    const label = parents(el).find((p) => p.name === "label") ?? getElementsByTagName("label", root).find((l) => l.attribs.for === el.attribs.id && l.attribs.for);
    return label ? textOf(label.children, el) : "";
  }
  /** 휴대폰과 PC 자리에 하나씩 두고 한쪽만 보여 주는 것은 서로 다른 화면으로 본다. */
  const screenOf = ({ attribs: { class: names = "" } }: El) => /(^| )(md|lg):hidden/.test(names) ? "좁은 화면" : /(^| )hidden .*(md|lg):(flex|table)/.test(names) ? "넓은 화면" : "";
  /** 버튼이 들어 있는 카드나 줄의 이름. 목록과 표의 한 줄은 안에 적힌 글로 구별한다. */
  const placeOf = (el: El) => parents(el).map((p) => given(p) || screenOf(p)
    || (p.name === "details" ? textOf(getElementsByTagName("summary", p.children, true, 1)) : "")
    || (p.name === "fieldset" ? textOf(getElementsByTagName("legend", p.children, true, 1)) : "")
    || (["li", "tr"].includes(p.name) ? textOf(p.children) : "")).filter(Boolean).join(" > ");

  /** 막힌 이유는 바로 앞의 Hint 로 알린다. title 이나 설명(describedby)은 AI용 화면 구조에 나오지 않는다. */
  const hinted = (el: El) => {
    const before = DomUtils.prevElementSibling(parents(el).find((p) => p.name === "label") ?? el);
    return before && isTag(before) && before.attribs.role === "note" && !!before.attribs.title;
  };

  const problems: string[] = [];
  const shown = all.filter((el) => !isHidden(el) && !parents(el).some(isHidden));
  const controls = shown.filter((el) => ["button", "summary", ...FIELDS].includes(el.name) && el.attribs.type !== "hidden" || el.name === "a" && "href" in el.attribs);
  const seen = new Map<string, El>();
  for (const el of controls) {
    const name = nameOf(el);
    const place = placeOf(el);
    const where = `${el.name} "${name}"${place ? " (" + place.slice(0, 80) + ")" : ""}`;
    if (!name) problems.push(`이름 없음: ${DomUtils.getOuterHTML(el).slice(0, 160)}`);
    const key = [place, el.name, name].join(" > ");
    const twin = seen.get(key);
    if (twin && !(el.name === "a" && twin.attribs.href === el.attribs.href)) problems.push(`구별되지 않음: ${where}`);
    seen.set(key, el);
    const blocker = [el, ...parents(el).filter((p) => p.name === "fieldset")].find((p) => "disabled" in p.attribs);
    if (blocker && !(blocker === el ? hinted(el) : blocker.attribs.title)) problems.push(`못 누르는 이유 없음: ${where}`);
  }
  for (const el of shown) {
    if (el.attribs["aria-label"] && NAMELESS.includes(el.name) && !el.attribs.role) problems.push(`이름을 붙일 수 없는 자리: ${el.attribs["aria-label"]}`);
    if (el.attribs.tabindex === "0" && !(el.attribs.role && given(el))) problems.push(`멈추지만 이름이 없음: ${textOf(el.children).slice(0, 60)}`);
    if (el.name === "svg" && !el.attribs["aria-label"]) problems.push("뜻을 알 수 없는 그림");
    for (const name of ["aria-labelledby", "aria-describedby", "aria-controls"])
      for (const id of refs(el, name)) if (!ids.has(id)) problems.push(`${name} 가 없는 곳을 가리킴: ${id}`);
  }
  if (ids.size !== all.filter((el) => el.attribs.id).length) problems.push("같은 id 가 두 번 나옴");
  if (shown.filter((el) => el.name === "main").length !== 1) problems.push("main 이 하나가 아님");
  if (!shown.some((el) => el.name === "h1")) problems.push("h1 이 없음");
  return [...new Set(problems)];
}

// 화면을 그리는 동안에만 쓰는 시각. 화면마다 계산하는 날짜가 달라지지 않게 한다.
const check = (screen: ReactNode) => expect(problemsIn(renderToStaticMarkup(screen))).toEqual([]);

describe("프로젝트 화면", () => {
  for (const [view, name] of Object.entries(pageNames)) test(name, () => check(<StudioApp {...example} view={view} />));
  test.each([2, 3, 4])("첫 설정 %i단계", (setup) => check(<StudioApp {...example} s={{ ...example.s, setup }} view="home" />));
  test("아직 아무것도 없는 프로젝트", () => {
    const s = { ...example.s, posts: [], notes: [], memory: [], feeds: [], series: [], milestones: [], suggestions: [], servicePage: undefined };
    for (const view of Object.keys(pageNames)) check(<StudioApp {...example} s={s} accounts={[]} aiProvider={null} worker={false} available={[]} view={view} />);
  });
  test.each(Object.keys(pageNames))("이름이 같은 항목이 두 개씩 있는 %s", (view) => {
    /** 글은 첫 줄과 게시 시각이 같고 뒷부분만 다르다. */
    const twice = <T extends { id: string; text?: string }>(list: T[] = []) =>
      list.flatMap((item) => [item, { ...item, id: item.id + "-2", ...(item.text && { text: item.text + "\n뒷부분은 다릅니다." }) }]);
    const { s } = example;
    const members = example.members.map((m) => ({ ...m, label: "지원" }));
    check(<StudioApp {...example} view={view} projects={twice(example.projects)} members={members} links={twice(example.links)} inbox={twice(example.inbox)} s={{
      ...s, posts: twice(s.posts), notes: twice(s.notes), memory: twice(s.memory), suggestions: twice(s.suggestions), advice: twice(s.advice),
      reports: twice(s.reports), strategies: twice(s.strategies), series: twice(s.series), milestones: twice(s.milestones),
      campaigns: twice(s.campaigns), creators: twice(s.creators),
    }} />);
  });
  test.each(Object.keys(pageNames))("소유자가 아닌 팀원이 보는 %s", (view) =>
    check(<StudioApp {...example} brand={{ ...example.brand, owner: false }} view={view} />));
  test("다른 사람의 이메일을 표시 이름으로 써도 실제 이메일이 보인다", () => {
    const [me, mate] = example.members;
    const team = (...labels: string[]) => {
      const members = [{ ...me, email: "admin@example.com", label: labels[0] }, { ...mate, email: "min@example.com", label: labels[1] }];
      const root = parseDocument(renderToStaticMarkup(<StudioApp {...example} members={members} view="settings" />));
      const links = findAll((el) => el.name === "a" && !!el.attribs.href?.includes("view=member&member=") && el.attribs.class?.includes("underline"), root.children);
      return links.map((el) => squash(DomUtils.textContent(el)));
    };
    expect(team("지원", "admin@example.com")).toEqual(["지원 · admin@example.com", "admin@example.com · min@example.com"]);
    expect(team("admin@example.com", "admin@example.com")).toEqual(["admin@example.com", "admin@example.com · min@example.com"]);
    expect(team("지원", "지원")).toEqual(["지원 · admin@example.com", "지원 · min@example.com"]);
  });
  test("AI로 만든 이미지를 붙인 글", () => {
    const draft = { ...example.s.posts[0], image: "/media/a", alt: "홍보", ai: true, images: [{ image: "/media/a", alt: "홍보", generated: true }] };
    check(<StudioApp {...example} personal={{ draft, seen: null }} view="write" />);
  });
});

describe("프로젝트 밖 화면", () => {
  const token = "55555555-5555-4555-8555-555555555555";
  const at = <T,>(params: T) => ({ params: Promise.resolve(params), searchParams: Promise.resolve({}) });
  const login = (error?: string) => LoginPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ error }) });
  afterEach(() => vi.unstubAllEnvs());

  test.each(["0", "1"])("로그인 (GOOGLE_LOGIN=%s)", async (google) => {
    vi.stubEnv("GOOGLE_LOGIN", google);
    check(await login());
    check(await login("link"));
  });
  test("로그인 링크를 보낸 뒤와 잘못 적었을 때", () => {
    check(<main><LoginForm initial={{ email: "me@example.com", sent: true }} /></main>);
    check(<main><LoginForm initial={{ email: "me", error: "이메일 주소를 확인해 주세요." }} /></main>);
  });
  test("새 프로젝트", async () => check(await NewProjectPage()));
  test.each(["0", "1"])("프로젝트 초대 (GOOGLE_LOGIN=%s)", async (google) => {
    vi.stubEnv("GOOGLE_LOGIN", google);
    const invite = { email: "me@example.com", name: "영수증 앱" };
    for (const [rows, email] of [[[], ""], [[invite], "me@example.com"], [[invite], "other@example.com"]] as const) {
      Object.assign(server, { rows: [rows], email });
      check(await Join(at({ token })));
    }
  });
  test("링크 모음", async () => {
    server.rows = [["기능 안내", "가입 안내", "가입  안내"].map((label, id) => ({ id: "link-" + id, label, name: "영수증 앱" }))];
    check(await Profile(at({ id: token })));
  });
  test("콘텐츠 미리보기", async () => {
    server.rows = [[{ body: "첫 문장입니다. 둘째 문장입니다.", media: { images: [{ alt: "영수증 화면" }], video: "v" } }], [{ body: "더 짧게 써 주세요.", sentence: 0 }]];
    check(await Review(at({ token })));
  });
  test("없는 주소", () => check(<NotFound />));
  test("없는 프로젝트", () => check(<NoProject />));
  test("오류", () => check(<AppError />));
});

describe("데모 화면", () => {
  for (const [step, name] of DEMO_STEPS.filter(([step]) => step !== "missing"))
    test(name, async () => check(<DemoProvider>{await DemoPage({ params: Promise.resolve({ step }), searchParams: Promise.resolve({}) })}</DemoProvider>));
});
