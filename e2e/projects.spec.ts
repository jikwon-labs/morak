import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const MAILPIT = "http://127.0.0.1:54324";

async function loginLink(email: string): Promise<string> {
  let link = "";
  await expect(async () => {
    const query = encodeURIComponent(`to:"${email}"`);
    const found = await (await fetch(`${MAILPIT}/api/v1/search?query=${query}`)).json();
    expect(found.messages.length).toBeGreaterThan(0);
    const mail = await (await fetch(`${MAILPIT}/api/v1/message/${found.messages[0].ID}`)).json();
    const url = new URL(mail.HTML.match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&"));
    link = url.pathname + url.search;
  }).toPass({ timeout: 10_000 });
  return link;
}

async function login(page: Page) {
  await page.addInitScript(() => localStorage.setItem("demo-links", "closed"));
  const email = `e2e-${randomUUID()}@example.com`;
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByRole("button", { name: "로그인 링크 받기" }).click();
  await expect(page.getByRole("status")).toContainText(email);
  const link = await loginLink(email);
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "홍보할 서비스를 소개해 주세요" })).toBeVisible();
  return link;
}

async function addProject(page: Page, name: string) {
  await page.getByLabel("프로젝트 이름").fill(name);
  await page.getByLabel("서비스 설명").fill("example.com 시험용 서비스입니다.\n둘째 줄\n기록을 날짜별로 볼 수 있어요.\n필요한 기록을 검색할 수 있어요.\n사진을 첨부할 수 있어요.\n기록을 내보낼 수 있어요.\n글자 크기를 바꿀 수 있어요.");
  await page.getByRole("button", { name: "담백하게" }).click();
  await page.getByRole("button", { name: "프로젝트 만들기" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

/** 마지막 장을 빼고 카드 한 장을 만들어 첨부한다. */
async function attachCard(page: Page, words?: string) {
  await page.getByRole("button", { name: "카드 이미지 만들기" }).click();
  if (words) await page.getByLabel("카드에 넣을 글").fill(words);
  await page.getByRole("checkbox", { name: /^마지막 장에/ }).uncheck();
  await page.getByRole("button", { name: "카드 1장 만들기" }).click();
  await page.getByRole("button", { name: "이 이미지 첨부" }).click();
}

test("로그인하지 않으면 로그인 화면으로 간다", async ({ page }) => {
  await page.goto("/projects/new");
  await expect(page).toHaveURL(/\/login$/);
  await page.screenshot({ path: test.info().outputPath("login.png") });
  await page.getByLabel("이메일").fill("아무 말");
  await page.getByRole("button", { name: "로그인 링크 받기" }).click();
  await expect(page.getByText("이메일 주소를 다시 확인해 주세요.")).toBeVisible();
});

test("한 상자에 적으면 바로 스페이스로 들어간다", async ({ page, isMobile }, info) => {
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  const usedLink = await login(page);
  await shot("new");

  const witty = page.getByRole("button", { name: "재치 있게" });
  await witty.click();
  await witty.click();
  await expect(witty).toHaveAttribute("aria-pressed", "false");
  await witty.click();
  await page.getByRole("button", { name: "프로젝트 만들기" }).click();
  await expect(page.getByText("프로젝트 이름을 입력해 주세요.")).toBeVisible();
  await expect(page.getByLabel("프로젝트 이름")).toBeFocused();
  await expect(witty).toHaveAttribute("aria-pressed", "true");
  await shot("error");

  await addProject(page, "시험 프로젝트");
  await expect(page.getByRole("link", { name: "https://example.com/" })).toBeVisible();
  await expect(page.getByText("담백하게")).toBeVisible();
  await shot("space");

  const openMenu = async () => {
    if (isMobile) await page.getByRole("button", { name: /프로젝트/ }).click();
  };
  await openMenu();
  await shot("menu");
  await page.getByRole("link", { name: "새 프로젝트" }).click();
  await expect(page).toHaveURL(/\/projects\/new$/);
  await addProject(page, "둘째 프로젝트");
  await openMenu();
  await page.getByRole("link", { name: "시험 프로젝트" }).click();
  await expect(page.getByRole("heading", { name: "시험 프로젝트" })).toBeVisible();
  if (isMobile) await expect(page.locator("#project-menu")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "둘째 프로젝트" })).toBeVisible();
  await openMenu();
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(usedLink);
  await expect(page.getByText("로그인 링크가 만료되었거나 이미 사용되었습니다.")).toBeVisible();
});

test("남의 프로젝트는 볼 수 없다", async ({ page, browser }) => {
  await login(page);
  await addProject(page, "내 프로젝트");
  const other = await (await browser.newContext()).newPage();
  await login(other);
  await other.goto(page.url());
  await expect(other.getByRole("heading", { name: "프로젝트를 찾을 수 없습니다" })).toBeVisible();
  await other.context().close();
});

test("로그인한 뒤 없는 주소를 열면 404 화면에서 돌아올 수 있다", async ({ page }) => {
  await login(page);
  expect((await page.goto("/no-such-page"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeVisible();
  await page.getByRole("link", { name: "처음으로" }).click();
  await expect(page.getByRole("heading", { name: "홍보할 서비스를 소개해 주세요" })).toBeVisible();
});

test("실제 스페이스에서 초안을 만들고 검토·예약·제외·복원한다", async ({ page }) => {
  test.setTimeout(90000);
  await login(page);
  await addProject(page, "운영 시험");
  const root = page.url();
  const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
  await expect(page.getByRole("navigation", { name: "데모 바로가기" })).toHaveCount(0);
  await page.getByPlaceholder("만들면서 겪은 일").fill("모바일 입력 과정을 두 단계 줄였어요.");
  await button("다음").click();
  await expect(page.getByText("3 / 4 · 계정 연결")).toBeVisible();
  await button("다음").click();
  await button("첫 초안 만들기").click();
  await expect(page.getByRole("heading", { name: "초안 검토 5개" })).toBeVisible();
  await button("다시 만들기").click();
  await button("더 짧게").click();
  await button("새 초안 만들기").click();
  await expect(page.getByText("요청한 느낌 · 더 짧게")).toBeVisible();
  await button("되돌리기").click();
  await expect(page.getByText("요청한 느낌 · 더 짧게")).toHaveCount(0);
  await button("제외").click();
  await page.getByPlaceholder("제외 사유").fill("같은 소재가 반복됨");
  let finishExclusion!: () => void;
  const exclusion = new Promise<void>((resolve) => { finishExclusion = resolve; });
  const delayExclusion = async (route: import("@playwright/test").Route) => {
    if (route.request().headers()["next-action"]) await exclusion;
    await route.continue();
  };
  await page.route("**/*", delayExclusion);
  await button("제외하기").click();
  await expect(page.locator("main article")).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "초안 검토 5개" })).toBeVisible();
  const nextDraft = page.locator("main article").first();
  const pendingPosition = await nextDraft.boundingBox();
  finishExclusion();
  await expect(page.getByRole("heading", { name: "초안 검토 4개" })).toBeVisible();
  expect(await nextDraft.boundingBox()).toEqual(pendingPosition);
  await page.unroute("**/*", delayExclusion);
  await page.goto(root + "?view=excluded");
  await expect(page.getByText("제외 사유 · 같은 소재가 반복됨")).toBeVisible();
  await button("되살리기").click();
  await expect(page.getByText("제외한 콘텐츠가 없습니다.")).toBeVisible();
  await page.goto(root + "?view=write");
  await page.getByLabel("콘텐츠 내용").fill("다음 버전의 작은 변화");
  await expect(page.getByText("임시저장됨")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("콘텐츠 내용")).toHaveValue("다음 버전의 작은 변화");
  await attachCard(page);
  await expect(page.getByRole("img", { name: "운영 시험 · 다음 버전의 작은 변화" })).toBeVisible();
  await button("예약하기").click();
  await expect(page).toHaveURL(/view=calendar/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "예약된 콘텐츠 1개" })).toBeVisible();
  await page.getByRole("button", { name: /계정 연결 후 다시 승인해 주세요/ }).click();
  await button("예약 취소").click();
  await expect(page.getByRole("heading", { name: "예약된 콘텐츠 0개" })).toBeVisible();
  for (const view of [
    "materials",
    "stats",
    "links",
    "ga4",
    "gsc",
    "threads",
    "instagram",
    "settings",
    "advice",
    "account",
    "past",
    "memory",
    "member",
    "inbox",
    "campaigns",
  ]) {
    await page.goto(root + "?view=" + view);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByText("문제가 발생했습니다")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), view).toBe(false);
  }
});
test("추적 링크와 메모리, 계정 설정은 새로고침해도 남는다", async ({ page, request }) => {
  await login(page);
  await addProject(page, "데이터 시험");
  const root = page.url();
  await page.goto(root + "?view=links");
  await page.getByPlaceholder("링크 이름").fill("기능 안내");
  await page.getByLabel("공개 프로필에 표시").check();
  await page.getByRole("button", { name: "링크 만들기" }).click();
  await expect(page.getByText(/기능 안내 · 클릭 0회/)).toBeVisible();
  const path = await page.getByText("프로필 링크 페이지").getAttribute("href");
  const profile = await request.get(path!);
  const link = (await profile.text()).match(/href="(\/r\/[a-f0-9-]+)"/)?.[1];
  expect(link).toBeTruthy();
  const redirect = await request.get(link!, { maxRedirects: 0 });
  expect(redirect.status()).toBe(302);
  expect(redirect.headers().location).toContain("utm_content=");
  await page.reload();
  await expect(page.getByText(/기능 안내 · 클릭 1회/)).toBeVisible();
  await page.goto(root + "?view=memory");
  await page.getByPlaceholder(/지킬 내용/).fill("먼저 질문하기");
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await expect(page.getByText("먼저 질문하기")).toBeVisible();
  await page.goto(root + "?view=account");
  await page.getByLabel("표시 이름").fill("테스트 팀원");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("저장했습니다.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("표시 이름")).toHaveValue("테스트 팀원");
});

test("공개 검토 링크는 선택한 글만 보여 주고 중지하면 열리지 않는다", async ({ page, browser }) => {
  await login(page);
  await addProject(page, "검토 시험");
  const root = page.url();
  await page.goto(root + "?view=write");
  await page.getByLabel("콘텐츠 내용").fill("검토용 첫 문장입니다. 두 번째 문장입니다.");
  await page.getByRole("button", { name: "초안 저장" }).click();
  await expect(page).toHaveURL(/view=drafts/);
  await page.locator("summary").filter({ hasText: "미리보기 공유" }).click();
  await page.getByRole("button", { name: "공개 링크 만들기" }).click();
  const url = await page.getByText("공유한 본문 보기").getAttribute("href");
  const outsider = await browser.newPage();
  await outsider.goto(url!);
  await expect(outsider.getByText("검토 시험")).toHaveCount(0);
  await outsider.getByPlaceholder("이 문장에 의견 남기기").last().fill("이 문장을 줄여 주세요.");
  await outsider.getByRole("button", { name: "등록" }).last().click();
  await expect(outsider.getByText("이 문장을 줄여 주세요.")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/공유본 2번째 문장/)).toBeVisible();
  await page.locator("summary").filter({ hasText: "미리보기 공유" }).click();
  await page.getByRole("button", { name: "공유 중지" }).click();
  await expect(page.getByText("공개 링크 만들기")).toBeVisible();
  await outsider.reload();
  await expect(outsider.getByText("검토용 첫 문장입니다.")).toHaveCount(0);
  await outsider.close();
});

