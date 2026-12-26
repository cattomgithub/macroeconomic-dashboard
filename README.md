<p align="center">
  <img src="public/favicon.svg" width="72" height="72" alt="">
</p>

<h1 align="center">MacroScope</h1>

<p align="center">
  <strong>在本机追踪美国、欧元区、日本和中国的 58 项宏观指标。</strong><br>
  对比增长、通胀、就业、利率与国债走势，离线查阅历史数据和修订记录。
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#使用看板">使用看板</a> ·
  <a href="#数据与口径">数据与口径</a> ·
  <a href="#导入-csv">导入 CSV</a> ·
  <a href="#开发与测试">开发与测试</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/overview-dark.png">
  <img src="docs/overview.png" alt="MacroScope 全球总览，展示四个经济体的通胀走势、政策利率与核心指标" width="100%">
</picture>

[浅色总览](docs/overview.png) · [深色总览](docs/overview-dark.png) · [手机布局](docs/overview-mobile.png)

## 快速开始

准备 [Python 3.10+](https://www.python.org/downloads/)（含 `pip` 和 `venv`）。

**使用已构建的压缩包**　完整解压到可写目录，确认其中有 `dist/index.html`。Windows 双击 `start.bat`，macOS 或 Linux 在该目录运行 `python3 start.py`，无需安装 Node.js。

**从源码运行**　另需 [Node.js 22.12+](https://nodejs.org/)（含 `npm`）。

```sh
git clone https://github.com/cattomgithub/macroeconomic-dashboard.git
cd macroeconomic-dashboard
python3 start.py
```

Windows 可将最后一行换成 `py -3 start.py`，或双击 `start.bat`。macOS 也可运行 `./start.command`。

首次启动会联网安装依赖，缺少 `dist` 时会构建前端。程序用[内置快照](snapshot.json.gz)初始化 SQLite。浏览器会自动打开 [127.0.0.1:8765](http://127.0.0.1:8765/)。此后可离线重启，只有点击刷新时才会向外部数据源请求更新。

- **运行** · 服务仅监听本机。保留终端窗口，按 <kbd>Ctrl</kbd> + <kbd>C</kbd> 停止。若想自行打开浏览器，启动时加 `--no-browser`。
- **备份** · 停止服务后复制项目目录下的 `macro.sqlite`。它包含观测值、手动数据和修订记录。可通过环境变量 `MACRO_DB` 指定其他数据库路径。

## 使用看板

| 想做什么 | 操作 |
| --- | --- |
| 查一项指标 | 按 <kbd>Ctrl</kbd> + <kbd>K</kbd>（macOS 用 <kbd>⌘</kbd> + <kbd>K</kbd>），输入 `US_pce`，按 <kbd>Enter</kbd> 查看核心 PCE 的前值、历史和来源。 |
| 比较四地经济增长 | 在「跨区对比」选择「实际 GDP 同比」，点击图例选择经济体，切换近 1、3 或 5 年，可放大或导出。 |
| 核对图上的具体数字 | 按 <kbd>Tab</kbd> 移动到图表的表格切换按钮，按 <kbd>Enter</kbd>，逐期查看所选区间内各经济体的数值。 |
| 更新一个地区 | 点击「刷新数据」旁的箭头选择地区。主按钮更新全部可采集指标。刷新失败会保留原值，可在「数据管理」查看原因。 |
| 导出部分数据 | 在「数据管理」按地区、状态和关键词筛选，点击列标题排序，再导出筛选结果。 |

> [!TIP]
> **比较增长时先看口径。** 总览里的美国和日本显示实际 GDP 环比折年率，欧元区显示环比，中国显示单季同比。跨区对比统一显示同比，其中美欧使用季调序列，日本使用原始序列。

## 数据与口径

[指标目录](catalog.py)共 **58 项**。其中 45 项支持公开数据采集，2 项利差由本地计算，9 项需手动导入，另有 2 项已停发的财新 PMI 可补录历史。随仓库提供的快照整理于 2026 年 12 月，包含 45 个公开序列的 16,273 条观测记录。

| 经济体 | 主要来源 | 可手动补充的序列 |
| --- | --- | --- |
| 美国 | [FRED](https://fred.stlouisfed.org/) 收录的 BEA、BLS、美联储、财政部数据，[旧金山联储](https://www.frbsf.org/research-and-insights/data-and-indicators/pce-inflation-contributions-from-goods-and-services/) | ISM 制造业、服务业 PMI |
| 欧元区 | [Eurostat](https://ec.europa.eu/eurostat/)、[欧洲央行](https://data.ecb.europa.eu/) | HCOB 综合、制造业 PMI |
| 日本 | 内阁府、日本银行、[e-Stat](https://www.e-stat.go.jp/)、OECD、[BIS](https://data.bis.org/topics/CBPOL)、财务省、JILPT、日本劳工连合 | — |
| 中国 | [国家统计局](https://www.stats.gov.cn/sj/zxfb/)、[东方财富](https://data.eastmoney.com/cjsj/)转发的统计局、LPR 与国债数据 | 财新（历史）与 RatingDog 的制造业、服务业 PMI、16–24 岁青年失业率（剔除在校生）、DR001、DR007 |

**更新时间与统计期不同。** 页面顶部显示最近一次成功获取或录入的时间。趋势图中各经济体的最新统计期相同时，日期放在图表标题旁。统计期不同时，图例会分别标出日期。刷新通常会复查最近约一年的修订，指标详情保留本地记录的旧值。

<details>
<summary><strong>如何读图、核对单位与统计范围</strong></summary>

- **图表** · 小图展示近五年，各用独立纵轴。月、季、年数据遇到缺期会断线，日度间隔超过 12 天才断线。覆盖区间取首末观测期，期数按实际记录计算。日本有效求人倍率、部分中国月度公告的历史较短或有缺口。
- **通胀** · 对比图使用整体 CPI 同比，欧元区采用 HICP。日本核心 CPI 剔除生鲜食品，东京最新一期可能是初值。美国超级核心服务通胀取旧金山联储图 4 的五项同比贡献之和，可能有舍入误差。
- **就业与景气** · 美国新增非农就业取季调总人数的月度增量，单位为万人。日本春斗加薪率取连合最终汇总，含定期加薪。日银短观取大型制造企业当季实际调查值。中国官方服务业指标为服务业商务活动指数，财新与 RatingDog 分列。
- **欧元区** · Eurostat 实际 GDP 和失业率按 EA21 统计。欧洲央行的 HICP 和谈判工资按当期成员构成统计。
- **利率** · 美国联邦基金目标区间分上下限展示。中国采用 1 年期贷款市场报价利率（LPR）。德国、意大利采用欧洲央行约 10 年期国债月均收益率，其他经济体国债按交易日记录。
- **利差** · 美债期限利差取 10 年期减 2 年期，意德利差取意大利减德国。仅计算两侧都有数据的统计期，1 个百分点等于 100 个基点（bp）。

</details>

引用数据时，请核对原发布机构的最新修订、指标定义和使用条款。

## 导入 CSV

在「数据管理」下载模板，保留要填写的行。将 UTF-8 编码的 CSV 文件（最大 3 MB）拖入导入区，或点击选择文件。预览并核对每一行的处理方式，确认后才写入数据库。

```csv
id,period,value,published,source
US_ism,2025-08,50.3,2025-09-02,示例数据
US_ism,2025-09,49.8,,示例数据
```

| 字段 | 填写规则 |
| --- | --- |
| `id` | 使用模板中的代码。利差由程序计算，无法直接导入。 |
| `period` | 日度 `YYYY-MM-DD`，月度 `YYYY-MM`，季度 `YYYY-Q1` 至 `YYYY-Q4`，年度 `YYYY`。文件内同一指标的统计期不能重复。 |
| `value` | 按模板单位填数字，例如 3.5% 填 `3.5`。留空会跳过该行。 |
| `published`、`source` | 可选。实际发布日期用 `YYYY-MM-DD`，来源可填名称或链接。 |

同一指标、同一统计期已有公开值时，看板优先显示公开值，导入值仍保存在「手动数据」。再次导入可修正手动值，旧值保存在「修订前记录」。

## 开发与测试

按快速开始启动后端，另开终端执行 `npm run dev`，访问 Vite 输出的地址。`/api` 请求会代理到本机的 8765 端口。

仅当缺少 `dist/index.html` 时，启动脚本才会自动执行 `npm ci` 和 `npm run build`。如果已有编译产物，开发前先用 `npm ci` 安装前端依赖。修改页面后重新构建，再运行界面测试。

```sh
.venv/bin/python -m unittest -v
npm run build
npx playwright install chromium
npm run test:ui
```

Windows 的 Python 路径为 `.venv\Scripts\python.exe`。已有 `/usr/bin/chromium` 时可跳过浏览器安装，也可设置 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指向本机 Chromium。

- [后端测试](test_app.py)使用临时数据库，检查快照、利差、导入冲突、修订与刷新失败回退。
- [界面测试](tests/dashboard.spec.ts)使用独立数据库和本机 18765 端口，覆盖键盘操作、筛选、CSV 预览、窄屏布局和亮暗主题的 axe 自动检查。详见 [Modern Web Guidance 与 WCAG 2.2 AA 检查记录](docs/accessibility.md)。

<details>
<summary><strong>本地 HTTP API</strong></summary>

服务地址为 `http://127.0.0.1:8765`。所有 POST 请求都要附加 `X-Macro: local` 请求头。

| 请求 | 用途 |
| --- | --- |
| `GET /api/dashboard` | 指标目录、分组、时间序列和当前刷新进度 |
| `GET /api/series/US_pce` | 单项指标的观测值、来源、手动记录和修订历史 |
| `GET /api/export?ids=US_2y,US_10y&after=2025-01-01` | 导出指定起始日（含）之后的 CSV。省略参数可导出全部数据 |
| `GET /api/export?template=true` | 下载导入模板 |
| `POST /api/import` | 请求体为 CSV 原文，默认仅预览。追加 `?commit=true` 才会写入 |
| `POST /api/refresh?region=EA` | 启动刷新，支持 `US`、`EA`、`JP`、`CN`、`ALL`（默认） |
| `GET /api/job` | 查询刷新进度及错误 |

</details>

### 界面设计

按照 [Duoasa 的原帖](https://x.com/double_asa/status/2136793813272162596) 和 [Liquid Glass Design Spec](https://github.com/Duoasa/Liquid-Glass-Design-Spec) 的分层思路，图表和数据平铺，导航、操作按钮与弹窗使用玻璃质感。页首的点阵地球取自 [Natural Earth](https://www.naturalearthdata.com/) 陆地轮廓，由 [world-atlas](https://github.com/topojson/world-atlas) 数据生成本地 SVG。

- 导航通过 [@librecosta/liquid-glass](https://github.com/librecosta/liquid-glass) 在支持的 Chromium 浏览器中折射背景，其他浏览器使用 CSS 模糊或着色底。选中态通过 CSS 锚点定位，缺少支持时直接高亮当前按钮。
- 使用 [Kubai Icons](https://icons.kubai.design/) 的双色图标区分导航和指标类别，线性图标表示方向、关闭等操作。国旗来自 [flag-icons](https://flagicons.lipis.dev/)。图标和字体随前端打包，离线可用。
- 页面跟随系统亮暗主题，也可用右上角按钮切换。系统开启减少透明度、增强对比度或强制颜色时会关闭背景折射和模糊。减少动态效果会关闭滑动、缩放和数字过渡。

### 参与开发

新增指标时，先在 [catalog.py](catalog.py) 定义口径。若支持自动采集，在 [sources.py](sources.py) 接入来源，同步更新快照和测试。存储与修订逻辑在 [storage.py](storage.py)，FastAPI 接口在 [app.py](app.py)，前端入口在 [src/main.tsx](src/main.tsx)。

前端使用 React 和 TypeScript，[Apache ECharts](https://echarts.apache.org/) 绘制对比图，[D3 Shape](https://d3js.org/d3-shape) 绘制指标小图。搜索使用 [cmdk](https://github.com/dip/cmdk)，表格与文件导入使用 [TanStack Table](https://tanstack.com/table) 和 [React Dropzone](https://react-dropzone.js.org/)，通知、数字过渡与浮层分别使用 [Sonner](https://sonner.emilkowal.ski/)、[NumberFlow](https://number-flow.barvian.me/) 和 [Floating UI](https://floating-ui.com/)。
