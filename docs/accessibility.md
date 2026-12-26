# 界面与无障碍检查

检查范围包含全球总览、跨区对比、数据管理，以及指标搜索、详情、图表放大和 CSV 导入流程。检查以 [WCAG 2.2 A 和 AA](https://www.w3.org/TR/WCAG22/) 为目标，结合 [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance) 的原生对话框、响应式表格、主题与键盘操作建议。

## 如何复查

按 [README](../README.md#开发与测试) 准备 Python 环境、前端依赖和 Chromium。在仓库根目录运行以下命令。

```sh
npm run build
npm run test:ui
npx -y modern-web-guidance@1.0.5 legacy-scan src index.html --json --telemetry=false
npx -y modern-web-guidance@1.0.5 retrieve accessibility,icons,responsive-table,anchor-positioning-tab-underline,motion --telemetry=false
```

[Playwright 用例](../tests/dashboard.spec.ts)会启动独立服务，从内置快照初始化临时 SQLite。刷新用例拦截网络请求，模拟单个地区部分指标失败。测试不会访问外部数据源或改动日常使用的数据库。

如需复查 Firefox 的 CSS 降级效果，先用 `npx playwright install firefox` 安装测试浏览器，再执行 `PLAYWRIGHT_BROWSER=firefox npm run test:ui`。PowerShell 可先运行 `$env:PLAYWRIGHT_BROWSER = "firefox"`，再执行 `npm run test:ui`。

## 本次检查记录

| 检查 | 覆盖范围 | 结果 |
| --- | --- | --- |
| Modern Web Guidance 1.0.5 | 18 个源文件，38 份指南中的 52 条静态规则 | 未检测到旧模式 |
| Playwright 1.66.1 | Chromium 156、Firefox 162，包含键盘、菜单定位、图表、筛选、CSV 预览及重排 | Chromium 通过 13 项，Firefox 通过 12 项。仅 Chromium 支持测试中所用的减少透明度模拟接口 |
| axe-core 4.14.1 | 每个浏览器检查三个页面的浅色、深色、320 CSS 像素窄屏，另测搜索、详情、趋势表、CSV 预览 | 每个浏览器 13 次扫描，所选规则均未报告违规 |
| Lighthouse 13.9.1 | 本机生产构建的浅色首页，桌面预设，单次测量 | 无障碍和最佳实践各 100 分，性能 89 分，最大内容绘制时间 1.8 秒，累计布局偏移为 0 |

静态扫描仅覆盖部分指南，另对照了图标语义、原生对话框、锚点过渡、减少动态效果及响应式表格的建议。axe 启用了 `wcag2a`、`wcag2aa`、`wcag21a`、`wcag21aa` 和 `wcag22aa` 标签。性能分数会随测试环境变化。

## 玻璃界面专项复查

- **对比度**　透明控件下方的底图会影响可读性。以 320、390、768 和 1440 CSS 像素宽度分别抽测两个浏览器的亮暗主题。先读取前景文字颜色，再隐藏文字、保留背景，按文字区域逐像素取背景色计算对比度。Firefox 暗色模式下“搜索指标”最低约 3.88∶1。加深玻璃底色后，同一位置复测约 7.85∶1。复测的页首、时间切换、图例和筛选文字样本均达到 4.5∶1。
- **动态和透明度**　Chromium 主导航使用 SVG 背景折射，Firefox 回退到 CSS 模糊。强制颜色下恢复搜索输入区和选中结果的可见轮廓。开启减少透明度后移除点阵底图及背景模糊。地区菜单的位置独立于按钮缩放，移走指针后仍与触发按钮对齐。
- **重排**　在 Chromium 用 21 种宽度抽查 320 至 1920 CSS 像素的三页布局，并应用 WCAG 1.4.12 的文字间距。放大文字后，政策利率区会按可用宽度隐藏装饰小图，优先保留完整数值。测试固定复查 1024、1280 像素下的 200% 字号，以及 320 像素下的放大图表和表格。

## 手动复查路径

| 操作 | 预期表现 | 相关成功标准 |
| --- | --- | --- |
| 从地址栏按 Tab 进入页面，使用跳转链接。按 Ctrl / ⌘ + K，输入 `US_gdp`，按 Enter 和 Esc | 能直接进入主要内容，搜索框获得焦点，关闭详情后回到触发位置 | 2.1.1、2.4.1、2.4.3、2.4.7 |
| 放大图表，依次聚焦指标口径按钮并按两次 Esc | 第一次收起提示，第二次关闭图表并恢复焦点 | 1.4.13、2.1.2 |
| 用空格切换经济体，再切换为数据表 | 符号、名称和数值能区分系列。表格保留所选区间和可见系列，缺失期不补零 | 1.1.1、1.3.1、1.4.1 |
| 在 320 CSS 像素宽度和放大字体下浏览各页，Tab 遍历管理表 | 整页不横向滚动。需要二维阅读的表格可独立滚动，焦点不会被固定表头完全遮挡 | 1.4.10、1.4.12、2.4.11 |
| 不拖动文件，用键盘选择 CSV，尝试超限文件、无效值及合法文件 | 错误有文字说明。预览显示写入方式，确认前不保存 | 2.5.7、3.3.1、3.3.2、4.1.3 |

本次在 Linux 上使用无头 Chromium 和 Firefox。仍需在 Safari、真实触屏及 NVDA、VoiceOver 等辅助技术上复核朗读、缩放和焦点行为。自动检查结果不能单独证明整站符合 WCAG 2.2 AA。
