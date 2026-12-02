import type { TrendDay } from "@/lib/trend";

const WIDTH = 960;
const HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 28, left: 28 };

/** Grouped bars for created and resolved tickets per day. Plain SVG, no chart library. */
export function TrendChart({ days }: { days: TrendDay[] }) {
  const max = Math.max(1, ...days.flatMap((d) => [d.created, d.resolved]));
  // Round the axis up to a tidy number so the gridlines are whole tickets.
  const top = max <= 4 ? max : Math.ceil(max / 4) * 4;
  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const slot = innerW / days.length;
  const barW = Math.min(14, (slot - 6) / 2);
  const y = (value: number) => PAD.top + innerH - (value / top) * innerH;
  const ticks = top <= 4 ? Array.from({ length: top + 1 }, (_, i) => i) : [0, 1, 2, 3, 4].map((i) => (top / 4) * i);

  const totalCreated = days.reduce((sum, d) => sum + d.created, 0);
  const totalResolved = days.reduce((sum, d) => sum + d.resolved, 0);

  return (
    <figure>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Tickets per day over the last ${days.length} days: ${totalCreated} created and ${totalResolved} resolved.`}
        className="h-auto w-full"
        data-testid="trend-chart"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(t)} y2={y(t)} className="stroke-slate-100" />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end" className="fill-slate-400 text-[10px]">
              {t}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = PAD.left + i * slot + slot / 2;
          return (
            <g key={d.date}>
              <rect x={x - barW - 1} y={y(d.created)} width={barW} height={y(0) - y(d.created)} rx={2} className="fill-indigo-500">
                <title>{`${d.label}: ${d.created} created`}</title>
              </rect>
              <rect x={x + 1} y={y(d.resolved)} width={barW} height={y(0) - y(d.resolved)} rx={2} className="fill-emerald-500">
                <title>{`${d.label}: ${d.resolved} resolved`}</title>
              </rect>
              {(days.length - 1 - i) % 2 === 0 ? (
                <text x={x} y={HEIGHT - 8} textAnchor="middle" className="fill-slate-400 text-[10px]">
                  {d.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex items-center gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-indigo-500" /> Created
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Resolved
        </span>
      </figcaption>
      <table className="sr-only">
        <caption>Tickets created and resolved per day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Created</th>
            <th scope="col">Resolved</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date}>
              <th scope="row">{d.label}</th>
              <td>{d.created}</td>
              <td>{d.resolved}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
