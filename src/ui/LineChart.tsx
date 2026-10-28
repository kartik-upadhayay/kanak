// A plain SVG line chart: one y axis, hairline grid, 2 px lines, ringed end dots with direct labels, and a
// crosshair that snaps to the nearest day and lists every series (pointer or arrow keys).
import { useLayoutEffect, useRef, useState } from "react";

export interface Series {
  key: string;
  label: string;
  color: string;
  values: number[];
}

interface Props {
  title: string;
  series: Series[];
  xLabel: (i: number) => string;
  xTicks: number[];
  marker?: { index: number; label: string };
  format: (v: number) => string;
  height?: number;
}

const PAD = { left: 56, right: 132, top: 16, bottom: 30 };

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}
const compact = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}K` : String(v));

export function LineChart({ title, series, xLabel, xTicks, marker, format, height = 280 }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.round(e!.contentRect.width))));
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);

  const n = series[0]?.values.length ?? 0;
  const max = niceMax(Math.max(...series.flatMap((s) => s.values)));
  // On a phone there is no room for end labels; the legend and the tooltip carry the series instead.
  const narrow = width < 560;
  const padRight = narrow ? 24 : PAD.right;
  const iw = width - PAD.left - padRight;
  const ih = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (i / Math.max(1, n - 1)) * iw;
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const last = marker?.index ?? n - 1;

  const pick = (clientX: number) => {
    const r = wrap.current!.getBoundingClientRect();
    const i = Math.round(((clientX - r.left - PAD.left) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  // End labels at the marker, pushed apart only if they would overlap.
  const ends = series.map((s) => ({ s, y: y(s.values[last] ?? 0) })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k++) if (ends[k]!.y - ends[k - 1]!.y < 30) ends[k]!.y = ends[k - 1]!.y + 30;

  return (
    <div className="chart" ref={wrap}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={title}
        tabIndex={0}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onFocus={() => setHover(last)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? last) - 1));
          if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? last) + 1));
        }}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + iw} y1={y(v)} y2={y(v)} className="chart-grid" />
            <text x={PAD.left - 8} y={y(v)} className="chart-tick" textAnchor="end" dominantBaseline="middle">
              {compact(v)}
            </text>
          </g>
        ))}
        {xTicks.map((i) => (
          <text key={i} x={x(i)} y={height - 8} className="chart-tick" textAnchor="middle">
            {xLabel(i)}
          </text>
        ))}
        {marker && (
          <g>
            <line x1={x(marker.index)} x2={x(marker.index)} y1={PAD.top} y2={PAD.top + ih} className="chart-marker" />
            {/* The end labels sit right of the marker, so its date goes on the left. */}
            <text x={x(marker.index) - 6} y={PAD.top + 10} className="chart-tick" textAnchor="end">
              {marker.label}
            </text>
          </g>
        )}
        {series.map((s) => (
          <polyline
            key={s.key}
            points={s.values.slice(0, last + 1).map((v, i) => `${x(i)},${y(v)}`).join(" ")}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {series.map((s) => (
          <circle key={s.key} cx={x(last)} cy={y(s.values[last] ?? 0)} r={4.5} fill={s.color} className="chart-dot" />
        ))}
        {!narrow && ends.map(({ s, y: ly }) => (
          <g key={s.key}>
            <line x1={x(last) + 10} x2={x(last) + 22} y1={ly} y2={ly} stroke={s.color} strokeWidth={2} />
            <text x={x(last) + 28} y={ly - 6} className="chart-end-value">
              {format(s.values[last] ?? 0)}
            </text>
            <text x={x(last) + 28} y={ly + 10} className="chart-end-label">
              {s.label}
            </text>
          </g>
        ))}
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + ih} className="chart-crosshair" />
        )}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: Math.max(0, Math.min(x(hover) + 12, width - 200)), top: PAD.top }} role="status">
          <p className="chart-tip-date">{xLabel(hover)}</p>
          {series.map((s) => (
            <p key={s.key} className="chart-tip-row">
              <span className="chart-tip-key" style={{ background: s.color }} aria-hidden />
              <strong className="num">{format(s.values[hover] ?? 0)}</strong>
              <span>{s.label}</span>
            </p>
          ))}
        </div>
      )}
      <ul className="chart-legend">
        {series.map((s) => (
          <li key={s.key}>
            <span className="chart-tip-key" style={{ background: s.color }} aria-hidden />
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
