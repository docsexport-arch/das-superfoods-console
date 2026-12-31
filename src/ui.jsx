// Shared building blocks. Every class here resolves to a token in tokens.css.
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { FileSpreadsheet, TriangleAlert, RefreshCw, FileDown, Filter, Columns3, ChevronDown, Plus, Minus, Shrink } from "lucide-react";
import { exportExcel } from "./lib/excel.js";
import { WORLD_SHAPES, WORLD_POINTS, ZOOM_MIN, ZOOM_MAX, AT_REST, settle, zoomedTo, wheelFactor, takesWheel } from "./lib/world-map.js";
import { MAP_WIDTH, MAP_HEIGHT } from "./lib/world-shapes.js";
import { logExport } from "./lib/db.js";

const press = "transition-transform duration-150 ease-emil active:scale-[0.97]";

// 2026-12-19: a card is RAISED — it holds a thing you work on, and carries
// the small shadow that says so. A panel is RECESSED — a table, a read-only
// box, the ground a card stands on — and stays flat. Keeping the two apart
// is most of what separates one section of a page from the next.
export const card = "rounded-xl border border-[var(--line)] bg-[var(--card)] shadow-[var(--shadow-sm)]";
export const panel = "rounded-xl border border-[var(--line)] bg-[var(--panel)]";
export const input = "w-full rounded-lg border border-[var(--line)] bg-[var(--field)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--faint)] focus:border-[var(--accent)] disabled:opacity-50";
export const btn = `rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] shadow-[var(--shadow-sm)] hover:opacity-90 disabled:opacity-40 disabled:shadow-none ${press}`;
export const btnGhost = `rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent-line)] hover:bg-[var(--accent-soft)] disabled:opacity-40 ${press}`;
export const th = "bg-[var(--accent-soft)] px-4 py-3 text-left text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--muted)]";
export const td = "px-4 py-3 text-sm";
export const tdNum = "px-4 py-3 text-sm text-right font-num tabular-nums";
export const label = "block text-sm font-medium text-[var(--text)] mb-2";
export const errText = "text-sm text-[var(--status-danger)]";

export function Field({ label: labelText, children, className = "", hint }) {
  return (
    <label className={"block " + className}>
      <span className={label + " flex items-center gap-1.5"}>
        <span>{labelText}</span>
        {hint && <PageNote text={hint} name="What this box is for" small />}
      </span>
      {children}
    </label>
  );
}

/* A panel's heading, with what the panel is for behind the same mark
   (decisions/065). Anything passed as children sits at the right of the
   row — the "Use the party's term" sort of link. */
/* 2026-12-19: a block heading used to be set at the same size and weight as
   a field label, so a page of them read as one undivided wall. It now has a
   voice of its own — a shade larger, a weight heavier, and the house
   terracotta ticked beside it — which is what makes the sections of a page
   read as sections. Section (below) is the same idea with a rule above it,
   for a form long enough to need the stronger break. */
export function PanelHead({ title, note, children, className = "mb-3" }) {
  return (
    <div className={"flex items-center justify-between gap-3 " + className}>
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="h-3.5 w-[3px] shrink-0 rounded-full bg-[var(--accent)]" />
        <p className="text-[15px] font-semibold tracking-tight">{title}</p>
        {note && <PageNote text={note} name="What this is for" small />}
      </span>
      {children}
    </div>
  );
}

/* One part of a long form. A party has thirty-odd boxes on it, and thirty
   boxes in one grid read as thirty boxes — the eye has nowhere to rest and no
   way to tell where the buyer ends and the consignee begins. A section gives
   each group of boxes a heading and a rule above it, so the form reads as the
   handful of things it actually is: who buys, who receives, who else is on the
   paper, on what terms.

   The first section carries no rule, because there is nothing above it to
   divide it from. */
export function Section({ title, note, children, first = false, action }) {
  return (
    <section className={first ? "mb-5" : "mb-5 mt-6 border-t border-[var(--line)] pt-6"}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          {/* A heading has to outrank the labels under it, and a box's label is
              already text-sm font-medium — so a section's name is larger and
              heavier, or the eye reads thirty-one labels instead of six
              groups. The terracotta rule beside it is the house accent: the
              eye finds where a group starts before it reads a word. */}
          <span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-[var(--accent)]" />
          <h3 className="text-base font-semibold tracking-tight">{title}</h3>
          {note && <PageNote text={note} name="What this is for" small />}
        </span>
        {action}
      </div>
      {children}
    </section>
  );
}

/* A band of boxes inside a card: a quiet name, and a hairline above it to
   part it from the band before. A product line carries twenty-two boxes, and
   twenty-two boxes in one grid is the same wall a party was before Section
   broke it up — so the line is read in bands too: what it is called, how it is
   packed, what the box weighs, where it sits in the range, what the jar is. */
export function Band({ title, children, first = false }) {
  return (
    <div className={first ? "" : "mt-5 border-t border-[var(--line)] pt-4"}>
      <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--faint)]">{title}</p>
      <div className="grid gap-x-4 gap-y-4 md:grid-cols-12">{children}</div>
    </div>
  );
}

