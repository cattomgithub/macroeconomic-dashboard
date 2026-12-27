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

## 2026 年 12 月 27 日检查记录

| 检查 | 覆盖范围 | 结果 |
| --- | --- | --- |
| Modern Web Guidance 1.0.5 | 19 个源文件，38 份指南中的 52 条静态规则 | 未检测到旧模式 |
| Playwright 1.66.1 | Chromium 156、Firefox 162，包含键盘、菜单、图表、筛选、CSV 预览及重排 | Chromium 通过 17 项，Firefox 通过 16 项。Firefox 跳过依赖 Chromium 减少透明度模拟接口的 1 项 |
| axe-core 4.14.1 | 三个页面的浅色、深色和 320 CSS 像素窄屏，另测搜索、指标详情、趋势表、CSV 预览、净流动性详情和「市场与风险」 | 每个浏览器 15 次扫描，所选规则均未报告违规 |
| Lighthouse 13.9.1 | 本机生产构建的浅色首页，桌面预设，单次测量 | 无障碍 100 分，最佳实践 100 分，性能 86 分。最大内容绘制时间 1.3 s，累计布局偏移 0，总阻塞时间 280 ms |

静态扫描据工具说明约覆盖指南的 20%。另对照了图标语义、原生对话框、锚点过渡、减少动态效果及响应式表格的建议。axe 启用了 `wcag2a`、`wcag2aa`、`wcag21a`、`wcag21aa` 和 `wcag22aa` 标签。Lighthouse 测量使用本机快照，性能分数会随硬件与负载变化。

## 新增指标的专项检查

- **图表和键盘**　美元净流动性可切换到周度表格，欧洲四国的表头与图例顺序一致。图例按钮可用空格切换，形状、文字和按下状态共同区分序列。鼠标停在放大图表上时，第一次按 Esc 隐藏数据提示，第二次退出弹窗并恢复焦点。
- **短历史和缺口**　短端利率图按实际覆盖范围展示，逆回购缺期断开。最新日期不一致时逐项列示。过期的观测有文字提示，读图时也能看到对应的统计期。
- **重排**　在 Chromium 以 320 至 1920 CSS 像素的 24 种宽度检查全部指标分类。窄栏隐藏装饰小图并允许长单位换行。自动测试另覆盖 320 像素下的文字间距和图表弹窗、1024 及 1280 像素下的 200% 文字大小。
- **对比度和动态效果**　抽查浅色、深色及强制颜色下的市场卡片、图例及焦点。浅色图中较浅的橙色系列与背景约为 3.55∶1，红色变动文字与普通背景约为 5.40∶1。减少动态效果时数字停止过渡，减少透明度时移除点阵底图和模糊。
- **加载**　React 按需载入 ECharts，加载时为图表保留高度。总览的指标列表直接显示格式化数值，政策利率与图例保留 NumberFlow。图表尺寸不变时跳过重复绘制。

## 手动复查路径

| 操作 | 预期表现 | 相关成功标准 |
| --- | --- | --- |
| 从地址栏按 Tab 进入页面，使用跳转链接。按 Ctrl / ⌘ + K，输入 `US_gdp`，按 Enter 和 Esc | 能直接进入主要内容，搜索框获得焦点，关闭详情后回到触发位置 | 2.1.1、2.4.1、2.4.3、2.4.7 |
| 放大图表，悬停显示数值或聚焦指标口径按钮，按两次 Esc | 第一次收起提示，第二次关闭图表并恢复焦点 | 1.4.13、2.1.2 |
| 用空格切换经济体，再切换为数据表 | 符号、名称和数值能区分系列。表格保留所选区间和可见系列，缺失期不补零 | 1.1.1、1.3.1、1.4.1 |
| 在 320 CSS 像素宽度和放大字体下浏览各页，Tab 遍历管理表 | 整页不横向滚动。需要二维阅读的表格可独立滚动，焦点不会被固定表头完全遮挡 | 1.4.10、1.4.12、2.4.11 |
| 不拖动文件，用键盘选择 CSV，尝试超限文件、无效值及合法文件 | 错误有文字说明。预览显示写入方式，确认前不保存 | 2.5.7、3.3.1、3.3.2、4.1.3 |

本次在 Linux 上使用无头 Chromium 和 Firefox。仍需在 Safari、真实触屏及 NVDA、VoiceOver 等辅助技术上复核朗读、缩放和焦点行为。自动检查结果不能单独证明整站符合 WCAG 2.2 AA。
