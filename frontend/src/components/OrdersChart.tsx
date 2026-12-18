import { useEffect, useRef, useState } from "react";
import { money } from "../api";

export type Day = { day: string; orders: number; revenue: string };

const H = 220, PAD_L = 28, PAD_B = 22, PAD_T = 10;

/** Orders per day as gradient bars (one series, so no legend). Hover shows orders + revenue;
 *  a visually hidden table gives the same data to screen readers. */
export default function OrdersChart({ data }: { data: Day[] }) {
  const [hover, setHover] = useState<number | null>(null);
  // Draw at the real width so labels aren't stretched or squashed.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const max = Math.max(1, ...data.map((d) => d.orders));
  const step = max <= 4 ? 1 : Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step;
  const plotW = W - PAD_L, plotH = H - PAD_T - PAD_B;
  const slot = plotW / data.length;
  const barW = Math.max(6, Math.min(30, slot - 8));
  const labelEvery = slot < 30 ? 4 : 2; // phones: fewer dates so they don't collide
  const y = (v: number) => PAD_T + plotH - (v / top) * plotH;
  const label = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const h = hover !== null ? data[hover] : null;

  return (
    <div className="chart" ref={box} onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Orders per day over the last 14 days">
        <defs>
          <linearGradient id="orders-bar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3d9a7c" />
            <stop offset="1" stopColor="#1e4d3f" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD_L} x2={W} y1={y(t)} y2={y(t)} className={`grid ${t === 0 ? "base" : ""}`} />
            <text x={PAD_L - 8} y={y(t) + 4} className="axis" textAnchor="end">{t}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = PAD_L + slot * i + slot / 2;
          const bh = d.orders ? Math.max(3, (d.orders / top) * plotH) : 0;
          const r = Math.min(6, bh, barW / 2); // rounded top, also on very short bars
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)}>
              {/* hit target is the full column, bigger than the bar */}
              <rect x={cx - slot / 2} y={PAD_T} width={slot} height={plotH} rx={6} className={`col ${hover === i ? "on" : ""}`} />
              {bh > 0 && (
                <path className={`bar ${hover === i ? "on" : ""}`} fill="url(#orders-bar)"
                  d={`M${cx - barW / 2},${y(0)} v${-(bh - r)} q0,${-r} ${r},${-r} h${barW - 2 * r} q${r},0 ${r},${r} v${bh - r} z`} />
              )}
              {(data.length - 1 - i) % labelEvery === 0 && (
                <text x={cx} y={H - 6} className="axis" textAnchor="middle">{label(d.day)}</text>
              )}
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <div className="chart-tip" style={{ left: `clamp(48px, ${((PAD_L + slot * hover + slot / 2) / W) * 100}%, calc(100% - 48px))` }}>
          <b>{label(h.day)}</b>
          <span>{h.orders} order{h.orders === 1 ? "" : "s"}</span>
          <span>{money(h.revenue)}</span>
        </div>
      )}
      <table className="sr-only">
        <caption>Orders and revenue per day</caption>
        <thead><tr><th>Day</th><th>Orders</th><th>Revenue</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.orders}</td><td>{d.revenue}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
