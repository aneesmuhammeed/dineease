"use client";

import { useEffect, useRef, useState } from "react";

/** Width of the container, so SVG text stays 1:1 instead of scaling with the viewBox. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW(Math.max(240, Math.floor(el.clientWidth)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

export type Series = { name: string; color: string; values: (number | null)[] };

export function LineChart({
  labels,
  series,
  height = 210,
  fmt = (n: number) => String(Math.round(n * 10) / 10),
  max: maxProp,
  area = true,
  label,
}: {
  labels: string[];
  series: Series[];
  height?: number;
  fmt?: (n: number) => string;
  max?: number;
  area?: boolean;
  label: string;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const ml = 42, mr = 10, mt = 10, mb = 24;
  const H = height;
  const pw = W - ml - mr;
  const ph = H - mt - mb;
  const n = labels.length;

  const dataMax = Math.max(0, ...series.flatMap((s) => s.values.filter((v): v is number => v != null)));
  const max = maxProp ?? niceMax(dataMax);
  const x = (i: number) => (n <= 1 ? ml + pw / 2 : ml + (i * pw) / (n - 1));
  const y = (v: number) => mt + ph - (Math.min(v, max) / max) * ph;

  const line = (vals: (number | null)[]) => {
    let d = "";
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
      pen = true;
    });
    return d;
  };

  const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 80))));
  const ticks = [0, max / 2, max];

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = n <= 1 ? 0 : Math.round(((e.clientX - r.left - ml) / pw) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  }

  return (
    <div className="chart" ref={ref} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <svg width={W} height={H} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={ml} x2={W - mr} y1={y(t)} y2={y(t)} className="grid-line" />
            <text x={ml - 8} y={y(t) + 4} textAnchor="end" className="axis">
              {fmt(t)}
            </text>
          </g>
        ))}
        {area &&
          series.map(
            (s) =>
              !s.values.some((v) => v == null) &&
              n > 1 && (
                <path
                  key={s.name + "a"}
                  d={`${line(s.values)}L${x(n - 1)} ${y(0)} L${x(0)} ${y(0)} Z`}
                  style={{ fill: s.color, opacity: 0.12 }}
                />
              ),
          )}
        {series.map((s) => (
          <path key={s.name} d={line(s.values)} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: s.color }} />
        ))}
        {n <= 14 &&
          series.map((s) =>
            s.values.map((v, i) => (v == null ? null : <circle key={s.name + i} cx={x(i)} cy={y(v)} r={3} style={{ fill: s.color }} />)),
          )}
        {labels.map((l, i) =>
          i % step === 0 ? (
            <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : "middle"} className="axis">
              {l}
            </text>
          ) : null,
        )}
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={mt} y2={mt + ph} className="hover-line" />
            {series.map((s) => {
              const v = s.values[hover];
              return v == null ? null : <circle key={s.name} cx={x(hover)} cy={y(v)} r={4.5} strokeWidth={2} style={{ fill: "var(--surface)", stroke: s.color }} />;
            })}
          </g>
        )}
      </svg>
      {hover != null && (
        <div className="tip" style={{ left: Math.min(Math.max(x(hover), 74), W - 74) }}>
          <b>{labels[hover]}</b>
          {series.map((s) => (
            <div key={s.name} className="tip-row">
              <i className="dot" style={{ color: s.color }} />
              <span>{s.name}</span>
              <span className="num">{s.values[hover] == null ? "—" : fmt(s.values[hover] as number)}</span>
            </div>
          ))}
        </div>
      )}
      {series.length > 1 && (
        <div className="legend">
          {series.map((s) => (
            <span key={s.name}>
              <i className="dot" style={{ color: s.color }} /> {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function VBars({
  items,
  labelEvery = 1,
  height = 150,
}: {
  items: { label: string; value: number; tip?: string }[];
  labelEvery?: number;
  height?: number;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const top = Math.max(...items.map((i) => i.value));
  const showValues = items.length <= 12;
  return (
    <div className="vbars" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`, height }}>
      {items.map((it, i) => (
        <div className="vb" key={it.label + i} title={it.tip ?? `${it.label}: ${it.value}`}>
          <span className="vb-n num">{showValues && it.value > 0 ? it.value : ""}</span>
          <div className="vb-track">
            <div className="vb-bar" style={{ height: `${(it.value / max) * 100}%`, opacity: it.value === top && top > 0 ? 1 : 0.55 }} />
          </div>
          <span className="vb-l">{i % labelEvery === 0 ? it.label : ""}</span>
        </div>
      ))}
    </div>
  );
}

export function HBars({
  items,
  total,
  empty = "No data yet",
}: {
  items: { label: string; value: number; note?: string }[];
  /** Scale bars against this instead of the largest item (e.g. funnel against 100%). */
  total?: number;
  empty?: string;
}) {
  if (items.length === 0) return <div className="muted small">{empty}</div>;
  const max = total ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="hbars">
      {items.map((it) => (
        <div className="hb" key={it.label}>
          <div className="hb-l" title={it.label}>
            {it.label}
          </div>
          <div className="hb-t">
            <div className="hb-f" style={{ width: `${Math.max(it.value > 0 ? 2 : 0, (it.value / max) * 100)}%` }} />
          </div>
          <div className="hb-v num">
            {it.value}
            {it.note && <span className="muted"> {it.note}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
