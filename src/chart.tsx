import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { LineChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { countries, points, Metric, since, fmt, period } from "./data";
echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

export function Spark({ m, years = 5 }: { m: Metric; years?: number }) {
  const pts = points(m, years);
  if (!pts.length) return <span />;
  const nums = pts.map((p) => p[1]).filter((v): v is number => v !== null);
  const min = Math.min(...nums),
    diff = Math.max(...nums) - min;
  const left = since(years),
    w = Date.now() - left;
  let prev = 0,
    draw = false;
  const path = pts
    .map(([t, v]) => {
      if (v === null) {
        draw = false;
        return "";
      }
      const x = (((t - left) * 128) / w).toFixed(2),
        y = diff ? 28 - ((v - min) / diff) * 24 : 16;
      const s = draw
        ? m.group === 3
          ? "H" + x + "V" + y
          : "L" + x + "," + y
        : "M" + x + "," + y + "h.3";
      prev = y;
      draw = true;
      return s;
    })
    .join(" ");
  const color = countries[m.region].color;
  return (
    <svg
      className="spark"
      viewBox="0 0 130 32"
      preserveAspectRatio="none"
      aria-hidden
    >
      <path
        d={path}
        stroke={color}
        fill="none"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={((pts.at(-1)![0] - left) * 128) / w}
        cy={prev}
        r="2.1"
        fill={color}
      />
    </svg>
  );
}
export function Chart({
  series,
  years,
  detail = false,
}: {
  series: Metric[];
  years: number;
  detail?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  const empty = !series.some((m) => points(m, years).length);
  useEffect(() => {
    if (empty || !el.current) return;
    const chart = echarts.init(el.current, undefined, { renderer: "canvas" });
    const style = getComputedStyle(el.current);
    const muted = style.getPropertyValue("--muted"),
      grid = style.getPropertyValue("--grid");
    const unit = series[0]?.unit;
    const lines = series.map((m, i) => {
      const color = countries[m.region].color;
      const pts = points(m, years);
      const mark = m.name.includes("PMI") ? 50 : m.unit === "bp" ? 0 : null;
      return {
        name: detail
          ? m.name
          : countries[m.region].name +
            (m.id === "US_low" ? " 下限" : m.id === "US_rate" ? " 上限" : ""),
        type: "line",
        data: pts,
        showSymbol: true,
        symbol: "circle",
        symbolSize: (_: unknown, p: { dataIndex: number }) => {
          const j = p.dataIndex;
          return j === pts.length - 1
            ? 6
            : (!j || pts[j - 1][1] === null) && pts[j + 1]?.[1] === null
              ? 4
              : 0;
        },
        smooth: m.group === 3 ? false : 0.18,
        smoothMonotone: "x",
        step: m.group === 3 ? "end" : false,
        lineStyle: {
          width: m.freq === "D" ? 1.65 : 2.35,
          color,
          type: m.id === "US_low" ? "dashed" : "solid",
        },
        itemStyle: { color },
        emphasis: { focus: "series" },
        sampling: "lttb",
        areaStyle: detail
          ? {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: color + "50" },
                { offset: 1, color: color + "00" },
              ]),
            }
          : undefined,
        markLine:
          mark === null
            ? undefined
            : {
                symbol: "none",
                label: { show: false },
                lineStyle: { color: muted, type: "dashed" },
                data: [{ yAxis: mark }],
              },
        tooltip: {
          valueFormatter: (v: number) => (v == null ? "—" : fmt(series[i], v)),
        },
      };
    });
    chart.setOption({
      animation: false,
      useUTC: true,
      grid: {
        top: 13,
        bottom: 28,
        left: unit === "bp" ? 49 : 42,
        right: 15,
        outerBoundsMode: "none",
      },
      textStyle: { fontFamily: "Inter Variable, sans-serif", color: muted },
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: style.getPropertyValue("--popup"),
        borderColor: grid,
        textStyle: { color: style.getPropertyValue("--text"), fontSize: 12 },
        axisPointer: {
          type: "line",
          lineStyle: { type: "dashed", color: muted },
        },
        formatter: (params: any[]) =>
          params
            .filter((p) => p.value[1] != null)
            .map((p) => {
              const m = series[p.seriesIndex],
                d = new Date(p.value[0]);
              const tag =
                m.freq === "Q"
                  ? d.getUTCFullYear() +
                    " Q" +
                    (1 + Math.floor(d.getUTCMonth() / 3))
                  : period(
                      d
                        .toISOString()
                        .slice(0, m.freq === "M" ? 7 : m.freq === "A" ? 4 : 10),
                    );
              return (
                tag +
                "　" +
                p.marker +
                " " +
                p.seriesName +
                "　<b>" +
                fmt(m, p.value[1]) +
                "</b>"
              );
            })
            .join("<br/>"),
      },
      xAxis: {
        type: "time",
        min: since(years),
        max: Date.now(),
        axisLine: { show: false },
        axisTick: { show: false },
        splitNumber: el.current.clientWidth < 550 ? 4 : 8,
        axisLabel: {
          hideOverlap: true,
          color: muted,
          margin: 13,
          fontSize: 11,
          formatter: (t: number) => {
            const d = new Date(t);
            return (
              d.getUTCFullYear() +
              "." +
              String(d.getUTCMonth() + 1).padStart(2, "0")
            );
          },
        },
      },
      yAxis: {
        type: "value",
        scale: detail || unit === "bp" || series[0].group === 4,
        splitNumber: 5,
        axisLabel: {
          fontSize: 11,
          margin: 11,
          color: muted,
          formatter: (v: number) =>
            v + (unit === "%" ? "%" : unit === "bp" ? "bp" : ""),
        },
        splitLine: { lineStyle: { color: grid, type: [4, 4] } },
      },
      series: lines,
    });
    const obs = new ResizeObserver(() => chart.resize());
    obs.observe(el.current);
    return () => {
      obs.disconnect();
      chart.dispose();
    };
  }, [series, years, detail, empty]);
  return empty ? (
    <div className="empty chart">所选时段暂无数据</div>
  ) : (
    <div
      ref={el}
      className="chart"
      role="img"
      aria-label={
        series.map((m) => m.name).join("、") + "近" + years + "年趋势"
      }
    />
  );
}
