import { expect, test } from "vitest";
import { twins } from "./twins";

const items = ["가입 안내", "가입  안내 ", "기능 안내"].map((name, i) => ({ id: String(i), name }));
const twin = twins(items, (item) => item.name);

test("공백 수만 다른 이름도 같은 이름으로 보고 순번을 붙인다", () => {
  expect(items.map(twin)).toEqual([" · 같은 이름 2개 중 1번째", " · 같은 이름 2개 중 2번째", ""]);
});
