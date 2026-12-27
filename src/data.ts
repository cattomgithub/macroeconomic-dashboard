import us from "flag-icons/flags/4x3/us.svg";
import eu from "flag-icons/flags/4x3/eu.svg";
import jp from "flag-icons/flags/4x3/jp.svg";
import cn from "flag-icons/flags/4x3/cn.svg";
import gb from "flag-icons/flags/4x3/gb.svg";

export const coreRegions = ["US", "EA", "JP", "CN"];
export const regions = [...coreRegions, "GB", "GL"];
export const countries: Record<
  string,
  { name: string; flag: string; symbol: string; rate: string }
> = {
  GL: { name: "跨市场", flag: "", symbol: "circle", rate: "" },
  GB: { name: "英国", flag: gb, symbol: "rect", rate: "英国央行基准利率" },
  US: { name: "美国", flag: us, symbol: "circle", rate: "联邦基金目标区间" },
  EA: { name: "欧元区", flag: eu, symbol: "rect", rate: "存款便利利率" },
  JP: { name: "日本", flag: jp, symbol: "triangle", rate: "隔夜拆借目标利率" },
  CN: { name: "中国", flag: cn, symbol: "diamond", rate: "1 年期 LPR" },
};
export type Row = [string, number, number];
export type Metric = {
  id: string;
  name: string;
  group: number;
  region: string;
  url: string | null;
  rows: Row[];
  inputs: string[];
  freshness: { days: number; limit: number; stale: boolean } | null;
  error: string | null;
  mode: string;
  freq: string;
  digits: number;
  unit: string;
  source: string;
  desc: string;
  stamp: string;
};
export type Metrics = Record<string, Metric>;
export type Job = {
  running: boolean;
  region: string;
  done: number;
  total: number;
  errors: Record<string, string>;
  unquoted?: string[];
};
export type Snapshot = { metrics: Metrics; groups: string[]; job: Job };
export type Entry = {
  period: string;
  value: number;
  manual: number;
  published: string | null;
  source: string | null;
  stamp: string;
};
export type Detail = { rows: Entry[]; imports: Entry[]; history: Entry[] };
export type Imported = Pick<
  Entry,
  "period" | "value" | "source" | "published"
> & {
  id: string;
  action: "新增" | "更新" | "无变化";
  previous: number | null;
  previous_source: string | null;
  previous_published: string | null;
  public: number | null;
};
export const freq: Record<string, string> = {
  D: "日度",
  W: "周度",
  M: "月度",
  Q: "季度",
  A: "年度",
};
type ChartDefinition = { name: string; note: string; ids: string[] };
export const charts: ChartDefinition[] = [
  {
    name: "通胀走势",
    note: "整体 CPI 同比，欧元区采用 HICP 同比",
    ids: coreRegions.map((r) => r + "_cpi"),
  },
  {
    name: "实际 GDP 同比",
    note: "各经济体实际 GDP 同比增速，美欧使用季调序列",
    ids: ["US_yoy", "EA_yoy", "JP_yoy", "CN_gdp"],
  },
  {
    name: "政策利率与 LPR",
    note: "美国为目标区间上下限，中国为 1 年期贷款市场报价利率",
    ids: coreRegions.map((r) => r + "_rate"),
  },
  {
    name: "10 年期国债收益率",
    note: "德国为 ECB 月均值，其余为交易日收益率",
    ids: coreRegions.map((r) => r + "_10y"),
  },
  {
    name: "美债期限利差",
    note: "同一交易日的美国 10 年期国债收益率减去 2 年期或 3 个月期收益率",
    ids: ["US_spread", "US_spread3m"],
  },
  {
    name: "意德国债利差",
    note: "意大利减德国，10 年期月均收益率之差",
    ids: ["EA_spread"],
  },
  {
    name: "美元净流动性",
    note: "美联储总资产 − TGA − ON RRP，取共同周三余额，单位为十亿美元",
    ids: ["US_liquidity"],
  },
  {
    name: "欧洲四国国债收益率",
    note: "德国、法国、意大利和西班牙约 10 年期国债月均收益率，ECB 收敛口径",
    ids: ["EA_10y", "EA_fr", "EA_it", "EA_es"],
  },
  {
    name: "欧洲四国 HICP 同比",
    note: "德国、法国、意大利和西班牙调和消费者物价指数同比",
    ids: ["EA_de_hicp", "EA_fr_hicp", "EA_it_hicp", "EA_es_hicp"],
  },
  {
    name: "欧洲主权利差",
    note: "意大利或法国减德国，10 年期国债月均收益率之差",
    ids: ["EA_spread", "EA_fr_spread"],
  },
  {
    name: "跨市场国债利差",
    note: "中美为中国减美国，美日为美国减日本，10 年期收益率按共同交易日计算",
    ids: ["GL_cn_us", "GL_us_jp"],
  },
  {
    name: "M1 − M2 剪刀差",
    note: "中国 M1 与 M2 同比增速之差，单位为百分点。2025 年 1 月起 M1 口径调整",
    ids: ["CN_m1_m2"],
  },
  {
    name: "日本工资同比",
    note: "每月勤劳统计，雇用 5 人及以上单位",
    ids: ["JP_cash", "JP_real_wage"],
  },
  {
    name: "中国短端利率",
    note: "央行逆回购按实际操作日列示，DR001 与 DR007 为存款类机构成交加权利率。各期限缺失时不沿用前值",
    ids: ["CN_repo7", "CN_repo_on", "CN_dr1", "CN_dr7"],
  },
  {
    name: "铜金比",
    note: "每吨铜对应的金衡盎司数，取世界银行月均价",
    ids: ["GL_copper_gold"],
  },
];

