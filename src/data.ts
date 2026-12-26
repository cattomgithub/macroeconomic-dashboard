import us from "flag-icons/flags/1x1/us.svg";
import eu from "flag-icons/flags/1x1/eu.svg";
import jp from "flag-icons/flags/1x1/jp.svg";
import cn from "flag-icons/flags/1x1/cn.svg";

export const regions = ["US", "EA", "JP", "CN"];
export const countries: Record<
  string,
  { name: string; flag: string; symbol: string; rate: string }
> = {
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
> & { id: string; action: string };
export const freq: Record<string, string> = {
  D: "日度",
  M: "月度",
  Q: "季度",
  A: "年度",
};
export const charts = [
  { name: "通胀走势", note: "整体 CPI 同比，欧元区采用 HICP 同比", key: "cpi" },
  {
    name: "实际 GDP 同比",
    note: "各经济体实际 GDP 同比增速，美欧采用季调序列",
    key: "yoy",
  },
  {
    name: "政策利率",
    note: "美国为目标区间上下限，中国为 1 年期贷款市场报价利率",
    key: "rate",
  },
  {
    name: "10 年期国债收益率",
    note: "德国为 ECB 月均值，其余为交易日收益率",
    key: "10y",
  },
  {
    name: "美债期限利差",
    note: "美国 10 年期减 2 年期，同一交易日",
    key: "spread",
  },
  {
    name: "意德国债利差",
    note: "意大利减德国，10 年期月均收益率之差",
    key: "spread",
  },
];
export function chartSeries(ms: Metrics, i: number, regions: string[]) {
  return regions
    .filter((r) => i < 4 || r === (i === 4 ? "US" : "EA"))
    .flatMap((r) =>
      i === 2 && r === "US"
        ? [ms.US_rate, ms.US_low]
        : [ms[r + "_" + (i === 1 && r === "CN" ? "gdp" : charts[i].key)]],
    );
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
  const now = new Date();
  return Date.UTC(now.getFullYear() - years, now.getMonth(), 1);
}
export function points(m: Metric, years: number) {
  const from = since(years);
  const result: [number, number | null][] = [];
  let prev = 0;
  for (const [p, v] of m.rows) {
    const t = timestamp(p);
    if (t < from) continue;
    if (
      prev &&
      t - prev > ({ D: 12, M: 32, Q: 94, A: 367 }[m.freq] || 99) * 86400000
    )
      result.push([(prev + t) / 2, null]);
    result.push([t, v]);
    prev = t;
  }
  return result;
}
export function delta(m: Metric) {
  const a = last(m),
    b = m.rows.at(-2);
  if (!a || !b) return null;
  const bp = (m.group === 3 || m.group === 4) && m.unit === "%";
  const d = +(+a[1].toFixed(m.digits) - +b[1].toFixed(m.digits)).toFixed(
    m.digits,
  );
  return {
    n: d,
    text:
      (d > 0 ? "+" : "") +
      (bp ? +(d * 100).toFixed(2) + "bp" : d.toFixed(m.digits)),
    unit: m.unit === "%" && !bp ? "个百分点" : bp ? "" : m.unit,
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
        : last(m)?.[2]
          ? "手动导入"
          : m.mode === "derived"
            ? "计算值"
            : "已获取";
export async function api<T>(path: string, body?: string): Promise<T> {
  const r = await fetch(
    "/api/" + path,
    body === undefined
      ? {}
      : { method: "POST", headers: { "X-Macro": "local" }, body },
  );
  if (!r.ok)
    throw new Error(
      (await r.json().catch(() => ({}))).detail || "请求未成功，请检查本地服务",
    );
  return r.json();
}
export function download(items: Metric[], years?: number) {
  return (
    "/api/export?ids=" +
    items.map((m) => m.id).join(",") +
    (years ? "&after=" + new Date(since(years)).toISOString().slice(0, 10) : "")
  );
}