export function Chip({ children, tone = "neutral" }) {
  const tones = {
    neutral: "border-[var(--line)] text-[var(--muted)]",
    accent: "border-[var(--accent)]/40 text-[var(--accent)]",
    ok: "border-[var(--status-ok)]/40 text-[var(--status-ok)]",
    warn: "border-[var(--status-warn)]/40 text-[var(--status-warn)]",
    off: "border-[var(--line)] text-[var(--faint)]",
  };
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] ${tones[tone]}`}>{children}</span>;
}

/* What a page is for, folded behind a round "!" beside its heading
   (decisions/056). The page itself carries the title alone; the note opens on
   hover or on focus, and a click pins it open while it is read. It shuts on a
   second click, on Escape, or on a click anywhere else. */
export function PageNote({ text, name = "What this page is for", small = false }) {
  const id = useId();
  const wrap = useRef(null);
  const [showing, setShowing] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = showing || pinned;

  useEffect(() => {
    if (!pinned) return undefined;
    const away = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setPinned(false); };
    const esc = (e) => { if (e.key === "Escape") setPinned(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [pinned]);

  return (
    <span ref={wrap} className="relative inline-flex"
      onMouseEnter={() => setShowing(true)} onMouseLeave={() => setShowing(false)}>
      <button type="button" aria-expanded={open} aria-controls={id}
        onFocus={() => setShowing(true)} onBlur={() => setShowing(false)}
        onClick={(e) => { e.preventDefault(); setPinned((v) => !v); }}
        className={`flex items-center justify-center rounded-full border border-[var(--line)] font-medium leading-none text-[var(--muted)] hover:border-[var(--muted)] hover:text-[var(--text)] ${small ? "h-[18px] w-[18px] text-[11px]" : "h-6 w-6 text-xs"} ${press}`}>
        <span aria-hidden="true">!</span>
        <span className="sr-only">{name}</span>
      </button>
      <span id={id} role="note"
        className={`absolute left-0 top-full z-30 mt-2 ${small ? "w-72" : "w-80"} rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 text-sm leading-relaxed text-[var(--muted)] shadow-lg ${open ? "" : "hidden"}`}>
        {text}
      </span>
    </span>
  );
}

/* The editorial head (2026-12-19). The headline is the serif, large; under
   it one plain sentence saying what is actually on the page — "9 invoices
   raised · 3 proformas waiting to be invoiced." A page that opens with a
   label alone makes the reader work out the state from the table. */
export function PageHead({ title, blurb, line }) {
  return (
    <div className="mb-8">
      <div className="flex items-center gap-2.5">
        <h1 className="font-display text-[2rem] leading-[1.15] tracking-tight text-[var(--text)]">{title}</h1>
        {blurb && <PageNote text={blurb} />}
      </div>
      {line && <p className="mt-2 text-sm text-[var(--muted)]">{line}</p>}
    </div>
  );
}

/* The figures beside the headline: label above, number below, on the warm
   panel with no border — they are a reading, not a card to click. Numbers
   take the mono face so columns of them line up. */
export function Figures({ items }) {
  if (!items || items.length === 0) return null;
  return (
    <div className={"mb-7 grid gap-3 sm:grid-cols-2 "
      + (items.length % 4 === 0 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
      {items.map((f) => (
        <div key={f.label} className="rounded-xl bg-[var(--panel)] px-4 py-3">
          {/* A tile may bring its own insides — see BrandSplit, which is two
              tiles' worth of figure in one box. Everything else keeps the
              label / figure / note shape. */}
          {f.body ? f.body : <>
          <p className="text-xs text-[var(--muted)]">{f.label}</p>
          <p className="mt-1 font-num text-xl tracking-tight text-[var(--text)]">{f.value}</p>
          {f.note ? <p className="mt-0.5 text-xs text-[var(--faint)]">{f.note}</p> : null}
          </>}
        </div>
      ))}
    </div>
  );
}

/* TWO HALVES IN ONE TILE (2026-12-31). The owner drew it: the brand name
   over its own percentage over its own money, twice, with a rule down the
   middle — not one heading and a pair of bare figures.

   Each half is read as a column, so nobody has to work out which money
   belongs to which share. The rule runs the full height of both columns,
   which is what makes them read as two things rather than one row. */
export function BrandSplit({ sides = [] }) {
  return (
    <div className="grid grid-cols-2">
      {sides.map((s, i) => (
        <div key={s.name}
          className={i === 0 ? "pr-4" : "border-l border-[var(--rule)] pl-4"}>
          <p className="truncate text-xs text-[var(--muted)]" title={s.name}>{s.name}</p>
          <p className="mt-1 font-num text-xl tracking-tight text-[var(--text)]">{s.share}</p>
          <p className="mt-0.5 truncate text-xs text-[var(--faint)]" title={s.money}>{s.money}</p>
        </div>
      ))}
    </div>
  );
}

/* A month-by-month column chart of one buyer's shipped value.
   One series, so one hue and no legend — the heading says what is plotted.
   Columns are capped at 24px and never fill their slot, the data-end is
   rounded and the baseline is square, neighbours are kept apart by a gap in
   the surface colour rather than by a stroke, and the gridlines are hairline
   and recessive. Only the biggest month and the newest carry a printed
   figure; every month carries its own on hover, and the invoice list under
   the chart is the table view, so no value is locked inside the picture. */
/* BOTH CURRENCIES IN ONE COLUMN (2026-12-31). The owner: "in analytics
   part can we show both INR and USD in single graph. I want to merge it,
   no need to shows in different."

   The merge happens before the chart: every line is read in one currency
   first, so a column is a true total and the segments only say where it
   came from. The alternative — a rupee scale on one side and a dollar
   scale on the other — is the one chart mistake worth naming, because
   either series can be slid until it tells whatever story was wanted.

   With one currency on the desk nothing changes: one colour, no legend,
   exactly the chart that was here before. */
export function MonthBars({ months, currency, money, billed = [] }) {
  const data = months || [];
  if (data.length === 0) return null;
  // Only a desk that bills in more than one currency gets stacked columns.
  const kinds = billed.length > 1 ? billed : [];
  // Drawn at roughly the width it is shown at, so the 24px cap on a column
  // is 24 real pixels rather than 24 units stretched to twice that.
  const W = 1100, H = 300, padL = 56, padR = 8, padT = 26, padB = 30;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const peak = Math.max(...data.map((m) => m.value), 0);
  const top = niceTop(peak);
  const band = plotW / data.length;
  const barW = Math.min(24, Math.max(4, band - 6));
  const y = (v) => padT + plotH - (top === 0 ? 0 : (v / top) * plotH);
  const biggest = data.reduce((best, m, i) => (m.value > data[best].value ? i : best), 0);
  const newest = data.length - 1;
  const shown = new Set([biggest, newest].filter((i) => data[i].value > 0));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
      aria-label={`Shipped value by month, ${data[0].label} ${data[0].year} to ${data[newest].label} ${data[newest].year}`}>
      {[0, top].map((v) => (
        <g key={v}>
          <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
          <text x={padL - 10} y={y(v) + 4} textAnchor="end" className="fill-[var(--muted)] text-[11px]">{compact(v)}</text>
        </g>
      ))}
      {data.map((m, i) => {
        const x = padL + i * band + (band - barW) / 2;
        const h = Math.max(0, padT + plotH - y(m.value));
        /* Stacked from the baseline up, in the fixed order of the legend.
           A 2px gap of the surface between segments keeps two colours from
           reading as one block; only the topmost segment is rounded,
           because the rounding marks where the column ENDS. */
        const seg = [];
        if (kinds.length > 0) {
          let base = padT + plotH;
          const live = kinds.filter((c) => (m.parts || {})[c] > 0);
          live.forEach((c, n) => {
            const v = m.parts[c];
            const tall = (v / (top || 1)) * plotH;
            const gap = n === live.length - 1 ? 0 : 2;
            const hh = Math.max(0, tall - gap);
            const topY = base - tall;
            if (hh > 0) {
              seg.push({ c, v, x, y: topY + gap, h: hh, last: n === live.length - 1 });
            }
            base = topY;
          });
        }
        return (
          <g key={m.key}>
            {kinds.length === 0 && h > 0 && (
              <path d={roundedTop(x, y(m.value), barW, h, 4)} fill="var(--accent)">
                <title>{`${m.label} ${m.year}: ${money(m.value, currency)}`}</title>
              </path>
            )}
            {seg.map((g, n) => (
              g.last
                ? (
                  <path key={g.c} d={roundedTop(g.x, g.y, barW, g.h, 4)} fill={seriesColour(kinds.indexOf(g.c))}>
                    <title>{`${m.label} ${m.year} · billed in ${g.c}: ${money(g.v, currency)}`}</title>
                  </path>
                )
                : (
                  <rect key={g.c} x={g.x} y={g.y} width={barW} height={g.h} fill={seriesColour(kinds.indexOf(g.c))}>
                    <title>{`${m.label} ${m.year} · billed in ${g.c}: ${money(g.v, currency)}`}</title>
                  </rect>
                )
            ))}
            {shown.has(i) && (
              <text x={x + barW / 2} y={y(m.value) - 8} textAnchor="middle" className="fill-[var(--text)] text-[11px]">{compact(m.value)}</text>
            )}
            <text x={x + barW / 2} y={H - 9} textAnchor="middle" className="fill-[var(--muted)] text-[11px]">{m.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

/* Which colour is which currency, in writing. Shown only where there are
   two to tell apart — one series never needs a legend, and the figures are
   all in the table underneath whatever the colours do. */
export function BilledKey({ billed = [], reading = "" }) {
  if (billed.length < 2) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
      {billed.map((c, i) => (
        <span key={c} className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: seriesColour(i) }} />
          {c === reading ? `Billed in ${c}` : `Billed in ${c}, converted`}
        </span>
      ))}
      <span className="text-xs text-[var(--faint)]">{`One column, one total, read in ${reading}`}</span>
    </div>
  );
}

/* A column with a rounded data-end and a square baseline. */
function roundedTop(x, yTop, w, h, r) {
  const k = Math.min(r, h, w / 2);
  return `M ${x} ${yTop + h} L ${x} ${yTop + k} Q ${x} ${yTop} ${x + k} ${yTop}`
    + ` L ${x + w - k} ${yTop} Q ${x + w} ${yTop} ${x + w} ${yTop + k}`
    + ` L ${x + w} ${yTop + h} Z`;
}

// Axis ticks land on round numbers; full under 10,000, compact above it.
function niceTop(peak) {
  if (peak <= 0) return 0;
  const mag = Math.pow(10, Math.floor(Math.log10(peak)));
  for (const step of [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10]) {
    if (peak <= step * mag) return step * mag;
  }
  return 10 * mag;
}
function compact(v) {
  if (v === 0) return "0";
  if (v >= 1e6) return `${Math.round(v / 1e5) / 10}M`;
  if (v >= 1e4) return `${Math.round(v / 1e2) / 10}K`;
  return Math.round(v).toLocaleString("en-IN");
}

/* Ranked bars — who is biggest, read down the page (2026-12-21).
   The owner asked for "party wise sales view in pivot or else". Twenty-two
   buyers in a pie cannot be read and cannot be compared; ranked horizontal
   bars answer "who is biggest" at a glance, name every row in words beside
   its bar, and stay readable however many rows there are.

   One series, so one colour and no legend. Each row is named and valued in
   text, so the colour carries no meaning the reader could miss, and a bar
   is never the only way to read the number. */
export function RankedBars({ rows, money, currency, max = 10, nameWidth = 230, width = 1100 }) {
  const data = (rows || []).filter((r) => r.value > 0);
  if (data.length === 0) return null;
  const shown = data.slice(0, max);
  const rowH = 34, barH = 20, padT = 4, padR = 96;
  const W = width, H = padT + shown.length * rowH;
  const plotW = W - nameWidth - padR;
  const peak = Math.max(...shown.map((r) => r.value));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
      aria-label={`Ranked by value, ${shown[0].label} highest at ${money(shown[0].value, currency)}`}>
      {shown.map((r, i) => {
        const y = padT + i * rowH;
        const w = peak === 0 ? 0 : Math.max(2, (r.value / peak) * plotW);
        return (
          <g key={r.key}>
            <text x={nameWidth - 12} y={y + barH / 2 + 4} textAnchor="end"
              className="fill-[var(--text)] text-[12px]">{cut(r.label, 34)}</text>
            <path d={roundedEnd(nameWidth, y + (rowH - barH) / 2, w, barH, 4)} fill="var(--series-1)">
              <title>{`${r.label}: ${money(r.value, currency)}`}</title>
            </path>
            <text x={nameWidth + w + 10} y={y + barH / 2 + 4}
              className="fill-[var(--muted)] text-[11px] font-num tabular-nums">{compact(r.value)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/* A bar with a rounded data-end and a square baseline, lying down. */
function roundedEnd(x, y, w, h, r) {
  const k = Math.min(r, w, h / 2);
  return `M ${x} ${y} L ${x + w - k} ${y} Q ${x + w} ${y} ${x + w} ${y + k}`
    + ` L ${x + w} ${y + h - k} Q ${x + w} ${y + h} ${x + w - k} ${y + h} L ${x} ${y + h} Z`;
}

function cut(s, n) {
  const v = String(s || "");
  return v.length > n ? `${v.slice(0, n - 1)}…` : v;
}

/* Pintola against everything else, in one bar (2026-12-21).
   The owner's point 5: "in export we are doing both 1) private label
   2) Pintola brand - so something like that sale data". Two parts of one
   whole, so one bar split in two rather than two bars side by side — the
   question is what share, and a split bar answers it without arithmetic.
   Both parts are named and given their figure and share in words; the 2px
   gap keeps the join visible where colour alone would not be. */
export function SplitBar({ left, right, money, currency }) {
  const total = left.value + right.value;
  if (total <= 0) return null;
  const pct = (v) => (v / total) * 100;
  return (
    <div>
      <div className="flex h-7 w-full gap-[2px] overflow-hidden rounded-lg">
        <div className="h-full rounded-l-lg bg-[var(--series-1)]" style={{ width: `${pct(left.value)}%` }}
          title={`${left.label}: ${money(left.value, currency)}`} />
        <div className="h-full rounded-r-lg bg-[var(--series-2)]" style={{ width: `${pct(right.value)}%` }}
          title={`${right.label}: ${money(right.value, currency)}`} />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {[left, right].map((side, i) => (
          <div key={side.label} className="flex items-start gap-2">
            <span className={"mt-[5px] h-2.5 w-2.5 shrink-0 rounded-sm " + (i === 0 ? "bg-[var(--series-1)]" : "bg-[var(--series-2)]")} />
            <div>
              <p className="text-sm text-[var(--text)]">{side.label}</p>
              <p className="font-num tabular-nums text-sm text-[var(--text)]">{money(side.value, currency)}</p>
              <p className="text-xs text-[var(--muted)]">{`${Math.round(pct(side.value) * 10) / 10}% of the total${side.note ? ` · ${side.note}` : ""}`}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}


/* The three series colours, in fixed order and never cycled (2026-12-21).
   Checked with the validator rather than eyeballed: on paper white all five
   checks pass, worst colour-blind pair ΔE 11.2. A fourth slot was tried and
   FAILED on the dark surface, so three is the ceiling — a fourth thing on a
   chart folds into Other in grey, which is also what keeps a chart
   readable. Every series is named in writing too, so identity never rests
   on colour alone. */
const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
export const seriesColour = (i) => (i < SERIES.length ? SERIES[i] : "var(--series-rest)");

/* A ring, for two or three parts of one whole — the desk split, or Pintola
   against private label. Never for a ranked list: twenty-two buyers in a
   ring cannot be compared, which is what RankedBars is for. The hole
   carries the total, so the one figure everybody wants is not left to be
   added up from the parts. */
export function Donut({ parts, total, totalLabel, money, currency, size = 190 }) {
  const data = (parts || []).filter((p) => p.value > 0);
  if (data.length === 0) return null;
  const sum = data.reduce((s, p) => s + p.value, 0);
  const r = size / 2 - 16, cx = size / 2, cy = size / 2, stroke = 22;
  const circ = 2 * Math.PI * r;
  let at = 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img"
        aria-label={`${totalLabel}: ${data.map((p) => `${p.label} ${Math.round((p.value / sum) * 100)}%`).join(", ")}`}>
        {data.map((p, i) => {
          const frac = p.value / sum;
          // A 2px gap in the surface colour keeps neighbours apart without
          // a stroke, so no part borrows the look of a border.
          const len = Math.max(0, frac * circ - 2);
          const el = (
            <circle key={p.label} cx={cx} cy={cy} r={r} fill="none"
              stroke={p.colour || seriesColour(i)} strokeWidth={stroke}
              strokeDasharray={`${len} ${circ - len}`}
              strokeDashoffset={-at * circ}
              transform={`rotate(-90 ${cx} ${cy})`}>
              <title>{`${p.label}: ${money(p.value, currency)}`}</title>
            </circle>
          );
          at += frac;
          return el;
        })}
        <text x={cx} y={cy - 2} textAnchor="middle" className="fill-[var(--text)] text-[15px] font-medium">{compact(total === undefined ? sum : total)}</text>
        <text x={cx} y={cy + 15} textAnchor="middle" className="fill-[var(--muted)] text-[10px]">{totalLabel}</text>
      </svg>
      <ul className="min-w-[180px] flex-1 space-y-2">
        {data.map((p, i) => (
          <li key={p.label} className="flex items-start gap-2">
            <span className="mt-[5px] h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ background: p.colour || seriesColour(i) }} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-[var(--text)]">{p.label}</p>
              <p className="font-num tabular-nums text-xs text-[var(--muted)]">
                {`${money(p.value, currency)} · ${Math.round((p.value / sum) * 1000) / 10}%`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* The order pipeline, widest at the top. The marketing dashboards the owner
   showed me run impressions down to purchases; the export desk's version of
   the same shape is quotation to proforma to invoice to shipped, and the
   useful number is the same one — where the drop-off is. Each stage carries
   its own count and what share of the stage above it survived, so a stage
   that leaks is visible without arithmetic. */
export function Pipeline({ stages, money, currency }) {
  const data = stages || [];
  if (data.length === 0) return null;
  const top = Math.max(...data.map((s) => s.value), 0);
  return (
    <ol className="space-y-3">
      {data.map((s, i) => {
        const prev = i === 0 ? null : data[i - 1];
        const kept = prev && prev.value > 0 ? Math.round((s.value / prev.value) * 1000) / 10 : null;
        return (
          <li key={s.key}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <p className="text-sm text-[var(--text)]">{`${i + 1}. ${s.label}`}</p>
              <div className="flex items-baseline gap-3">
                <span className="font-num tabular-nums text-sm text-[var(--muted)]">{s.count}</span>
                <span className="font-num tabular-nums text-sm text-[var(--text)]">{s.noValue ? "—" : money(s.value, currency)}</span>
                <span className="w-16 text-right font-num tabular-nums text-xs text-[var(--muted)]">
                  {kept === null ? "—" : `${kept}%`}
                </span>
              </div>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--field)]">
              {!s.noValue && (
                <div className="h-full rounded-full" style={{
                  width: `${top === 0 ? 0 : Math.max(1.5, (s.value / top) * 100)}%`,
                  background: seriesColour(0), opacity: 1 - i * 0.14,
                }} />
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* Two series over the same months — orders taken against invoices raised.
   Both are money in the same currency, so they share ONE axis. A second
   axis would let either line be slid up or down until it told whatever
   story was wanted, which is why this chart never has one. */
export function TwoSeriesTrend({ months, names, money, currency }) {
  const data = months || [];
  if (data.length === 0) return null;
  const W = 1100, H = 300, padL = 56, padR = 12, padT = 24, padB = 30;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const peak = Math.max(...data.flatMap((m) => [m.a, m.b]), 0);
  const top = niceTop(peak);
  const x = (i) => padL + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const y = (v) => padT + plotH - (top === 0 ? 0 : (v / top) * plotH);
  const path = (k) => data.map((m, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(m[k])}`).join(" ");
  const last = data.length - 1;

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-4">
        {[names[0], names[1]].map((n, i) => (
          <span key={n} className="flex items-center gap-2 text-xs text-[var(--muted)]">
            <span className="h-0.5 w-5 rounded-full" style={{ background: seriesColour(i) }} />{n}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
        aria-label={`${names[0]} and ${names[1]} by month, both in ${currency}`}>
        {[0, top].map((v) => (
          <g key={v}>
            <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
            <text x={padL - 10} y={y(v) + 4} textAnchor="end" className="fill-[var(--muted)] text-[11px]">{compact(v)}</text>
          </g>
        ))}
        {["a", "b"].map((k, i) => (
          <path key={k} d={path(k)} fill="none" stroke={seriesColour(i)} strokeWidth="2"
            strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {data.map((m, i) => ["a", "b"].map((k, j) => (
          <circle key={`${m.key}-${k}`} cx={x(i)} cy={y(m[k])} r={i === last ? 4.5 : 3.5}
            fill={seriesColour(j)} stroke="var(--card)" strokeWidth="2">
            <title>{`${m.label} ${m.year} · ${names[j]}: ${money(m[k], currency)}`}</title>
          </circle>
        )))}
        {/* Only the newest point is labelled; every point carries its own on
            hover and the table underneath holds them all. */}
        {["a", "b"].map((k, i) => (data[last][k] > 0 ? (
          <text key={`l${k}`} x={x(last)} y={y(data[last][k]) - 10} textAnchor="end"
            className="fill-[var(--text)] text-[11px]">{compact(data[last][k])}</text>
        ) : null))}
        {data.map((m, i) => (
          <text key={`x${m.key}`} x={x(i)} y={H - 9} textAnchor="middle"
            className="fill-[var(--muted)] text-[11px]">{m.label}</text>
        ))}
      </svg>
    </div>
  );
}

/* How long the open orders have been waiting. The marketing dashboards call
   the same panel cart abandonment — where things stall before they finish.
   On an export desk the thing that stalls is a proforma nobody has shipped,
   and the number worth seeing is how old they are getting. */
export function AgeBars({ buckets, money, currency }) {
  const data = (buckets || []).filter((b) => b.count > 0);
  if (data.length === 0) return null;
  const top = Math.max(...data.map((b) => b.value));
  return (
    <ul className="space-y-3">
      {data.map((b) => (
        <li key={b.key}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <p className="text-sm text-[var(--text)]">{b.label}</p>
            <div className="flex items-baseline gap-3">
              <span className="text-xs text-[var(--muted)]">{b.count === 1 ? "1 order" : `${b.count} orders`}</span>
              <span className="font-num tabular-nums text-sm text-[var(--text)]">{money(b.value, currency)}</span>
            </div>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--field)]">
            <div className="h-full rounded-full"
              style={{ width: `${top === 0 ? 0 : Math.max(1.5, (b.value / top) * 100)}%`, background: b.colour || seriesColour(0) }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* A compact picker that sits in a toolbar rather than filling a row
   (2026-12-21). The owner, on the two full-width dropdowns above the
   Analytics charts: "Align this two thing in right side above table in
   symbol type or something".

   It is a real <select> underneath — a native menu, keyboard and screen
   reader behaviour intact, and on a phone the system's own picker. Only
   the chrome is ours: a leading symbol so the control says what it is
   without a label taking a line of its own, and a width that follows the
   words instead of the container.

   The shared `input` class cannot do this: it carries w-full, which wins
   over a w-auto added after it, so a toolbar control needs its own skin. */
export function Picker({ icon: Icon, label, value, onChange, children, tone = "quiet" }) {
  return (
    <div className="relative inline-flex items-center">
      {Icon ? (
        <Icon aria-hidden="true" className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--muted)]" />
      ) : null}
      <select aria-label={label} value={value} onChange={onChange}
        className={"peer cursor-pointer appearance-none rounded-lg border py-1.5 pr-7 text-sm "
          + (Icon ? "pl-8 " : "pl-3 ")
          + (tone === "loud"
            ? "border-[var(--accent-line)] bg-[var(--accent-soft)] text-[var(--text)] "
            : "border-[var(--line)] bg-[var(--card)] text-[var(--text)] ")
          + "hover:border-[var(--accent-line)] focus:border-[var(--accent)]"}>
        {children}
      </select>
      <ChevronDown aria-hidden="true"
        className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[var(--muted)] peer-hover:text-[var(--text)]" />
    </div>
  );
}

/* The sales map (2026-12-23, zoom and labels 2026-12-24).
   The owner: "i want to add an world map graph, and it shows country wise
   sales, also base on sales it shows color effect, more sale more dark...
   if i put arrow on any country on map showing their sales with country
   name"; then "this draft is not zoomable and zoom out, i want to add this
   thing, and upon zoom, on the bases of space, showing country name in the
   map and all maping other details".

   A choropleth: one hue, five steps. The projection is equirectangular, so
   it answers WHERE and the colour answers HOW MUCH — it is not equal-area
   and the shapes must never be read as sizes. The figures also sit in a
   table underneath, which is what anyone comparing two countries reads.

   ZOOM. Wheel, drag, the buttons, or a double-click. The buttons exist
   because a wheel is not obvious and a trackpad is not everyone's: a
   control nobody can find is not a feature. Everything that must stay
   legible — the borders, the markers, the labels — is divided by the zoom
   so it keeps its size on screen while the countries grow.

   LABELS. A name appears once its country is wide enough on screen to
   hold it, so the map fills in as you go instead of being a wall of text
   at the top. The anchor is the centroid of the country's biggest piece,
   so Norway's name does not land in the sea between its islands.

   POINTING. Because a hover is no use on a phone or to a keyboard, every
   country we sell to is also a button: tab to it and the same card
   appears. The card is cleared by the country's own mouseleave, not the
   frame's — the frame includes the ocean, so hanging it there left the
   last country's figures on screen after the pointer had gone. */
export function WorldMap({ countries, money, currency, height = 460 }) {
  const [at, setAt] = useState(null);
  const [view, setView] = useState(AT_REST);
  /* The wheel listener below is bound once and would otherwise read the
     zoom as it was on that first render. */
  const viewRef = useRef(view);
  viewRef.current = view;
  const boxRef = useRef(null);
  const svgRef = useRef(null);
  const drag = useRef(null);
  const shown = (countries || []).filter((c) => c.place && c.value > 0);
  const byName = new Map(shown.map((c) => [c.place.name, c]));
  const fill = (step) => (step < 0 ? "var(--map-blank)" : `var(--map-${step})`);
  const k = view.k;

  const show = (c, e) => {
    const box = boxRef.current && boxRef.current.getBoundingClientRect();
    if (!box) { setAt({ c, x: 0, y: 0 }); return; }
    const x = e && e.clientX !== undefined ? e.clientX - box.left : box.width / 2;
    const y = e && e.clientY !== undefined ? e.clientY - box.top : box.height / 2;
    setAt({ c, x: Math.min(Math.max(x, 8), Math.max(8, box.width - 8)), y });
  };

  /* Where the pointer is in the map's own units, so a zoom can hold that
     spot still instead of flying off to the corner. */
  const spotAt = (e) => {
    const box = svgRef.current && svgRef.current.getBoundingClientRect();
    if (!box) return null;
    return { x: ((e.clientX - box.left) / box.width) * MAP_WIDTH,
      y: ((e.clientY - box.top) / box.height) * MAP_HEIGHT };
  };

  const zoomBy = (factor, spot) => setView((v) => zoomedTo(v, factor, spot));

  /* The wheel is bound by hand, with passive: false, instead of React's
     onWheel. React attaches wheel at the page root as a PASSIVE listener,
     where preventDefault() is ignored — which is why zooming the map used
     to scroll the whole page away underneath it. Bound to the <svg>, it is
     the map's alone: a wheel anywhere else on the page scrolls as before.
     takesWheel decides whether to claim the turn at all. */
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (!takesWheel(viewRef.current, e.deltaY)) return;
      e.preventDefault();
      zoomBy(wheelFactor(e.deltaY), spotAt(e));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const box = svgRef.current && svgRef.current.getBoundingClientRect();
    if (!box) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, scale: MAP_WIDTH / box.width, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = (e.clientX - d.x) * d.scale, dy = (e.clientY - d.y) * d.scale;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 2) return;
    d.moved = true;
    setAt(null);
    d.x = e.clientX; d.y = e.clientY;
    setView((v) => settle({ ...v, tx: v.tx + dx, ty: v.ty + dy }));
  };
  const onUp = (e) => {
    if (drag.current && drag.current.id === e.pointerId) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already gone */ }
      drag.current = null;
    }
  };

  /* Which names to draw, and where.

     A name appears once its country is wide enough on screen to hold it,
     so the map fills in as you zoom instead of opening as a wall of text.
     Sizes are divided by the zoom, so the type stays put on screen while
     the country grows underneath it.

     Then the ones that would collide are dropped. Two names printed over
     each other are worse than one name and a gap — "GabonCongo" is not a
     place. A country we SELL TO always wins the space, whatever its size,
     because that is the name the reader came for; among the rest the
     bigger country keeps it, since the smaller one is the easier of the
     two to find by its neighbours. */
  const labels = useMemo(() => {
    const size = 11 / k, pad = 8 / k;
    const want = [];
    for (const s of WORLD_SHAPES) {
      const c = byName.get(s.name);
      const need = s.name.length * 0.54 * size + pad;
      if (s.w < need) continue;
      const value = c && s.h > size * 2.6 && s.w > need * 1.25 ? money(c.value, currency) : "";
      const textW = Math.max(need, value ? value.length * 0.58 * size : 0);
      want.push({
        name: s.name, cx: s.cx, cy: s.cy, size, value, lit: Boolean(c),
        room: s.w * s.h,
        box: [s.cx - textW / 2, s.cy - size * 0.9, s.cx + textW / 2, s.cy + size * (value ? 1.6 : 0.5)],
      });
    }
    want.sort((a, b) => (b.lit ? 1 : 0) - (a.lit ? 1 : 0) || b.room - a.room);
    const kept = [];
    for (const l of want) {
      const [x1, y1, x2, y2] = l.box;
      const clash = kept.some((o) => x1 < o.box[2] && x2 > o.box[0] && y1 < o.box[3] && y2 > o.box[1]);
      if (!clash) kept.push(l);
    }
    return kept;
  }, [k, countries, currency]);

  const btn = "flex h-7 w-7 items-center justify-center rounded-md border border-[var(--line)] "
    + "bg-[var(--card)] text-[var(--muted)] hover:border-[var(--accent-line)] hover:text-[var(--text)] "
    + "disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className="relative" ref={boxRef}>
      <svg ref={svgRef} viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} style={{ height, touchAction: "none" }}
        className={"w-full rounded-lg bg-[var(--map-sea)] " + (k > 1 ? "cursor-grab" : "")}
        role="img"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onDoubleClick={(e) => zoomBy(1.8, spotAt(e))}
        aria-label={shown.length === 0 ? "No sales to place on the map"
          : `Sales by country. ${shown.slice(0, 3).map((c) => `${c.name} ${money(c.value, currency)}`).join(", ")}${shown.length > 3 ? `, and ${shown.length - 3} more` : ""}.`}>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${k})`}>
          {WORLD_SHAPES.map((s) => {
            const c = byName.get(s.name);
            return (
              <path key={s.id || s.name} d={s.d} fill={fill(c ? c.step : -1)}
                stroke="var(--map-edge)" strokeWidth={0.5 / k} strokeLinejoin="round"
                className={c ? "cursor-pointer outline-none focus-visible:stroke-[var(--accent)]" : ""}
                tabIndex={c ? 0 : undefined} role={c ? "button" : undefined}
                aria-label={c ? `${c.name}: ${money(c.value, currency)}` : undefined}
                onMouseMove={c ? (e) => show(c, e) : undefined}
                onMouseLeave={c ? () => setAt(null) : undefined}
                onFocus={c ? () => show(c, null) : undefined}
                onBlur={c ? () => setAt(null) : undefined} />
            );
          })}
          {/* Countries too small to outline at this scale. A ring rather
              than a filled dot, so a tiny country is not mistaken for a
              big one. */}
          {WORLD_POINTS.map((p) => {
            const c = byName.get(p.name);
            if (!c) return null;
            return (
              <g key={p.name} tabIndex={0} role="button"
                aria-label={`${c.name}: ${money(c.value, currency)}`}
                className="cursor-pointer outline-none"
                onMouseMove={(e) => show(c, e)} onMouseLeave={() => setAt(null)}
                onFocus={() => show(c, null)} onBlur={() => setAt(null)}>
                <circle cx={p.x} cy={p.y} r={7 / k} fill={fill(c.step)}
                  stroke="var(--map-edge)" strokeWidth={1.5 / k} />
                <circle cx={p.x} cy={p.y} r={13 / k} fill="none" stroke={fill(c.step)}
                  strokeWidth={1 / k} opacity="0.5" />
              </g>
            );
          })}
          {/* Names, drawn last so nothing is painted over them. The halo is
              the sea colour, which reads on any shade in either theme. */}
          {labels.map((l) => (
            <text key={"t" + l.name} x={l.cx} y={l.cy} textAnchor="middle"
              className="pointer-events-none select-none"
              fill="var(--text)" stroke="var(--map-sea)" strokeWidth={3 / k}
              paintOrder="stroke" fontSize={l.size} fontWeight={l.lit ? 600 : 400}>
              <tspan x={l.cx} dy={l.value ? -l.size * 0.2 : 0}>{l.name}</tspan>
              {l.value && <tspan x={l.cx} dy={l.size * 1.15} className="font-num">{l.value}</tspan>}
            </text>
          ))}
        </g>
      </svg>

      {/* Zoom controls. A wheel is not obvious and a trackpad is not
          everyone's, so the same thing is always available as a button. */}
      <div className="absolute right-3 top-3 flex flex-col gap-1.5">
        <button type="button" className={btn} aria-label="Zoom in" disabled={k >= ZOOM_MAX}
          onClick={() => zoomBy(1.5)}><Plus className="h-3.5 w-3.5" /></button>
        <button type="button" className={btn} aria-label="Zoom out" disabled={k <= ZOOM_MIN}
          onClick={() => zoomBy(1 / 1.5)}><Minus className="h-3.5 w-3.5" /></button>
        <button type="button" className={btn} aria-label="Whole world" disabled={k <= ZOOM_MIN}
          onClick={() => { setAt(null); setView(AT_REST); }}><Shrink className="h-3.5 w-3.5" /></button>
      </div>

      {at && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[130%] whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 shadow-[var(--shadow-md)]"
          style={{ left: at.x, top: at.y }}>
          <p className="text-sm font-medium text-[var(--text)]">{at.c.name}</p>
          <p className="font-num tabular-nums text-sm text-[var(--text)]">{money(at.c.value, currency)}</p>
          <p className="text-xs text-[var(--muted)]">
            {`${at.c.share}% of the desk · ${at.c.buyers === 1 ? "1 buyer" : `${at.c.buyers} buyers`} · ${at.c.boxes.toLocaleString("en-IN")} boxes`}
          </p>
        </div>
      )}
    </div>
  );
}

/* The key. Each step prints the money behind it, so the shading is honest
   without the steps pretending to be evenly spaced in value.

   It says "Less … More", not "darker is more". On paper the ramp runs
   light to dark; on the dark theme it runs dark to bright, because a
   darker fill on a dark page recedes and the biggest market would be the
   hardest thing to see. "Less" and "More" are true of both. */
export function MapKey({ scale, money, currency, blank = "No sales" }) {
  const bands = (scale && scale.bands) || [];
  if (bands.length === 0) return null;
  const short = (v) => {
    if (v >= 1e6) return `${Math.round(v / 1e5) / 10}M`;
    if (v >= 1e3) return `${Math.round(v / 1e2) / 10}K`;
    return String(Math.round(v));
  };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
        <span className="h-3 w-5 rounded-[3px] border border-[var(--map-edge)] bg-[var(--map-blank)]" />{blank}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="text-xs text-[var(--muted)]">Less</span>
        {bands.map((b) => (
          <span key={b.step} className="flex flex-col items-center gap-1">
            <span className="h-3 w-10 rounded-[3px]" style={{ background: `var(--map-${b.step})` }} />
            <span className="font-num tabular-nums text-[10px] text-[var(--muted)]">
              {b.last ? `${short(b.from)}+` : `${short(b.from)}–${short(b.to)}`}
            </span>
          </span>
        ))}
        <span className="text-xs text-[var(--muted)]">More</span>
      </span>
      <span className="text-xs text-[var(--faint)]">{`Figures in ${currency}`}</span>
    </div>
  );
}

/* A round-cornered button over a table that opens a small panel under it
   (decisions/058): export, filter, choose columns. One opens at a time, it
   shuts on Escape or on a click anywhere else, and the panel is given a way
   to shut itself once its work is done. The button is an icon, so it carries
   a spoken name and a tooltip saying the same thing. */
export function ToolMenu({ icon: Icon, label, width = "w-80", children }) {
  const id = useId();
  const wrap = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <span ref={wrap} className="relative inline-flex">
      <button type="button" title={label} aria-label={label} aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={btnGhost + ` flex h-9 w-9 items-center justify-center p-0 ${open ? "border-[var(--accent)] text-[var(--accent)]" : ""}`}>
        <Icon className="h-4 w-4" />
      </button>
      <div id={id} role="group" aria-label={label}
        className={`absolute right-0 top-full z-30 mt-2 ${width} rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 text-left shadow-xl ${open ? "" : "hidden"}`}>
        {typeof children === "function" ? children({ close: () => setOpen(false) }) : children}
      </div>
    </span>
  );
}

/* The three controls that sit over a list (decisions/058, 059): export it,
   narrow it, choose its columns. Every list in the console uses this one, so
   they cannot drift apart. It knows nothing about quotations or proforma —
   the page hands it the rows' counts, the choices and the labels.

   filter: { text, choice, from, to } · range: { mode, month, from, to }      */
export function ListTools({
  total, matching, filter, onFilter, findLabel, searchLabel, choiceLabel, anyChoice, choices = [],
  range, onRange, rangeCount, rangeText, onExport, exporting, exportName = "Excel",
  exportChoices = [], exportAnyLabel = "Both",
  allColumns, columns, onColumns, onResetColumns, resetLabel,
}) {
  const empty = { text: "", choice: "", from: "", to: "" };
  return (
    <React.Fragment>
      <ToolMenu icon={FileDown} label="Export data" width={exportChoices.length ? "w-96" : "w-80"}>
        {({ close }) => (
          <div className="space-y-3">
            <p className="text-sm font-medium">Export to {exportName}</p>
            <div className="flex gap-1 rounded-lg border border-[var(--line)] p-1">
              {[["all", "All"], ["month", "By month"], ["range", "By date"]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => onRange({ ...range, mode: k })} aria-pressed={range.mode === k}
                  className={`flex-1 rounded-md px-2 py-1.5 text-xs ${range.mode === k ? "bg-[var(--field)] text-[var(--text)]" : "text-[var(--muted)]"}`}>{l}</button>
              ))}
            </div>
            {exportChoices.length > 0 && (
              <div className="flex gap-1 rounded-lg border border-[var(--line)] p-1">
                {[{ value: "", label: exportAnyLabel }, ...exportChoices].map((c) => (
                  <button key={c.value || "any"} type="button" onClick={() => onRange({ ...range, choice: c.value })}
                    aria-pressed={(range.choice || "") === c.value}
                    className={`flex-1 rounded-md px-2 py-1.5 text-xs ${(range.choice || "") === c.value ? "bg-[var(--field)] text-[var(--text)]" : "text-[var(--muted)]"}`}>{c.label}</button>
                ))}
              </div>
            )}
            {range.mode === "month" && (
              <Field label="Month">
                <input type="month" className={input} value={range.month} onChange={(e) => onRange({ ...range, month: e.target.value })} />
              </Field>
            )}
            {range.mode === "range" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="From"><input type="date" className={input} value={range.from} onChange={(e) => onRange({ ...range, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className={input} value={range.to} onChange={(e) => onRange({ ...range, to: e.target.value })} /></Field>
              </div>
            )}
            <p className="text-xs text-[var(--muted)]">{rangeCount} of {total} · {rangeText}</p>
            <button type="button" onClick={() => onExport(close)} disabled={exporting || rangeCount === 0}
              className={btn + " w-full"}>{exporting ? "Preparing…" : `Download ${exportName}`}</button>
          </div>
        )}
      </ToolMenu>

      <ToolMenu icon={Filter} label="Filter">
        {({ close }) => (
          <div className="space-y-3">
            <p className="text-sm font-medium">{findLabel}</p>
            <Field label={searchLabel}>
              <input className={input} value={filter.text} placeholder="Any part of it"
                onChange={(e) => onFilter({ ...filter, text: e.target.value })} />
            </Field>
            <Field label={choiceLabel}>
              <select className={input} value={filter.choice} onChange={(e) => onFilter({ ...filter, choice: e.target.value })}>
                <option value="">{anyChoice}</option>
                {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Raised from"><input type="date" className={input} value={filter.from} onChange={(e) => onFilter({ ...filter, from: e.target.value })} /></Field>
              <Field label="Raised to"><input type="date" className={input} value={filter.to} onChange={(e) => onFilter({ ...filter, to: e.target.value })} /></Field>
            </div>
            <p className="text-xs text-[var(--muted)]">{matching} of {total} match.</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => onFilter(empty)} className={btnGhost + " flex-1"}>Clear</button>
              <button type="button" onClick={close} className={btn + " flex-1"}>Done</button>
            </div>
          </div>
        )}
      </ToolMenu>

      <ToolMenu icon={Columns3} label="Configure columns" width="w-64">
        <div className="space-y-3">
          <p className="text-sm font-medium">Columns</p>
          <div className="space-y-2">
            {allColumns.map((c) => (
              <label key={c.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={Boolean(c.fixed) || columns.includes(c.key)} disabled={Boolean(c.fixed)}
                  onChange={(e) => onColumns(e.target.checked ? [...columns, c.key] : columns.filter((k) => k !== c.key))} />
                <span className={c.fixed ? "text-[var(--muted)]" : ""}>{c.label}{c.fixed ? " (always)" : ""}</span>
              </label>
            ))}
          </div>
          <button type="button" onClick={onResetColumns} className={btnGhost + " w-full"}>{resetLabel}</button>
        </div>
      </ToolMenu>
    </React.Fragment>
  );
}

// A read that failed is shown as a failure — never as an empty table.
export function ErrorPanel({ message, onRetry }) {
  return (
    <div role="alert" className={card + " flex items-start gap-3 border-[var(--status-danger)]/40 p-5"}>
      <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-danger)]" />
      <div>
        <p className="text-sm font-medium">This could not be loaded</p>
        <p className="mt-1 text-sm text-[var(--muted)]">{message}</p>
        <p className="mt-1 text-xs text-[var(--faint)]">
          Nothing is shown rather than a figure that might be wrong.
        </p>
        {onRetry && (
          <button onClick={onRetry} className={btnGhost + " mt-3 flex items-center gap-1.5"}>
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </button>
        )}
      </div>
    </div>
  );
}

// Every table gets one of these. `columns` is [{ label, value(row), width? }].
export function ExcelButton({ name, columns, rows, what = "", span = "every date" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setBusy(true); setError("");
    try {
      const fileName = await exportExcel(name, columns, rows);
      // The download has happened; the log is a receipt written after it.
      logExport({ section: what || name, fileName, rowCount: rows.length, span,
        columns: columns.map((c) => c.label).join(", ") });
    } catch (e) { setError("The Excel file could not be created."); }
    setBusy(false);
  };
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className={errText}>{error}</span>}
      <button onClick={run} disabled={busy || rows.length === 0} className={btnGhost + " flex items-center gap-1.5"}
        title={rows.length === 0 ? "Nothing to export yet" : `Download ${rows.length} row(s) as Excel`}>
        <FileSpreadsheet className="h-4 w-4" /> {busy ? "Preparing…" : "Excel"}
      </button>
    </span>
  );
}

// An accessible modal: labelled, focus-trapped, closes on Escape, and hands
// focus back to whatever opened it.
export function Dialog({ title, onClose, children }) {
  const boxRef = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    const box = boxRef.current;
    const focusables = () => box.querySelectorAll("button, input, select, textarea, [href], [tabindex]:not([tabindex='-1'])");
    const first = focusables()[0];
    if (first) first.focus();
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (!items.length) return;
      const head = items[0], tail = items[items.length - 1];
      if (e.shiftKey && document.activeElement === head) { e.preventDefault(); tail.focus(); }
      else if (!e.shiftKey && document.activeElement === tail) { e.preventDefault(); head.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener && opener.focus) opener.focus();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--scrim)] p-6 pt-24"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={boxRef} role="dialog" aria-modal="true" aria-label={title} className={card + " w-full max-w-md p-6"}>
        <p className="mb-5 font-display text-xl">{title}</p>
        {children}
      </div>
    </div>
  );
}