// Series within a single economy need distinct labels, colours and marker shapes.
const variants: Record<string, [string, number]> = {
  EA_10y: ["德国", 1],
  EA_de_hicp: ["德国", 1],
  EA_fr_hicp: ["法国", 0],
  EA_it_hicp: ["意大利", 2],
  EA_es_hicp: ["西班牙", 3],
  EA_fr: ["法国", 0],
  EA_it: ["意大利", 2],
  EA_es: ["西班牙", 3],
  US_spread: ["10Y − 2Y", 0],
  US_spread3m: ["10Y − 3M", 1],
  EA_spread: ["意德", 2],
  EA_fr_spread: ["法德", 1],
  GL_cn_us: ["中美", 3],
  GL_us_jp: ["美日", 0],
  CN_repo7: ["7 天逆回购", 0],
  CN_repo_on: ["隔夜逆回购", 1],
  CN_dr1: ["DR001", 2],
  CN_dr7: ["DR007", 3],
  JP_cash: ["名义工资", 0],
  JP_real_wage: ["实际工资", 2],
};
export function seriesStyle(m: Metric) {
  const variant = variants[m.id];
  const color = variant ? coreRegions[variant[1]] : m.region;
  const name =
    m.id === "CN_rate"
      ? "中国 LPR"
      : (variant?.[0] ?? countries[m.region].name);
  return { name, color, symbol: countries[color].symbol };
}

export const fmt = (m: Metric, v: number | undefined, unit = true) =>
  v === undefined
    ? "—"
    : v.toFixed(m.digits) + (unit && m.unit !== "点" ? m.unit : "");
export const last = (m: Metric) => m.rows.at(-1);
export function period(p?: string) {
  if (!p) return "—";
  if (p.includes("Q")) return p.replace("-", " ");
  return p.replaceAll("-", ".");
}
export function clock(s: string) {
  if (!s) return "—";
  const d = new Date(s);
  const t = (v: number) => String(v).padStart(2, "0");
  return (
    d.getFullYear() +
    "-" +
    t(d.getMonth() + 1) +
    "-" +
    t(d.getDate()) +
    " " +
    t(d.getHours()) +
    ":" +
    t(d.getMinutes())
  );
}
export function timestamp(p: string) {
  if (p.includes("Q")) return Date.UTC(+p.slice(0, 4), 3 * (+p.at(-1)! - 1), 1);
  return Date.parse(p);
}
export function since(years: number) {
  if (years === 0) return -Infinity;
  const now = new Date();
  return Date.UTC(now.getFullYear() - years, now.getMonth(), 1);
}
export const isAuction = (m: Metric) =>
  m.id === "CN_repo7" || m.id === "CN_repo_on";
