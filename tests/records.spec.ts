import { expect, test, type Page } from "@playwright/test";

async function detail(page: Page, id: string) {
  await page.getByRole("button", { name: /搜索指标/ }).click();
  await page.getByRole("combobox", { name: "搜索指标" }).fill(id);
  await page.getByRole("option").filter({ hasText: id }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { level: 2 })).toBeVisible();
  return dialog;
}

async function importDialog(page: Page) {
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "数据管理" })
    .click();
  await page.getByRole("button", { name: "导入 CSV" }).click();
  return page.getByRole("dialog", { name: "导入数据" });
}

const file = {
  name: "manual.csv",
  mimeType: "text/csv",
  buffer: Buffer.from("id,period,value\nUS_gdp,2026-Q3,5.6"),
};

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation")).toBeVisible();
});

test("明细异常可重试，导出仅含当前指标，空标签不提供导出", async ({ page }) => {
  await page.route("**/api/series/US_rate", (route) => route.abort(), {
    times: 1,
  });
  const dialog = await detail(page, "US_rate");
  const link = dialog.getByRole("link", { name: /导出/ });
  await expect(dialog.getByRole("alert")).toContainText("明细读取失败");
  await expect(dialog.getByText(/暂无记录/)).toHaveCount(0);
  await expect(link).toHaveCount(0);
  await dialog.getByRole("button", { name: "重新读取明细" }).press("Enter");
  await expect(dialog.getByRole("table")).toBeVisible();
  await dialog.getByRole("button", { name: "1年", exact: true }).click();
  const url = new URL((await link.getAttribute("href"))!, page.url());
  expect(url.searchParams.get("ids")).toBe("US_rate");
  expect(url.searchParams.get("after")).toMatch(/^\d{4}-\d{2}-01$/);
  for (const name of ["手动数据", "修订前记录"]) {
    await dialog.getByRole("button", { name }).click();
    await expect(dialog.getByText("暂无" + name)).toBeVisible();
    await expect(link).toHaveCount(0);
  }
});

test("区间外的手动值和修订记录可查看和分别导出", async ({ page }) => {
  await page.route("**/api/series/US_gdp", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const old = {
      ...data.rows[0],
      period: "2019-Q1",
      manual: 1,
      source: "测试",
    };
    data.imports = [{ ...old, value: 5.5 }];
    data.history = [{ ...old, value: 4.5 }];
    await route.fulfill({ response, json: data });
  });
  const dialog = await detail(page, "US_gdp");
  await dialog.getByRole("button", { name: "手动数据" }).click();
  await expect(dialog.getByText("近 5 年暂无记录")).toBeVisible();
  await dialog.getByRole("button", { name: /全部年份/ }).click();
  await expect(dialog.getByRole("table")).toContainText("2019 Q1");
  const link = dialog.getByRole("link", { name: /导出/ });
  await expect(link).toHaveAttribute(
    "href",
    "/api/export?ids=US_gdp&section=imports",
  );
  await dialog.getByRole("button", { name: "修订前记录" }).click();
  await expect(link).toHaveAttribute(
    "href",
    "/api/export?ids=US_gdp&section=history",
  );
});

test("窄屏导入预览分别标出旧手动值、更新操作和优先展示的公开值", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 750 });
  await page.route("**/api/import?commit=false", async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    Object.assign(rows[0], {
      previous: 0,
      previous_source: "调查台账",
      previous_published: "2026-11-01",
      source: "https://example.com/" + "a".repeat(180),
      published: null,
      action: "更新",
    });
    await route.fulfill({ response, json: rows });
  });
  const dialog = await importDialog(page);
  await dialog.getByLabel("选择 CSV 文件").setInputFiles(file);
  const table = dialog.getByRole("table");
  await expect(table).toContainText("原值 0");
  await expect(table).toContainText("原来源 调查台账");
  await expect(table).toContainText("新来源 https://example.com/");
  await expect(table).toContainText("原发布日期 2026-11-01");
  await expect(table).toContainText("新发布日期 未填写");
  await expect(table).toContainText("公开值 4.3");
  await expect(dialog).toContainText("更新 1 条");
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});

test("导入提交携带预览版本，冲突后要求重新预览", async ({ page }) => {
  await page.route("**/api/import?commit=true", async (route) => {
    await route.fulfill({
      status: 412,
      json: { detail: "请重新选择文件并核对。" },
    });
  });
  const dialog = await importDialog(page);
  const response = page.waitForResponse("**/api/import?commit=false");
  await dialog.getByLabel("选择 CSV 文件").setInputFiles(file);
  const version = await (await response).headerValue("etag");
  expect(version).toBeTruthy();
  const saving = page.waitForRequest("**/api/import?commit=true");
  const save = dialog.getByRole("button", { name: /确认导入/ });
  await save.click();
  expect(await (await saving).headerValue("if-match")).toBe(version);
  await expect(dialog.getByRole("alert")).toContainText("请重新选择文件");
  await expect(save).toHaveCount(0);
  await expect(dialog.getByRole("table")).toHaveCount(0);
});

for (const success of [true, false]) {
  test(`保存${success ? "成功" : "失败"}时不干扰之后打开的弹窗并提示结果`, async ({
    page,
  }) => {
    const pending = Promise.withResolvers<void>();
    await page.route("**/api/import?commit=true", async (route) => {
      await pending.promise;
      if (success) await route.fulfill({ json: [] });
      else await route.abort();
    });
    const dialog = await importDialog(page);
    await dialog.getByLabel("选择 CSV 文件").setInputFiles(file);
    const saving = page.waitForRequest("**/api/import?commit=true");
    await dialog.getByRole("button", { name: /确认导入/ }).click();
    await saving;
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", { name: "导入 CSV" }).click();
    await expect(dialog.getByLabel("选择 CSV 文件")).toHaveCount(1);
    pending.resolve();
    const message = success ? "已保存手动数据" : "无法保存 manual.csv";
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(dialog).toBeVisible();
  });
}
