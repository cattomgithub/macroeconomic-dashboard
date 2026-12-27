import { expect, test, type Page } from "@playwright/test";

async function manage(page: Page) {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "数据管理" })
    .click();
  const list = page.getByRole("region", { name: "指标列表" });
  await expect(list.getByRole("table")).toBeVisible();
  return {
    list,
    tools: page.getByRole("search", { name: "指标筛选" }),
  };
}

test("筛选结果没有观测时只下载所选指标的 CSV 模板", async ({ page }) => {
  const { tools } = await manage(page);
  const template = tools.getByRole("link", { name: /CSV 模板/ });
  const values = tools.getByRole("link", { name: /导出筛选结果/ });
  await tools.getByLabel("地区筛选").selectOption("US");
  await tools.getByLabel("状态筛选").selectOption("待导入");
  await expect(values).toHaveCount(0);
  await expect(template).toContainText("2 项");
  const csv = await page.request.get((await template.getAttribute("href"))!);
  expect(csv.status()).toBe(200);
  const ids = (await csv.text())
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((row) => row.split(",")[0]);
  expect(ids.sort()).toEqual(["US_ism", "US_srv"]);

  await tools.getByLabel("状态筛选").selectOption("");
  await tools.getByLabel("筛选指标").fill("US_liquidity");
  await expect(template).toHaveCount(0);
  await expect(values).toHaveAttribute("href", /US_liquidity/);
  await tools.getByLabel("地区筛选").selectOption("CN");
  await expect(tools.getByRole("link")).toHaveCount(0);
});

test("计算项没有观测时不提供空模板或空导出", async ({ page }) => {
  await page.route("**/api/dashboard", async (route) => {
    const response = await route.fetch();
    const snapshot = await response.json();
    Object.assign(snapshot.metrics.US_liquidity, { rows: [], freshness: null });
    await route.fulfill({ response, json: snapshot });
  });
  const { tools, list } = await manage(page);
  await tools.getByLabel("筛选指标").fill("US_liquidity");
  await expect(
    list.getByRole("button", { name: /美元净流动性/ }),
  ).toBeVisible();
  await expect(tools.getByText("暂无可导出记录")).toBeVisible();
  await expect(tools.getByRole("link")).toHaveCount(0);
});

test("管理筛选保留排序并复位滚动，常规状态不使用绿色圆点", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 720 });
  const { tools, list } = await manage(page);
  const count = list.getByRole("columnheader", { name: /期数/ });
  await count.getByRole("button").click();
  await list.evaluate((el) => el.scrollTo(200, 400));
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await tools.getByLabel("地区筛选").selectOption("US");
  await expect(count).toHaveAttribute("aria-sort", "descending");
  expect(await list.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([
    0, 0,
  ]);
  await tools.getByLabel("筛选指标").fill("US_cpi");
  await expect(
    list.getByRole("button", { name: /^CPI 同比 美国 · / }),
  ).toBeVisible();
  const state = list.locator(".metric-state:visible").first();
  await expect(state).not.toHaveClass(/plus/);
  expect(
    await state.evaluate((el) => getComputedStyle(el, "::before").content),
  ).toBe("none");
});

test("窄屏同屏显示指标、地区、最新值和异常，支持排序和键盘查详情", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  const { list, tools } = await manage(page);
  const latest = list.getByRole("columnheader", { name: /最新值/ });
  await latest.getByRole("button").press("Enter");
  await expect(latest).toHaveAttribute("aria-sort", "descending");
  for (const width of [320, 390, 600]) {
    await page.setViewportSize({ width, height: 780 });
    expect(
      await list.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 320, height: 780 });
  await tools.getByLabel("筛选指标").fill("CN_repo7");
  const row = list.getByRole("row").filter({ hasText: "7 天逆回购" });
  const button = row.getByRole("button", { name: /7 天逆回购/ });
  await expect(button.getByText("中国")).toBeVisible();
  await expect(button).toContainText("2026.10.30");
  const value = row.getByRole("cell");
  await expect(value).toContainText("1.40%");
  await expect(value.getByText("数据滞后")).toBeVisible();
  await button.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("中国人民银行");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
});