export const policyStep = (m: Metric) =>
  m.group === 3 && !m.id.startsWith("CN_dr") && !isAuction(m);
function gapLimit(m: Metric) {
  return ({ D: 12, W: 9, M: 32, Q: 94, A: 367 }[m.freq] ?? 99) * 86400000;
}
export function points(m: Metric, years: number) {
  const from = since(years);
  const result: [number, number | null][] = [];
  const maxGap = isAuction(m) ? 86400000 : gapLimit(m);
  let prev = 0;
  for (const [p, v] of m.rows) {
    const t = timestamp(p);
    if (t < from) continue;
    if (prev && t - prev > maxGap) result.push([(prev + t) / 2, null]);
    result.push([t, v]);
    prev = t;
  }
  return result;
}
export function delta(m: Metric) {
  const a = last(m),
    b = m.rows.at(-2);
  if (!a || !b) return null;
  const bp =
    (m.group === 3 || m.group === 4 || m.id === "US_mortgage") &&
    m.unit === "%";
  // Storage preserves eight decimal places. Subtract before rounding once,
  // keeping the direction even when the change is below display precision.
  const difference = (v: number, prev: number) =>
    Math.round(v * 1e8) - Math.round(prev * 1e8);
  const d = difference(a[1], b[1]);
  const digits = bp ? Math.max(0, m.digits - 2) : m.digits;
  const scale = 10 ** digits;
  const roundChange = (raw: number) =>
    (Math.sign(raw) *
      Math.round(Math.abs(raw) / 10 ** ((bp ? 6 : 8) - digits))) /
    scale;
  const magnitude = Math.abs(roundChange(d));
  const text =
    d && !magnitude
      ? "<" + (1 / scale).toFixed(digits)
      : bp
        ? String(magnitude)
        : magnitude.toFixed(digits);
  return {
    n: d / 1e8,
    explainRounding:
      !!d &&
      (!magnitude ||
        roundChange(d) !==
          roundChange(difference(+fmt(m, a[1], false), +fmt(m, b[1], false)))),
    text,
    unit: bp ? "bp" : m.unit === "%" ? "个百分点" : m.unit,
    previous: period(b[0]),
    gap: timestamp(a[0]) - timestamp(b[0]) > gapLimit(m),
  };
}
export const status = (m: Metric) =>
  m.error
    ? "更新失败"
    : m.mode === "ended"
      ? "已停发"
      : !m.rows.length
        ? m.mode === "manual"
          ? "待导入"
          : "暂无数据"
        : m.freshness?.stale
          ? "数据滞后"
          : last(m)?.[2]
            ? "手动导入"
            : m.mode === "derived"
              ? "计算值"
              : "已获取";
export async function api<T>(
  path: string,
  body?: string,
  options?: { ifMatch?: string; onResponse?: (response: Response) => void },
): Promise<T> {
  const r = await fetch(
    "/api/" + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "X-Macro": "local",
            ...(options?.ifMatch && { "If-Match": options.ifMatch }),
          },
          body,
        },
  ).catch(() => {
    throw new Error("无法连接本地服务，请检查服务后重试。");
  });
  options?.onResponse?.(r);
  if (!r.ok)
    throw new Error(
      (await r.json().catch(() => ({}))).detail || "请求未成功，请检查本地服务",
    );
  return r.json().catch(() => {
    throw new Error("无法读取服务返回的数据，请重试。");
  });
}
export function download(
  items: Metric[],
  years?: number,
  section: keyof Detail = "rows",
) {
  return (
    "/api/export?ids=" +
    items.map((m) => m.id).join(",") +
    (section === "rows" ? "" : "&section=" + section) +
    (years ? "&after=" + new Date(since(years)).toISOString().slice(0, 10) : "")
  );
}
