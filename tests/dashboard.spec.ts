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

test("强制颜色下可以跳过导航，首个操作保留键盘焦点框", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "跳到主要内容" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  const main = page.getByRole("main");
  await expect(main).toBeFocused();
  await page.keyboard.press("Tab");
  const firstControl = main.locator(":focus-visible");
  await expect(firstControl).toBeInViewport();
  await expect(firstControl).not.toHaveCSS("outline-style", "none");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: "搜索指标" })).toBeFocused();
  await expect(page.locator(".command-head")).toHaveCSS(
    "outline-style",
    "solid",
  );
});

test("减少透明度和动态效果时，导航与搜索弹窗不依赖背景模糊", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "通过 Chromium CDP 模拟减少透明度");
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-transparency", value: "reduce" },
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  });
  const search = page.getByRole("button", { name: "搜索指标" });
  await expect(search).toHaveCSS("transition-duration", "0s");
  await search.press("Enter");
  const dialog = page.getByRole("dialog", { name: "搜索指标" });
  await expect(dialog.getByRole("combobox")).toBeFocused();
  const blurred = await page.evaluate(() => {
    const surfaces = document.querySelectorAll(
      "header, header *, dialog, dialog *",
    );
    return [...surfaces]
      .filter((el) =>
        [null, "::before", "::after", "::backdrop"].some(
          (part) => getComputedStyle(el, part).backdropFilter !== "none",
        ),
      )
      .map((el) => el.tagName);
  });
  expect(blurred).toEqual([]);
});

test("320 像素下增大文字间距，放大图表和数据表均在弹窗内重排", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  // Apply 1.4.12 text spacing and check 1.4.10 reflow outside the table itself.
  await page.addStyleTag({
    content: `
      * {
        line-height: 1.5 !important;
        letter-spacing: .12em !important;
        word-spacing: .16em !important;
      }
      p { margin-block-end: 2em !important; }
    `,
  });
  await page.getByRole("button", { name: "放大图表" }).press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "关闭" })).toBeInViewport();
  const overflow = () =>
    dialog.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await dialog.getByRole("button", { name: "切换到数据表" }).press("Enter");
  await expect(dialog.getByRole("table")).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("动效开启时导航使用折射，指针移开后刷新菜单仍靠近按钮", async ({
  page,
  browserName,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  if (browserName === "chromium") {
    await expect(page.getByRole("navigation")).toHaveCSS(
      "backdrop-filter",
      /url\(/,
    );
  }
  const trigger = page.getByRole("button", { name: "按地区刷新" });
  await trigger.click();
  const picker = page.getByRole("dialog", { name: "按地区刷新" });
  await expect(picker).toBeVisible();
  await page.mouse.move(1, 1);
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().map((a) => a.finished)),
  );
  const button = (await trigger.boundingBox())!;
  const menu = (await picker.boundingBox())!;
  expect(Math.abs(button.x + button.width - menu.x - menu.width)).toBeLessThan(
    3,
  );
  expect(menu.y).toBeGreaterThanOrEqual(button.y + button.height);
});

test("放大文字到 200% 时政策利率完整显示，不撑宽总览", async ({ page }) => {
  const original = await page.evaluate(() =>
    parseFloat(getComputedStyle(document.documentElement).fontSize),
  );
  await page.addStyleTag({
    content: `html { font-size: ${original * 2}px !important; }`,
  });
  const rates = page.getByRole("region", { name: "政策利率" });
  for (const width of [1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => document.fonts.ready);
    await expect(rates.getByRole("button", { name: /美国/ })).toBeVisible();
    const fits = await rates.locator("strong").evaluateAll((values) =>
      values.every((node) => {
        const box = node.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth;
      }),
    );
    expect(fits).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});

test("净流动性折线、同日计算口径和周度记录可用键盘读取", async ({ page }) => {
  const trend = page.getByLabel(/趋势指标/);
  await trend.selectOption({ label: "美元净流动性" });
  const panel = page.getByRole("region", { name: "美元净流动性" });
  await expect(panel.getByRole("img")).toHaveCount(1);
  await panel.getByRole("button", { name: "切换到数据表" }).press("Enter");
  const table = panel.getByRole("table");
  await expect(table.getByRole("row").nth(1)).toContainText("5815.409十亿美元");
  await page.getByRole("button", { name: "信用与流动性" }).press("Space");
  const trigger = page.getByRole("button", { name: /美国 美元净流动性/ });
  await trigger.press("Enter");
  const detail = page.getByRole("dialog", { name: "美元净流动性" });
  await expect(detail).toContainText("周度");
  await expect(detail).toContainText("周三");
  await expect(detail.getByRole("link", { name: /WDTGAL/ })).toBeVisible();
  await expect(detail.getByRole("button", { name: "导入" })).toHaveCount(0);
  await expect(detail.getByRole("table")).toBeVisible();
  await checkAccessibility(page, "净流动性详情");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("欧洲四国对比支持按国家选择并在表格中保留一致顺序", async ({ page }) => {
  const trend = page.getByLabel(/趋势指标/);
  for (const name of ["欧洲四国国债收益率", "欧洲四国 HICP 同比"]) {
    await trend.selectOption({ label: name });
    const panel = page.getByRole("region", { name });
    const legend = panel.getByRole("group", { name: "显示序列" });
    await expect(legend.getByRole("button")).toHaveCount(4);
    await panel.getByRole("button", { name: "切换到数据表" }).click();
    const headers = panel.getByRole("columnheader");
    await expect(headers).toHaveText([
      "统计期",
      "德国",
      "法国",
      "意大利",
      "西班牙",
    ]);
    await legend.getByRole("button", { name: /法国/ }).press("Space");
    await expect(headers).toHaveText(["统计期", "德国", "意大利", "西班牙"]);
    await panel.getByRole("button", { name: "切换到趋势图" }).click();
  }
});

test("跨市场、长单位和时效提示在窄屏可用", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByRole("button", { name: "市场与风险" }).click();
  const matrix = page.getByRole("region", { name: "各经济体指标" });
  await expect(matrix.getByRole("button", { name: /铜金比/ })).toBeVisible();
  await expect(matrix.getByRole("button", { name: /TTF/ })).toContainText(
    "待导入",
  );
  await checkAccessibility(page, "市场与风险");
  const buttons = page
    .getByRole("group", { name: "指标类别" })
    .getByRole("button");
  for (const btn of await buttons.all()) {
    await btn.click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    expect.soft(overflow, await btn.innerText()).toBeLessThanOrEqual(0);
  }
  await page.getByLabel(/趋势指标/).selectOption({ label: "中国短端利率" });
  const trend = page.getByRole("region", { name: "中国短端利率" });
  await expect(trend.getByRole("status")).toContainText("数据滞后");
  await visit(page, "数据管理");
  await page.getByLabel("地区筛选").selectOption({ label: "跨市场" });
  await expect(page.getByRole("table")).toContainText("MOVE");
  await page.getByLabel("地区筛选").selectOption({ label: "中国" });
  await page.getByLabel("状态筛选").selectOption({ label: "数据滞后" });
  await page.getByRole("button", { name: /7 天逆回购/ }).click();
  const detail = page.getByRole("dialog");
  await expect(detail).toContainText("超过 7 天");
  await expect(detail).toContainText("2026.10.30");
  expect(
    await detail.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(0);
});

test("Esc 先收起悬停数据，再关闭放大图表", async ({ page }) => {
  await page.getByRole("button", { name: "放大图表" }).press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.locator("canvas").first().hover();
  const tip = dialog.locator(".chart-tooltip");
  await expect(tip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
