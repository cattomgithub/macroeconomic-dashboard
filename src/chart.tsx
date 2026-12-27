import { lazy, memo, Suspense, useId, type ComponentProps } from "react";
import { area, curveLinear, curveStepAfter } from "d3-shape";
import { points, policyStep, since, type Metric } from "./data";

const TrendChart = lazy(() => import("./TrendChart"));

export function Chart(props: ComponentProps<typeof TrendChart>) {
  return (
    <Suspense
      fallback={
        <div className="chart empty" role="status">
          正在绘制图表…
        </div>
      }
    >
      <TrendChart {...props} />
    </Suspense>
  );
}

export const Spark = memo(function Spark({
  m,
  years = 5,
}: {
  m: Metric;
  years?: number;
}) {
  const id = useId();
  const pts = points(m, years);
  if (!pts.length) return <span className="spark" aria-hidden />;
  const nums = pts.map((p) => p[1]).filter((v): v is number => v !== null);
  const min = Math.min(...nums),
    diff = Math.max(...nums) - min;
  const left = Math.max(
      since(years),
      Math.min(pts[0][0], Date.now() - 30 * 86400000),
    ),
    w = Date.now() - left;
  const color = "var(--" + m.region + ")";
  const x = ([t]: (typeof pts)[number]) => ((t - left) * 128) / w;
  const y = ([, v]: (typeof pts)[number]) =>
    diff && v != null ? 28 - ((v - min) / diff) * 24 : 16;
  const fill = area<(typeof pts)[number]>()
    .defined(([, v]) => v != null)
    .x(x)
    .y0(32)
    .y1(y)
    .curve(policyStep(m) ? curveStepAfter : curveLinear);
  const stroke = fill.lineY1();
  const latest = pts.at(-1)!;
  return (
    <svg
      className="spark"
      viewBox="0 0 130 32"
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".22" />
          <stop offset="1" stopColor={color} stopOpacity=".015" />
        </linearGradient>
      </defs>
      <path d={fill(pts) ?? undefined} fill={`url(#${id})`} />
      <path
        d={stroke(pts) ?? undefined}
        stroke={color}
        fill="none"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={x(latest)} cy={y(latest)} r="2.1" fill={color} />
    </svg>
  );
});
