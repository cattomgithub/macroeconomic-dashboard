import { useContext, useEffect, useRef } from "react";
import { ThemeContext } from "./theme";
import * as echarts from "echarts/core";
import { LineChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import {
  isAuction,
  policyStep,
  charts,
  seriesStyle,
  countries,
  points,
  Metric,
  since,
  fmt,
  period,
} from "./data";
echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

export default function TrendChart({
  series,
  years,
  detail = false,
  definition,
}: {
  series: Metric[];
  years: number;
  detail?: boolean;
  definition?: (typeof charts)[number];
}) {
  const el = useRef<HTMLDivElement>(null);
  const theme = useContext(ThemeContext);
  const empty = !series.some((m) => points(m, years).length);
  useEffect(() => {
    if (empty || !el.current) return;
    const chart = echarts.init(el.current, undefined, { renderer: "canvas" });
    const style = getComputedStyle(el.current);
    const muted = style.getPropertyValue("--muted"),
      grid = style.getPropertyValue("--grid");
    const unit = series[0]?.unit;
    const lines = series.map((m, i) => {
      const variant = seriesStyle(m, definition);
      const color = style
        .getPropertyValue("--" + (detail ? m.region : variant.color))
        .trim();
      const pts = points(m, years);
      const mark = m.name.includes("PMI")
        ? 50
        : m.id === "US_sahm"
          ? 0.5
          : m.unit === "bp"
            ? 0
            : null;
      return {
        name: detail
          ? m.name
          : variant.name +
            (m.id === "US_low" ? " 下限" : m.id === "US_rate" ? " 上限" : ""),
        type: "line",
        data: pts,
        showSymbol: true,
        symbol: variant.symbol,
        symbolSize: (_: unknown, p: { dataIndex: number }) => {
          const j = p.dataIndex;
          if (j === pts.length - 1) return 8;
          if (isAuction(m)) return 5;
          if ((!j || pts[j - 1][1] === null) && pts[j + 1]?.[1] === null)
            return 5;
          // Repeat the legend's shape along each series; endpoints can overlap.
          const stride = Math.ceil(pts.length / 4);
          return series.length > 1 && j % stride === Math.floor(stride / 2)
            ? 7
            : 0;
        },
        smooth: false,
        step: policyStep(m) ? "end" : false,
        lineStyle: {
          width: m.freq === "D" ? 1.65 : 2.35,
          color,
          type: m.id === "US_low" ? "dashed" : "solid",
        },
        itemStyle: {
          color,
          borderColor: style.getPropertyValue("--panel"),
          borderWidth: 1.5,
        },
        emphasis: { focus: "series" },
        sampling: "lttb",
        areaStyle:
          detail || (m.region === "US" && m.group !== 3)
            ? {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: color + (detail ? "42" : "24") },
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
    const start = Math.min(
      ...lines.map((l) => l.data[0]?.[0] ?? Infinity),
      Date.now() - 30 * 86400000,
    );
    const short = Date.now() - start < 180 * 86400000;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || !el.current?.matches(":hover")) return;
      const tip = el.current.querySelector<HTMLElement>(".chart-tooltip");
      if (
        tip &&
        getComputedStyle(tip).visibility === "visible" &&
        tip.style.opacity !== "0"
      ) {
        event.preventDefault();
        chart.dispatchAction({ type: "hideTip" });
      }
    }
    document.addEventListener("keydown", dismiss);
    chart.setOption({
      animation: false,
      useUTC: true,
      grid: {
        top: 13,
        bottom: 28,
        left: 12,
        right: 13,
        outerBoundsMode: "same",
      },
      textStyle: { fontFamily: "Inter Variable, sans-serif", color: muted },
      tooltip: {
        trigger: "axis",
        className: "chart-tooltip",
        confine: true,
        enterable: true,
        hideDelay: 180,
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
        min: Math.max(since(years), start),
        max: Date.now(),
        axisLine: { show: false },
        axisTick: { show: false },
        splitNumber: el.current.clientWidth < 550 ? 4 : 8,
        axisLabel: {
          hideOverlap: true,
          showMinLabel: false,
          color: muted,
          margin: 13,
          fontSize: 12,
          formatter: (t: number) => {
            const d = new Date(t);
            if (short) return period(d.toISOString().slice(0, 10));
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
        scale:
          detail ||
          unit !== "%" ||
          series[0].group === 4 ||
          series.some(isAuction),
        splitNumber: 5,
        axisLabel: {
          fontSize: 12,
          margin: 11,
          color: muted,
          formatter: (v: number) =>
            v + (unit === "%" ? "%" : unit === "bp" ? "bp" : ""),
        },
        splitLine: { lineStyle: { color: grid, type: [4, 4] } },
      },
      series: lines,
    });
    const obs = new ResizeObserver(() => {
      const node = el.current;
      if (
        node &&
        (node.clientWidth !== chart.getWidth() ||
          node.clientHeight !== chart.getHeight())
      ) {
        chart.resize();
      }
    });
    obs.observe(el.current);
    return () => {
      document.removeEventListener("keydown", dismiss);
      obs.disconnect();
      chart.dispose();
    };
  }, [series, years, detail, empty, theme, definition]);
  return empty ? (
    <div className="empty chart">所选时段暂无数据</div>
  ) : (
    <div
      ref={el}
      className="chart"
      role="img"
      aria-label={
        series.map((m) => countries[m.region].name + m.name).join("、") +
        "近" +
        years +
        "年趋势"
      }
    />
  );
}
