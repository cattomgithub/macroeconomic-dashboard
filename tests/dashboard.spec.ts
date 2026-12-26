import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const pages = ["全球总览", "跨区对比", "数据管理"];

async function visit(page: Page, name: string) {
  const link = page.getByRole("navigation").getByRole("button", { name });
  await link.click();
  await expect(link).toHaveAttribute("aria-current", "page");
  // Wait for the lazily loaded table before the audit.
  if (name === "数据管理") await expect(page.getByRole("table")).toBeVisible();
}

async function checkAccessibility(page: Page, screen: string) {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const issues = violations.map(({ id, nodes }) => ({
    id,
    count: nodes.length,
    example: nodes[0].target,
    reason: nodes[0].failureSummary,
  }));
  expect.soft(issues, screen).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation")).toBeVisible();
});

for (const theme of ["浅色", "深色"]) {
  test(`${theme}模式下的 WCAG 2.2 A/AA 自动检查`, async ({ page }) => {
    if (theme === "深色") {
      await page.getByRole("button", { name: "深色模式" }).click();
    }
    const toggle = theme === "深色" ? "浅色模式" : "深色模式";
    await expect(page.getByRole("button", { name: toggle })).toBeVisible();
    for (const name of pages) {
      await visit(page, name);
      await checkAccessibility(page, name);
    }
  });
}

test("键盘搜索指标、打开详情并返回触发按钮", async ({ page }) => {
  const trigger = page.getByRole("button", { name: "搜索指标" });
  await trigger.focus();
  await page.keyboard.press("Control+k");
  const search = page
    .getByRole("dialog", { name: "搜索指标" })
    .getByRole("combobox");
  await expect(search).toBeFocused();
  await search.fill("US_gdp");
  await expect(
    page.getByRole("option", { name: /实际 GDP 环比折年率/ }),
  ).toBeVisible();
  await checkAccessibility(page, "搜索指标");
  await search.press("Enter");
  const detail = page.getByRole("dialog", { name: /实际 GDP 环比折年率/ });
  await expect(detail).toBeVisible();
  await expect(detail.getByText("读取中…")).toBeHidden();
  await checkAccessibility(page, "指标详情");
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("键盘可关闭刷新菜单，并可用数据表查看图中数值", async ({ page }) => {
  const trigger = page.getByRole("button", { name: "按地区刷新" });
  await trigger.press("Enter");
  await expect(page.getByRole("button", { name: "刷新美国" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  await page.getByRole("button", { name: "切换到数据表" }).press("Enter");
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader", { name: "美国" })).toBeVisible();
  const legend = page.getByRole("group", { name: "显示经济体" });
  await legend.getByRole("button", { name: /美国/ }).press("Space");
  await expect(table.getByRole("columnheader", { name: "美国" })).toHaveCount(
    0,
  );
  await checkAccessibility(page, "趋势数据表");
});

test("放大图表后，Esc 分别关闭口径提示和弹窗", async ({ page }) => {
  const zoom = page.getByRole("button", { name: "放大图表" });
  await zoom.press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "指标口径" }).focus();
  await expect(dialog.getByRole("tooltip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("tooltip")).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(zoom).toBeFocused();
});

test("分区刷新能报告部分失败并恢复操作", async ({ page }) => {
  const job = { region: "CN", running: true, done: 1, total: 2, errors: {} };
  await page.route("**/api/refresh?*", (route) => route.fulfill({ json: job }));
  await page.route("**/api/job", (route) =>
    route.fulfill({
      json: { ...job, done: 2, running: false, errors: { CN_gdp: "更新失败" } },
    }),
  );
  await page.getByRole("button", { name: "按地区刷新" }).click();
  const request = page.waitForRequest("**/api/refresh?region=CN");
  await page.getByRole("button", { name: "刷新中国" }).click();
  expect((await request).method()).toBe("POST");
  await expect(page.getByText("刷新完成，1 项成功，1 项失败")).toBeVisible();
  await expect(page.getByRole("button", { name: "按地区刷新" })).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "刷新数据", exact: true }),
  ).toBeEnabled();
});

test("管理表可以排序和筛选，CSV 预览不会写入数据库", async ({
  page,
  request,
}) => {
  await visit(page, "数据管理");
  const periods = page.getByRole("columnheader", { name: /期数/ });
  await periods.getByRole("button").click();
  await expect(periods).toHaveAttribute("aria-sort", "descending");
  await page.getByLabel("地区筛选").selectOption({ label: "美国" });
  await page.getByLabel("状态筛选").selectOption({ label: "待导入" });
  const table = page.getByRole("table");
  await expect(table).toContainText("ISM 制造业 PMI");
  await expect(table).not.toContainText("HCOB");
  await expect(table).not.toContainText("实际 GDP");

  await page.getByRole("button", { name: "导入 CSV" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("选择 CSV 文件").setInputFiles({
    name: "manual.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,period,value\nUS_ism,2024-01,52.7\n"),
  });
  await expect(dialog.getByRole("button", { name: /确认导入/ })).toBeEnabled();
  await expect(dialog.getByRole("table")).toContainText("52.7");
  await checkAccessibility(page, "CSV 预览");
  await page.keyboard.press("Escape");
  const response = await request.get("/api/series/US_ism");
  expect((await response.json()).imports).toEqual([]);
});

test("320 像素宽度下的页面重排和可访问性", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  for (const name of pages) {
    await visit(page, name);
    await checkAccessibility(page, name);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    expect.soft(overflow, name).toBeLessThanOrEqual(0);
  }
});