test("같은 채널의 같은 시각만 예약 충돌로 알리고 사람이 유지 여부를 정한다", async ({ page }) => {
  await login(page);
  await addProject(page, "시간 시험");
  const root = page.url();
  for (const text of ["첫 예약", "겹친 예약"]) {
    await page.goto(root + "?view=write");
    await page.getByLabel("콘텐츠 내용").fill(text);
    const label = text === "첫 예약" ? "예약하기" : "그대로 예약하기";
    await page.getByRole("button", { name: label, exact: true }).click();
    await expect(page).toHaveURL(/view=calendar/);
  }
  await expect(page.getByRole("heading", { name: "예약된 콘텐츠 2개" })).toBeVisible();
  await page.goto(root + "?view=settings");
  await page.getByText("프로젝트 삭제", { exact: true }).click();
  await page.getByPlaceholder("시간 시험").fill("다른 이름");
  await page.getByRole("button", { name: "영구 삭제" }).click();
  await expect(page.getByText("프로젝트 이름이 다릅니다.")).toBeVisible();
  await page.getByPlaceholder("시간 시험").fill("시간 시험");
  await page.getByRole("button", { name: "영구 삭제" }).click();
  await expect(page).toHaveURL(/projects\/new$/);
});

test("이미지를 저장하는 동안 작성한 본문을 임시저장에도 반영한다", async ({ page }) => {
  await login(page);
  await addProject(page, "업로드 시험");
  await page.goto(page.url() + "?view=write");
  const input = page.getByLabel("콘텐츠 내용");
  await input.fill("올리기 전");
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/media/*", async (route) => {
    if (route.request().method() === "POST") await wait;
    await route.continue();
  });
  const upload = page.waitForRequest((r) => r.method() === "POST" && r.url().includes("/media/"));
  await attachCard(page);
  await upload;
  await expect(page.getByRole("button", { name: "초안 저장" })).toBeDisabled();
  await input.fill("업로드 중에 더 쓴 문장");
  release();
  const card = page.getByRole("img", { name: "업로드 시험 · 올리기 전" });
  await expect(card).toBeVisible();
  await expect(input).toHaveValue("업로드 중에 더 쓴 문장");
  await expect(page.getByText("임시저장됨")).toBeVisible();
  await page.reload();
  await expect(input).toHaveValue("업로드 중에 더 쓴 문장");
  await expect(card).toBeVisible();
});

test("자동 새로고침 뒤에도 다른 탭에서 먼저 저장한 초안을 덮어쓰지 않는다", async ({ page }) => {
  await login(page);
  await addProject(page, "동시 수정 시험");
  const root = page.url();
  await page.goto(root + "?view=write");
  await page.getByLabel("콘텐츠 내용").fill("원래 문장");
  await page.getByRole("button", { name: "초안 저장" }).click();
  await expect(page).toHaveURL(/view=drafts/);
  const other = await page.context().newPage();
  await page.clock.install();
  await page.reload();
  await other.goto(root + "?view=drafts");
  for (const tab of [page, other]) {
    await tab.getByRole("button", { name: "직접 수정" }).click();
    await tab.getByLabel("콘텐츠 내용").fill(tab === page ? "내 편집 내용" : "먼저 저장한 글");
  }
  await other.getByRole("button", { name: "초안 저장" }).click();
  await expect(other.locator("article").getByText("먼저 저장한 글", { exact: true })).toBeVisible();
  await page.bringToFront();
  const refreshed = page.waitForResponse((r) => r.request().headers().rsc === "1" && r.url().includes("view=drafts"));
  await page.clock.fastForward(61000);
  await (await refreshed).finished();
  await expect(page.getByLabel("콘텐츠 내용")).toHaveValue("내 편집 내용");
  await expect(page.getByText(/편집하는 동안 글이 바뀌었습니다/)).toBeVisible();
  await expect(page.getByRole("button", { name: "초안 저장" })).toBeDisabled();
  await expect(page.getByLabel("콘텐츠 내용")).toHaveValue("내 편집 내용");
  await other.reload();
  await expect(other.locator("article").getByText("먼저 저장한 글", { exact: true })).toBeVisible();
  await other.getByRole("button", { name: "승인하고 예약" }).click();
  await expect(other).toHaveURL(/view=calendar/);
  await page.bringToFront();
  await page.clock.fastForward(61000);
  await expect(page.getByRole("heading", { name: "초안 검토 0개" })).toBeVisible();
  await expect(page.getByLabel("콘텐츠 내용")).toHaveValue("내 편집 내용");
  await expect(page.getByRole("button", { name: "초안 저장" })).toBeDisabled();
  await other.close();
});

test("프로젝트 설정을 연달아 저장하고 새로고침해도 마지막 변경이 남는다", async ({ page, isMobile }) => {
  await login(page);
  await addProject(page, "설정 저장 시험");
  await page.goto(page.url() + "?view=settings");
  const save = page.getByRole("button", { name: "저장", exact: true });
  for (const value of ["첫 번째 수정", "두 번째 수정"]) {
    await page.getByLabel("프로젝트 이름").fill(value);
    await save.click();
    await expect(page.getByRole(isMobile ? "button" : "link", { name: value }).first()).toBeVisible();
    await expect(save).toBeEnabled();
  }
  await page.reload();
  await expect(page.getByLabel("프로젝트 이름")).toHaveValue("두 번째 수정");
});

test("이미지 업로드가 끝나기 전에는 소재와 프로젝트 로고를 저장하지 않는다", async ({ page }) => {
  await login(page);
  await addProject(page, "첨부 시험");
  const root = page.url();
  const buffer = await page.screenshot({ clip: { x: 0, y: 0, width: 30, height: 30 } });
  for (const view of ["materials", "settings"]) {
    await page.goto(root + "?view=" + view);
    const save = page.getByRole("button", { name: view === "materials" ? "추가" : "저장", exact: true });
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      "**/media/*",
      async (route) => {
        if (route.request().method() === "POST") await wait;
        await route.continue();
      },
      { times: 1 },
    );
    if (view === "materials") await page.getByPlaceholder(/겪은 일이나/).fill("이미지와 함께 저장");
    await page.locator('input[type="file"]').first().setInputFiles({ name: "sample.png", mimeType: "image/png", buffer });
    await expect(save).toBeDisabled();
    const pendingPosition = await save.boundingBox();
    release();
    await expect(page.getByRole("img", { name: "첨부 이미지" })).toBeVisible();
    await expect(save).toBeEnabled();
    expect(await save.boundingBox()).toEqual(pendingPosition);
    await save.click();
    await expect(page.getByText("저장했습니다.")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("img", { name: "첨부 이미지" }).first()).toBeVisible();
  }
});

test("여러 이미지의 순서와 설명은 임시저장과 초안 편집 뒤에도 일치한다", async ({ page }) => {
  await login(page);
  await addProject(page, "여러 장 시험");
  const root = page.url();
  const buffer = await page.screenshot({ clip: { x: 0, y: 0, width: 80, height: 80 } });
  await page.goto(root + "?view=write");
  await page.getByLabel("콘텐츠 내용").fill("여러 장을 순서대로 확인합니다.");
  await page.locator('input[type="file"][accept*="image"]').first().setInputFiles(
    ["a", "b"].map((name) => ({ name: name + ".png", mimeType: "image/png", buffer })),
  );
  const alt = (n: number) => page.getByLabel(n + "번째 이미지 대체 텍스트");
  await alt(1).fill("처음");
  await alt(2).fill("다음");
  await page.getByRole("button", { name: "앞으로", exact: true }).last().click();
  await expect(alt(1)).toHaveValue("다음");
  await expect(page.getByText("임시저장됨")).toBeVisible();
  await page.reload();
  await expect(alt(2)).toHaveValue("처음");
  await page.getByRole("button", { name: "초안 저장" }).click();
  await expect(page).toHaveURL(/view=drafts/);
  await expect(page.getByRole("img", { name: "다음", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "직접 수정" }).click();
  await page.getByRole("button", { name: "이미지 삭제" }).first().click();
  await expect(page.getByLabel("대체 텍스트", { exact: true })).toHaveValue("처음");
  await page.getByRole("button", { name: "초안 저장" }).click();
  await expect(page.getByRole("img", { name: "다음", exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("img", { name: "처음", exact: true })).toBeVisible();
});

test("먼저 보낸 임시저장이 늦게 끝나도 마지막 수정을 저장한 뒤에만 임시저장됨으로 알린다", async ({ page }) => {
  await login(page);
  await addProject(page, "임시저장 시험");
  const id = new URL(page.url()).pathname.split("/").at(-1)!;
  await page.goto(page.url() + "?view=write");
  let sent = 0;
  await page.route("**/*view=write*", async (route) => {
    if (route.request().method() === "POST" && route.request().postData()?.includes("저장할 글")) {
      sent++;
      await new Promise((done) => setTimeout(done, 1000));
    }
    await route.continue();
  });
  const body = page.getByLabel("콘텐츠 내용");
  await body.fill("저장할 글 처음");
  await expect.poll(() => sent).toBe(1);
  await body.fill("저장할 글 마지막");
  await expect(page.getByText("임시저장됨")).toBeVisible();
  const sql = postgres("postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1 });
  try {
    const [row] = await sql`select draft->>'text' as text from private.personal where brand=${id}`;
    expect(row.text).toBe("저장할 글 마지막");
  } finally {
    await sql.end();
  }
});

test("저장하기 전 본문과 이미지 순서를 채널별 미리보기에서 확인한다", async ({ page }, info) => {
  await login(page);
  await addProject(page, "미리보기 시험");
  const root = page.url();
  const buffer = await page.screenshot({ clip: { x: 0, y: 0, width: 80, height: 80 } });
  await page.goto(root + "?view=write");
  await page.getByText("게시 미리보기", { exact: true }).click();
  const threads = page.getByRole("region", { name: "스레드 게시 미리보기" });
  const instagram = page.getByRole("region", { name: "인스타그램 게시 미리보기" });
  await expect(threads.getByText("본문을 입력하면")).toBeVisible();
  await page.getByLabel("콘텐츠 내용").fill("첫 줄\n\n셋째 줄 https://example.com/" + "a".repeat(80));
  const body = threads.getByText("첫 줄");
  expect(await body.innerText()).toMatch(/^첫 줄\n\n셋째 줄/);
  await page.locator('input[type="file"][accept*="image"]').first().setInputFiles(
    ["a", "b"].map((name) => ({ name: name + ".png", mimeType: "image/png", buffer })),
  );
  await page.getByLabel("1번째 이미지 대체 텍스트").fill("처음");
  await page.getByLabel("2번째 이미지 대체 텍스트").fill("다음");
  await expect(threads.getByRole("img", { name: "처음" })).toBeVisible();
  await page.getByRole("button", { name: "앞으로", exact: true }).last().click();
  await expect(threads.getByRole("img", { name: "다음" })).toBeVisible();
  await page.getByRole("group", { name: "게시할 채널" }).getByRole("button", { name: "인스타그램" }).click();
  await expect(threads).toHaveCount(0);
  await instagram.getByRole("button", { name: "다음 이미지" }).click();
  await expect(instagram.getByRole("img", { name: "처음" })).toBeVisible();
  await expect(instagram.getByText("2 / 2")).toBeVisible();
  await page.getByRole("button", { name: "이미지 삭제" }).last().click();
  await expect(instagram.getByRole("img", { name: "다음" })).toBeVisible();
  await expect(instagram.getByRole("button", { name: "다음 이미지" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await instagram.screenshot({ path: info.outputPath("instagram-preview.png") });
});

test("AI를 연결하기 전에는 목적별 다시 쓰기의 조건을 알려 준다", async ({ page }, info) => {
  await login(page);
  await addProject(page, "목적 시험");
  await page.goto(page.url() + "?view=write");
  await page.getByLabel("콘텐츠 내용").fill("기록을 날짜별로 볼 수 있어요.");
  await page.getByRole("button", { name: "초안 저장" }).click();
  await expect(page).toHaveURL(/view=drafts/);
  const card = page.locator("main article").first();
  await card.getByRole("button", { name: "목적별 다시 쓰기" }).click();
  await expect(card.getByText("AI를 연결하면")).toBeVisible();
  for (const goal of ["인지도", "참여", "가입"]) await expect(card.getByRole("button", { name: goal, exact: true })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await card.screenshot({ path: info.outputPath("goal-card.png") });
  await card.getByRole("button", { name: "취소" }).click();
  await expect(card.getByRole("button", { name: "직접 수정" })).toBeVisible();
});

test("소재 하나로 출시 글을 묶어 만들고 출시일을 바꾸면 예약을 풀어 다시 확인한다", async ({ page }, info) => {
  test.setTimeout(60000);
  await login(page);
  await addProject(page, "출시 시험");
  const root = page.url();
  const day = (n: number) => new Date(Date.now() + (n * 24 + 9) * 3600000).toISOString().slice(0, 10);
  await page.goto(root + "?view=materials");
  await page.getByPlaceholder("겪은 일이나 사용자 반응을").fill("기록을 태그로 묶는 기능이에요. 기록 화면에서 태그를 눌러 고를 수 있어요.");
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await page.getByRole("button", { name: "출시 글 묶음" }).click();
  await page.getByLabel("출시일").fill(day(10));
  await page.screenshot({ path: info.outputPath("launch-form.png"), fullPage: true });
  await page.getByRole("button", { name: "출시 글 만들기" }).click();
  await expect(page).toHaveURL(/view=drafts/);
  const cards = page.locator("main article");
  await expect(cards).toHaveCount(3);
  for (const [i, step, at] of [[0, "티저", 7], [1, "출시 소개", 10], [2, "활용 팁", 13]] as const) {
    await expect(cards.nth(i)).toContainText(step + " · " + day(at) + " 10:00");
    await expect(cards.nth(i)).toContainText(step + " · 출시일 " + day(10));
  }
  await cards.nth(1).getByRole("button", { name: "승인하고 예약" }).click();
  await expect(page.getByRole("heading", { name: "예약된 콘텐츠 1개" })).toBeVisible();
  await page.goto(root + "?view=drafts");
  await expect(cards).toHaveCount(2);
  await cards.first().getByText("출시일 변경", { exact: true }).click();
  await cards.first().getByLabel("새 출시일").fill(day(12));
  await cards.first().getByRole("button", { name: "출시일 바꾸기" }).click();
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(1)).toContainText("출시 소개 · " + day(12) + " 10:00");
  await expect(cards.first()).toContainText("이전 출시일");
  await page.screenshot({ path: info.outputPath("launch-review.png"), fullPage: true });
  await expect(cards.nth(1).getByRole("button", { name: "승인하고 예약" })).toBeDisabled();
  await cards.nth(1).getByRole("button", { name: "본문 확인 완료" }).click();
  await expect(cards.nth(1).getByRole("button", { name: "본문 확인 완료" })).toHaveCount(0);
  await expect(cards.nth(1).getByRole("button", { name: "승인하고 예약" })).toBeEnabled();
  await cards.first().getByRole("button", { name: "직접 수정" }).click();
  await page.getByLabel("게시 날짜", { exact: true }).fill(day(12));
  await expect(page.getByRole("alert").filter({ hasText: "출시일" })).toBeVisible();
  await page.getByLabel("콘텐츠 내용").fill("새 출시일에 맞춰 고친 티저예요.");
  await expect(page.getByRole("alert").filter({ hasText: "출시일 전으로" })).toBeVisible();
  await page.getByLabel("게시 날짜", { exact: true }).fill(day(9));
  await expect(page.getByRole("alert").filter({ hasText: "출시일" })).toHaveCount(0);
  await page.getByRole("button", { name: "초안 저장" }).click();
  await expect(page.getByLabel("콘텐츠 내용")).toHaveCount(0);
  await expect(cards.first().getByRole("button", { name: "승인하고 예약" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test("긴 글을 연속 글과 카드뉴스 문안으로 나누고 순서를 바꿔 직접 게시로 넘긴다", async ({ page }, info) => {
  test.setTimeout(60000);
  await login(page);
  await addProject(page, "긴 글 시험");
  const root = page.url();
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), name).toBe(false);
    await page.screenshot({ path: info.outputPath(name + ".png"), fullPage: true });
  };
  const paragraphs = ["기록이 많아지자 원하는 내용을 찾기가 어려웠어요. 어떤 검색어를 써야 할지도 자주 잊었어요. 날짜를 하나씩 넘기며 찾은 적도 있어요.",
    "처음에는 폴더를 만들었어요. 한 기록이 두 주제에 걸리면 어느 폴더에 넣을지 고르기 어려웠어요. 결국 폴더를 거의 쓰지 않았어요.",
    "그래서 태그로 바꿨어요. 기록 화면에서 태그를 누르면 같은 주제를 모아 볼 수 있어요. 기록 하나에 태그를 여러 개 붙일 수도 있어요."];
  await page.goto(root + "?view=materials");
  await page.getByPlaceholder("겪은 일이나 사용자 반응을").fill(paragraphs.join("\n\n"));
  await page.getByLabel("원문 링크").fill("https://example.com/blog/" + "tags-".repeat(20));
  await page.getByRole("button", { name: "추가", exact: true }).click();
  const material = page.locator("main article");
  await material.getByText("긴 글 나누기", { exact: true }).click();
  await shot("repurpose-form");
  await material.getByRole("button", { name: "카드뉴스 문안 만들기" }).click();
  await expect(page).toHaveURL(/view=drafts/);
  await expect(page.getByRole("region", { name: "카드 문안" }).getByRole("listitem")).toHaveCount(3);
  await shot("repurpose-cards");
  await page.goto(root + "?view=materials");
  await material.getByText("긴 글 나누기", { exact: true }).click();
  await material.getByRole("button", { name: "스레드 연속 글 만들기" }).click();
  await expect(page).toHaveURL(/view=drafts/);
  const card = page.locator("main article").filter({ has: page.getByRole("region", { name: "연속 글" }) });
  const items = card.getByRole("region", { name: "연속 글" }).getByRole("listitem");
  await expect(items).toHaveCount(3);
  await items.first().getByText("인용한 원문").click();
  await expect(items.first().getByRole("blockquote")).toHaveText(paragraphs[0]);
  await expect(items.first().getByRole("link", { name: "원문 열기" })).toHaveAttribute("href", /example\.com\/blog/);
  await expect(card.getByRole("button", { name: "승인하고 예약" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "다시 만들기" })).toHaveCount(0);
  await shot("repurpose-chain");
  await card.getByRole("button", { name: "직접 수정" }).click();
  await page.getByRole("button", { name: "3번째 글 위로" }).click();
  await expect(page.getByLabel("2번째 글 문안")).toHaveValue(paragraphs[2]);
  await page.getByLabel("1번째 글 문안").fill("가".repeat(501));
  await expect(page.getByText("1번째 글 · 글자 수가 1자 초과됐습니다.")).toBeVisible();
  await page.getByLabel("1번째 글 문안").fill("기록을 찾기 어려웠어요.");
  await expect(page.getByRole("button", { name: "승인하고 예약" }).filter({ visible: true }).last()).toBeDisabled();
  await shot("repurpose-editor");
  await page.getByRole("button", { name: "초안 저장" }).click();
  await expect(page.getByLabel("1번째 글 문안")).toHaveCount(0);
  await expect(items.nth(0)).toContainText("기록을 찾기 어려웠어요.");
  await expect(items.nth(1)).toContainText("그래서 태그로 바꿨어요.");
  await card.getByRole("button", { name: "직접 게시" }).click();
  await expect(page.getByRole("heading", { name: "예약된 콘텐츠 1개" })).toBeVisible();
  await page.getByRole("button", { name: /직접 게시.*\d{4}-\d{2}-\d{2}.*기록을 찾기/ }).first().click();
  await expect(page.getByRole("region", { name: "연속 글" }).getByRole("button", { name: "본문 복사" })).toHaveCount(3);
  await shot("repurpose-manual");
});

test("검수와 연결 설정을 확인하고 공유를 중지하면 첨부도 닫힌다", async ({ page, request }, info) => {
  test.setTimeout(90000);
  await login(page);
  await addProject(page, "통합 화면 시험");
  const root = page.url();
  const shot = async (name: string) => {
    await page.evaluate(() => document.fonts.ready.then(() => true));
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), name).toBe(false);
    await page.screenshot({ path: info.outputPath(name + ".png"), fullPage: true });
  };
  await page.goto(root + "?view=write");
  const text = page.getByLabel("콘텐츠 내용");
  await text.fill("제품을 제공받아 써 봤습니다.");
  await page.getByRole("button", { name: "맞춤법·광고 표시 검수" }).click();
  await expect(page.getByText(/원문 · 제품/)).toBeVisible();
  await shot("write");
  await page.getByRole("button", { name: "이 제안 적용" }).first().click();
  await expect(text).toHaveValue("[광고] 제품을 제공받아 써 봤습니다.");
  const buffer = await page.screenshot({ clip: { x: 0, y: 0, width: 80, height: 80 } });
  await page.locator('input[type="file"][accept*="image"]').first().setInputFiles(
    ["a", "b"].map((name) => ({ name: name + ".png", mimeType: "image/png", buffer })),
  );
  await page.getByLabel("1번째 이미지 대체 텍스트").fill("앞면");
  await page.getByLabel("2번째 이미지 대체 텍스트").fill("뒷면");
  await page.getByRole("button", { name: "초안 저장" }).click();
  await expect(page).toHaveURL(/view=drafts/);
  await page.locator("summary").filter({ hasText: "미리보기 공유" }).click();
  await page.getByLabel("이미지와 대체 텍스트도 공유").check();
  await page.getByRole("button", { name: "공개 링크 만들기" }).click();
  const url = await page.getByText("공유한 본문 보기").getAttribute("href");
  expect((await request.get(url! + "/media/0")).headers()["content-type"]).toBe("image/jpeg");
  expect((await request.get(url! + "/media/1")).status()).toBe(200);
  expect((await request.get(url! + "/media/2")).status()).toBe(404);
  await page.getByRole("button", { name: "공유 중지" }).click();
  await expect(page.getByText("공개 링크 만들기")).toBeVisible();
  expect((await request.get(url! + "/media/0")).status()).toBe(404);
  for (const [view, label] of Object.entries({
    materials: "서비스 페이지 읽기", links: "서버 확인 매출", threads: "팔로워 연령대",
    instagram: "팔로워 연령대", advice: "기능 이해 중심", inbox: "스레드 답글 승인 대기열", campaigns: "Meta 광고 계정",
  })) {
    await page.goto(root + "?view=" + view);
    await expect(page.getByText(label).first()).toBeVisible();
    if (view === "inbox") await page.getByText(label).click();
    if (view === "campaigns") await expect(page.getByText("광고 설정을 확인하고 있습니다.")).toHaveCount(0);
    await shot(view);
  }
});

if (process.env.E2E_VIDEO_FILE) {
  test("비공개 MP4를 직접 올리고 공유를 중지하면 재생 주소도 닫힌다", async ({ page, request }) => {
    await login(page);
    await addProject(page, "동영상 시험");
    await page.goto(page.url() + "?view=write");
    await page.getByLabel("콘텐츠 내용").fill("동영상 첨부 시험");
    await page.locator('input[accept="video/mp4"]').setInputFiles(process.env.E2E_VIDEO_FILE!);
    await expect(page.locator("video")).toBeVisible({ timeout: 15000 });
    await expect.poll(() => page.locator("video").evaluate((v) => (v as HTMLVideoElement).duration)).toBeGreaterThan(3);
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(page).toHaveURL(/view=drafts/);
    await page.locator("summary").filter({ hasText: "미리보기 공유" }).click();
    await page.getByLabel("동영상도 공유").check();
    await page.getByRole("button", { name: "공개 링크 만들기" }).click();
    const url = await page.getByText("공유한 본문 보기").getAttribute("href");
    const part = await request.get(url + "/media/video", { headers: { Range: "bytes=0-31" } });
    expect(part.status()).toBe(206);
    expect((await part.body()).length).toBe(32);
    await page.getByRole("button", { name: "공유 중지" }).click();
    await expect(page.getByText("공개 링크 만들기")).toBeVisible();
    expect((await request.get(url + "/media/video")).status()).toBe(404);
  });
}

test("서점 모임을 알리고 시간 변경 뒤 관련 글을 다시 검토한다", async ({ page }) => {
  test.setTimeout(90000);
  await login(page);
  const event = new Date(Date.now() + (7 * 24 + 9) * 3600000).toISOString().slice(0, 10);
  const intro = "저녁책방입니다. " + event + " 오후 4시 묵독 모임을 알리고 싶어요. 책 한 권을 가져오세요. 6명까지 무료입니다. 댓글로 신청해 주세요.";
  const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
  await page.getByLabel("프로젝트 이름").fill("저녁책방");
  await page.getByLabel("서비스 설명").fill(intro);
  await button("프로젝트 만들기").click();
  await expect(page.getByRole("heading", { name: "저녁책방" })).toBeVisible();
  const root = page.url();
  await button("건너뛰기").click();
  await expect(page.getByText(/서버 관리자에게 스레드/)).toBeVisible();
  await button("다음").click();
  await button("첫 초안 만들기").click();
  await expect(page.getByText("모집 글 게시 · " + event + " 16:00 전까지 (한국 시간)")).toBeVisible();
  const drafts = page.getByRole("article");
  await expect(drafts).toHaveCount(3);
  for (const card of await drafts.all()) {
    const body = card.locator("p.whitespace-pre-wrap").first();
    await expect(body).toContainText("오후 4시 묵독 모임");
    await expect(body).toContainText("6명까지 무료");
    await expect(body).toContainText("댓글로 신청");
    await expect(body).not.toContainText("알리고 싶어요");
  }
  await page.screenshot({ path: test.info().outputPath("bookstore.png"), fullPage: true });
  await drafts.filter({ hasText: "인스타그램" }).first().getByRole("button", { name: "직접 수정" }).click();
  const body = page.getByLabel("콘텐츠 내용");
  const original = await body.inputValue();
  await attachCard(page, "저녁책방에서 함께 읽어요");
  await expect(page.getByRole("img", { name: /저녁책방에서 함께 읽어요$/ })).toBeVisible();
  await expect(body).toHaveValue(original);
  await page.getByLabel("게시 날짜", { exact: true }).fill(event);
  await page.getByLabel("게시 시간", { exact: true }).fill("16:00");
  await expect(page.getByRole("alert").filter({ hasText: "16:00 전까지" })).toBeVisible();
  await page.getByLabel("게시 시간", { exact: true }).fill("10:00");
  await button("초안 저장").click();
  await expect(body).toHaveCount(0);
  await drafts.filter({ hasText: "스레드" }).first().getByRole("button", { name: "승인하고 예약" }).click();
  await expect(page.getByRole("heading", { name: "예약된 콘텐츠 1개" })).toBeVisible();
  await page.goto(root + "?view=drafts");
  await page.getByRole("link", { name: "행사 정보 수정" }).click();
  await page.getByLabel("서비스 설명").fill(intro.replace("4시", "5시"));
  await button("저장").click();
  await expect(page.getByText(/관련 글 3개를 다시/).filter({ visible: true })).toBeVisible();
  await page.goto(root + "?view=calendar");
  await expect(page.getByRole("heading", { name: "예약된 콘텐츠 0개" })).toBeVisible();
  await page.goto(root + "?view=drafts");
  await expect(page.getByText(/원문의 행사 일정이 바뀌었/)).toHaveCount(3);
  await button("남은 초안 다시 만들기").click();
  await expect(page.getByText(/원문의 행사 일정이 바뀌었/)).toHaveCount(0);
  await expect(page.locator("article p.whitespace-pre-wrap").filter({ hasText: "오후 5시 묵독 모임" })).toHaveCount(3);
  await expect(page.getByRole("img", { name: /저녁책방에서 함께 읽어요$/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test("켜 둔 탭의 자동 새로고침은 접속으로 세지 않고 화면을 조작하면 센다", async ({ page }) => {
  await login(page);
  await page.clock.install();
  const visits: string[] = [], refreshes: string[] = [];
  page.on("request", (request) => {
    if (!/\/projects\/[0-9a-f-]{36}/.test(request.url())) return;
    // 접속 기록은 프로젝트 번호 하나만 보낸다.
    if (request.method() === "POST" && /^\["[0-9a-f-]{36}"\]$/.test(request.postData() ?? "")) visits.push(request.url());
    if (request.method() === "GET" && request.headers().rsc) refreshes.push(request.url());
  });
  await addProject(page, "접속 시험");
  await expect.poll(() => visits.length).toBe(1);
  const before = refreshes.length;
  for (let i = 0; i < 3; i++) await page.clock.runFor(40 * 60000);
  await expect.poll(() => refreshes.length).toBeGreaterThan(before);
  expect(visits).toHaveLength(1);
  await page.getByRole("heading", { name: "접속 시험" }).click();
  await expect.poll(() => visits.length).toBe(2);
  await page.getByRole("heading", { name: "접속 시험" }).click();
  await page.waitForTimeout(300);
  expect(visits).toHaveLength(2);
});

test("소유자가 Claude와 OpenAI, Codex 연결을 교체해도 원문은 보이지 않는다", async ({ page }) => {
  await login(page);
  await addProject(page, "팀 AI 설정 시험");
  await page.goto(page.url() + "?view=settings");
  const panel = page.locator("#ai-settings");
  await expect(panel.getByText("AI 연결 · 등록 전")).toBeVisible();
  if (process.env.E2E_AI_SETTINGS !== "1") {
    await expect(panel.getByText(/TOKEN_KEY/)).toBeVisible();
    await expect(panel.getByLabel(/^Claude API 키/)).toHaveCount(0);
    return;
  }
  const key = "sk-ant-" + randomUUID();
  const budget = panel.getByLabel("월 예산(미국 달러)");
  await panel.getByLabel(/^Claude API 키/).fill(key);
  await budget.fill("0");
  await panel.getByRole("button", { name: "등록", exact: true }).click();
  await expect(panel.getByText("AI 연결 · Claude API 키 등록됨")).toBeVisible();
  await expect(panel.getByText(/남은 예산이 없어/)).toBeVisible();
  await page.reload();
  expect(await page.content()).not.toContain(key);
  const idle = panel.getByLabel("접속이 없을 때 자동 AI 멈춤");
  await expect(idle).toHaveValue("14");
  await idle.selectOption("7");
  await expect(panel.getByText("자동 멈춤 설정을 저장했습니다.")).toBeVisible();
  await page.reload();
  await expect(idle).toHaveValue("7");
  const team = panel.getByLabel("팀원 접속도 포함");
  await expect(team).not.toBeChecked();
  await team.check();
  await expect(panel.getByText("자동 멈춤 설정을 저장했습니다.")).toBeVisible();
  await page.reload();
  await expect(team).toBeChecked();
  await budget.fill("2.35");
  await panel.getByRole("button", { name: "예산 저장" }).click();
  await expect(panel.getByText(/남은 예산 \$2.35/)).toBeVisible();
  await panel.getByRole("button", { name: "연결 교체" }).click();
  await expect(panel.getByLabel("새 Claude API 키")).toHaveValue("");
  await panel.getByLabel("새 Claude API 키").fill(key + "2");
  await budget.fill("0");
  await panel.getByRole("button", { name: "새 연결 저장" }).click();
  await expect(panel.getByText(/남은 예산이 없어/)).toBeVisible();
  await expect(panel.getByLabel("새 Claude API 키")).toHaveCount(0);
  await panel.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await panel.screenshot({ path: test.info().outputPath("claude-settings.png") });
  const replace = panel.getByRole("button", { name: "연결 교체" });
  const save = panel.getByRole("button", { name: "새 연결 저장" });
  await replace.click();
  const select = panel.getByLabel("연결 방식");
  await panel.getByLabel("새 Claude API 키").fill(key);
  await select.selectOption("openai");
  await expect(panel.getByLabel("새 OpenAI API 키")).toHaveValue("");
  await panel.getByLabel("새 OpenAI API 키").fill("sk-proj-" + randomUUID());
  await save.click();
  await expect(panel.getByText("AI 연결 · OpenAI API 키 등록됨")).toBeVisible();
  await replace.click();
  await select.selectOption("codex");
  if (process.env.E2E_CODEX_IMAGE) {
    const token = randomUUID();
    await panel.getByLabel("새 Codex 액세스 토큰").fill(token);
    await panel.getByLabel("월 실행 한도(회)").fill("0");
    await save.click();
    await expect(panel.getByText("AI 연결 · Codex 액세스 토큰 등록됨")).toBeVisible();
    await page.reload();
    expect(await page.content()).not.toContain(token);
    await expect(panel.getByText(/남은 횟수가 없어/)).toBeVisible();
    await panel.getByLabel("월 실행 한도(회)").fill("12");
    await panel.getByRole("button", { name: "한도 저장" }).click();
    await expect(panel.getByText(/남은 횟수 12회/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await panel.screenshot({ path: test.info().outputPath("codex-settings.png") });
  } else {
    await expect(panel.getByText(/MORAK_CODEX_IMAGE/)).toBeVisible();
    await expect(save).toBeDisabled();
  }
  await panel.getByRole("button", { name: "연결 삭제" }).click();
  await panel.getByRole("button", { name: "연결 삭제 확인" }).click();
  await expect(panel.getByText("AI 연결 · 등록 전")).toBeVisible();
});

test("목표를 넘긴 가입 기록은 확인 후 한 번만 소재로 저장하고 초안의 가격을 대조한다", async ({ page, request }) => {
  await login(page);
  await addProject(page, "소재 확인");
  const root = page.url();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto(root + "?view=links");
  await page.getByPlaceholder("링크 이름").fill("가입 안내");
  await button("링크 만들기").click();
  const destination = await page.getByText(/utm_content=/).first().textContent();
  const link = new URL(destination!).searchParams.get("utm_content");
  const data = { link, event: randomUUID(), kind: "sign_up" };
  for (let i = 0; i < 2; i++) {
    const response = await request.post("/api/events", { headers: { Origin: "https://example.com" }, data });
    expect(response.status()).toBe(204);
  }
  await page.goto(root + "?view=materials");
  await page.getByText("목표 추가", { exact: true }).click();
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  async function register() {
    await page.getByLabel("목표 건수").fill("1");
    await page.getByLabel("집계 시작일").fill(today);
    await page.getByLabel("집계 종료일").fill(today);
    await button("목표 등록").click();
  }
  await register();
  await expect(page.getByText(/추적 링크를 통한 가입 이벤트 1건/)).toBeVisible();
  await expect(page.getByText("아직 저장한 소재가 없습니다.")).toBeVisible();
  await button("소재로 저장").click();
  await page.getByLabel("공개할 수치를 확인했습니다.").check();
  await button("소재로 저장").click();
  await expect(page.getByText(/근거 · 추적 링크/)).toBeVisible();
  await register();
  await expect(page.getByText(/같은 기간과 수치/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/추적 링크를 통한 가입 이벤트 1건/)).toHaveCount(1);
  await expect(button("소재로 저장")).toHaveCount(0);
  await page.getByPlaceholder(/겪은 일이나/).fill("월 12,900원");
  await button("추가").click();
  await expect(page.getByText("월 12,900원", { exact: true })).toBeVisible();
  await page.goto(root + "?view=write");
  const text = page.getByLabel("콘텐츠 내용");
  await text.fill("월 9,900원입니다. 음성 인식 기능이 있어요.");
  await button("제품 정보 확인").click();
  await expect(page.getByText("가격 · 자료와 다름")).toBeVisible();
  await expect(page.getByText("기능 · 확인할 자료 없음")).toBeVisible();
  await expect(page.getByText(/소재함 · .*월 12,900원/)).toBeVisible();
  await text.fill("월 12,900원입니다.");
  await expect(page.getByText("가격 · 자료와 다름")).toHaveCount(0);
  await button("제품 정보 확인").click();
  await expect(page.getByText("가격 · 자료와 일치")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test("페이지 변경을 검토한 뒤 문장을 저장하고 주소를 바꾸면 자동 확인과 비교 기준이 초기화된다", async ({ page }) => {
  await login(page);
  await addProject(page, "페이지 확인");
  const root = page.url();
  const id = new URL(root).pathname.split("/").at(-1)!;
  // 외부 사이트를 바꾸지 않고 시험 프로젝트에만 비교 결과를 준비한다.
  const sql = postgres("postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1 });
  try {
    const snapshot = {
      url: "https://example.com/", at: new Date().toISOString(), watching: false,
      lines: [...Array.from({ length: 20 }, (_, i) => "항목 " + i + " 저장 기능"), "월 9,900원"],
      changes: [{ kind: "가격", before: ["월 4,900원"], after: ["월 9,900원"] }],
    };
    await sql`update private.studio set state=jsonb_set(state,'{servicePage}',${JSON.stringify(snapshot)}::text::jsonb),
      version=version+1 where brand=${id}`;
  } finally {
    await sql.end();
  }
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto(root + "?view=materials");
  const proposal = page.getByRole("article").filter({ hasText: "가격 변경 제안" });
  await expect(proposal).toContainText("월 4,900원");
  await expect(proposal).toContainText("월 9,900원");
  await button("매시간 자동 확인 켜기").click();
  await expect(button("자동 확인 끄기")).toBeVisible();
  await proposal.getByRole("button", { name: "이 문장 저장" }).click();
  await expect(proposal.getByRole("button", { name: "저장됨" })).toBeDisabled();
  await proposal.getByRole("button", { name: "제안 닫기" }).click();
  await expect(proposal).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("근거 · 서비스 페이지 · https://example.com/")).toHaveCount(1);
  await expect(button("저장됨")).toHaveCount(0);
  await button("문장 더 보기").click();
  await expect(button("저장됨")).toBeDisabled();
  await expect(button("문장 더 보기")).toHaveCount(0);
  await page.goto(root + "?view=settings");
  await page.getByLabel("서비스 설명").fill("서비스를 이전했습니다. https://example.org/");
  await page.locator("form").filter({ has: page.getByLabel("서비스 설명") }).getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("저장했습니다.")).toBeVisible();
  await page.goto(root + "?view=materials");
  await expect(page.getByText("https://example.org/", { exact: true })).toBeVisible();
  await expect(button("자동 확인 끄기")).toHaveCount(0);
  await expect(page.getByText(/마지막 확인 ·/)).toHaveCount(0);
  await expect(page.getByText("근거 · 서비스 페이지 · https://example.com/")).toHaveCount(1);
});

test("초안의 가격을 고치면 게시 미리보기와 제품 정보 확인에 같은 본문을 쓴다", async ({ page }) => {
  await login(page);
  await addProject(page, "가격 검토");
  await page.goto(page.url() + "?view=materials");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const current = "월 5,900원입니다.";
  const old = "월 3,900원입니다.";
  await page.getByLabel("분류", { exact: true }).selectOption("참고 자료");
  await page.getByPlaceholder("겪은 일이나 사용자 반응").fill(current);
  await button("추가").click();
  await page.getByRole("article").filter({ hasText: current }).getByRole("button", { name: "초안 만들기" }).click();
  await expect(page).toHaveURL(/view=drafts/);
  await button("직접 수정").click();
  await page.getByText("게시 미리보기", { exact: true }).click();
  const preview = page.getByRole("region", { name: "스레드 게시 미리보기" });
  await expect(page.getByText("제품 정보와 광고 표시는 지금 확인할 수 있습니다.", { exact: false })).toBeVisible();
  const editor = page.getByLabel("콘텐츠 내용");
  await editor.fill(old);
  await button("제품 정보 확인").click();
  await expect(preview).toContainText(old);
  await expect(page.getByText("가격 · 자료와 다름", { exact: true })).toBeVisible();
  await expect(page.getByText(/소재함 · 참고 자료.*5,900원/)).toBeVisible();
  await editor.fill(current);
  await expect(preview).toContainText(current);
  await expect(page.getByText("가격 · 자료와 다름", { exact: true })).toHaveCount(0);
  await button("제품 정보 확인").click();
  await expect(page.getByText("가격 · 자료와 일치", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test("연재 기획에서 게시한 회차를 확인하고 순서를 바꿔도 글의 예약 시각이 유지된다", async ({ page }, info) => {
  test.setTimeout(60000);
  await login(page);
  await addProject(page, "연재 시험");
  const root = page.url();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto(root + "?view=write");
  await page.getByLabel("콘텐츠 내용").fill("첫 시제품을 만들었어요.");
  await button("직접 게시").click();
  await page.getByRole("button", { name: /직접 게시.*\d{4}-\d{2}-\d{2}.*첫 시제품/ }).click();
  await button("게시된 글 확인 완료").click();
  await expect(button("게시된 글 확인 완료")).toHaveCount(0);
  await page.goto(root + "?view=write");
  await page.getByLabel("콘텐츠 내용").fill("시제품을 고쳤어요.");
  const date = await page.getByLabel("게시 날짜", { exact: true }).inputValue();
  const time = "13:45";
  await page.getByLabel("게시 시간", { exact: true }).fill(time);
  await button("예약하기").click();
  await expect(page).toHaveURL(/view=calendar/);
  await page.goto(root + "?view=materials");
  const panel = page.getByRole("region", { name: "연재 기획" });
  await button("새 연재").click();
  await panel.getByLabel("연재 주제").fill("사진 앱 만들기");
  await button("회차와 간격 제안받기").click();
  await expect(panel.getByLabel("발행 간격(일)")).toHaveValue("7");
  await panel.getByLabel("1회 주제").fill("첫 시제품");
  await panel.getByLabel("2회 주제").fill("시제품 개선");
  await panel.getByLabel("3회 주제").fill("다음 실험");
  const choose = async (i: number, text: string) => {
    const select = panel.getByLabel(i + "회 연결할 글");
    const option = select.locator("option").filter({ hasText: text });
    await select.selectOption(await option.getAttribute("value") as string);
  };
  await choose(1, "첫 시제품을 만들었어요");
  await choose(2, "시제품을 고쳤어요");
  await button("연재 저장").click();
  await expect(panel).toContainText("4회 중 1회 게시");
  await expect(panel).toContainText("다음 주제 · 2회 · 시제품 개선");
  const scheduled = panel.getByText(/예약 · .*시제품을 고쳤어요/);
  const label = await scheduled.innerText();
  expect(label).toContain(date + " " + time);
  await button("회차 편집·글 연결").click();
  await panel.getByRole("listitem").nth(1).getByRole("button", { name: /아래로/ }).click();
  await expect(panel.getByLabel("3회 주제")).toHaveValue("시제품 개선");
  await panel.getByLabel("발행 간격(일)").fill("4");
  await button("연재 저장").click();
  await expect(panel).toContainText("4일 간격");
  await page.reload();
  await expect(panel).toContainText("다음 주제 · 2회 · 다음 실험");
  await expect(panel.getByRole("listitem").nth(2)).toContainText(label);
  await expect(panel.getByRole("listitem").first()).toContainText("게시됨");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await panel.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await panel.screenshot({ path: info.outputPath("series.png") });
  await button("연재 삭제").click();
  await button("계획 삭제 확인").click();
  await expect(panel.getByText("사진 앱 만들기")).toHaveCount(0);
  await page.goto(root + "?view=calendar");
  await expect(page.getByRole("heading", { name: "예약된 콘텐츠 1개" })).toBeVisible();
  await page.getByRole("button", { name: /계정 연결 후 다시 승인해 주세요.*시제품을 고쳤어요/ }).click();
  await expect(page.getByLabel("게시 날짜", { exact: true })).toHaveValue(date);
  await expect(page.getByLabel("게시 시간", { exact: true })).toHaveValue(time);
});

test("본문을 나눠 만든 카드를 미리 보고 초안에 순서대로 붙인다", async ({ page }, info) => {
  await login(page);
  await addProject(page, "모락 스튜디오");
  const root = page.url();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto(root + "?view=write");
  const uploads: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname.startsWith("/media/")) uploads.push(r.url());
  });
  const text = page.getByLabel("콘텐츠 내용");
  await button("카드 이미지 만들기").click();
  const script = page.getByLabel("카드에 넣을 글");
  const closing = page.getByRole("checkbox", { name: /^마지막 장에/ });
  await expect(button("카드 만들기")).toBeDisabled();
  await text.fill("본문을 따라 적히는 글");
  await expect(script).toHaveValue("본문을 따라 적히는 글");
  await text.fill("");
  await script.fill("본문보다 먼저 만드는 카드");
  await button("카드 2장 만들기").click();
  await expect(button("2장 모두 첨부")).toBeEnabled();
  await text.fill("나중에 쓴 본문");
  await expect(script).toHaveValue("본문보다 먼저 만드는 카드");
  await expect(button("2장 모두 첨부")).toBeEnabled();
  await button("카드 이미지 만들기").click();
  await expect(script).toHaveCount(0);
  await button("카드 이미지 만들기").click();
  await expect(script).toHaveValue("본문보다 먼저 만드는 카드");
  await button("카드 이미지 만들기").click();
  await text.fill("하루의 기록을 한 장에 담아 보세요. 사진으로 남겨 보세요.\n\n밤마다 한 줄이면 돼요.\n\n#일기");
  await button("카드 이미지 만들기").click();
  await expect(script).toHaveValue("하루의 기록을 한 장에 담아 보세요.\n사진으로 남겨 보세요.\n\n밤마다 한 줄이면 돼요.");
  await closing.check();
  await button("카드 3장 만들기").click();
  const preview = page.getByRole("group", { name: "카드 이미지 미리보기" });
  await expect(preview.getByRole("img")).toHaveCount(3);
  await expect(preview.getByRole("img").last()).toHaveAccessibleName("모락 스튜디오 · https://example.com/");
  await preview.screenshot({ path: info.outputPath("cards.png") });
  const address = page.getByRole("checkbox", { name: "주소도 넣기" });
  await address.uncheck();
  await expect(preview).toHaveCount(0);
  await button("카드 3장 만들기").click();
  await expect(preview.getByRole("img")).toHaveCount(3);
  await expect(preview.getByRole("img").last()).toHaveAccessibleName("모락 스튜디오");
  await preview.screenshot({ path: info.outputPath("cards-no-address.png") });
  await closing.uncheck();
  await expect(address).toHaveCount(0);
  await closing.check();
  await expect(address).not.toBeChecked();
  await button("카드 3장 만들기").click();
  await button("버리기").click();
  await expect(button("이미지 삭제")).toHaveCount(0);
  await button("카드 이미지 만들기").click();
  await script.fill("가".repeat(900));
  await closing.uncheck();
  await button("카드 1장 만들기").click();
  await expect(page.getByText("1번째 카드의 글이 깁니다.")).toBeVisible();
  await script.fill(Array(21).fill("한 장").join("\n\n"));
  await expect(page.getByText("카드를 1장 줄여 주세요.")).toBeVisible();
  await expect(button("카드 21장 만들기")).toBeDisabled();
  await script.fill(Array(20).fill("한 장").join("\n\n"));
  await button("카드 20장 만들기").click();
  await expect(button("20장 모두 첨부")).toBeEnabled();
  await page.getByLabel("이미지 업로드").setInputFiles("docs/brand/morak-app-icon-1024.png");
  await expect(button("이미지 삭제")).toHaveCount(1);
  await expect(page.getByText("지금은 19장까지 첨부할 수 있습니다.")).toBeVisible();
  await expect(button("20장 모두 첨부")).toBeDisabled();
  await button("이미지 삭제").click();
  await expect(button("20장 모두 첨부")).toBeEnabled();
  uploads.length = 0;
  await script.fill("첫 장\n\n둘째 장");
  await button("카드 2장 만들기").click();
  await expect(preview).toBeVisible();
  await text.fill("매일 밤 나만의 기록을 남겨요.");
  await expect(script).toHaveValue("첫 장\n\n둘째 장");
  await expect(button("2장 모두 첨부")).toBeEnabled();
  await script.fill("매일 쓰는 사진 일기\n\n사진만 올려도 돼요\n글은 안 써도 돼요");
  await expect(button("2장 모두 첨부")).toHaveCount(0);
  await button("카드 2장 만들기").click();
  await expect(preview).toBeVisible();
  expect(uploads).toEqual([]);
  // 한 장만 저장에 실패하면 다시 누를 때 그 장만 올린다.
  let posts = 0;
  await page.route("**/media/*", (route) =>
    route.request().method() === "POST" && ++posts === 2 ? route.abort() : route.continue());
  await button("2장 모두 첨부").click();
  await expect(page.getByText("이미지를 저장하지 못했습니다.")).toBeVisible();
  await expect(button("이미지 삭제")).toHaveCount(0);
  expect(uploads).toHaveLength(2);
  await button("2장 모두 첨부").click();
  await expect(page.getByLabel("1번째 이미지 대체 텍스트")).toHaveValue("모락 스튜디오 · 매일 쓰는 사진 일기");
  await expect(page.getByLabel("2번째 이미지 대체 텍스트")).toHaveValue("모락 스튜디오 · 사진만 올려도 돼요 · 글은 안 써도 돼요");
  expect(uploads).toHaveLength(3);
  await expect(page.getByLabel("AI로 생성한 이미지")).not.toBeChecked();
  await expect(text).toHaveValue("매일 밤 나만의 기록을 남겨요.");
  await button("초안 저장").click();
  await expect(page).toHaveURL(/view=drafts/);
  await page.reload();
  const image = page.getByRole("img", { name: "모락 스튜디오 · 매일 쓰는 사진 일기" }).first();
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([1080, 1350]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

if (process.env.E2E_AI_SETTINGS === "1") {
  test("이 컴퓨터의 Claude Code를 연결해 일주일 치 초안을 만든다", async ({ page }) => {
    await login(page);
    await addProject(page, "Claude Code 확인");
    const root = page.url();
    await page.goto(root + "?view=settings");
    const settings = page.locator("#ai-settings");
    await settings.getByLabel("연결 방식").selectOption("claude-code");
    await expect(settings.locator("input[type=password]")).toHaveCount(0);
    await settings.getByLabel("월 예산(미국 달러)").fill("1");
    await settings.getByRole("button", { name: "등록", exact: true }).click();
    await expect(settings.getByText("AI 연결 · 이 컴퓨터의 Claude Code 사용 중")).toBeVisible();
    await page.goto(root + "?view=drafts");
    const happened = "모르는 분이 처음으로 문의를 남겼어요.";
    await page.getByLabel(/이번 주에 처음 생긴 일/).fill(happened);
    await page.getByRole("button", { name: "일주일 치 만들기" }).click();
    await expect(page.getByText("시험용 글 1번입니다.").first()).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await expect(page.getByText("시험용 글 1번입니다.").first()).toBeVisible();
    // 등록한 주소가 있으면 스레드 초안에만 첫 답글이 붙는다.
    const cards = page.locator("article").filter({ hasText: "시험용 글" });
    const replies = page.getByText("첫 답글", { exact: true });
    await expect(replies).toHaveCount(await cards.filter({ has: page.getByText("스레드", { exact: true }) }).count());
    await expect(cards.filter({ has: page.getByText("인스타그램", { exact: true }) }).filter({ has: replies })).toHaveCount(0);
    await page.goto(root + "?view=materials");
    await expect(page.getByText(happened)).toHaveCount(1);

    await page.goto(root + "?view=settings");
    await page.getByLabel("서비스 설명").fill("여행 기록을 정리하는 앱이에요.");
    await page.getByLabel("스레드 글만 반말로 쓰기").check();
    await page.locator("form").filter({ has: page.getByLabel("서비스 설명") }).getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByText("저장했습니다.").first()).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("스레드 글만 반말로 쓰기")).toBeChecked();
    await page.goto(root + "?view=drafts");
    await expect(cards.first()).toBeVisible();
    await expect(replies).toHaveCount(0);
  });

  test("AI 삽화를 문구 수정에 재사용하고 첨부한 뒤에만 생성 표시를 검사한다", async ({ page }) => {
    await login(page);
    await addProject(page, "삽화 확인");
    const root = page.url();
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.goto(root + "?view=settings");
    const settings = page.locator("#ai-settings");
    await settings.getByLabel(/^Claude API 키/).fill("sk-ant-" + randomUUID());
    await settings.getByLabel("월 예산(미국 달러)").fill("0");
    await settings.getByRole("button", { name: "등록", exact: true }).click();
    await expect(settings.getByText(/남은 예산이 없어/)).toBeVisible();
    await page.goto(root + "?view=write");
    const text = "여행 기록을 사진 한 장으로 정리해요.";
    await page.getByLabel("콘텐츠 내용").fill(text);
    // 예산이 0인 시험 프로젝트에서 외부 요청 없이 디자인 응답만 바꾼다.
    let calls = 0;
    await page.route("**/projects/**", async (route) => {
      const request = route.request();
      if (!request.headers()["next-action"] || !request.postData()?.endsWith(JSON.stringify(text) + "]"))
        return route.continue();
      calls++;
      const response = await route.fetch();
      const body = await response.text();
      const layers = [20, 50, 80].map((x) => ({
        shape: "circle", x, y: 50, width: 25, height: 50, color: "#f99a56", angle: 0,
      }));
      const art = { background: "#101820", layers };
      await route.fulfill({ response, body: body.replace(/\{"art":null,"error":"[^"]+"\}/, JSON.stringify({ art, error: "" })) });
    });
    await button("카드 이미지 만들기").click();
    await page.getByLabel("카드에 넣을 글").fill("가".repeat(85));
    await expect(button("AI 삽화로 한 장 만들기 · 1회")).toBeDisabled();
    await page.getByLabel("카드에 넣을 글").fill(text);
    await button("AI 삽화로 한 장 만들기 · 1회").click();
    const preview = page.getByRole("group", { name: "카드 이미지 미리보기" }).getByRole("img");
    await expect(preview).toBeVisible();
    await expect(page.getByText("AI 이미지 표시가 필요합니다.")).toHaveCount(0);
    await page.getByLabel("카드에 넣을 글").fill("같은 그림에 새 문구");
    await button("같은 삽화로 다시 그리기 · 무료").click();
    await expect(preview).toBeVisible();
    await button("이 이미지 첨부").click();
    await expect(page.getByLabel("대체 텍스트")).toHaveValue("삽화 확인 · 같은 그림에 새 문구");
    expect(calls).toBe(1);
    await expect(page.getByLabel("AI로 생성한 이미지")).toBeChecked();
    await expect(page.getByLabel("AI로 생성한 이미지")).toBeDisabled();
    await expect(page.getByText("AI 이미지 표시가 필요합니다.")).toBeVisible();
    await button("표시 추가").click();
    await expect(page.getByLabel("콘텐츠 내용")).toHaveValue(text + "\n[AI 생성 이미지]");
    await button("초안 저장").click();
    await expect(page).toHaveURL(/view=drafts/);
  });
}
