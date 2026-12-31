// Das Superfoods — Export console.
// Screens only. Data access is in lib/db.js, arithmetic in lib/money.js,
// formatting in lib/format.js, and every colour and font in tokens.css.
import React, { useState, useEffect, useMemo, useRef, useCallback, useContext, createContext } from "react";
import { createPortal } from "react-dom";
import {
  Lock, Plus, X, ChevronRight, Check, Trash2, Boxes, KeyRound, History,
  Download, TriangleAlert, Search, Sun, Moon, ArrowLeft, RefreshCw, PanelLeft, Settings, ChevronDown,
  ChevronLeft, ChevronUp, Clock, FileDown, FileSpreadsheet,
  LayoutDashboard, Users as UsersIcon, FileText, ReceiptText, Ship, ChartColumn, Building2,
  CalendarRange, ArrowLeftRight,
} from "lucide-react";
import { BOOT_TIMEOUT_MS } from "./config.js";
import { sb, call, fetchStore, adminApi, emptyStore, accessOf, userFromRow, partyNames, otherNames, withTimeout, humanise, logExport } from "./lib/db.js";
import { todayIST, fmtDate, fmtWhen, waitingText, daysSince, fmtNum, fmtMoney, amountInWords, tempId, toNumber, unitsFromBoxes, WEIGHT_UNITS, weightUnitOf, kgFromWeight, weightFromKg, conditionsFromText, conditionsToText, shelfLifeText, SHELF_LIFE_UNITS, PACKING_TYPES, masterSuggestions, gramsFromWeight, weightFromGrams, packWeightText, packLabel, QUOTE_CURRENCIES, quoteCurrencyOf, docMoney, docAmountInWords, contactBits } from "./lib/format.js";
import { quotationTotals, proformaTotals, shipmentTotals, freightIntoRate, chargeRows, chargesTotal, chargesForShipment } from "./lib/money.js";
import { computeMigrationDrift, describeDrift } from "./lib/migrations.js";
import { guardNumberWheel } from "./lib/number-wheel.js";
// The shape a buyer's documents take (db/040): the blocks that can be left
// off, the places a line of the desk's own can go, and the cleaner both the
// party form and the invoice form run their panel through before saving.
import { DOC_BLOCKS, DOC_GROUPS, DOC_PLACES, docFormat, docFills, isPlain, hides, asked, extraPreview } from "./lib/doc-format.js";
import {
  QUOTATION_COLUMNS, QUOTATION_COLUMNS_DEFAULT, PROFORMA_COLUMNS, PROFORMA_COLUMNS_DEFAULT,
  INVOICE_COLUMNS, INVOICE_COLUMNS_DEFAULT, EMPTY_FILTER, ALL_DATES,
  shownColumns, readColumns, writeColumns, readChoice, writeChoice,
  filterRows, isFiltering, rowsInRange, rowsForExport, rangeLabel,
} from "./lib/table-view.js";
import { useRoute } from "./lib/route.js";
import { useNewBuild, shouldReloadNow, rememberTry, triedFor } from "./lib/update.js";
import { exportRows, exportBook, exportExcel, exportReport } from "./lib/excel.js";
import {
  REPORT_PARTS, REPORT_KINDS, LOG_COLUMNS, reportSheets, reportCounts, reportWhat,
} from "./lib/reports.js";
import {
  shipmentCompany, shipmentDocModel, shipmentSheets,
} from "./lib/shipment-docs.js";
import { proformaSheetRows, proformaLineAmount, proformaUnits, fileSafe, PROFORMA_SHEET_WIDTHS, quotationModel, quotationFileName, proformaModel } from "./lib/documents.js";
import { downloadQuotationWord, downloadProformaWord, downloadShipmentWord } from "./lib/word.js";
import {
  pick, PARTY_KEYS, PARTY_PRODUCT_KEYS, QUOTATION_KEYS, PROFORMA_KEYS, SHIPMENT_KEYS, COMPANY_KEYS, DRAFT_KEYS, DOC_FORMAT_KEYS, EXCHANGE_RATE_KEYS,
} from "./lib/payloads.js";
import { splitLine, unsplitLine, splitAcross, boxesShort } from "./lib/shipment-lines.js";
import { invoiceBrief, proformaBrief, partyBrief, quotationBrief } from "./lib/briefing.js";
import { findParties, partyFile, daysOpen } from "./lib/party-file.js";
import { searchKey } from "./lib/list-keys.js";
import { brandsInUse } from "./lib/brand.js";
import { mapCountries } from "./lib/world-map.js";
import { DESKS, BASES, MONEY_VIEWS, rangesFor, financialYear, salesLines, totals, currenciesIn, rankBy, byMonth, billedIn, monthLabel, usdRateOn, rateSources, pintolaSplit, readIn, pipeline, openOrderAges, attention } from "./lib/analytics.js";
import {
  card, panel, input, btn, btnGhost, th, td, tdNum, label, errText,
  Field, Band, Chip, PageHead, PageNote, PanelHead, Figures, MonthBars, BilledKey, RankedBars, SplitBar, Donut, Pipeline, TwoSeriesTrend, AgeBars, WorldMap, MapKey, Picker, Section, ErrorPanel, ExcelButton, Dialog, ToolMenu, ListTools,
} from "./ui.jsx";

const THEME_KEY = "das-superfoods-erp/theme";
// Whether the sections are showing down the left (decisions/043). Remembered,
// so the console opens the way it was left.
const NAV_KEY = "das-superfoods-erp/sections-open";

/* --------------------------------------------------------------- access */
/* Each menu section is a separate grant. An account sees a section only if
   it is ticked for that account; an admin always holds all of them.
   The keys mirror SECTION_KEYS in lib/db.js and public.has_access() in the
   database (db/010) — the database is the gate; this decides what to draw.
   One list drives the toolbar, the tick-boxes and the Users table, so they
   cannot drift apart.                                                      */
const SECTIONS = [
  { key: "overview", label: "Overview", note: "the home page", icon: LayoutDashboard },
  { key: "parties", label: "Party creation", note: "buyer, consignee, product and pricing records", icon: UsersIcon },
  { key: "quotations", label: "Quotations", note: "create, edit and print quotations", icon: FileText },
  { key: "proforma", label: "Proforma invoice", note: "raise proforma invoices", icon: ReceiptText },
  { key: "shipments", label: "Invoice", note: "invoice a shipment against a proforma", icon: Ship },
  // Two neighbours, two jobs: Analytics reads the figures, Reports hands the
  // data over. The owner asked for them apart, with an icon each (decisions/063).
  { key: "analytics", label: "Analytics", note: "sales by month, buyer, category and brand — export and private-label India counted apart", icon: ChartColumn },
  { key: "reports", label: "Reports", note: "download quotation, proforma and invoice data, and see every download made", icon: FileDown },
  // Settings is a heading in the column, not a section: group says what sits
  // under it (decisions/046). The key is still "company" — it is the address
  // and the permission, not the wording.
  { key: "company", label: "Company details", note: "registered details and bank particulars", group: "Settings", icon: Building2 },
  { key: "users", label: "Users", note: "see accounts and the audit log — only an admin can change them", group: "Settings", icon: KeyRound },
];
const ALL_SECTION_KEYS = SECTIONS.map((s) => s.key);

const AppCtx = createContext(null);

/* One section in the column: the same button under a heading or on its own. */
function SectionButton({ section, here, onGo }) {
  return (
    <button onClick={() => onGo(section.key)} aria-current={here ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-lg border-l-2 px-3.5 py-2.5 text-left text-sm transition-colors ${
        here
          ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--text)]"
          : "border-transparent text-[var(--muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text)]"
      }`}>
      {section.icon && <section.icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
      {section.label}
    </button>
  );
}
/* The name of the console takes you home (2026-12-25). The owner: "if i
   click on das superfoods in screen then i come recome to overview page
   directly."

   It is a button, not a decorated heading: the whole block is the target,
   so the small-caps line under the name works as well as the name itself.
   Where someone has no access to the overview it stays plain text, because
   a control that cannot do anything is worse than no control. */
function BrandHome({ onGo, canGo, variant = "column" }) {
  const name = variant === "column"
    ? "font-display text-2xl font-semibold leading-none tracking-tight"
    : "font-display text-xl font-semibold tracking-tight";
  if (!canGo) {
    return variant === "column" ? (
      <div>
        <p className={name}>Das Superfoods</p>
        <p className="mt-2 text-[11px] uppercase tracking-[0.22em] text-[var(--muted)]">Export console</p>
      </div>
    ) : <span className={name}>Das Superfoods</span>;
  }
  return (
    <button type="button" onClick={() => onGo("overview")} title="Overview"
      className="-m-1.5 rounded-lg p-1.5 text-left transition-colors hover:bg-[var(--accent-soft)]">
      <span className={"block " + name}>Das Superfoods</span>
      {variant === "column" && (
        <span className="mt-2 block text-[11px] uppercase tracking-[0.22em] text-[var(--muted)]">Export console</span>
      )}
      <span className="sr-only"> — go to the overview</span>
    </button>
  );
}

const useApp = () => useContext(AppCtx);

// Runs a write, reports a human sentence on failure, and reloads on success.
// Returns "" when it worked, so a form can show the message in place.
async function attempt(work) {
  try { await work(); return ""; }
  catch (e) { return e && e.message ? e.message : String(e); }
}

/* --------------------------------------------------------------- login */
function SignIn({ onSignIn, onReset }) {
  const [mode, setMode] = useState("in");           // in | forgot
  const [emailValue, setEmailValue] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(""); setSent(""); setBusy(true);
    if (mode === "in") {
      const message = await onSignIn(emailValue.trim(), password);
      if (message) setError(message);
    } else {
      setSent(await onReset(emailValue.trim()));
    }
    setBusy(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="font-display text-2xl tracking-tight text-[var(--text)]">Das Superfoods</p>
          <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Export console</p>
        </div>

        <form onSubmit={submit} className={card + " p-6"}>
          <p className="mb-5 text-sm font-medium text-[var(--text)]">
            {mode === "in" ? "Sign in" : "Reset your password"}
          </p>

          <Field label="Work email" className="mb-4">
            <input type="email" required className={input} value={emailValue} autoComplete="username"
              onChange={(e) => { setEmailValue(e.target.value); setError(""); }} />
          </Field>

          {mode === "in" && (
            <Field label="Password" className="mb-5">
              <input type="password" required className={input} value={password} autoComplete="current-password"
                onChange={(e) => { setPassword(e.target.value); setError(""); }} />
            </Field>
          )}

          <div aria-live="polite">
            {error && <p className={errText + " mb-4"}>{error}</p>}
            {sent && <p className="mb-4 text-sm text-[var(--status-ok)]">{sent}</p>}
          </div>

          <button type="submit" disabled={busy} className={btn + " w-full"}>
            {busy ? "Working…" : mode === "in" ? "Sign in" : "Send reset link"}
          </button>

          <button type="button" onClick={() => { setMode(mode === "in" ? "forgot" : "in"); setError(""); setSent(""); }}
            className="mt-3 w-full text-xs text-[var(--muted)] hover:text-[var(--text)]">
            {mode === "in" ? "Forgotten your password?" : "Back to sign in"}
          </button>
        </form>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-[var(--faint)]">
          Accounts are created by an administrator. If you need access, ask them to add you under Users.
        </p>
      </div>
    </div>
  );
}

function Splash({ children }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6 text-center text-sm text-[var(--muted)]">
      {children}
    </div>
  );
}

/* ------------------------------------------------------- command palette */
function CommandPalette({ open, onClose, onNavigate, sections }) {
  const { store } = useApp();
  const [q, setQ] = useState("");
  // Which result the arrows are sitting on. The first is lit as soon as the
  // list appears, so Enter alone opens the obvious answer (2026-12-19).
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => { if (open) { setQ(""); setCursor(0); } }, [open]);
  // The list is taller than its box, so the lit row is kept in sight as the
  // arrows walk past the bottom edge.
  useEffect(() => {
    const el = listRef.current && listRef.current.querySelector('[data-lit="true"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }, [cursor, q]);
  if (!open) return null;

  const needle = q.trim().toLowerCase();
  const match = (s) => !needle || String(s || "").toLowerCase().includes(needle);

  const results = [];
  sections.forEach((s) => { if (match(s.label)) results.push({ kind: "Section", label: s.label, go: s.key }); });
  store.parties.forEach((p) => { if (match(p.buyerName) || match(p.country) || (p.notifyParties || []).some((b) => match(b.name))) results.push({ kind: "Party", label: p.buyerName, meta: p.country, go: "parties" }); });
  store.quotations.forEach((x) => { if (match(x.docNo) || match(x.buyerName)) results.push({ kind: "Quotation", label: x.docNo, meta: x.buyerName, go: "quotations" }); });
  store.pis.forEach((x) => { if (match(x.docNo) || match(x.buyerName)) results.push({ kind: "Proforma", label: x.docNo, meta: x.buyerName, go: "proforma" }); });
  store.finalInvoices.forEach((x) => { if (match(x.docNo) || match(x.buyerName)) results.push({ kind: "Shipment", label: x.docNo, meta: x.buyerName, go: "shipments" }); });

  const reachable = new Set(sections.map((s) => s.key));
  // Only what is drawn can be walked, so the cap is applied before the keys
  // see the list — Enter can never open a row that is not on screen.
  const shown = results.filter((r) => reachable.has(r.go)).slice(0, 30);
  const pick = (r) => { onNavigate(r.go); onClose(); };

  /* The same keys as the buyer look-up, from the one shared rule
     (lib/list-keys.js), so the two boxes can never drift apart. */
  const onKey = (e) => {
    const act = searchKey(e.key, cursor, shown.length);
    if (!act) return;
    e.preventDefault();
    if (act.close) onClose();
    else if (act.pick !== undefined) pick(shown[act.pick]);
    else setCursor(act.cursor);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--scrim)] p-6 pt-24" onMouseDown={(e) => { if (e.target === boxRef.current) onClose(); }} ref={boxRef}>
      <div className={card + " w-full max-w-lg overflow-hidden"} role="dialog" aria-modal="true" aria-label="Search" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-[var(--line)] px-4">
          <Search className="h-4 w-4 text-[var(--muted)]" />
          <input
            autoFocus value={q} placeholder="Search sections, parties, document numbers…"
            onChange={(e) => { setQ(e.target.value); setCursor(0); }}
            onKeyDown={onKey}
            role="combobox" aria-expanded={shown.length > 0} aria-controls="palette-results"
            aria-autocomplete="list" autoComplete="off"
            aria-activedescendant={shown.length > 0 ? `palette-result-${cursor}` : undefined}
            className="w-full bg-transparent py-3.5 text-sm text-[var(--text)] placeholder:text-[var(--faint)]"
          />
          <kbd className="rounded border border-[var(--line)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">esc</kbd>
        </div>
        <div className="max-h-80 overflow-auto py-2" ref={listRef} id="palette-results"
          role="listbox" aria-label="Search results">
          {shown.map((r, i) => (
            <button key={i} id={`palette-result-${i}`} role="option" aria-selected={i === cursor}
              data-lit={i === cursor} onClick={() => pick(r)} onMouseEnter={() => setCursor(i)} tabIndex={-1}
              className={"flex w-full items-center gap-3 px-4 py-2 text-left "
                + (i === cursor ? "bg-[var(--accent-soft)] shadow-[inset_2px_0_0_var(--accent)]" : "")}>
              <span className="w-20 shrink-0 text-[10px] uppercase tracking-wider text-[var(--faint)]">{r.kind}</span>
              <span className="text-sm text-[var(--text)]">{r.label}</span>
              {r.meta && <span className="text-xs text-[var(--muted)]">{r.meta}</span>}
            </button>
          ))}
          {shown.length === 0 && <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">Nothing matches “{q}”.</p>}
        </div>
        {shown.length > 0 && (
          <p className="border-t border-[var(--line)] bg-[var(--panel)] px-4 py-2 text-center text-xs text-[var(--muted)]">
            ↑ ↓ to move · Enter to open · Esc to close
          </p>
        )}
      </div>
    </div>
  );
}


/* ------------------------------------------------------- own password */
function ChangePasswordDialog({ onClose, onChanged }) {
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (pw1.length < 8) return setError("Use at least 8 characters.");
    if (pw1 !== pw2) return setError("The two passwords do not match.");
    setBusy(true); setError("");
    const message = await attempt(async () => {
      const { error: authError } = await withTimeout(sb.auth.updateUser({ password: pw1 }));
      if (authError) throw new Error(authError.message);
      await call("log_session_event", { p_event: "Password changed" });
    });
    setBusy(false);
    if (message) return setError(message);
    onChanged();
  };

  return (
    <Dialog title="Change your password" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="New password" className="mb-4" hint="At least 8 characters. Only you will know it.">
          <input type="password" className={input} value={pw1} autoComplete="new-password"
            onChange={(e) => { setPw1(e.target.value); setError(""); }} />
        </Field>
        <Field label="Confirm new password" className="mb-5">
          <input type="password" className={input} value={pw2} autoComplete="new-password"
            onChange={(e) => { setPw2(e.target.value); setError(""); }} />
        </Field>
        <div aria-live="polite">{error && <p className={errText + " mb-4"}>{error}</p>}</div>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className={btnGhost}>Cancel</button>
          <button type="submit" disabled={busy} className={btn}>{busy ? "Saving…" : "Save password"}</button>
        </div>
      </form>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ app */
function App() {
  const [session, setSession] = useState(undefined);   // undefined = still checking
  const [profile, setProfile] = useState(undefined);   // undefined = not loaded yet
  const [profileError, setProfileError] = useState("");
  const [store, setStore] = useState(emptyStore);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  // Which page is showing lives in the address bar and the browser's history
  // (lib/route.js), so Back — the console's and the browser's — returns to the
  // page that was open before, and a reload stays where it was.
  const { route, navigate, goBack, canGoBack } = useRoute("overview");
  const active = route.section;

  /* A number box must not change because the wheel went over it on the way
     down the page (2026-12-19) — see lib/number-wheel.js. Set once here, so
     every form in the console is covered, including ones written later. */
  useEffect(() => guardNumberWheel(typeof document === "undefined" ? null : document), []);

  /* --- a newer version put live (decisions/037) ----------------------
     An open tab notices it within a minute, then loads it at the first
     moment nothing typed can be lost: the next move to another page (the
     address already names that page, so it opens there), straight away on
     Overview, which has no form, or right after signing in. Until then a
     line at the top offers it now. Never twice for the same version.     */
  const newBuild = useNewBuild();
  const routeWhenNoticed = useRef(null);
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (!newBuild) return;
    if (routeWhenNoticed.current === null) routeWhenNoticed.current = route.section + "/" + route.view;
    const signedIn = Boolean(session);
    const reload = shouldReloadNow({
      ready: true, target: newBuild, triedFor: triedFor(),
      movedSinceReady: routeWhenNoticed.current !== route.section + "/" + route.view,
      onFormlessPage: signedIn && route.section === "overview",   // the sign-in page is not: it holds what is being typed
      justSignedIn: signedIn && !wasSignedIn.current,
    });
    wasSignedIn.current = signedIn;
    if (reload) { rememberTry(newBuild); window.location.reload(); }
  }, [newBuild, route.section, route.view, session]);
  useEffect(() => { if (!newBuild) wasSignedIn.current = Boolean(session); }, [session, newBuild]);
  const loadNewBuild = () => { rememberTry(newBuild); window.location.reload(); };
  const setActive = (section) => navigate(section);
  const [theme, setTheme] = useState(() => { try { return window.localStorage.getItem(THEME_KEY) || "dark"; } catch (e) { return "dark"; } });
  // The sections down the left: open unless they were folded away last time.
  // On a narrow screen they start folded, where they would cover the page.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(() => {
    try {
      const kept = window.localStorage.getItem(NAV_KEY);
      if (kept !== null) return kept === "open";
      return window.innerWidth >= 768;
    } catch (e) { return true; }
  });
  useEffect(() => {
    try { window.localStorage.setItem(NAV_KEY, navOpen ? "open" : "shut"); } catch (e) { /* not fatal */ }
  }, [navOpen]);
  // On a narrow screen the column lies over the page, so choosing a section closes it.
  const narrow = () => { try { return window.innerWidth < 768; } catch (e) { return false; } };
  const goToSection = (key) => { setActive(key); if (narrow()) setNavOpen(false); };
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [toast, setToast] = useState("");

  /* --- theme ------------------------------------------------------- */
  useEffect(() => {
    if (theme === "light") document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
    try { window.localStorage.setItem(THEME_KEY, theme); } catch (e) { /* not fatal */ }
  }, [theme]);

  /* --- ⌘K ---------------------------------------------------------- */
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen((v) => !v); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* --- session ----------------------------------------------------- */
  useEffect(() => {
    let settled = false;
    // A stale session must never leave the app on a spinner: after the
    // boot timeout we fall through to the sign-in screen, non-destructively.
    const guard = setTimeout(() => { if (!settled) setSession(null); }, BOOT_TIMEOUT_MS);
    sb.auth.getSession().then(({ data }) => { settled = true; setSession(data.session || null); });
    const { data: sub } = sb.auth.onAuthStateChange((_event, next) => { settled = true; setSession(next); });
    return () => { clearTimeout(guard); sub.subscription.unsubscribe(); };
  }, []);

  const userId = session ? session.user.id : null;

  /* --- profile ----------------------------------------------------- */
  const loadProfile = useCallback(async () => {
    if (!userId) { setProfile(undefined); return; }
    setProfileError("");
    try {
      const { data, error } = await withTimeout(sb.from("profiles").select("*").eq("id", userId).maybeSingle());
      if (error) throw new Error(humanise(error));
      setProfile(data ? userFromRow(data) : null);
    } catch (e) {
      setProfileError(e.message || String(e));
    }
  }, [userId]);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  /* --- data -------------------------------------------------------- */
  const refresh = useCallback(async () => {
    if (!profile || !profile.active) return;
    setLoading(true);
    try {
      setStore(await fetchStore(profile));
      setLoadError("");
    } catch (e) {
      // Nothing degraded is kept on screen: the pages give way to an error.
      setLoadError(e.message || String(e));
    }
    setLoading(false);
  }, [profile]);

  useEffect(() => { refresh(); }, [refresh]);

  /* --- live updates ------------------------------------------------ */
  useEffect(() => {
    if (!profile || !profile.active) return undefined;
    // Whatever anyone changes arrives here, so two people working at once stay
    // in step. A burst of events becomes one reload.
    let timer;
    const soon = (table) => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (table === "profiles") loadProfile(); else refresh(); }, 250);
    };
    const channel = sb.channel("console-changes");
    for (const table of ["parties", "party_products", "quotations", "proformas", "shipments", "drafts", "company_profile", "profiles", "audit_log"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => soon(table));
    }
    channel.subscribe();
    return () => { clearTimeout(timer); sb.removeChannel(channel); };
  }, [profile, refresh, loadProfile]);

  /* --- auth actions ------------------------------------------------ */
  const signIn = async (email, password) => {
    let result;
    try { result = await withTimeout(sb.auth.signInWithPassword({ email, password })); }
    catch (e) { return e.message || "Could not reach the server."; }
    if (result.error) {
      const m = result.error.message || "";
      // The same sentence for a wrong password and an unknown address.
      if (/invalid login credentials/i.test(m)) return "Incorrect email or password.";
      if (/not confirmed/i.test(m)) return "This email address has not been confirmed yet.";
      if (/rate limit|too many/i.test(m)) return "Too many attempts. Wait a few minutes and try again.";
      return "Could not sign in. Try again in a moment.";
    }
    await attempt(() => call("log_session_event", { p_event: "Signed in" }));
    setActive("overview");
    return "";
  };

  const resetPassword = async (email) => {
    await attempt(() => withTimeout(sb.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })));
    return "If that address has an account, a reset link is on its way.";
  };

  const signOut = async () => {
    await attempt(() => call("log_session_event", { p_event: "Signed out" }));
    await sb.auth.signOut();
    setStore(emptyStore());
  };

  /* --- gates ------------------------------------------------------- */
  if (session === undefined) return <Splash>Connecting…</Splash>;
  if (!session) return <SignIn onSignIn={signIn} onReset={resetPassword} />;
  if (profileError) {
    return <Splash><div className="max-w-md"><ErrorPanel message={profileError} onRetry={loadProfile} /></div></Splash>;
  }
  if (profile === undefined) return <Splash>Loading your profile…</Splash>;

  const can = accessOf(profile);
  const holdsAny = ALL_SECTION_KEYS.some((key) => can[key]);
  if (!profile || !profile.active || !holdsAny) {
    return (
      <Splash>
        <div className={card + " w-full max-w-md p-6"}>
          <Lock className="mx-auto mb-3 h-6 w-6 text-[var(--muted)]" />
          <p className="font-display text-xl text-[var(--text)]">
            {profile && !profile.active ? "This account is deactivated" : "Waiting for access"}
          </p>
          <p className="mt-2 text-sm leading-relaxed">
            {profile && !profile.active
              ? "An administrator has switched this account off. Nothing you created has been removed."
              : <span>Your account <span className="text-[var(--text)]">{session.user.email}</span> exists, but no sections have been granted to it yet. Ask an administrator to tick your permissions under Users.</span>}
          </p>
          <button onClick={signOut} className={btnGhost + " mt-5"}>Sign out</button>
        </div>
      </Splash>
    );
  }

  const user = profile;
  const allowed = (section) => Boolean(can[section]);
  const sections = SECTIONS.filter((s) => allowed(s.key));
  const current = sections.find((s) => s.key === active) || sections[0];
  // What sits under the Settings heading, and whether it is showing: it opens
  // by itself while one of its pages is in view (decisions/046).
  const underSettings = sections.filter((s) => s.group === "Settings");
  const settingsShowing = settingsOpen || Boolean(current && current.group === "Settings");
  const drift = can.isAdmin && !loadError ? computeMigrationDrift(store.migrationIds) : { inSync: true };
  const ctx = { store, refresh, user, can: allowed, isAdmin: can.isAdmin, loading, route, navigate };

  return (
    <AppCtx.Provider value={ctx}>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        {/* The sections, down the left (decisions/043). The name of the console
            stands at the head of the column, with the arrow that folds it away
            beside it (decisions/044). */}
        {navOpen && (
        <aside id="sections" aria-label="Sections"
          className="fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[var(--line)] bg-[var(--panel)]">
          <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-5 py-6">
            <BrandHome onGo={goToSection} canGo={allowed("overview")} />
            <button onClick={() => setNavOpen(false)} aria-expanded aria-controls="sections"
              aria-label="Hide the sections" title="Hide the sections"
              className="-mr-1.5 shrink-0 rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--field)] hover:text-[var(--text)]">
              <PanelLeft className="h-4 w-4" />
            </button>
          </div>
          <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-5">
            {sections.filter((s) => !s.group).map((s) => (
              <SectionButton key={s.key} section={s} here={Boolean(current) && current.key === s.key} onGo={goToSection} />
            ))}
            {underSettings.length > 0 && (
              <div className="mt-3 border-t border-[var(--line)] pt-3">
                <button onClick={() => setSettingsOpen(!settingsShowing)}
                  aria-expanded={settingsShowing} aria-controls="settings-items"
                  className="flex w-full items-center justify-between rounded-lg border-l-2 border-transparent px-3.5 py-2.5 text-left text-sm text-[var(--muted)] transition-colors hover:bg-[var(--field)] hover:text-[var(--text)]">
                  <span className="flex items-center gap-2"><Settings className="h-4 w-4" /> Settings</span>
                  {settingsShowing ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                {settingsShowing && (
                  <div id="settings-items" className="mt-1 flex flex-col gap-1 pl-3">
                    {underSettings.map((s) => (
                      <SectionButton key={s.key} section={s} here={Boolean(current) && current.key === s.key} onGo={goToSection} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </nav>
        </aside>
        )}

        {/* On a narrow screen the column lies over the page: a tap beside it closes it. */}
        {navOpen && (
          <button type="button" aria-label="Hide the sections" onClick={() => setNavOpen(false)}
            className="fixed inset-0 z-30 bg-[var(--scrim)] md:hidden" />
        )}

        <div className={navOpen ? "md:pl-64" : ""}>
        <header className="border-b border-[var(--line)]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-8 py-4">
            <div className="flex items-center gap-3 whitespace-nowrap">
              {!navOpen && (
                <React.Fragment>
                  <button onClick={() => setNavOpen(true)} aria-expanded={false} aria-controls="sections"
                    aria-label="Show the sections" title="Show the sections"
                    className="rounded-lg border border-[var(--line)] p-2 text-[var(--muted)] hover:text-[var(--text)]">
                    <PanelLeft className="h-4 w-4" />
                  </button>
                  <BrandHome onGo={goToSection} canGo={allowed("overview")} variant="bar" />
                </React.Fragment>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span aria-live="polite" className="text-xs text-[var(--muted)]">{loading ? "syncing…" : toast}</span>
              <button onClick={() => setPaletteOpen(true)} className="flex items-center gap-6 rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--text)]">
                Search <kbd className="text-xs">⌘K</kbd>
              </button>
              <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                aria-label={theme === "dark" ? "Switch to the light theme" : "Switch to the dark theme"}
                className="rounded-lg border border-[var(--line)] p-2 text-[var(--muted)] hover:text-[var(--text)]">
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button onClick={() => setPasswordOpen(true)} aria-label="Change your password" title="Change your password"
                className="rounded-lg border border-[var(--line)] p-2 text-[var(--muted)] hover:text-[var(--text)]">
                <KeyRound className="h-4 w-4" />
              </button>
              <span className="px-2 text-sm text-[var(--muted)]">
                {user.name.split(" ")[0]} · <span className="text-[var(--text)]">{user.role}</span>
              </span>
              <button onClick={signOut} className={btnGhost}>Sign out</button>
            </div>
          </div>
        </header>

        <main id="main" className="mx-auto max-w-7xl px-8 py-9">
          {newBuild && (
            <div role="status" className="mb-8 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-4 py-3 text-xs text-[var(--text)]">
              <RefreshCw className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <span><span className="font-medium">A newer version of the console is live.</span> It opens by itself when you move to another page — anything you are typing here is kept until then.</span>
              <button onClick={loadNewBuild} className="ml-auto rounded-md border border-[var(--accent)]/50 px-2.5 py-1 text-xs text-[var(--accent)]">Load it now</button>
            </div>
          )}
          {!drift.inSync && (
            <div role="alert" className="mb-8 flex items-start gap-2 rounded-lg border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-4 py-3 text-xs text-[var(--status-warn)]">
              <TriangleAlert className="mt-px h-4 w-4 shrink-0" />
              <span><span className="font-medium">Database and console are out of step.</span> {describeDrift(drift)}</span>
            </div>
          )}

          {/* Back, top left of every page. It is offered only while there is an
              earlier page of this console to return to, so it never leaves the console. */}
          <div className="mb-5">
            <button onClick={goBack} disabled={!canGoBack} aria-label="Back to the previous page"
              title={canGoBack ? "Back to the previous page" : "This is the first page you opened — there is nothing to go back to"}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm text-[var(--muted)] hover:border-[var(--muted)] hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--line)] disabled:hover:text-[var(--muted)]">
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
          </div>

          {loadError ? <ErrorPanel message={loadError} onRetry={refresh} /> : (
            <React.Fragment>
              {current && current.key === "overview" && <Overview onNavigate={goToSection} />}
              {current && current.key === "parties" && <PartiesPage />}
              {current && current.key === "quotations" && <QuotationsPage />}
              {current && current.key === "proforma" && <ProformaPage />}
              {current && current.key === "shipments" && <ShipmentsPage />}
              {current && current.key === "analytics" && <AnalyticsPage />}
              {current && current.key === "reports" && <ReportsPage />}
              {current && current.key === "company" && <CompanyPage />}
              {current && current.key === "users" && <UsersPage />}
            </React.Fragment>
          )}
        </main>
        </div>

        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onNavigate={goToSection} sections={sections} />
        {passwordOpen && (
          <ChangePasswordDialog onClose={() => setPasswordOpen(false)}
            onChanged={() => { setPasswordOpen(false); setToast("Password changed"); setTimeout(() => setToast(""), 4000); }} />
        )}
      </div>
    </AppCtx.Provider>
  );
}

/* ------------------------------------------------------------- overview */
/* ------------------------------------------------------------- overview */
function Stat({ label: text, value, hint }) {
  return (
    <div className={card + " p-5"}>
      <p className="font-display text-3xl text-[var(--text)]">{value}</p>
      <p className="mt-1 text-sm text-[var(--text)]">{text}</p>
      {hint && <p className="mt-0.5 text-xs text-[var(--muted)]">{hint}</p>}
    </div>
  );
}

function Overview({ onNavigate }) {
  const { store, user, can } = useApp();
  const openPis = store.pis.filter((p) => !p.linkedFinalInvoiceId);

  return (
    <div>
      <PageHead
        title={`Good day, ${user.name.split(" ")[0]}`}
        blurb="Work moves quotation → proforma → invoice, and each document copies the one before it. Party and company details are typed once, then frozen into a document the moment it is created."
      />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* A figure appears only for a section this account holds — the
            overview never reveals a count from somewhere it cannot open. */}
        {can("parties") && <Stat label="Parties on file" value={store.parties.length} />}
        {can("quotations") && <Stat label="Quotations" value={store.quotations.length} />}
        {(can("proforma") || can("shipments")) && <Stat label="Open proforma" value={openPis.length} hint="awaiting a shipment" />}
        {can("shipments") && <Stat label="Invoices raised" value={store.finalInvoices.length} />}
      </div>

      {can("parties") && <PartyFinder onNavigate={onNavigate} />}

    </div>
  );
}


/* The buyer's file, on the overview (2026-12-19). The owner: "there is a
   option of search, where we can search any party and find all related
   details like, open pi, created invoice, sales graph, pending orders and
   all related details."

   The desk's question is nearly always about a buyer, not a document —
   "where are we with Romco?" — and answering it meant opening three screens.
   Every figure here is counted from the lists the console already holds, so
   it cannot disagree with the table it came from. */
/* initialQuery is only ever passed by a test — there is no typing in an
   SSR render, so it is the only way to draw the list and prove the first
   result comes up lit. In the console it is always empty. */
export function PartyFinder({ onNavigate, initialQuery = "" }) {
  const { store, can } = useApp();
  const [query, setQuery] = useState(initialQuery);
  const [pickedId, setPickedId] = useState("");
  // Which result the arrow keys are sitting on. The first is lit the moment
  // the list appears, so Enter alone opens the obvious answer.
  const [cursor, setCursor] = useState(0);

  const matches = useMemo(() => findParties(store.parties, query), [store.parties, query]);
  const picked = store.parties.find((p) => p.id === pickedId);
  const file = useMemo(() => (picked ? partyFile(picked, store) : null), [picked, store]);

  const choose = (p) => { setPickedId(p.id); setQuery(""); setCursor(0); };
  const retype = (v) => { setQuery(v); setCursor(0); };

  /* The box hands the arrow keys, Enter and Escape to the list under it, so
     a buyer is opened without reaching for the mouse (2026-12-19). A key the
     list does not want falls through and types as normal. */
  const onKey = (e) => {
    const act = searchKey(e.key, cursor, matches.length);
    if (!act) return;
    if (act.close) { if (!query) return; e.preventDefault(); retype(""); return; }
    e.preventDefault();
    if (act.pick !== undefined) choose(matches[act.pick]);
    else setCursor(act.cursor);
  };

  return (
    <div className={card + " overflow-hidden"}>
      <div className="border-b border-[var(--line)] px-5 py-4">
        <PanelHead title="Look up a buyer"
          note="Type a name, a code or a country. Everything on file for that buyer comes back on one screen — open orders, invoices raised, what they buy and what it came to." />
        <div className="relative mt-3">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input className={input + " pl-9"} value={query} placeholder="Romco, EX000006, Romania"
            aria-label="Search for a buyer" onChange={(e) => retype(e.target.value)} onKeyDown={onKey}
            role="combobox" aria-expanded={matches.length > 0} aria-controls="buyer-matches"
            aria-autocomplete="list" autoComplete="off"
            aria-activedescendant={matches.length > 0 ? `buyer-match-${cursor}` : undefined} />
        </div>
        {query.trim().length >= 2 && (
          <div className="mt-2">
            {matches.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No buyer on file matches that.</p>
            ) : (
              <>
              <ul id="buyer-matches" role="listbox" aria-label="Buyers found"
                className="divide-y divide-[var(--line)] overflow-hidden rounded-lg border border-[var(--line)]">
                {matches.map((p, i) => (
                  <li key={p.id} id={`buyer-match-${i}`} role="option" aria-selected={i === cursor}>
                    <button onClick={() => choose(p)} onMouseEnter={() => setCursor(i)} tabIndex={-1}
                      className={"flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm "
                        + (i === cursor
                          ? "bg-[var(--accent-soft)] text-[var(--text)] shadow-[inset_2px_0_0_var(--accent)]"
                          : "")}>
                      <span>{p.buyerName}</span>
                      <span className="shrink-0 text-xs text-[var(--muted)]">
                        {p.partyCode ? p.partyCode + " · " : ""}{p.country}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-xs text-[var(--muted)]">
                ↑ ↓ to move · Enter to open · Esc to clear
              </p>
              </>
            )}
          </div>
        )}
      </div>

      {!file ? (
        <p className="px-5 py-8 text-center text-sm text-[var(--muted)]">
          Nothing chosen yet. Search above to open a buyer's file.
        </p>
      ) : (
        <PartyFileView file={file} onNavigate={onNavigate} onClear={() => setPickedId("")} can={can} />
      )}
    </div>
  );
}

function PartyFileView({ file, onNavigate, onClear, can }) {
  const { party, currency, openPis, invoices, quotations, figures, months, products, lastShipped } = file;
  const fig = figures.map((f) => ({
    label: f.label,
    value: f.plain ? fmtNum(f.value, 0) : fmtMoney(f.value, f.currency || currency),
  }));

  return (
    <div className="p-5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-xl tracking-tight">{party.buyerName}</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {[party.partyCode, party.country, party.type === "international" ? "International" : "India (private label)",
              currency, party.shipmentTerm].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">{file.line}</p>
        </div>
        <button onClick={onClear} className={btnGhost}>Clear</button>
      </div>

      <Figures items={fig} />

      {contactBits(party).length > 0 && (
        <p className="mb-6 text-xs text-[var(--muted)]">{contactBits(party).join(" · ")}</p>
      )}

      {months.length > 0 && (
        <div className="mb-6">
          <PanelHead title="Shipped value by month" className="mb-2"
            note={`In ${currency || "the buyer's currency"}, from the commercial invoice. Hover a column for its month.`} />
          <MonthBars months={months} currency={currency} money={fmtMoney} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <PanelHead title="Open orders" className="mb-2"
            note="Proformas raised and not yet invoiced, oldest first." />
          {openPis.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Nothing open. Every proforma for this buyer has been invoiced.</p>
          ) : (
            <table className="w-full">
              <thead><tr>
                <th className={th}>Proforma</th><th className={th}>Raised</th>
                <th className={th + " text-right"}>Boxes</th><th className={th + " text-right"}>Value</th>
              </tr></thead>
              <tbody>
                {openPis.map((pi) => (
                  <tr key={pi.id} className="border-t border-[var(--line)]">
                    <td className={td + " font-num text-xs"}>{pi.docNo}</td>
                    <td className={td + " text-[var(--muted)]"}>
                      {fmtDate(pi.date)}
                      <span className="ml-2 text-xs">{daysOpen(pi.date)} d</span>
                    </td>
                    <td className={tdNum}>{fmtNum(pi.totalBoxes, 0)}</td>
                    <td className={tdNum}>{fmtMoney(pi.grandTotal ?? pi.totalValue, pi.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div>
          <PanelHead title="Invoices raised" className="mb-2"
            note={lastShipped ? `Newest first. Last shipped ${fmtDate(lastShipped)}.` : "Newest first."} />
          {invoices.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Nothing shipped to this buyer yet.</p>
          ) : (
            <table className="w-full">
              <thead><tr>
                <th className={th}>Invoice</th><th className={th}>Date</th>
                <th className={th + " text-right"}>Boxes</th><th className={th + " text-right"}>Value</th>
              </tr></thead>
              <tbody>
                {invoices.map((fi) => (
                  <tr key={fi.id} className="border-t border-[var(--line)]">
                    <td className={td + " font-num text-xs"}>{fi.docNo}</td>
                    <td className={td + " text-[var(--muted)]"}>{fmtDate(fi.date)}</td>
                    <td className={tdNum}>{fmtNum(fi.packingList.totalBoxes, 0)}</td>
                    <td className={tdNum}>{fmtMoney(fi.commercialInvoice.total, fi.commercialInvoice.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {products.length > 0 && (
        <div className="mt-6">
          <PanelHead title="What they buy" className="mb-2" note="By boxes actually shipped, heaviest first." />
          <ul className="flex flex-wrap gap-2">
            {products.map((p) => (
              <li key={p.name} className="rounded-lg bg-[var(--panel)] px-3 py-1.5 text-sm">
                {p.name} <span className="font-num text-[var(--muted)]">{fmtNum(p.boxes, 0)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {can("parties") && <button onClick={() => onNavigate("parties")} className={btnGhost}>Open party file</button>}
        {can("proforma") && <button onClick={() => onNavigate("proforma")} className={btnGhost}>Proforma invoices</button>}
        {can("shipments") && <button onClick={() => onNavigate("shipments")} className={btnGhost}>Invoices</button>}
        {quotations.length > 0 && can("quotations") && (
          <button onClick={() => onNavigate("quotations")} className={btnGhost}>
            {quotations.length} quotation{quotations.length === 1 ? "" : "s"}
          </button>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- parties */
export function ProductRows({ products, setProducts, mode, partyBrand = "" }) {
  const update = (id, field, val) => setProducts(products.map((p) => (p.id === id ? { ...p, [field]: val } : p)));
  // Segment, category and sub-category already in use anywhere on file, offered
  // back as you type (db/046). Drawn on its own — as the tests do — the lists
  // are simply empty and every box is still typed freely.
  const app = useApp();
  const parties = (app && app.store && app.store.parties) || [];
  const suggestions = useMemo(() => masterSuggestions(parties), [parties]);
  // Weights are typed here per box in the line's own unit (netWtIn / grossWtIn
  // with weightUnit: g, kg or MT); the party form turns them into the kilograms
  // that are stored when it saves. Changing the unit changes what the typed
  // number means — it does not convert the number, exactly as with shelf life.
  // The same product can be listed more than once, in different packs. The
  // name stays the same; the pack is described beside it: the weight of one
  // piece and its unit (packWtIn / packWeightUnit), pieces per box, and a
  // secondary name that says it in the desk's own words (decisions/023).
  const add = () => setProducts([...products, { id: tempId(), name: "", secondaryName: "", packWtIn: "", packWeightUnit: "g", hsn: "", rate: 0, mrp: 0, netWtIn: 0, grossWtIn: 0, weightUnit: "g", packsPerBox: 1, weightPerPackG: 0, shelfLife: "", shelfLifeUnit: "months",
    // From the export master file (db/046).
    sapItemCode: "", sapItemName: "", boxSize: "", boxLength: "", boxBreadth: "", boxHeight: "", packingType: "Box", jarMaterial: "", jarType: "",
    segment: "", category: "", subCategory: "" }]);
  const priceLabel = mode === "international" ? "Rate / box" : "MRP / box";
  // One card per product, its boxes laid out over three lines so each has room
  // (decisions/024). The order is the desk's own: the product, then its pack —
  // weight of one piece, unit, pieces per box, secondary name — then the rest.
  return (
    <div>
      {products.length === 0 && (
        <p className={panel + " px-4 py-6 text-center text-xs text-[var(--muted)]"}>No products yet — add the first one below.</p>
      )}
      <div className="space-y-3">
        {products.map((p, i) => (
          <div key={p.id} role="group" aria-label={`Product ${i + 1}`} className={panel + " border-l-2 border-l-[var(--accent)] p-4 pl-5"}>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">Product {i + 1}</p>
              <button type="button" aria-label={`Remove product ${i + 1}`} onClick={() => setProducts(products.filter((x) => x.id !== p.id))}
                className="flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--status-danger)]">
                <Trash2 className="h-4 w-4" /> Remove
              </button>
            </div>
            {/* The line is read in bands (db/046, db/048): what the company
                calls it, how it is packed, what the box weighs, where it sits
                in the range, and what the jar is. The SAP code opens the card
                because that is the code the desk reconciles against, and the
                primary name is the name a document prints. */}
            <Band first title="What this line is called">
              <Field label="SAP code" className="md:col-span-3">
                <input aria-label="SAP code" className={input} value={p.sapItemCode || ""} onChange={(e) => update(p.id, "sapItemCode", e.target.value)} />
              </Field>
              <Field label="SAP item name" className="md:col-span-5">
                <input aria-label="SAP item name" className={input} value={p.sapItemName || ""} onChange={(e) => update(p.id, "sapItemName", e.target.value)} />
              </Field>
              <Field label="Primary product name" className="md:col-span-4">
                <input aria-label="Primary product name" className={input} value={p.name} onChange={(e) => update(p.id, "name", e.target.value)} />
              </Field>
              <Field label="Secondary name" className="md:col-span-6">
                <input aria-label="Secondary name" className={input} value={p.secondaryName || ""} onChange={(e) => update(p.id, "secondaryName", e.target.value)} />
              </Field>
              <Field label="HSN" className="md:col-span-3">
                <input aria-label="HSN" className={input} value={p.hsn} onChange={(e) => update(p.id, "hsn", e.target.value)} />
              </Field>
              <Field label={priceLabel} className="md:col-span-3">
                {mode === "international"
                  ? <input type="number" step="0.01" aria-label="Rate per box" className={input} value={p.rate} onChange={(e) => update(p.id, "rate", e.target.value)} />
                  : <input type="number" step="0.01" aria-label="MRP per box" className={input} value={p.mrp} onChange={(e) => update(p.id, "mrp", e.target.value)} />}
              </Field>
            </Band>

            {/* The pack: one piece, how many to a box, and the carton it
                travels in. The same product is listed again, under the same
                name, when it is sold in a different pack (decisions/023). */}
            <Band title="How it is packed">
              <Field label="Weight" hint="Of one piece" className="md:col-span-2">
                <input type="number" step="any" min="0" aria-label="Weight of one piece" className={input} value={p.packWtIn ?? ""} onChange={(e) => update(p.id, "packWtIn", e.target.value)} />
              </Field>
              <Field label="Unit" className="md:col-span-2">
                <select aria-label="Unit for the weight of one piece" className={input} value={weightUnitOf(p.packWeightUnit)} onChange={(e) => update(p.id, "packWeightUnit", e.target.value)}>
                  {WEIGHT_UNITS.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}
                </select>
              </Field>
              <Field label="Pieces per box" className="md:col-span-3">
                <input type="number" min="0" aria-label="Pieces per box" className={input} value={p.packsPerBox} onChange={(e) => update(p.id, "packsPerBox", e.target.value)} />
              </Field>
              <Field label="Packing type" className="md:col-span-5">
                <select aria-label="Packing type" className={input} value={p.packingType || ""} onChange={(e) => update(p.id, "packingType", e.target.value)}>
                  <option value="">—</option>
                  {/* A packing type already on the line stays on offer even
                      when it is not one of ours. The master file grows, and a
                      value this list has not heard of must not be blanked by
                      the act of opening the party and saving it. */}
                  {Array.from(new Set([...PACKING_TYPES, p.packingType].filter(Boolean)))
                    .map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              {/* db/049: the carton is three sides, not a word. The readable
                  "31 x 24 x 12" is written from these by save_party, so there
                  is still one place the measurement is entered. */}
              <fieldset className="md:col-span-12">
                <legend className={label + " flex items-center gap-1.5"}>
                  <span>Box size</span>
                  <PageNote text="The outer carton, in centimetres: length, breadth and height. Leave them at nothing until the carton is known." name="What this box is for" small />
                </legend>
                <div className="grid gap-3 md:grid-cols-3">
                  {[["L", "boxLength", "Box length in centimetres"],
                    ["B", "boxBreadth", "Box breadth in centimetres"],
                    ["H", "boxHeight", "Box height in centimetres"]].map(([side, key, spoken]) => (
                    <label key={key} className="block">
                      <span className="mb-1 block text-xs text-[var(--muted)]">{side}</span>
                      <input type="number" step="any" min="0" aria-label={spoken} className={input}
                        value={p[key] === 0 || p[key] == null ? "" : p[key]}
                        onChange={(e) => update(p.id, key, e.target.value)} />
                    </label>
                  ))}
                </div>
              </fieldset>
            </Band>

            {/* Typed per box in this line's own unit; stored in kilograms with
                the unit beside it. Changing the unit changes what the typed
                number means — it does not convert it, exactly as with shelf
                life. */}
            <Band title="What the box weighs, and how long it keeps">
              <Field label="Net wt / box" className="md:col-span-3">
                <input type="number" step="any" min="0" aria-label="Net weight per box" className={input} value={p.netWtIn} onChange={(e) => update(p.id, "netWtIn", e.target.value)} />
              </Field>
              <Field label="Gross wt / box" className="md:col-span-3">
                <input type="number" step="any" min="0" aria-label="Gross weight per box" className={input} value={p.grossWtIn} onChange={(e) => update(p.id, "grossWtIn", e.target.value)} />
              </Field>
              <Field label="Box wt unit" className="md:col-span-2">
                <select aria-label="Box weight unit" className={input} value={weightUnitOf(p.weightUnit)} onChange={(e) => update(p.id, "weightUnit", e.target.value)}>
                  {WEIGHT_UNITS.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}
                </select>
              </Field>
              <div className="md:col-span-4">
                <span className={label}>Shelf life</span>
                <span className="flex gap-2">
                  <input type="number" min="0" step="1" aria-label="Shelf life" className={input} value={toNumber(p.shelfLife) > 0 || p.shelfLife === "" ? p.shelfLife : ""}
                    onChange={(e) => update(p.id, "shelfLife", e.target.value)} />
                  <select aria-label="Shelf life in months or years" className={input} value={p.shelfLifeUnit === "years" ? "years" : "months"}
                    onChange={(e) => update(p.id, "shelfLifeUnit", e.target.value)}>
                    {SHELF_LIFE_UNITS.map((u) => <option key={u} value={u}>{u === "years" ? "Years" : "Months"}</option>)}
                  </select>
                </span>
              </div>
            </Band>

            {/* Analytics groups by these three, so they belong on the line and
                are never guessed from the product's name. */}
            <Band title="Where it sits in the range">
              <Field label="Segment" className="md:col-span-4">
                <input aria-label="Segment" list="master-segments" className={input} value={p.segment || ""} onChange={(e) => update(p.id, "segment", e.target.value)} />
              </Field>
              <Field label="Category" className="md:col-span-4">
                <input aria-label="Category" list="master-categories" className={input} value={p.category || ""} onChange={(e) => update(p.id, "category", e.target.value)} />
              </Field>
              <Field label="Sub-category" className="md:col-span-4">
                <input aria-label="Sub-category" list="master-sub-categories" className={input} value={p.subCategory || ""} onChange={(e) => update(p.id, "subCategory", e.target.value)} />
              </Field>
              {/* db/055: a buyer who sells under two brands — Food Mill takes
                  both Puregro and Bakeroo. Left empty, which is the normal
                  case, the line simply follows the buyer's own brand, so
                  correcting that one box still moves every ordinary line. */}
              <Field label="Brand" className="md:col-span-12"
                hint={partyBrand ? `Only if this line is not ${partyBrand}` : "Only if this line differs from the buyer's brand"}>
                <input aria-label="Brand" list="known-brands" className={input}
                  placeholder={partyBrand} value={p.brand || ""} onChange={(e) => update(p.id, "brand", e.target.value)} />
              </Field>
            </Band>

            {/* The jar: what kind it is, then what it is made of. Empty on
                every line until the master file carries it. */}
            <Band title="The jar">
              <Field label="Jar type" className="md:col-span-6">
                <input aria-label="Jar type" className={input} value={p.jarType || ""} onChange={(e) => update(p.id, "jarType", e.target.value)} />
              </Field>
              <Field label="Material of jar" className="md:col-span-6">
                <input aria-label="Material of jar" className={input} value={p.jarMaterial || ""} onChange={(e) => update(p.id, "jarMaterial", e.target.value)} />
              </Field>
            </Band>
          </div>
        ))}
      </div>
      {/* The values already in use, offered as you type. A new one is still
          typed freely — the master file grows, and the console must not fight it. */}
      <datalist id="master-segments">{suggestions.segment.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="master-categories">{suggestions.category.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="master-sub-categories">{suggestions.subCategory.map((v) => <option key={v} value={v} />)}</datalist>
      <button type="button" onClick={add}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--line)] py-3 text-sm text-[var(--accent)] hover:border-[var(--accent)]">
        <Plus className="h-4 w-4" /> Add product line
      </button>
    </div>
  );
}

/* A product row as the party form holds it: weights as typed, in the row's own
   unit. A saved party gives kilograms plus the unit they were typed in, so the
   number is shown back the way it was entered. A draft holds the row as it was
   left; one saved before units existed holds grams (netWtG / grossWtG).     */
function productFormRow(p) {
  const row = boxWeightRow(p);
  // The weight of one piece, as typed. A saved party gives grams plus the unit
  // it was typed in; a line with none shows an empty box, not a zero.
  const unit = weightUnitOf(row.packWeightUnit);
  if (row.packWtIn !== undefined) return { ...row, packWeightUnit: unit };
  const typed = weightFromGrams(row.weightPerPackG, unit);
  return { ...row, packWeightUnit: unit, packWtIn: typed > 0 ? typed : "" };
}

function boxWeightRow(p) {
  if (p.netWtIn !== undefined || p.grossWtIn !== undefined) return { ...p, weightUnit: weightUnitOf(p.weightUnit) };
  if (p.netWtG !== undefined || p.grossWtG !== undefined) {
    const { netWtG, grossWtG, ...rest } = p;
    return { ...rest, weightUnit: "g", netWtIn: netWtG, grossWtIn: grossWtG };
  }
  const unit = weightUnitOf(p.weightUnit);
  return { ...p, weightUnit: unit, netWtIn: weightFromKg(p.netWt, unit), grossWtIn: weightFromKg(p.grossWt, unit) };
}

/* The shape a buyer's documents take (db/040), on screen.
 *
 * One panel, shown twice: in the party master, where the desk sets a buyer's
 * standing format, and on the invoice form, where it can be changed for this
 * one shipment without touching the buyer's own.
 *
 * It works on the raw object, not the cleaned one, so a line the desk has
 * only half typed does not vanish under their hands. Cleaning happens where
 * it is saved — and again in the database, which has the last word.
 */
export function DocFormatPanel({ value, onChange, note }) {
  const hide = Array.isArray(value && value.hide) ? value.hide : [];
  const extra = Array.isArray(value && value.extra) ? value.extra : [];
  const put = (next) => onChange({ hide, extra, ...next });
  const toggle = (id) => put({ hide: hide.includes(id) ? hide.filter((x) => x !== id) : [...hide, id] });
  const setLine = (i, k, v) => put({ extra: extra.map((e, j) => (j === i ? { ...e, [k]: v } : e)) });
  const full = extra.length >= 10;

  return (
    <div className={panel + " mb-5 p-4"}>
      <PanelHead title="What these documents show"
        note={note || "Every block is shown unless you switch it off here, and the lines you add are printed on the commercial invoice, the export invoice and the packing list alike."} />

      {/* db/043: twelve of them now, so they are grouped by where on the page
          they sit — the owner's trouble was not the count but not knowing
          which part of the invoice a name referred to. */}
      <p className={label}>Blocks to leave off</p>
      {DOC_GROUPS.map((g) => (
        <div key={g} className="mb-4">
          <p className="mb-1.5 text-xs text-[var(--muted)]">{g}</p>
          <div className="grid gap-2.5 md:grid-cols-3">
            {DOC_BLOCKS.filter((b) => b.group === g).map((b) => (
              <label key={b.id} className="flex items-start gap-2 text-sm text-[var(--text)]">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                  checked={hide.includes(b.id)} onChange={() => toggle(b.id)} />
                <span className="flex items-center gap-1.5">
                  <span>{b.title}</span>
                  <PageNote text={b.note} name={`What "${b.title}" covers`} small />
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
      <p className="mb-5 text-xs text-[var(--muted)]">
        The goods, the carton count and the signature are not on this list: a document without them is not an invoice.
      </p>

      <p className={label}>Lines of your own</p>
      {extra.length === 0 && (
        <p className="mb-3 text-xs text-[var(--muted)]">None. The documents carry what they always have.</p>
      )}
      {extra.map((e, i) => (
        <div key={i} className="mb-4 border-b border-[var(--line)] pb-3 last:border-0">
          <div className="grid items-end gap-3 md:grid-cols-[1fr_1fr_13rem_auto]">
            <Field label={`Line ${i + 1} — heading`}
              hint="The words printed at the start of the line. Leave it empty if the line is a sentence of its own, such as a bank's name.">
              <input className={input} list="doc-extra-labels" placeholder="Documentary Credit No."
                value={e.label || ""} onChange={(ev) => setLine(i, "label", ev.target.value)} />
            </Field>
            <Field label="What follows it"
              hint="Leave this empty and every invoice drawn in this shape asks you for it, because it changes with every shipment. Type something and those exact words print every time instead.">
              <input className={input} placeholder="leave empty to be asked each time"
                aria-label={`What follows line ${i + 1}`}
                value={e.value || ""} onChange={(ev) => setLine(i, "value", ev.target.value)} />
            </Field>
            <Field label="Where it goes">
              <select className={input} aria-label={`Where line ${i + 1} goes`}
                value={e.place || "details"} onChange={(ev) => setLine(i, "place", ev.target.value)}>
                {DOC_PLACES.map((pl) => <option key={pl.id} value={pl.id}>{pl.title}</option>)}
              </select>
            </Field>
            <button type="button" className="mb-2.5" aria-label={`Remove line ${i + 1}`}
              onClick={() => put({ extra: extra.filter((_, j) => j !== i) })}>
              <Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" />
            </button>
          </div>
          {/* Seeing it settles heading-versus-words without anyone explaining it. */}
          <p className="mt-1 text-xs text-[var(--muted)]">
            {e.label || e.value
              ? <React.Fragment>Prints as <span className="text-[var(--text)]">{extraPreview(e)}</span>{e.label && !e.value ? " — and every invoice will ask you for it" : ""}</React.Fragment>
              : "Nothing typed yet, so this line prints nothing."}
          </p>
        </div>
      ))}
      {/* The headings this desk has needed so far, offered but never forced. */}
      <datalist id="doc-extra-labels">
        {["Documentary Credit No.", "Date", "Consignment Note", "L/C Issuing Bank", "Contract No.", "Purchase Order No."]
          .map((n) => <option key={n} value={n} />)}
      </datalist>
      <button type="button" className={btnGhost + " flex items-center gap-1.5"} disabled={full}
        onClick={() => put({ extra: [...extra, { label: "", value: "", place: "details" }] })}>
        <Plus className="h-4 w-4" /> Add a line
      </button>
      {full && <p className="mt-2 text-xs text-[var(--muted)]">Ten lines is the most a document carries.</p>}
    </div>
  );
}

/* What a shape does, in a line, so nobody has to open it to remember. */
export function ShapeSummary({ format }) {
  const fmt = docFormat(format);
  if (isPlain(fmt)) return <p className="text-xs text-[var(--muted)]">Everything the documents normally show, and nothing added.</p>;
  const off = fmt.hide.map((id) => (DOC_BLOCKS.find((b) => b.id === id) || {}).title).filter(Boolean);
  return (
    <div className="text-xs text-[var(--muted)]">
      {off.length > 0 && <p>Leaves off: {off.join(" · ")}</p>}
      {fmt.extra.length > 0 && <p className="mt-1">Adds: {fmt.extra.map((e) => e.label || e.value).join(" · ")}</p>}
    </div>
  );
}

/* Pick a shape by name (db/041) — on a buyer, and on an invoice.
 *
 * This is the whole of the choosing. The shape itself is made once, under
 * View or Edit party, and after that it is never typed again: twenty buyers
 * can be drawn in the same one, and changing that one changes what all twenty
 * get next time.
 */
function DocShapePicker({ value, onChange, note, label = "Drawn in" }) {
  const { store } = useApp();
  const shapes = store.docShapes || [];
  const chosen = shapes.find((x) => x.id === value);
  return (
    <div className={panel + " mb-5 p-4"}>
      <PanelHead title="Document shape" note={note} />
      <div className="grid gap-4 md:grid-cols-[20rem_1fr] md:items-center">
        <Field label={label}>
          <select className={input} value={value || ""} onChange={(e) => onChange(e.target.value)}>
            <option value="">The usual documents</option>
            {shapes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        <ShapeSummary format={chosen ? chosen.format : null} />
      </div>
      {shapes.length === 0 && (
        <p className="mt-3 text-xs text-[var(--muted)]">
          No shapes have been made yet. They are made once under View or Edit party, and picked by name from here afterwards.
        </p>
      )}
    </div>
  );
}

/* Where shapes are made and changed — one list, on the party screen.
 *
 * Changing a shape changes the invoices raised AFTER it and nothing else:
 * every invoice keeps a copy of the shape as it stood the day it went out.
 */
function DocShapesPanel({ shapes, onSave, onRemove }) {
  const [openId, setOpenId] = useState(null);     // a shape's id, or "new"
  const [name, setName] = useState("");
  const [format, setFormat] = useState({ hide: [], extra: [] });
  const [confirmId, setConfirmId] = useState(null);
  const open = (x) => {
    setConfirmId(null);
    setOpenId(x ? x.id : "new");
    setName(x ? x.name : "");
    setFormat(x ? x.format : { hide: [], extra: [] });
  };
  const close = () => { setOpenId(null); setConfirmId(null); };

  return (
    <div className={card + " mb-6 p-6"}>
      <PanelHead title="Document shapes"
        note="A shape says what a set of documents leaves off and what it adds. Make one here, give it a name, and pick it by name on a buyer or on an invoice — any number of buyers can share one. Changing a shape changes the invoices raised after it; paper already sent keeps the shape it went out in.">
        {openId === null && (
          <button type="button" className={btnGhost + " flex items-center gap-1.5"} onClick={() => open(null)}>
            <Plus className="h-4 w-4" /> New shape
          </button>
        )}
      </PanelHead>

      {shapes.length === 0 && openId === null && (
        <p className="text-sm text-[var(--muted)]">None yet. Every buyer gets the usual documents until a shape is made and picked.</p>
      )}

      {openId === null && shapes.length > 0 && (
        <div className="divide-y divide-[var(--line)]">
          {shapes.map((x) => (
            <div key={x.id} className="flex items-start justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-medium">{x.name}</p>
                <div className="mt-1"><ShapeSummary format={x.format} /></div>
              </div>
              <span className="flex shrink-0 items-center gap-3">
                <button type="button" className="text-xs text-[var(--accent)]" onClick={() => open(x)}>Change</button>
                {confirmId === x.id ? (
                  <React.Fragment>
                    <span className="text-xs text-[var(--muted)]">Put it away?</span>
                    <button type="button" className="text-xs text-[var(--status-danger)]"
                      onClick={() => { setConfirmId(null); onRemove(x); }}>Yes</button>
                    <button type="button" className="text-xs text-[var(--muted)]" onClick={() => setConfirmId(null)}>No</button>
                  </React.Fragment>
                ) : (
                  <button type="button" className="text-xs text-[var(--muted)]" aria-label={`Put away ${x.name}`}
                    onClick={() => setConfirmId(x.id)}>Put away</button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {openId !== null && (
        <React.Fragment>
          <div className="mb-4 md:w-80">
            <Field label="Name" hint="What the desk calls this set of documents — the name you will pick from a list afterwards.">
              <input className={input} placeholder="Nepal L/C set" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          </div>
          <DocFormatPanel value={format} onChange={setFormat} />
          <div className="flex justify-end gap-3">
            <button type="button" onClick={close} className={btnGhost}>Cancel</button>
            <button type="button" className={btn} disabled={!name.trim()}
              onClick={async () => {
                if (await onSave({ id: openId === "new" ? undefined : openId, name: name.trim(), format: docFormat(format) })) close();
              }}>
              {openId === "new" ? "Make this shape" : "Save changes"}
            </button>
          </div>
          {!name.trim() && <p className="mt-2 text-right text-xs text-[var(--muted)]">A shape needs a name before it can be saved.</p>}
        </React.Fragment>
      )}
    </div>
  );
}

function PartyForm({ tab, initial, draft, onSave, onSaveDraft, onCancel, closable = true, cancelLabel = "Cancel" }) {
  const isEdit = Boolean(initial);
  /* Brands already in use anywhere on file, offered back as you type
     (db/054). Drawn on its own — as the tests do — the list is simply empty
     and the box is still typed freely. */
  const partyApp = useApp();
  const knownBrands = useMemo(
    () => brandsInUse((partyApp && partyApp.store && partyApp.store.parties) || []),
    [partyApp]);
  // Continuing a draft (db/017): the form starts exactly as it was left — the
  // boxes, the product rows with their weights as typed, the list of conditions.
  const left = draft && draft.payload && typeof draft.payload === "object" ? draft.payload : null;
  const blank = {
    type: tab, buyerName: "", buyerAddress: "", consigneeName: "", consigneeAddress: "",
    country: tab === "domestic" ? "India" : "", currency: tab === "domestic" ? "INR" : "USD",
    shipmentTerm: "", paymentTerm: "", conditions: "", portOfLoading: "", destinationPort: "",
    consigneeOptions: [], altBuyers: [], notifyParties: [],
    buyerMobile: "", buyerEmail: "", buyerTaxId: "", consigneeMobile: "", consigneeEmail: "", consigneeTaxId: "",
    // From the export master file (db/046): the SAP customer code, the second
    // customer the goods are consigned to, and the notify party.
    partyCode: "", consigneeCode: "",
    notifyName: "", notifyAddress: "", notifyContact: "",
    // db/054: whose brand this buyer sells under. Blank on a new party —
    // never guessed from a product name.
    brand: "",
    // Which named shape this buyer's documents are drawn in (db/041). Empty
    // is the usual documents, which is what every party on file had before.
    docFormatId: "",
  };
  // db/048: whatever the form is started from — a party read back, a draft
  // saved before the two lists became one, or nothing — it opens with a single
  // list of other names. A draft written by the older form carries altBuyers
  // and the notify boxes and no list at all; rebuilding it here is what keeps
  // those names from disappearing when the draft is continued.
  const [f, setF] = useState(() => {
    const start = initial || (left && left.f && typeof left.f === "object" ? { ...blank, ...left.f, type: tab } : blank);
    return { ...start, notifyParties: otherNames(
      { name: start.notifyName, address: start.notifyAddress, contact: start.notifyContact },
      start.notifyParties && start.notifyParties.length ? start.notifyParties : (start.altBuyers || [])) };
  });
  const [products, setProducts] = useState(() => (left && Array.isArray(left.products)
    ? left.products
    : (initial ? initial.products : [])).map(productFormRow));
  // Conditions are edited as a list and saved as one text, a condition per
  // line. There is always at least one box to type into.
  const [conditions, setConditions] = useState(() => {
    if (left && Array.isArray(left.conditions) && left.conditions.length) return left.conditions;
    const list = conditionsFromText(initial ? initial.conditions : "");
    return list.length ? list : [""];
  });
  const set = (k, v) => setF({ ...f, [k]: v });
  // The second party on the form is the same field for both kinds of party, but
  // it is called what the desk calls it: the consignee on an export party, the
  // ship-to on a private-label one (decisions/017).
  const names = tab === "international"
    ? { name: "Consignee name", address: "Consignee address", others: "Notify party", inHint: "the consignee", who: "Consignee" }
    : { name: "Ship-to name", address: "Shipping address", others: "Other buyer and ship-to names", inHint: "the ship-to name", who: "Ship-to" };
  // Mobile, mail id and tax id — one set under the buyer's address, one under
  // the consignee's / ship-to's (db/021, decisions/025). Kept as typed: a
  // number may carry a country code, a tax id is whatever that country issues.
  const contactBoxes = (who, keys) => [
    ["mobile contact no.", keys[0], "tel"], ["mail id", keys[1], "email"], ["tax id", keys[2], "text"],
  ].map(([label, key, mode]) => (
    <Field key={key} label={`${who} ${label}`}>
      <input className={input} inputMode={mode} value={f[key] || ""} onChange={(e) => set(key, e.target.value)} />
    </Field>
  ));
  // db/048: one list of other names, not two. The notify party and what this
  // form used to call "other buyer or consignee" are the same thing — another
  // name this party orders or receives under — so they are asked for once,
  // each with a contact detail of its own.
  const others = f.notifyParties || [];
  const setOther = (i, k, v) => set("notifyParties", others.map((b, j) => (j === i ? { ...b, [k]: v } : b)));

  return (
    <div className={card + " mb-6 p-6"}>
      <div className="mb-5 flex items-start justify-between">
        <div>
          <span className="flex items-center gap-2">
            <p className="font-display text-lg">{isEdit ? "Edit" : draft ? "Draft" : "New"} {tab === "international" ? "international" : "private-label"} party</p>
            <PageNote name="What this form does"
              text="Editing later only affects future documents — anything already issued keeps the values it was created with. Changes land in the audit log." />
          </span>
          {draft && <p className="mt-1 text-xs text-[var(--muted)]">Continuing the draft saved by {draft.savedBy || "—"} · {fmtWhen(draft.updatedAt)}</p>}
        </div>
        {closable && <button onClick={onCancel} aria-label="Close"><X className="h-4 w-4 text-[var(--muted)]" /></button>}
      </div>
      {/* Who buys. db/046: the code this buyer is known by in the export
          master file and in SAP. Two parties cannot hold the same one. */}
      <Section first title="Buyer" note="The party that places the order. The proforma is addressed to this name unless another is picked when it is raised.">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Buyer code" hint="As in the export master file">
            <input className={input} value={f.partyCode || ""} onChange={(e) => set("partyCode", e.target.value)} />
          </Field>
          <Field label="Buyer name" className="md:col-span-2"><input className={input} value={f.buyerName} onChange={(e) => set("buyerName", e.target.value)} /></Field>
          {/* db/054: whose brand this buyer sells under. "Pintola" for our
              own brand, otherwise the buyer's own label. Analytics splits
              Pintola from private label on exactly this box, so it is typed
              and never guessed from a product name — a SAP name beginning
              "Dubai" says where the goods went, not whose brand it is. */}
          <Field label="Brand" hint='Whose label it sells under — "Pintola" for ours'>
            <input className={input} list="known-brands" value={f.brand || ""} onChange={(e) => set("brand", e.target.value)} />
            <datalist id="known-brands">{knownBrands.map((b) => <option key={b} value={b} />)}</datalist>
          </Field>
          <Field label="Buyer address" className="md:col-span-3"><input className={input} value={f.buyerAddress} onChange={(e) => set("buyerAddress", e.target.value)} /></Field>
          {contactBoxes("Buyer", ["buyerMobile", "buyerEmail", "buyerTaxId"])}
        </div>
      </Section>
      {/* Who receives. db/047: the master file's "second customer" IS this
          name, so it is asked for once, and its code opens the group the way
          the buyer's code opens the buyer's. */}
      <Section title={names.who} note={`Where the goods go. Often the buyer under the same name, sometimes a warehouse or an agent — ${names.inHint} is the name the bill of lading carries.`}>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label={`${names.who} code`} hint="Its own code in the export master file">
            <input className={input} value={f.consigneeCode || ""} onChange={(e) => set("consigneeCode", e.target.value)} />
          </Field>
          <Field label={names.name} className="md:col-span-2"><input className={input} value={f.consigneeName} onChange={(e) => set("consigneeName", e.target.value)} /></Field>
          <Field label={names.address} className="md:col-span-3"><input className={input} value={f.consigneeAddress} onChange={(e) => set("consigneeAddress", e.target.value)} /></Field>
          {contactBoxes(names.who, ["consigneeMobile", "consigneeEmail", "consigneeTaxId"])}
        </div>
      </Section>
      {/* db/048: one list, not two. The notify party IS the other name this
          party orders or receives under, so it is asked for once and every
          name on the list can be picked as the buyer or as the consignee. */}
      <Section title={names.others}
        note={`Any other name this party orders or receives under — the name a shipping line notifies, an agent, a group company. Every name here, along with the buyer and ${names.inHint}, can be picked as the buyer or as the consignee when a quotation or proforma is raised.`}>
        {others.map((b, i) => (
          <div key={i} className="mb-2 grid items-end gap-3 md:grid-cols-[1.2fr_2fr_1.3fr_auto]">
            <Field label={`Name ${i + 1}`}><input className={input} value={b.name || ""} onChange={(e) => setOther(i, "name", e.target.value)} /></Field>
            <Field label={`Address ${i + 1}`}><input className={input} value={b.address || ""} onChange={(e) => setOther(i, "address", e.target.value)} /></Field>
            <Field label={`Contact ${i + 1}`} hint="Telephone, mail id or tax number, as the master file keeps it">
              <input className={input} value={b.contact || ""} onChange={(e) => setOther(i, "contact", e.target.value)} />
            </Field>
            <button type="button" className="mb-2.5" aria-label={`Remove name ${i + 1}`} onClick={() => set("notifyParties", others.filter((_, j) => j !== i))}>
              <Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" />
            </button>
          </div>
        ))}
        <button type="button" className={btnGhost + " flex items-center gap-1.5"} onClick={() => set("notifyParties", [...others, { name: "", address: "", contact: "" }])}>
          <Plus className="h-4 w-4" /> Add another name
        </button>
      </Section>
      <Section title="Terms" note="What this party trades on. Each of these starts every quotation and proforma raised for them, and can still be changed on the document itself.">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Country"><input className={input} value={f.country} onChange={(e) => set("country", e.target.value)} /></Field>
          <Field label="Currency">
            <select className={input} value={f.currency} onChange={(e) => set("currency", e.target.value)}>
              <option value="USD">USD</option><option value="INR">INR</option>
            </select>
          </Field>
          <Field label="Shipment term"><input className={input} placeholder="FOB / CIF / CNF" value={f.shipmentTerm} onChange={(e) => set("shipmentTerm", e.target.value)} /></Field>
          <Field label="Payment term" className="md:col-span-3"><input className={input} value={f.paymentTerm} onChange={(e) => set("paymentTerm", e.target.value)} /></Field>
        </div>
      </Section>
      <Section title="Conditions" note="Printed on every proforma raised for this party, each on its own line.">
        {conditions.map((c, i) => (
          <div key={i} className="mb-2 grid items-end gap-3 md:grid-cols-[1fr_auto]">
            <Field label={`Condition ${i + 1}`}>
              <input className={input} value={c} onChange={(e) => setConditions(conditions.map((x, j) => (j === i ? e.target.value : x)))} />
            </Field>
            {conditions.length > 1 && (
              <button type="button" className="mb-2.5" aria-label={`Remove condition ${i + 1}`} onClick={() => setConditions(conditions.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" />
              </button>
            )}
          </div>
        ))}
        <button type="button" className={btnGhost + " flex items-center gap-1.5"} onClick={() => setConditions([...conditions, ""])}>
          <Plus className="h-4 w-4" /> Add another condition
        </button>
      </Section>
      {/* db/041: picked by name, never typed here. It draws its own heading
          inside its own panel, so it needs the rule but not a Section. */}
      <div className="mb-5 mt-6 border-t border-[var(--line)] pt-6">
        <DocShapePicker value={f.docFormatId} onChange={(v) => set("docFormatId", v)}
          note="Which shape this buyer's invoices, export invoices and packing lists are drawn in. Every invoice you raise for them starts here; an invoice already raised keeps the shape it went out in." />
      </div>
      <Section title="Products" note="The price list for this party. A rate of zero is a line waiting to be priced, not a free one.">
        <ProductRows products={products} setProducts={setProducts} mode={tab} partyBrand={f.brand || ""} />
      </Section>
      <div className="mt-5 flex justify-end gap-3">
        <button onClick={onCancel} className={btnGhost}>{cancelLabel}</button>
        {/* A draft is the form as it stands — half-filled is fine. Nothing is checked until the party is created. */}
        {onSaveDraft && (
          <button className={btnGhost} onClick={() => onSaveDraft({
            title: [String(f.buyerName || "").trim() || "Untitled party", tab === "international" ? "International" : "Private label / India"].join(" · "),
            payload: { tab, f, products, conditions },
          })}>Save draft</button>
        )}
        <button
          onClick={() => {
            // db/048: the form keeps one list of other names; the database
            // keeps the first of them in the notify columns and the rest in
            // alt_buyers. Splitting it here, rather than in the RPC, is what
            // lets the form ask for it once.
            const named = others.map((b) => ({
              name: String(b.name || "").trim(),
              address: String(b.address || "").trim(),
              contact: String(b.contact || "").trim(),
            })).filter((b) => b.name !== "");
            const [notify = { name: "", address: "", contact: "" }, ...rest] = named;
            // Every name this party answers to is offered as the consignee on
            // a document, so the list travels with the party and from there to
            // the proforma and the invoice.
            const consigneeOptions = Array.from(new Set([
              ...(f.consigneeOptions || []), f.consigneeName, ...named.map((b) => b.name),
            ].filter(Boolean)));
            // Typed per box in the line's own unit; stored in kilograms per box, with the unit beside it.
            const lines = products.map(({ netWtIn, grossWtIn, packWtIn, ...p }) => ({
              ...p, weightUnit: weightUnitOf(p.weightUnit),
              netWt: kgFromWeight(netWtIn, p.weightUnit), grossWt: kgFromWeight(grossWtIn, p.weightUnit),
              // The weight of one piece: typed in its own unit, stored in grams, with the unit beside it.
              packWeightUnit: weightUnitOf(p.packWeightUnit), weightPerPackG: gramsFromWeight(packWtIn, p.packWeightUnit),
              secondaryName: String(p.secondaryName || "").trim(),
            }));
            const party = { ...f, conditions: conditionsToText(conditions), products: lines, consigneeOptions,
              notifyName: notify.name, notifyAddress: notify.address, notifyContact: notify.contact,
              altBuyers: rest, docFormatId: f.docFormatId || "" };
            onSave(isEdit ? party : { id: tempId(), ...party });
          }}
          className={btn}
        >
          {isEdit ? "Save changes" : "Create party"}
        </button>
      </div>
    </div>
  );
}


const PARTY_KINDS = [["international", "International"], ["domestic", "Private label / India"]];

/* Two views of one page (decisions/018). "create" is party creation: the form,
   open, for the kind of party picked. "list" is View or Edit party: every
   party on file, under International and Private label / India, each with
   Edit and Delete. The list is kept off the creation screen on purpose.    */
function PartiesPage({ initialView = "create" }) {
  const { store, refresh, route, navigate } = useApp();
  // "create" | "list". Inside the console the two screens are places in the
  // address bar (#/parties and #/parties/list), so Back moves between them.
  // Drawn on its own — as the tests do — it keeps the choice itself.
  const routed = typeof navigate === "function" && Boolean(route);
  const [localView, setLocalView] = useState(initialView);
  const view = routed ? (route.view === "list" ? "list" : "create") : localView;
  const setView = (next) => (routed ? navigate("parties", next === "list" ? "list" : "") : setLocalView(next));
  const [tab, setTab] = useState("international");      // the kind of party being created
  const [formKey, setFormKey] = useState(0);            // a new number gives a clean creation form
  const [formDraft, setFormDraft] = useState(null);     // the draft the creation form was started from, if any
  // Parties that are not created yet. They are the only thing listed on the
  // creation screen; a created party moves to View or Edit party (decisions/019).
  const partyDrafts = store.drafts.filter((d) => d.kind === "party");
  const freshForm = () => { setFormDraft(null); setFormKey((k) => k + 1); };
  const [editingId, setEditingId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [saveError, setSaveError] = useState("");
  // What just happened, and whether it ends with the way to the list — only
  // "a party was created" does.
  const [notice, setNoticeState] = useState({ text: "", toList: false });
  const setNotice = (text, toList = false) => setNoticeState({ text, toList });

  const editing = store.parties.find((p) => p.id === editingId);
  const show = (next) => { setSaveError(""); setNotice(""); setEditingId(null); setConfirmId(null); setView(next); };
  // Arriving at a screen by Back or Forward starts it as clean as arriving by a
  // button: no half-open edit, no confirmation waiting, no message from the
  // other screen.
  const arrivedAt = useRef(view);
  useEffect(() => {
    if (arrivedAt.current === view) return;
    arrivedAt.current = view;
    setEditingId(null); setConfirmId(null); setSaveError(""); setNotice("");
  }, [view]);

  // Created from a draft, the party and the draft's retirement are one
  // transaction; otherwise it is an ordinary save.
  const createParty = async (p) => {
    const products = (p.products || [])
      .filter((x) => String(x.name || "").trim() !== "")
      .map((x) => pick(x, PARTY_PRODUCT_KEYS));
    const message = await attempt(async () => {
      const body = { ...pick(p, PARTY_KEYS), products };
      if (formDraft) await call("raise_from_draft", { p_draft: formDraft.id, p: body });
      else await call("save_party", { p: body });
      await refresh();
    });
    setSaveError(message);
    return message === "";
  };

  const saveDraft = async ({ title, payload }) => {
    const message = await attempt(async () => {
      await call("save_draft", { p: pick({
        kind: "party", title, payload,
        id: formDraft ? formDraft.id : undefined, expectedUpdatedAt: formDraft ? formDraft.updatedAt : undefined,
      }, DRAFT_KEYS) });
      await refresh();
    });
    setSaveError(message);
    if (!message) { freshForm(); setNotice("Draft saved. It is listed below under Draft parties — it is not a party yet."); window.scrollTo(0, 0); }
  };

  const discardDraft = async (d) => {
    const message = await attempt(async () => {
      await call("delete_draft", { p_id: d.id });
      await refresh();
    });
    setSaveError(message);
    if (!message) { if (formDraft && formDraft.id === d.id) freshForm(); setNotice("Draft discarded."); }
  };

  const resumeDraft = (d) => {
    setSaveError(""); setNotice("");
    setTab(d.payload && d.payload.tab === "domestic" ? "domestic" : "international");
    setFormDraft(d); setFormKey((k) => k + 1);
    window.scrollTo(0, 0);
  };

  // One call: the party and its product lines are saved in a single transaction.
  const saveParty = async (p) => {
    const products = (p.products || [])
      .filter((x) => String(x.name || "").trim() !== "")
      .map((x) => pick(x, PARTY_PRODUCT_KEYS));
    const message = await attempt(async () => {
      await call("save_party", { p: { ...pick(p, PARTY_KEYS), products } });
      await refresh();
    });
    setSaveError(message);
    return message === "";
  };

  // db/041. Making, renaming and changing a shape are one call; putting one
  // away is the same call with "remove", and never touches a party or an
  // invoice — a party that pointed at it falls back to the usual documents,
  // and an invoice keeps the copy it froze.
  const saveShape = async (shape) => {
    const message = await attempt(async () => {
      await call("save_doc_format", { p: pick(shape, DOC_FORMAT_KEYS) });
      await refresh();
    });
    setSaveError(message);
    if (!message) setNotice(`Document shape "${shape.name}" saved. Pick it by name on a buyer or an invoice.`);
    return message === "";
  };

  const removeShape = async (shape) => {
    const message = await attempt(async () => {
      await call("save_doc_format", { p: { id: shape.id, remove: true } });
      await refresh();
    });
    setSaveError(message);
    if (!message) setNotice(`"${shape.name}" was put away. Buyers that used it get the usual documents from now on; invoices already raised are untouched.`);
  };

  const deleteParty = async (p) => {
    const message = await attempt(async () => {
      await call("delete_party", { p_id: p.id });
      await refresh();
    });
    setSaveError(message);
    if (!message) { setConfirmId(null); setNotice(`${p.buyerName} was removed from the list.`); }
  };

  // The price list, one row per product — the shape that is useful in Excel.
  const priceList = store.parties.flatMap((p) => (p.products.length ? p.products : [null]).map((prod) => ({ p, prod })));
  const excelColumns = [
    { label: "Buyer", value: (r) => r.p.buyerName, width: 32 },
    { label: "Other names", value: (r) => (r.p.notifyParties || []).map((b) => [b.name, b.address, b.contact].filter(Boolean).join(" — ")).join("; "), width: 40 },
    { label: "Type", value: (r) => r.p.type },
    { label: "Buyer mobile", value: (r) => r.p.buyerMobile, width: 18 },
    { label: "Buyer mail id", value: (r) => r.p.buyerEmail, width: 28 },
    { label: "Buyer tax id", value: (r) => r.p.buyerTaxId, width: 18 },
    { label: "Consignee / ship-to mobile", value: (r) => r.p.consigneeMobile, width: 18 },
    { label: "Consignee / ship-to mail id", value: (r) => r.p.consigneeEmail, width: 28 },
    { label: "Consignee / ship-to tax id", value: (r) => r.p.consigneeTaxId, width: 18 },
    { label: "Country", value: (r) => r.p.country },
    { label: "Currency", value: (r) => r.p.currency, width: 10 },
    { label: "Shipment term", value: (r) => r.p.shipmentTerm },
    { label: "Payment term", value: (r) => r.p.paymentTerm, width: 30 },
    { label: "Product", value: (r) => (r.prod ? r.prod.name : ""), width: 30 },
    { label: "Secondary name", value: (r) => (r.prod ? r.prod.secondaryName : ""), width: 32 },
    { label: "Weight / piece", value: (r) => (r.prod ? packWeightText(r.prod.weightPerPackG, r.prod.packWeightUnit) : "") },
    { label: "HSN", value: (r) => (r.prod ? r.prod.hsn : "") },
    { label: "Rate / box", value: (r) => (r.prod ? r.prod.rate : "") },
    { label: "MRP / box", value: (r) => (r.prod ? r.prod.mrp : "") },
    { label: "Units / box", value: (r) => (r.prod ? r.prod.packsPerBox : "") },
    { label: "Net kg / box", value: (r) => (r.prod ? r.prod.netWt : "") },
    { label: "Gross kg / box", value: (r) => (r.prod ? r.prod.grossWt : "") },
    { label: "Shelf life", value: (r) => (r.prod ? shelfLifeText(r.prod.shelfLife, r.prod.shelfLifeUnit) : "") },
  ];

  const count = store.parties.length;

  return (
    <div>
      <div className="flex items-start justify-between gap-6">
        <PageHead title={view === "create" ? "Party creation" : "View or edit parties"}
          line={view === "create" ? "" : partyBrief(store.parties).line}
          blurb={view === "create"
            ? "Create a buyer, its consignee or ship-to, payment and shipment terms, and a rate for each product. Every quotation, proforma and invoice reads these."
            : "Every party on file, under International and Private label / India. Open one to edit it, or delete it."} />
        <div className="flex shrink-0 items-center gap-3 pt-1">
          {view === "create" ? (
            <button onClick={() => show("list")} className={btn + " flex items-center gap-2"}>
              View or Edit party
              <span className="rounded-md bg-[var(--accent-ink)]/15 px-1.5 text-xs font-num tabular-nums" aria-label={`${count} on file`}>{count}</span>
            </button>
          ) : (
            <React.Fragment>
              <ExcelButton name="party-price-list" columns={excelColumns} rows={priceList} />
              <button onClick={() => show("create")} className={btn + " flex items-center gap-1.5"}>
                <Plus className="h-4 w-4" /> Add party
              </button>
            </React.Fragment>
          )}
        </div>
      </div>

      <div aria-live="polite">
        {saveError && <p className={errText + " mb-4"}>{saveError}</p>}
        {notice.text && !saveError && (
          <p className="mb-4 text-sm text-[var(--status-ok)]">
            {notice.text}
            {notice.toList && <React.Fragment> <button onClick={() => show("list")} className="underline">View or Edit party</button>.</React.Fragment>}
          </p>
        )}
      </div>

      {view === "create" && (
        <React.Fragment>
          <div className="mb-5 flex gap-1 self-start rounded-lg border border-[var(--line)] p-1" style={{ width: "fit-content" }}>
            {PARTY_KINDS.map(([k, l]) => (
              <button key={k} onClick={() => { setTab(k); setFormDraft(null); setSaveError(""); setNotice(""); }} aria-pressed={tab === k}
                className={`rounded-md px-3 py-1.5 text-sm ${tab === k ? "bg-[var(--field)] text-[var(--text)]" : "text-[var(--muted)]"}`}>{l}</button>
            ))}
          </div>
          {/* The form is the page here: always open, cleared rather than closed. */}
          <PartyForm key={tab + formKey} tab={tab} draft={formDraft} closable={false} cancelLabel="Clear form"
            onCancel={() => { setSaveError(""); setNotice(""); freshForm(); }}
            onSaveDraft={saveDraft}
            onSave={async (p) => {
              if (await createParty(p)) { setNotice(`${p.buyerName} was created. It is now under`, true); freshForm(); window.scrollTo(0, 0); }
            }} />
          {/* Only what is NOT a party yet is listed here. */}
          <DraftList drafts={partyDrafts.filter((d) => !formDraft || d.id !== formDraft.id)} onResume={resumeDraft} onDiscard={discardDraft}
            title="Draft parties"
            note="Saved part-way and not created yet. Anyone with access to Party creation can continue one. Once a party is created it leaves this list and appears under View or Edit party." />
        </React.Fragment>
      )}

      {view === "list" && (
        <React.Fragment>
          {!editing && <DocShapesPanel shapes={store.docShapes} onSave={saveShape} onRemove={removeShape} />}
          {editing && <PartyForm key={editing.id} tab={editing.type} initial={editing} onCancel={() => setEditingId(null)} onSave={async (u) => {
            if (await saveParty(u)) { setEditingId(null); setNotice(`${u.buyerName} was updated.`); }
          }} />}

          {PARTY_KINDS.map(([kind, title]) => {
            const rows = store.parties.filter((p) => p.type === kind);
            return (
              <section key={kind} className="mb-8" aria-label={title}>
                <p className="mb-3 flex items-baseline gap-2 font-display text-lg">
                  {title} <span className="font-num text-xs text-[var(--muted)]">{rows.length}</span>
                </p>
                <div className={card + " overflow-hidden"}>
                  <table className="w-full">
                    <thead className="bg-[var(--panel)]">
                      <tr>
                        <th className={th}>Buyer</th><th className={th}>Country</th><th className={th}>Currency</th>
                        <th className={th}>Products</th><th className={th}>Payment term</th><th className={th + " text-right"}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((p) => (
                        <tr key={p.id} className="border-t border-[var(--line)]">
                          <td className={td + " font-medium"}>
                            {p.buyerName}
                            {(p.notifyParties || []).length > 0 && (
                              <span className="block text-xs font-normal text-[var(--muted)]">Other names: {p.notifyParties.map((b) => b.name).join(" · ")}</span>
                            )}
                          </td>
                          <td className={td + " text-[var(--muted)]"}>{p.country}</td>
                          <td className={td}>{p.currency}</td>
                          <td className={td + " font-num tabular-nums"}>{p.products.length}</td>
                          <td className={td + " text-[var(--muted)]"}>{p.paymentTerm}</td>
                          <td className={td + " text-right"}>
                            {confirmId === p.id ? (
                              <span className="flex items-center justify-end gap-3">
                                <span className="text-xs text-[var(--status-danger)]">Retire {p.buyerName}?</span>
                                <button onClick={() => deleteParty(p)} className="text-xs text-[var(--status-danger)]">Confirm</button>
                                <button onClick={() => setConfirmId(null)} className="text-xs text-[var(--muted)]">Cancel</button>
                              </span>
                            ) : (
                              <span className="flex items-center justify-end gap-4">
                                <button aria-label={`Edit ${p.buyerName}`} className="text-xs text-[var(--accent)]"
                                  onClick={() => { setSaveError(""); setNotice(""); setEditingId(p.id); window.scrollTo(0, 0); }}>Edit</button>
                                <button aria-label={`Delete ${p.buyerName}`} onClick={() => setConfirmId(p.id)} className="text-xs text-[var(--muted)] hover:text-[var(--status-danger)]">Delete</button>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {rows.length === 0 && (
                        <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-[var(--muted)]">
                          No {kind === "international" ? "international" : "private-label"} parties yet — use “Add party” to create the first one.
                        </td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
          <p className="text-xs text-[var(--faint)]">
            Deleting retires a party from the lists; the record and its history stay in the database, and documents already issued are unaffected.
          </p>
        </React.Fragment>
      )}
    </div>
  );
}

/* -------------------------------------------------------- quotations */
/* A printable document is rendered into a portal on <body>; the print rules in
   tokens.css hide the console around it, and the browser's "Save as PDF"
   destination produces the file.                                          */
function PrintDocument({ children }) {
  return createPortal(<div id="print-portal">{children}</div>, document.body);
}

// Drawn from quotationModel, as the Word download is (lib/word.js) — one
// description of the quotation, two files.
function QuotationDocument({ q, company }) {
  const m = quotationModel(q, company);
  const last = m.columns.length - 1;
  return (
    <div className="doc house">
      {/* The same house style as the proforma (decisions/041): the letterhead on
          a light band, the rule flush under it, sentence case throughout. */}
      <div className="house-head">
        <div>
          <p style={{ fontSize: 18, fontWeight: "bold" }}>{m.companyName}</p>
          <p className="muted" style={{ marginTop: 2, maxWidth: 340 }}>{m.companyAddress}</p>
          <p className="muted" style={{ marginTop: 2 }}>{m.companyIds}</p>
        </div>
        <div style={{ textAlign: "right" }}>
          <h1>{m.title}</h1>
          <table className="house-details">
            <tbody>
              {m.details.map(([name, value], i) => (
                <tr key={name}><td className="muted">{name}</td><td>{i === 0 ? <b>{value}</b> : value}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="rule" />

      {/* Quotation to and Terms: two open columns, no lines. */}
      <div className="house-two">
        <div>
          <p className="house-label">{m.toLabel}</p>
          <p style={{ fontWeight: "bold" }}>{m.buyerName}</p>
          <p className="muted">{m.buyerAddress}</p>
          <p className="muted">{m.country}</p>
        </div>
        <div>
          <p className="house-label">{m.termsLabel}</p>
          {m.terms.map((t) => <p key={t}>{t}</p>)}
        </div>
      </div>

      <table className="house-lines">
        <thead>
          <tr>
            {m.columns.map((c) => (
              <th key={c.label} className={c.num ? "num" : undefined} style={c.width ? { width: c.width } : undefined}>
                {(c.lines || [c.label]).map((line, i) => <React.Fragment key={line}>{i > 0 && <br />}{line}</React.Fragment>)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {m.lines.map((cells, i) => (
            <tr key={(q.items[i] && q.items[i].id) || i}>
              {cells.map((text, j) => <td key={j} className={m.columns[j].num ? "num" : undefined}>{text}</td>)}
            </tr>
          ))}
          {m.totals.map((t) => (
            <tr key={t.label}>
              <td colSpan={last} className="num">{t.strong ? <b>{t.label}</b> : t.label}</td>
              <td className="num">{t.strong ? <b>{t.value}</b> : t.value}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p style={{ marginTop: 8, fontStyle: "italic" }}>{m.words}</p>

      {m.conditions.length > 0 && (
        <div className="house-section">
          <p className="house-label">{m.conditionsLabel}</p>
          {m.conditions.map((t, i) => <p key={i} style={{ marginTop: i === 0 ? 0 : 2 }}>{t}</p>)}
        </div>
      )}

      <div className="house-section" style={{ marginTop: 40, textAlign: "right" }}>
        <p>For <b>{m.signFor}</b></p>
        <p className="muted" style={{ marginTop: 44 }}>{m.signatory}</p>
      </div>
    </div>
  );
}

function QuotationForm({ initial, onCancel, onSubmit, cancelLabel = "Cancel" }) {
  const { store } = useApp();
  const isEdit = Boolean(initial);
  const [partyId, setPartyId] = useState(initial ? initial.partyId || "" : "");
  const [buyerName, setBuyerName] = useState(initial ? initial.buyerName : "");
  const [buyerAddress, setBuyerAddress] = useState(initial ? initial.buyerAddress || "" : "");
  const [country, setCountry] = useState(initial ? initial.country : "");
  const [shipmentTerm, setShipmentTerm] = useState(initial ? initial.shipmentTerm || "FOB" : "FOB");
  const [paymentTerm, setPaymentTerm] = useState(initial ? initial.paymentTerm || "" : "");
  // The number and the date can be typed (db/025). A new quotation left
  // without a number is given the next one in the series; the date starts as today.
  const [docNo, setDocNo] = useState(initial ? initial.docNo || "" : "");
  const [docDate, setDocDate] = useState(initial ? initial.date || "" : todayIST());
  // The currency the prices are in (db/023). Until it is picked by hand it
  // follows the party chosen, else the country: rupees for India, dollars otherwise.
  const [currencyPick, setCurrencyPick] = useState(initial ? quoteCurrencyOf(initial.currency) : "");
  // Terms typed for this quotation (db/024): edited as a list, saved as one
  // text with a term per line. There is always at least one box to type into.
  const [terms, setTerms] = useState(() => {
    const list = conditionsFromText(initial ? initial.terms : "");
    return list.length ? list : [""];
  });
  const [igst, setIgst] = useState(initial ? Boolean(initial.igst) : false);
  const [igstRate, setIgstRate] = useState(initial ? initial.igstRate : 0);
  const [items, setItems] = useState(initial && initial.items && initial.items.length
    ? initial.items.map((i) => ({ ...i, id: i.id || tempId() }))
    : [{ id: tempId(), product: "", hsn: "", boxQty: 0, boxRate: 0 }]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const totals = quotationTotals({ items, country, igst, igstRate });
  const isDomestic = totals.domestic;
  const total = totals.total, igstAmt = totals.tax, grand = totals.grand;
  // For the rail beside the form (decisions/058): a line counts once it names
  // a product, and the boxes are every box typed.
  const lineCount = items.filter((i) => String(i.product || "").trim() !== "").length;
  const boxCount = items.reduce((sum, i) => sum + toNumber(i.boxQty), 0);
  const pickedParty = store.parties.find((x) => x.id === partyId);
  const currency = currencyPick || (pickedParty && quoteCurrencyOf(pickedParty.currency)) || (isDomestic ? "INR" : "USD");
  const updateItem = (id, k, v) => setItems(items.map((i) => (i.id === id ? { ...i, [k]: v } : i)));
  // Every name on the chosen party — buyer, other names, consignee. The picker
  // only shows when there is more than one.
  const choices = partyNames(store.parties.find((x) => x.id === partyId));
  const exact = choices.findIndex((c) => c.name === buyerName.trim() && c.address === buyerAddress.trim());
  const chosen = exact >= 0 ? exact : choices.findIndex((c) => c.name === buyerName.trim());

  const submit = async () => {
    if (!buyerName.trim()) return setError("Buyer name is required.");
    setBusy(true); setError("");
    const payload = {
      partyId, buyerName, buyerAddress, country, shipmentTerm, paymentTerm, currency,
      docNo: docNo.trim(), docDate,
      terms: conditionsToText(terms),
      items, igst, igstRate, totalValue: total, igstAmt, grandTotal: grand,
    };
    const message = await onSubmit(payload);
    if (message) setError(message);
    setBusy(false);
  };

  return (
    <div className="mb-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className={card + " p-6"}>
      <p className="mb-5 font-display text-lg">{isEdit ? `Edit ${initial.docNo}` : "New quotation"}</p>
      <div className="mb-5 grid gap-4 md:grid-cols-4">
        <Field label="Quotation no." hint={isEdit ? undefined : "Leave empty for an automatic number"}>
          <input className={input} value={docNo} maxLength={40} onChange={(e) => { setDocNo(e.target.value); setError(""); }} />
        </Field>
        <Field label="Date"><input type="date" className={input} value={docDate} onChange={(e) => setDocDate(e.target.value)} /></Field>
        <Field label="Party (optional autofill)">
          <select className={input} value={partyId} onChange={(e) => {
            setPartyId(e.target.value);
            const p = store.parties.find((x) => x.id === e.target.value);
            if (p) { setBuyerName(p.buyerName); setBuyerAddress(p.buyerAddress); setCountry(p.country); setPaymentTerm(p.paymentTerm); setShipmentTerm(p.shipmentTerm || "FOB"); }
          }}>
            <option value="">Manual entry</option>
            {store.parties.map((p) => <option key={p.id} value={p.id}>{p.buyerName}</option>)}
          </select>
        </Field>
        {choices.length > 1 && (
          <Field label="Buyer on this quotation" hint="Any name on this party can be the buyer">
            <select className={input} value={chosen} onChange={(e) => {
              const c = choices[Number(e.target.value)];
              if (c) { setBuyerName(c.name); setBuyerAddress(c.address); setError(""); }
            }}>
              {chosen < 0 && <option value={-1}>Typed by hand</option>}
              {choices.map((c, i) => <option key={i} value={i}>{c.label}</option>)}
            </select>
          </Field>
        )}
        <Field label="Buyer name"><input className={input} value={buyerName} onChange={(e) => { setBuyerName(e.target.value); setError(""); }} /></Field>
        <Field label="Country"><input className={input} value={country} onChange={(e) => setCountry(e.target.value)} /></Field>
        <Field label="Shipment term">
          <select className={input} value={shipmentTerm} onChange={(e) => setShipmentTerm(e.target.value)}>
            <option>FOB</option><option>CIF</option><option>CFR</option><option>CNF</option><option>Ex-Factory</option>
          </select>
        </Field>
        <Field label="Buyer address" className="md:col-span-2"><input className={input} value={buyerAddress} onChange={(e) => setBuyerAddress(e.target.value)} /></Field>
        <Field label="Payment term" className="md:col-span-2"><input className={input} value={paymentTerm} onChange={(e) => setPaymentTerm(e.target.value)} /></Field>
        <Field label="Currency" hint="Printed on the quotation against every price">
          <select className={input} value={currency} onChange={(e) => setCurrencyPick(e.target.value)}>
            {QUOTE_CURRENCIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </Field>
        {isDomestic && (
          <React.Fragment>
            <Field label="IGST applicable" hint="Never applies to international buyers">
              <select className={input} value={igst ? "yes" : "no"} onChange={(e) => setIgst(e.target.value === "yes")}>
                <option value="no">No</option><option value="yes">Yes</option>
              </select>
            </Field>
            {igst && <Field label="IGST rate (%)"><input type="number" className={input} value={igstRate} onChange={(e) => setIgstRate(e.target.value)} /></Field>}
          </React.Fragment>
        )}
      </div>

      <div className={panel + " mb-4 overflow-hidden"}>
        <table className="w-full">
          <thead><tr><th className={th}>Product</th><th className={th}>HSN</th><th className={th}>Box qty</th><th className={th}>Box rate ({currency})</th><th className={th}>Value</th><th></th></tr></thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-t border-[var(--line)]">
                <td className="px-2 py-1.5"><input className={input} value={it.product} onChange={(e) => updateItem(it.id, "product", e.target.value)} /></td>
                <td className="px-2 py-1.5"><input className={input} value={it.hsn} onChange={(e) => updateItem(it.id, "hsn", e.target.value)} /></td>
                <td className="px-2 py-1.5"><input type="number" className={input} value={it.boxQty} onChange={(e) => updateItem(it.id, "boxQty", e.target.value)} /></td>
                <td className="px-2 py-1.5"><input type="number" step="0.01" className={input} value={it.boxRate} onChange={(e) => updateItem(it.id, "boxRate", e.target.value)} /></td>
                <td className={td + " text-[var(--muted)]"}>{docMoney(Number(it.boxQty) * Number(it.boxRate), currency)}</td>
                <td className="px-2">
                  {items.length > 1 && (
                    <button onClick={() => setItems(items.filter((x) => x.id !== it.id))}>
                      <Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button onClick={() => setItems([...items, { id: tempId(), product: "", hsn: "", boxQty: 0, boxRate: 0 }])}
          className="flex w-full items-center justify-center gap-1 border-t border-[var(--line)] py-2.5 text-xs text-[var(--accent)]">
          <Plus className="h-3.5 w-3.5" /> Add product line
        </button>
      </div>

      <div className="mb-5">
        <PanelHead title="Terms"
          note={'Type any terms this quotation needs, one in each box. They print on the quotation, numbered, under "Terms & conditions". Leave empty for none.'} />
        {terms.map((t, i) => (
          <div key={i} className="mb-2 grid items-end gap-3 md:grid-cols-[1fr_auto]">
            <Field label={`Term ${i + 1}`}>
              <input className={input} value={t} onChange={(e) => setTerms(terms.map((x, j) => (j === i ? e.target.value : x)))} />
            </Field>
            {terms.length > 1 && (
              <button type="button" className="mb-2.5" aria-label={`Remove term ${i + 1}`} onClick={() => setTerms(terms.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" />
              </button>
            )}
          </div>
        ))}
        <button type="button" className={btnGhost + " flex items-center gap-1.5"} onClick={() => setTerms([...terms, ""])}>
          <Plus className="h-4 w-4" /> Add another term
        </button>
      </div>

      <div className="text-sm text-[var(--muted)]">
        <p>Total <span className="text-[var(--text)]">{docMoney(total, currency)}</span>
          {igstAmt > 0 && <span> · IGST <span className="text-[var(--text)]">{docMoney(igstAmt, currency)}</span></span>}
          {" "}· Grand total <span className="text-[var(--text)]">{docMoney(grand, currency)}</span></p>
        <p className="mt-1 text-xs italic">{docAmountInWords(grand, currency)}</p>
      </div>
      </div>

      {/* Beside the form, and it stays there as the form scrolls
          (decisions/058): what has been typed so far, and the two buttons, so
          neither the figures nor the way to save is ever a scroll away. */}
      <aside className={card + " p-5 lg:sticky lg:top-6"}>
        <p className="font-display text-base">{isEdit ? `Editing ${initial.docNo}` : "This quotation"}</p>
        <dl className="mt-3 space-y-1.5 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[var(--muted)]">Product lines</dt><dd className="font-num tabular-nums">{lineCount}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[var(--muted)]">Boxes</dt><dd className="font-num tabular-nums">{fmtNum(boxCount, 0)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[var(--muted)]">Total</dt><dd className="font-num tabular-nums">{docMoney(total, currency)}</dd>
          </div>
          {igstAmt > 0 && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-[var(--muted)]">IGST</dt><dd className="font-num tabular-nums">{docMoney(igstAmt, currency)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3 border-t border-[var(--line)] pt-1.5 font-medium">
            <dt>Grand total</dt><dd className="font-num tabular-nums">{docMoney(grand, currency)}</dd>
          </div>
        </dl>
        {error && <p className={errText + " mt-3"}>{error}</p>}
        <button onClick={submit} disabled={busy} className={btn + " mt-4 w-full"}>
          {busy ? "Saving…" : isEdit ? "Save changes" : "Create quotation"}
        </button>
        <button onClick={onCancel} className={btnGhost + " mt-2 w-full"}>{cancelLabel}</button>
        <p className="mt-3 text-xs text-[var(--muted)]">
          {isEdit
            ? "Saving rewrites this quotation. A document already downloaded keeps the figures it was made with."
            : "Nothing is saved until Create quotation. The number is taken at that moment."}
        </p>
      </aside>
    </div>
  );
}

/* Two views of one place (decisions/032, rebuilt in decisions/058). The
   section OPENS ON THE LIST — every quotation raised, with export, filter and
   column controls over it — and "New quotation" opens the form on its own
   screen. Editing one happens on the list screen, above the table.          */
function QuotationsPage({ initialView = "list" }) {
  const { store, refresh, route, navigate } = useApp();
  // Inside the console the two screens are places in the address bar
  // (#/quotations and #/quotations/list), so Back moves between them. Drawn on
  // its own — as the tests do — the page keeps the choice itself.
  const routed = typeof navigate === "function" && Boolean(route);
  const [localView, setLocalView] = useState(initialView);
  // #/quotations is the list, #/quotations/new is the form. "list" is still
  // understood, so an address written down before decisions/058 still opens.
  const view = routed ? (route.view === "new" ? "create" : "list") : localView;
  const setView = (next) => (routed ? navigate("quotations", next === "create" ? "new" : "") : setLocalView(next));
  const [formKey, setFormKey] = useState(0);            // a new number gives a clean creation form
  const [editingId, setEditingId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [printing, setPrinting] = useState(null);
  const [pageError, setPageError] = useState("");
  const [exporting, setExporting] = useState(false);
  /* What the list shows (decisions/058). The ticked columns are remembered in
     this browser; the filter and the export dates are not — a list that opens
     already hiding rows looks empty for no reason anyone can see. */
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [range, setRange] = useState(ALL_DATES);
  const [columns, setColumns] = useState(() => readColumns("quotations", QUOTATION_COLUMNS, QUOTATION_COLUMNS_DEFAULT));
  const chooseColumns = (keys) => { setColumns(keys); writeColumns("quotations", keys); };
  // What just happened, and whether it ends with the way to the list — only
  // "a quotation was created" does.
  const [notice, setNoticeState] = useState({ text: "", toList: false });
  const setNotice = (text, toList = false) => setNoticeState({ text, toList });

  const editing = store.quotations.find((q) => q.id === editingId);
  const show = (next) => { setPageError(""); setNotice(""); setEditingId(null); setConfirmId(null); setView(next); };
  // Arriving at a screen by Back or Forward starts it as clean as arriving by a button.
  const arrivedAt = useRef(view);
  useEffect(() => {
    if (arrivedAt.current === view) return;
    arrivedAt.current = view;
    setEditingId(null); setConfirmId(null); setPageError(""); setNotice("");
  }, [view]);

  useEffect(() => {
    if (!printing) return undefined;
    // The browser's "Save as PDF" names the file after the page title.
    const title = document.title;
    const t = setTimeout(() => {
      document.title = quotationFileName(printing);
      window.print();
      document.title = title;
      setPrinting(null);
    }, 60);
    return () => clearTimeout(t);
  }, [printing]);

  // Rows left completely blank in the form are not lines; anything else is sent
  // and the server refuses a line it cannot accept.
  const cleanItems = (items) => (items || []).filter((i) =>
    String(i.product || "").trim() !== "" || toNumber(i.boxQty) !== 0 || toNumber(i.boxRate) !== 0);

  const save = (extra, done) => async (payload) => {
    // Said here so it is said at once; the database checks the same and decides (db/025).
    const typed = String(payload.docNo || "").trim();
    if (typed && store.quotations.some((q) => q.id !== extra.id && String(q.docNo || "").trim().toUpperCase() === typed.toUpperCase())) {
      return `Quotation number ${typed} is already in use. Type a different number.`;
    }
    // The database answers with the number the quotation was given — typed or automatic.
    let made = null;
    const message = await attempt(async () => {
      made = await call("save_quotation", { p: pick({ ...payload, ...extra, items: cleanItems(payload.items) }, QUOTATION_KEYS) });
      await refresh();
    });
    if (!message) done((made && made.doc_no) || typed, payload);
    return message;
  };

  const remove = async (q) => {
    const message = await attempt(async () => {
      await call("delete_quotation", { p_id: q.id });
      await refresh();
    });
    setPageError(message);
    if (!message) { setConfirmId(null); setNotice(`${q.docNo} was removed from the list.`); }
  };

  // Download → Word: the same quotation as the PDF, as a .docx that can be edited.
  const downloadWord = async (q) => { setPageError(""); setPageError(await attempt(() => downloadQuotationWord(q, store.company))); };

  const boxesOf = (q) => (q.items || []).reduce((s, i) => s + toNumber(i.boxQty), 0);
  const excelColumns = [
    { label: "Document", value: (q) => q.docNo, width: 22 },
    { label: "Date", value: (q) => fmtDate(q.date), width: 12 },
    { label: "Buyer", value: (q) => q.buyerName, width: 32 },
    { label: "Country", value: (q) => q.country },
    { label: "Shipment term", value: (q) => q.shipmentTerm },
    { label: "Payment term", value: (q) => q.paymentTerm, width: 30 },
    { label: "Terms", value: (q) => conditionsFromText(q.terms).join("; "), width: 50 },
    { label: "Boxes", value: boxesOf, width: 10 },
    { label: "Currency", value: (q) => q.currency, width: 10 },
    { label: "Total", value: (q) => q.totalValue },
    { label: "IGST", value: (q) => q.igstAmt },
    { label: "Grand total", value: (q) => q.grandTotal },
  ];

  const count = store.quotations.length;
  /* Everything the list draws is decided here: the rows the filter keeps, the
     rows the chosen dates would export, the countries the filter can offer,
     and the columns ticked. Each is a plain function in lib/table-view.js. */
  const fields = {
    search: (q) => [q.docNo, q.buyerName, q.country, q.shipmentTerm, q.paymentTerm],
    choice: (q) => q.country,
    date: (q) => q.date,
  };
  const rows = filterRows(store.quotations, filter, fields);
  const forExport = rowsInRange(store.quotations, range, (q) => q.date);
  const countries = Array.from(new Set(store.quotations.map((q) => q.country).filter(Boolean))).sort();
  const shown = shownColumns(QUOTATION_COLUMNS, columns);
  const cells = {
    docNo: (q) => <td key="docNo" className={td + " font-num text-xs"}>{q.docNo}</td>,
    date: (q) => <td key="date" className={td + " text-[var(--muted)]"}>{fmtDate(q.date)}</td>,
    buyer: (q) => <td key="buyer" className={td + " font-medium"}>{q.buyerName}</td>,
    country: (q) => <td key="country" className={td}>{q.country}</td>,
    shipmentTerm: (q) => <td key="shipmentTerm" className={td + " text-[var(--muted)]"}>{q.shipmentTerm}</td>,
    paymentTerm: (q) => <td key="paymentTerm" className={td + " text-[var(--muted)]"}>{q.paymentTerm}</td>,
    currency: (q) => <td key="currency" className={td}>{q.currency}</td>,
    boxes: (q) => <td key="boxes" className={tdNum}>{boxesOf(q)}</td>,
    total: (q) => <td key="total" className={tdNum}>{docMoney(q.totalValue, q.currency)}</td>,
    igst: (q) => <td key="igst" className={tdNum}>{docMoney(q.igstAmt, q.currency)}</td>,
    value: (q) => <td key="value" className={tdNum}>{docMoney(q.grandTotal, q.currency)}</td>,
  };

  const downloadExcel = async (close) => {
    setExporting(true);
    setPageError(await attempt(async () => {
      const fileName = await exportExcel("quotations", excelColumns, forExport);
      logExport({ section: "quotations", fileName, rowCount: forExport.length,
        span: rangeLabel(range), columns: excelColumns.map((c) => c.label).join(", ") });
    }));
    setExporting(false);
    close();
  };

  return (
    <div>
      <div className="flex items-start justify-between gap-6">
        <PageHead title={view === "create" ? "New quotation" : "Quotations"}
          line={view === "create" ? "" : quotationBrief(store.quotations).line}
          blurb={view === "create"
            ? "Price a first-time inquiry, before the buyer is set up as a party. Box rate only, no per-jar rate. IGST is added for Indian buyers only."
            : "Every quotation raised, newest first. Open one to edit it, download it as PDF or Word, or delete it."} />
        {view === "create" && (
          <div className="flex shrink-0 items-center gap-3 pt-1">
            <button onClick={() => show("list")} className={btnGhost + " flex items-center gap-1.5"}>
              <ChevronLeft className="h-4 w-4" /> All quotations
              <span className="rounded-md bg-[var(--field)] px-1.5 text-xs font-num tabular-nums" aria-label={`${count} made`}>{count}</span>
            </button>
          </div>
        )}
      </div>

      <div aria-live="polite">
        {pageError && <p className={errText + " mb-4"}>{pageError}</p>}
        {notice.text && !pageError && (
          <p className="mb-4 text-sm text-[var(--status-ok)]">
            {notice.text}
            {notice.toList && <React.Fragment> <button onClick={() => show("list")} className="underline">All quotations</button>.</React.Fragment>}
          </p>
        )}
      </div>

      {view === "create" && (
        <QuotationForm key={formKey} cancelLabel="Clear form"
          onCancel={() => { setPageError(""); setNotice(""); setFormKey((k) => k + 1); }}
          onSubmit={save({}, (docNo, q) => {
            setNotice(`Quotation ${docNo} for ${String(q.buyerName || "").trim()} was created. It is now under`, true);
            setFormKey((k) => k + 1);
            window.scrollTo(0, 0);
          })} />
      )}

      {/* Over the table: what is showing, then export, filter, columns and the
          way to a new quotation (decisions/058). */}
      {view === "list" && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--muted)]">
            {isFiltering(filter) ? (
              <React.Fragment>
                {rows.length} of {count} shown ·{" "}
                <button onClick={() => setFilter(EMPTY_FILTER)} className="underline">Clear filter</button>
              </React.Fragment>
            ) : `${count} quotation${count === 1 ? "" : "s"}`}
          </p>
          <div className="flex items-center gap-2">
            <ListTools
              total={count} matching={rows.length}
              filter={filter} onFilter={setFilter}
              findLabel="Find a quotation" searchLabel="Buyer or quotation no."
              choiceLabel="Country" anyChoice="Any country"
              choices={countries.map((c) => ({ value: c, label: c }))}
              range={range} onRange={setRange} rangeCount={forExport.length} rangeText={rangeLabel(range)}
              onExport={downloadExcel} exporting={exporting}
              allColumns={QUOTATION_COLUMNS} columns={columns} onColumns={chooseColumns}
              onResetColumns={() => chooseColumns(QUOTATION_COLUMNS_DEFAULT)} resetLabel="Reset to the usual seven" />

            <button onClick={() => show("create")} className={btn + " flex items-center gap-1.5"}>
              <Plus className="h-4 w-4" /> New quotation
            </button>
          </div>
        </div>
      )}

      {view === "list" && editing && (
        <QuotationForm key={editing.id} initial={editing} onCancel={() => setEditingId(null)}
          onSubmit={save({ id: editing.id, expectedUpdatedAt: editing.updatedAt }, (docNo) => { setEditingId(null); setNotice(`Quotation ${docNo} was updated.`); })} />
      )}

      {view === "list" && (
      <div className={card + " overflow-x-auto"}>
        <table className="w-full">
          <thead className="bg-[var(--panel)]">
            <tr>
              {shown.map((c) => <th key={c.key} className={th + (c.numeric ? " text-right" : "")}>{c.label}</th>)}
              <th className={th + " text-right"}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((q) => (
              <tr key={q.id} className="border-t border-[var(--line)]">
                {shown.map((c) => cells[c.key](q))}
                <td className={td + " text-right"}>
                  {confirmId === q.id ? (
                    <span className="flex items-center justify-end gap-3">
                      <span className="text-xs text-[var(--status-danger)]">Retire {q.docNo}?</span>
                      <button onClick={() => remove(q)} className="text-xs text-[var(--status-danger)]">Confirm</button>
                      <button onClick={() => setConfirmId(null)} className="text-xs text-[var(--muted)]">Cancel</button>
                    </span>
                  ) : (
                    <span className="flex items-center justify-end gap-4">
                      <button onClick={() => setPrinting(q)} aria-label={`Download ${q.docNo} as PDF`} className="flex items-center gap-1 text-xs text-[var(--accent)]">
                        <Download className="h-3 w-3" /> PDF
                      </button>
                      <button onClick={() => downloadWord(q)} aria-label={`Download ${q.docNo} as Word`} className="flex items-center gap-1 text-xs text-[var(--accent)]">
                        <Download className="h-3 w-3" /> Word
                      </button>
                      <button onClick={() => { setPageError(""); setNotice(""); setEditingId(q.id); window.scrollTo(0, 0); }} aria-label={`Edit ${q.docNo}`} className="text-xs text-[var(--accent)]">Edit</button>
                      <button onClick={() => setConfirmId(q.id)} aria-label={`Delete ${q.docNo}`} className="text-xs text-[var(--muted)] hover:text-[var(--status-danger)]">Delete</button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={shown.length + 1} className="px-4 py-10 text-center text-sm text-[var(--muted)]">
                {count === 0
                  ? "No quotations yet — “New quotation” starts the first one."
                  : "No quotation matches the filter. Clear it to see them all."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      )}

      {printing && (
        <PrintDocument>
          <QuotationDocument q={printing} company={store.company} />
        </PrintDocument>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- drafts */
/* A draft is a form saved part-way (db/012): no number, nothing issued.
   Anyone who holds the section can continue or discard one.               */
function DraftList({ drafts, onResume, onDiscard, title = "Saved drafts",
  note = "Not issued yet — a number is only taken when the document is created. Anyone with access to this section can continue a draft." }) {
  const [confirmId, setConfirmId] = useState(null);
  if (!drafts.length) return null;
  return (
    <div className={card + " mb-6 p-5"}>
      <PanelHead title={title} note={note} className="mb-4" />
      <div className="space-y-2">
        {drafts.map((d) => (
          <div key={d.id} className={panel + " flex items-center justify-between gap-4 px-4 py-3"}>
            <div>
              <p className="text-sm font-medium">{d.title} <span className="ml-2"><Chip tone="warn">Draft</Chip></span></p>
              <p className="text-xs text-[var(--muted)]">Saved by {d.savedBy || "—"} · {fmtWhen(d.updatedAt)}</p>
            </div>
            {confirmId === d.id ? (
              <span className="flex items-center gap-3">
                <span className="text-xs text-[var(--status-danger)]">Discard this draft?</span>
                <button onClick={() => { setConfirmId(null); onDiscard(d); }} className="text-xs text-[var(--status-danger)]">Confirm</button>
                <button onClick={() => setConfirmId(null)} className="text-xs text-[var(--muted)]">Keep</button>
              </span>
            ) : (
              <span className="flex items-center gap-4">
                <button onClick={() => onResume(d)} className="flex items-center gap-1 text-sm text-[var(--accent)]">
                  Continue draft <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => setConfirmId(d.id)} className="text-xs text-[var(--muted)] hover:text-[var(--status-danger)]">Discard</button>
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ proforma */
function ProformaForm({ type, draft, editing, onSave, onSaveDraft, onCancel }) {
  const { store } = useApp();
  const eligible = store.parties.filter((p) => p.type === type);
  // The form starts from one of three things: nothing, a saved draft, or — when
  // editing — the proforma itself, read back into the shape a draft has.
  // Continuing a draft whose party is no longer on file drops its product
  // lines: they cannot be trusted against a different party.
  const saved = editing ? {
    docNo: editing.docNo, docDate: editing.date, partyId: editing.partyId, quotationRef: editing.quotationRef,
    // A proforma typed by hand has no party: its own details are what the form opens with.
    manual: editing.partyId ? null : {
      buyerName: editing.buyerName || "", buyerAddress: editing.buyerAddress || "",
      consigneeName: editing.consigneeName || "", consigneeAddress: editing.consigneeAddress || "",
      shipmentTerm: editing.shipmentTerm || "", paymentTerm: editing.paymentTerm || "",
      currency: editing.currency, conditions: conditionsFromText(editing.conditions),
    },
    orderNo: editing.buyerOrderNo, orderDate: editing.buyerOrderDate, items: editing.items,
    portOfLoading: editing.portOfLoading || "", destinationPort: editing.destinationPort || "",
    extra: editing.additionalDetails, taxRate: editing.taxRate,
    buyer: { name: editing.buyerName, address: editing.buyerAddress },
    consignee: editing.consigneeName ? { name: editing.consigneeName, address: editing.consigneeAddress } : null,
  } : (draft && draft.payload) || {};
  const savedParty = eligible.find((p) => p.id === saved.partyId);
  const partyGone = Boolean(draft) && Boolean(saved.partyId) && !savedParty;
  // Every name offered for buyer and consignee. When editing, the names already
  // on the proforma stay on offer even if the party has since been changed —
  // an edit must never swap the buyer or the consignee unasked.
  const tidy = (v) => String(v || "").trim();
  const namesFor = (p) => {
    const base = partyNames(p);
    if (!editing || !p || p.id !== editing.partyId) return base;
    const kept = [];
    for (const who of [saved.buyer, saved.consignee]) {
      if (!who || !tidy(who.name)) continue;
      const same = (c) => c.name === tidy(who.name) && c.address === tidy(who.address);
      if (!base.some(same) && !kept.some(same)) {
        kept.push({ name: tidy(who.name), address: tidy(who.address), role: "on this proforma", isConsignee: false, label: `${tidy(who.name)} (on this proforma)` });
      }
    }
    return [...base, ...kept];
  };
  // The names are found again by name and address, not by position: the party
  // may have been edited since the draft was saved or the proforma raised.
  const savedAt = (who) => (savedParty && who
    ? namesFor(savedParty).findIndex((c) => c.name === tidy(who.name) && c.address === tidy(who.address)) : -1);
  // "Manual entry" in the Party list (decisions/035): the buyer, the consignee,
  // the terms and the product lines are typed here instead of read from a
  // party. The party id is then empty, and the typed details are read through
  // the same shape a party has, so the rest of the form does not care which it is.
  const MANUAL = "";
  const blankManual = {
    buyerName: "", buyerAddress: "", consigneeName: "", consigneeAddress: "",
    shipmentTerm: "", paymentTerm: "", currency: type === "international" ? "USD" : "INR",
  };
  const savedManual = saved.manual && typeof saved.manual === "object" ? {
    ...blankManual, ...saved.manual,
    currency: saved.manual.currency === "INR" || saved.manual.currency === "USD" ? saved.manual.currency : blankManual.currency,
  } : null;
  const [partyId, setPartyId] = useState(savedParty ? savedParty.id : savedManual || !eligible.length ? MANUAL : eligible[0].id);
  // Terms & conditions for THIS proforma (decisions/036), edited as a list and
  // saved as one text, a term per line. A new proforma starts with the party's
  // conditions; editing starts with the proforma's own; a draft with its own.
  // Changing them here never changes the party.
  const partyTerms = (p) => { const list = conditionsFromText(p && p.conditions); return list.length ? list : [""]; };
  const [terms, setTerms] = useState(() => {
    if (Array.isArray(saved.terms) && saved.terms.length) return saved.terms;
    if (editing) return partyTerms(editing);
    // a hand-typed draft saved before this kept its conditions with the typed details
    if (saved.manual && Array.isArray(saved.manual.conditions) && saved.manual.conditions.length) return saved.manual.conditions;
    return partyTerms(savedParty || (!savedManual && eligible.length ? eligible[0] : null));
  });
  const typedTerms = conditionsFromText(conditionsToText(terms));
  /* The payment term for THIS proforma (decisions/064). The party's standing
     term is where it starts; the desk rewords it here with this order's
     figures and dates — "Pay 50% (31,248.00 $) upfront via T/T, remaining
     balance in mid-January". The party is never changed by it. */
  const partyPay = (x) => (x && x.paymentTerm) || "";
  const [paymentTerm, setPaymentTerm] = useState(() => {
    if (typeof saved.paymentTerm === "string") return saved.paymentTerm;
    if (saved.manual && typeof saved.manual.paymentTerm === "string" && saved.manual.paymentTerm) return saved.manual.paymentTerm;
    if (editing) return editing.paymentTerm || "";
    return partyPay(savedParty || (!savedManual && eligible.length ? eligible[0] : null));
  });
  const [manual, setManual] = useState(savedManual || blankManual);
  const setM = (k, v) => setManual({ ...manual, [k]: v });
  const isManual = partyId === MANUAL;
  const party = isManual ? {
    id: MANUAL, buyerName: tidy(manual.buyerName), buyerAddress: tidy(manual.buyerAddress),
    consigneeName: tidy(manual.consigneeName), consigneeAddress: tidy(manual.consigneeAddress),
    shipmentTerm: tidy(manual.shipmentTerm), paymentTerm: tidy(paymentTerm), currency: manual.currency,
    conditions: conditionsToText(terms), products: [], consigneeOptions: [], altBuyers: [], notifyParties: [],
  } : store.parties.find((p) => p.id === partyId);
  // Typed by hand (db/013) — the database refuses a blank or repeated number.
  const [docNo, setDocNo] = useState(saved.docNo || "");
  // The date can be typed too (db/027): today on a new proforma, the proforma's own when editing.
  const [docDate, setDocDate] = useState(saved.docDate || todayIST());
  // Ports belong to the proforma, not the party (decisions/014), so they are
  // typed here. A party saved before that change may still hold a pair: it is
  // offered as the starting value, in plain sight — never used unseen.
  const portsOf = (p) => ({ loading: (p && p.portOfLoading) || "", destination: (p && p.destinationPort) || "" });
  const [portOfLoading, setPortOfLoading] = useState(saved.portOfLoading ?? portsOf(party).loading);
  const [destinationPort, setDestinationPort] = useState(saved.destinationPort ?? portsOf(party).destination);
  const [quotationRef, setQuotationRef] = useState(saved.quotationRef || "");
  /* db/056. Rupees per one unit of this proforma's currency — the same
     meaning the invoice box has always carried. A rupee proforma is its own
     rate; a dollar one starts from the standing rate in Company details, in
     plain sight, and is typed over whenever the desk knows better. */
  const [exchangeRate, setExchangeRate] = useState(() => {
    if (saved.exchangeRate !== undefined && saved.exchangeRate !== null) return String(saved.exchangeRate);
    if (editing && toNumber(editing.exchangeRate) > 0) return String(editing.exchangeRate);
    return "";
  });
  const [orderNo, setOrderNo] = useState(saved.orderNo || "");
  const [orderDate, setOrderDate] = useState(saved.orderDate || todayIST());
  const [items, setItems] = useState((savedParty || savedManual) && Array.isArray(saved.items) ? saved.items : []);
  const [extra, setExtra] = useState(saved.extra || "");
  const [taxRate, setTaxRate] = useState(saved.taxRate ?? 5);
  // Which of the party's names is the buyer on this proforma (0 is the main
  // one) and which is the consignee (null = the party's own consignee).
  const [buyerIdx, setBuyerIdx] = useState(Math.max(0, savedAt(saved.buyer)));
  // A proforma raised with no consignee stays that way when edited (-1), rather
  // than quietly picking up the party's.
  const [consigneeIdx, setConsigneeIdx] = useState(
    savedAt(saved.consignee) >= 0 ? savedAt(saved.consignee) : editing && !saved.consignee ? -1 : null);
  const isIntl = type === "international";
  const choices = namesFor(party);
  const nobody = { name: "", address: "" };
  const ownConsignee = choices.findIndex((c) => c.isConsignee);
  const consigneeAt = consigneeIdx === null ? ownConsignee : consigneeIdx;
  // Typed by hand, the buyer and the consignee are simply what was typed.
  const buyer = isManual ? { name: party.buyerName, address: party.buyerAddress } : choices[buyerIdx] || choices[0] || nobody;
  const consignee = isManual ? { name: party.consigneeName, address: party.consigneeAddress } : choices[consigneeAt] || nobody;
  const consigneeLabel = isIntl ? "Consignee" : "Ship to";

  // Ports, terms and currency are read from the party when the form is saved.
  // Without the party the proforma was raised for there is nothing safe to read.
  if (editing && !savedParty && !savedManual) {
    return (
      <div className={card + " mb-6 p-6"}>
        <p className="text-sm text-[var(--muted)]">
          The party {editing.docNo} was raised for is no longer on file, so it cannot be edited here. It is unchanged.
        </p>
        <button onClick={onCancel} className={btnGhost + " mt-4"}>Close</button>
      </div>
    );
  }

  if (!party) {
    return (
      <div className={card + " mb-6 p-6"}>
        <p className="text-sm text-[var(--muted)]">No {isIntl ? "international" : "private-label"} party exists yet — create one under Party creation first.</p>
        <button onClick={onCancel} className={btnGhost + " mt-4"}>Close</button>
      </div>
    );
  }

  const addLine = (productId) => {
    const p = party.products.find((x) => x.id === productId);
    if (!p) return;
    // Weights ride along so the packing list can be produced from the shipment alone.
    setItems([...items, {
      id: tempId(), productId, name: p.name, hsn: p.hsn, boxQty: 0,
      rate: Number(p.rate) || 0, mrp: Number(p.mrp) || 0,
      netWt: Number(p.netWt) || 0, grossWt: Number(p.grossWt) || 0,
      packsPerBox: Number(p.packsPerBox) || 0, weightPerPackG: Number(p.weightPerPackG) || 0,
      // The pack rides along too: the same product name can be on two lines.
      secondaryName: p.secondaryName || "", packWeightUnit: weightUnitOf(p.packWeightUnit),
    }]);
  };

  // Typed by hand, a line carries what a party product would have brought with
  // it: units per box for the unit count, weights per box for the packing list.
  const addManualLine = () => setItems([...items, { id: tempId(), name: "", hsn: "", boxQty: 0, rate: 0, mrp: 0, packsPerBox: 0, netWt: 0, grossWt: 0 }]);
  const setLine = (id, k, v) => setItems(items.map((x) => (x.id === id ? { ...x, [k]: v } : x)));
  // What is saved: a row left wholly empty is not a line, and the figures typed are stored as numbers.
  const linesToSave = () => (!isManual ? items : items
    .filter((l) => tidy(l.name) !== "" || toNumber(l.boxQty) !== 0 || toNumber(l.rate) !== 0 || toNumber(l.mrp) !== 0)
    .map((l) => ({ ...l, name: tidy(l.name), hsn: tidy(l.hsn), rate: toNumber(l.rate), mrp: toNumber(l.mrp),
      packsPerBox: toNumber(l.packsPerBox), netWt: toNumber(l.netWt), grossWt: toNumber(l.grossWt) })));

  /* What the goods are not (db/037, decisions/067): transport, the lab
     report, documentation. Each row is a name the desk types and an amount;
     they are added after the goods, and after the tax. A row left blank is
     dropped on the way out, so an empty box at the foot costs nothing. */
  const [charges, setCharges] = useState(() => (Array.isArray(saved.charges) && saved.charges.length
    ? saved.charges
    : editing && editing.charges && editing.charges.length ? editing.charges : []));
  const setCharge = (i, k, v) => setCharges(charges.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  const chargesToSave = () => chargeRows(charges).map((c) => ({ label: String(c.label || "").trim(), amount: toNumber(c.amount) }));
  const chargesSum = chargesTotal(charges);
  const unnamed = chargeRows(charges).some((c) => String(c.label || "").trim() === "");

  const totals = proformaTotals({ items, type, taxRate, charges });
  const totalBoxes = totals.boxes, totalUnits = totals.units, totalValue = totals.total;
  const taxableValue = totals.taxable, taxAmount = totals.tax, grandTotal = totals.grand;

  return (
    <div className={card + " mb-6 p-6"}>
      <div className="mb-5 flex items-start justify-between">
        <div>
          <p className="font-display text-lg">
            {editing ? "Edit" : draft ? "Draft" : "New"} {isIntl ? "international" : "private-label / merchant-export"} proforma
          </p>
          {editing && <p className="mt-1 text-xs text-[var(--muted)]">Editing {editing.docNo}, dated {fmtDate(editing.date)}. The change is recorded in the audit log.</p>}
          {draft && <p className="mt-1 text-xs text-[var(--muted)]">Continuing the draft saved by {draft.savedBy || "—"} · {fmtWhen(draft.updatedAt)}</p>}
          {partyGone && <p className="mt-1 text-xs text-[var(--status-warn)]">The party this draft was for is no longer on file, so its product lines were cleared. Pick a party to continue.</p>}
        </div>
        <button onClick={onCancel}><X className="h-4 w-4 text-[var(--muted)]" /></button>
      </div>

      <div className="mb-5 grid gap-4 md:grid-cols-4">
        <Field label="Proforma no." hint="Typed by hand — it must not repeat">
          <input className={input} value={docNo} maxLength={40} placeholder="e.g. DS-PI-INTL-2026-0002"
            onChange={(e) => setDocNo(e.target.value)} />
        </Field>
        <Field label="Date"><input type="date" className={input} value={docDate} onChange={(e) => setDocDate(e.target.value)} /></Field>
        <Field label="Party" hint={isManual ? "Type the buyer, terms and products below" : undefined}>
          <select className={input} value={partyId} onChange={(e) => {
            const next = store.parties.find((p) => p.id === e.target.value);
            setPartyId(e.target.value); setItems([]); setBuyerIdx(0); setConsigneeIdx(null); setTerms(partyTerms(next));
            setPaymentTerm(partyPay(next));
            setPortOfLoading(portsOf(next).loading); setDestinationPort(portsOf(next).destination);
          }}>
            {eligible.map((p) => <option key={p.id} value={p.id}>{p.buyerName}</option>)}
            <option value={MANUAL}>Manual entry — type the details</option>
          </select>
        </Field>
        {!isManual && choices.length > 1 && (
          <React.Fragment>
            <Field label="Buyer on this proforma" hint="Any name on this party can be the buyer">
              <select className={input} value={buyerIdx} onChange={(e) => setBuyerIdx(Number(e.target.value))}>
                {choices.map((c, i) => <option key={i} value={i}>{c.label}</option>)}
              </select>
            </Field>
            <Field label={isIntl ? "Consignee on this proforma" : "Ship to on this proforma"} hint="Any name on this party can be the consignee">
              <select className={input} value={consigneeAt} onChange={(e) => setConsigneeIdx(Number(e.target.value))}>
                {(ownConsignee < 0 || consigneeAt < 0) && <option value={-1}>Not set</option>}
                {choices.map((c, i) => <option key={i} value={i}>{c.label}</option>)}
              </select>
            </Field>
          </React.Fragment>
        )}
        <Field label="Order no."><input className={input} value={orderNo} onChange={(e) => setOrderNo(e.target.value)} /></Field>
        <Field label="Order date"><input type="date" className={input} value={orderDate} onChange={(e) => setOrderDate(e.target.value)} /></Field>
        {/* db/056. Nothing on this proforma changes with it — the order is
            raised in its own currency either way. It is what lets Analytics
            read the whole desk in one money, and it is kept with the order
            so the figure never shifts when the market does. */}
        {party.currency !== "INR" && (
          <Field label={`Exchange rate (₹ per ${party.currency})`}
            hint="Only read by Analytics. Leave it blank and the standing rate from Company details is used instead.">
            <input type="number" step="0.01" min="0" className={input} value={exchangeRate}
              placeholder={toNumber(store.company && store.company.usdRate) > 0 ? String(store.company.usdRate) : "e.g. 84.50"}
              onChange={(e) => setExchangeRate(e.target.value)} />
          </Field>
        )}
        <Field label="Linked quotation">
          <select className={input} value={quotationRef} onChange={(e) => setQuotationRef(e.target.value)}>
            <option value="">None</option>
            {store.quotations.map((q) => <option key={q.id} value={q.docNo}>{q.docNo} — {q.buyerName}</option>)}
          </select>
        </Field>
        {!isIntl && <Field label="Tax rate (%)"><input type="number" className={input} value={taxRate} onChange={(e) => setTaxRate(e.target.value)} /></Field>}
        {isIntl && (
          <React.Fragment>
            <Field label="Port of loading"><input className={input} value={portOfLoading} onChange={(e) => setPortOfLoading(e.target.value)} /></Field>
            <Field label="Destination port"><input className={input} value={destinationPort} onChange={(e) => setDestinationPort(e.target.value)} /></Field>
          </React.Fragment>
        )}
      </div>

      {isManual && (
        <div className={panel + " mb-5 p-4"}>
          <PanelHead title="Buyer and terms, typed by hand" note="Used on this proforma only. Nothing is added to Party creation." />
          <div className="mb-4 grid gap-4 md:grid-cols-3">
            <Field label="Buyer name"><input className={input} value={manual.buyerName} onChange={(e) => setM("buyerName", e.target.value)} /></Field>
            <Field label="Buyer address" className="md:col-span-2"><input className={input} value={manual.buyerAddress} onChange={(e) => setM("buyerAddress", e.target.value)} /></Field>
            <Field label={consigneeLabel}><input className={input} value={manual.consigneeName} onChange={(e) => setM("consigneeName", e.target.value)} /></Field>
            <Field label={isIntl ? "Consignee address" : "Shipping address"} className="md:col-span-2"><input className={input} value={manual.consigneeAddress} onChange={(e) => setM("consigneeAddress", e.target.value)} /></Field>
            <Field label="Shipment term"><input className={input} placeholder="FOB / CIF / CNF" value={manual.shipmentTerm} onChange={(e) => setM("shipmentTerm", e.target.value)} /></Field>
            <Field label="Currency">
              <select className={input} value={manual.currency} onChange={(e) => setM("currency", e.target.value)}>
                <option value="USD">USD</option><option value="INR">INR</option>
              </select>
            </Field>
          </div>
        </div>
      )}

      {!isManual && (
      <div className={panel + " mb-5 grid gap-4 p-4 text-xs md:grid-cols-3"}>
        <div>
          <p className="mb-1 uppercase tracking-wider text-[var(--faint)]">Buyer</p>
          <p>{buyer.name}</p><p className="text-[var(--muted)]">{buyer.address}</p>
        </div>
        <div>
          <p className="mb-1 uppercase tracking-wider text-[var(--faint)]">{consigneeLabel}</p>
          <p>{consignee.name || "—"}</p><p className="text-[var(--muted)]">{consignee.address}</p>
        </div>
        <div>
          <p className="mb-1 uppercase tracking-wider text-[var(--faint)]">Terms</p>
          <p>{party.shipmentTerm || "—"} · {party.currency}</p><p className="text-[var(--muted)]">{paymentTerm || "No payment term"}</p>
        </div>
      </div>
      )}

      <div className={panel + " mb-4 overflow-hidden"}>
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>Product</th><th className={th}>HSN</th>
              {isManual && <React.Fragment><th className={th}>Units / box</th><th className={th}>Net kg / box</th><th className={th}>Gross kg / box</th></React.Fragment>}
              <th className={th}>{isIntl ? "Rate / box" : "MRP / box"}</th>
              <th className={th}>Box qty</th><th className={th}>{isIntl ? "Amount" : "Taxable value"}</th><th></th>
            </tr>
          </thead>
          <tbody>
            {/* Typed by hand: every cell of a line is a box. */}
            {isManual && items.map((it, i) => (
              <tr key={it.id} className="border-t border-[var(--line)]">
                <td className="px-2 py-1.5"><input className={input} aria-label={`Product ${i + 1}`} value={it.name} onChange={(e) => setLine(it.id, "name", e.target.value)} /></td>
                <td className="px-2 py-1.5 w-28"><input className={input} aria-label={`HSN ${i + 1}`} value={it.hsn} onChange={(e) => setLine(it.id, "hsn", e.target.value)} /></td>
                <td className="px-2 py-1.5 w-24"><input type="number" className={input} aria-label={`Units per box ${i + 1}`} value={it.packsPerBox} onChange={(e) => setLine(it.id, "packsPerBox", e.target.value)} /></td>
                <td className="px-2 py-1.5 w-24"><input type="number" step="0.001" className={input} aria-label={`Net kg per box ${i + 1}`} value={it.netWt} onChange={(e) => setLine(it.id, "netWt", e.target.value)} /></td>
                <td className="px-2 py-1.5 w-24"><input type="number" step="0.001" className={input} aria-label={`Gross kg per box ${i + 1}`} value={it.grossWt} onChange={(e) => setLine(it.id, "grossWt", e.target.value)} /></td>
                <td className="px-2 py-1.5 w-28"><input type="number" step="0.01" className={input} aria-label={`${isIntl ? "Rate" : "MRP"} per box ${i + 1}`} value={isIntl ? it.rate : it.mrp} onChange={(e) => setLine(it.id, isIntl ? "rate" : "mrp", e.target.value)} /></td>
                <td className="px-2 py-1.5 w-24"><input type="number" className={input} aria-label={`Box quantity ${i + 1}`} value={it.boxQty} onChange={(e) => setLine(it.id, "boxQty", e.target.value)} /></td>
                <td className={td + " text-[var(--muted)]"}>{fmtNum(Number(it.boxQty) * Number(isIntl ? it.rate : it.mrp))}</td>
                <td className="px-2"><button aria-label={`Remove line ${i + 1}`} onClick={() => setItems(items.filter((x) => x.id !== it.id))}><Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" /></button></td>
              </tr>
            ))}
            {!isManual && items.map((it) => (
              <tr key={it.id} className="border-t border-[var(--line)]">
                <td className={td}>
                  {it.name}
                  {packLabel(it) && <span className="block text-xs text-[var(--muted)]">{packLabel(it)}</span>}
                </td>
                <td className={td + " font-num text-xs text-[var(--muted)]"}>{it.hsn}</td>
                <td className={td}>{fmtNum(isIntl ? it.rate : it.mrp)}</td>
                <td className="px-2 py-1.5 w-32"><input type="number" className={input} value={it.boxQty}
                  onChange={(e) => setItems(items.map((x) => (x.id === it.id ? { ...x, boxQty: e.target.value } : x)))} /></td>
                <td className={td + " text-[var(--muted)]"}>{fmtNum(Number(it.boxQty) * Number(isIntl ? it.rate : it.mrp))}</td>
                <td className="px-2"><button onClick={() => setItems(items.filter((x) => x.id !== it.id))}><Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" /></button></td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={isManual ? 9 : 6} className="px-4 py-6 text-center text-xs text-[var(--muted)]">No product lines yet.</td></tr>}
          </tbody>
          {items.length > 0 && (
            <tfoot>
              <tr className="border-t border-[var(--line)] bg-[var(--field)]">
                <td className={td + " text-xs uppercase tracking-wider text-[var(--muted)]"} colSpan={isManual ? 6 : 3}>Subtotal</td>
                <td className={td}>{totalBoxes} boxes · {totalUnits} units</td>
                <td className={td}>{fmtNum(isIntl ? totalValue : taxableValue)}</td><td></td>
              </tr>
            </tfoot>
          )}
        </table>
        {isManual ? (
          <button onClick={addManualLine} className="flex w-full items-center justify-center gap-1 border-t border-[var(--line)] py-2.5 text-xs text-[var(--accent)]">
            <Plus className="h-3.5 w-3.5" /> Add product line
          </button>
        ) : (
          <select className="w-full border-t border-[var(--line)] bg-transparent py-2.5 text-center text-xs text-[var(--accent)]" value="" onChange={(e) => addLine(e.target.value)}>
            <option value="">+ Add product from the party master</option>
            {party.products.map((p) => <option key={p.id} value={p.id}>{p.name}{packLabel(p) ? ` — ${packLabel(p)}` : ""}</option>)}
          </select>
        )}
      </div>

      <div className={panel + " mb-5 p-4"}>
        <PanelHead title="Other charges"
          note="What the goods are not — transportation, lab report, documentation. Type the name the buyer should read and the amount. Each one prints on its own line under the goods, and is added to the grand total; nothing here is taxed." />
        {charges.length === 0 && (
          <p className="mb-3 text-xs text-[var(--muted)]">None. The proforma shows the goods and the grand total, as it always has.</p>
        )}
        {charges.map((c, i) => (
          <div key={i} className="mb-2 grid items-end gap-3 md:grid-cols-[1fr_12rem_auto]">
            <Field label={`Charge ${i + 1}`}>
              <input className={input} list="charge-names" placeholder="Transportation charges"
                value={c.label || ""} onChange={(e) => setCharge(i, "label", e.target.value)} />
            </Field>
            <Field label={`Amount (${party.currency})`}>
              <input type="number" step="0.01" className={input} value={c.amount ?? ""}
                aria-label={`Amount for charge ${i + 1}`}
                onChange={(e) => setCharge(i, "amount", e.target.value)} />
            </Field>
            <button type="button" className="mb-2.5" aria-label={`Remove charge ${i + 1}`}
              onClick={() => setCharges(charges.filter((_, j) => j !== i))}>
              <Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" />
            </button>
          </div>
        ))}
        {/* The names the desk uses most, offered but never forced. */}
        <datalist id="charge-names">
          {["Transportation charges", "Lab report charges", "Document charges", "Inspection charges", "Certification charges", "Fumigation charges", "Insurance"]
            .map((n) => <option key={n} value={n} />)}
        </datalist>
        <button type="button" className={btnGhost + " flex items-center gap-1.5"}
          onClick={() => setCharges([...charges, { label: "", amount: "" }])}>
          <Plus className="h-4 w-4" /> Add a charge
        </button>
        {unnamed && (
          <p className="mt-3 text-xs text-[var(--status-warn)]">Name every charge you have put an amount against — the buyer has to read what it is for.</p>
        )}
        {chargeRows(charges).length > 0 && !unnamed && (
          <p className="mt-3 text-xs text-[var(--muted)]">
            Other charges <span className="font-num text-[var(--text)]">{fmtMoney(chargesSum, party.currency)}</span> on top of the goods.
          </p>
        )}
      </div>

      <div className={panel + " mb-5 p-4"}>
        <PanelHead title="Payment term"
          note={isManual
            ? "Printed on the proforma under Payment terms, and the invoice raised against it starts from this wording."
            : "It starts as the party's standing term. Reword it for this order — the same promise with this proforma's figures and dates — and the party is not changed."}>
          {!isManual && party && paymentTerm !== partyPay(party) && partyPay(party) !== "" && (
            <button type="button" className="text-xs text-[var(--accent)]" onClick={() => setPaymentTerm(partyPay(party))}>Use the party's term</button>
          )}
        </PanelHead>
        {!isManual && party && partyPay(party) === "" && (
          <p className="mb-3 text-xs text-[var(--status-warn)]">
            This party has no payment term saved. Type one here for this proforma, or add it to the party (Party creation → View or Edit party → Edit) so every proforma for it starts with it.
          </p>
        )}
        <textarea rows={2} className={input + " mb-1"} aria-label="Payment term for this proforma"
          placeholder="50% advance with Proforma Invoice confirmation; 50% balance against scanned BL copy."
          value={paymentTerm} onChange={(e) => setPaymentTerm(e.target.value)} />
        {!isManual && party && partyPay(party) !== "" && paymentTerm !== partyPay(party) && (
          <p className="mb-1 text-xs text-[var(--faint)]">The party's standing term: {partyPay(party)}</p>
        )}
      </div>

      <div className={panel + " mb-5 p-4"}>
        <PanelHead title="Terms & conditions"
          note={`Printed below the amount in words, numbered. ${isManual ? "" : "They start as the party's conditions; "}changes here are for this proforma only${isManual ? "." : " — the party is not changed."}`}>
          {!isManual && party && conditionsToText(terms) !== conditionsToText(conditionsFromText(party.conditions)) && conditionsFromText(party.conditions).length > 0 && (
            <button type="button" className="text-xs text-[var(--accent)]" onClick={() => setTerms(partyTerms(party))}>Use the party's conditions</button>
          )}
        </PanelHead>
        {!isManual && party && conditionsFromText(party.conditions).length === 0 && (
          <p className="mb-3 text-xs text-[var(--status-warn)]">
            This party has no conditions saved. Type them here for this proforma, or add them to the party (Party creation → View or Edit party → Edit) so every proforma for it starts with them.
          </p>
        )}
        {terms.map((t, i) => (
          <div key={i} className="mb-2 grid items-end gap-3 md:grid-cols-[1fr_auto]">
            <Field label={`Term ${i + 1}`}>
              <input className={input} value={t} onChange={(e) => setTerms(terms.map((x, j) => (j === i ? e.target.value : x)))} />
            </Field>
            {terms.length > 1 && (
              <button type="button" className="mb-2.5" aria-label={`Remove term ${i + 1}`} onClick={() => setTerms(terms.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" />
              </button>
            )}
          </div>
        ))}
        <button type="button" className={btnGhost + " flex items-center gap-1.5"} onClick={() => setTerms([...terms, ""])}>
          <Plus className="h-4 w-4" /> Add another term
        </button>
        {typedTerms.length === 0 && <p className="mt-2 text-xs text-[var(--muted)]">None — the proforma will print no terms &amp; conditions.</p>}
      </div>

      {!isIntl && <Field label="Additional details" className="mb-5"><textarea rows={2} className={input} value={extra} onChange={(e) => setExtra(e.target.value)} /></Field>}

      <div className="flex items-end justify-between">
        <div className="text-sm text-[var(--muted)]">
          {isIntl
            ? <p>Goods <span className="text-[var(--text)]">{fmtMoney(totalValue, party.currency)}</span>
                {chargesSum !== 0 && <> · Other charges <span className="text-[var(--text)]">{fmtMoney(chargesSum, party.currency)}</span>
                  {" · "}Grand total <span className="text-[var(--text)]">{fmtMoney(grandTotal, party.currency)}</span></>}</p>
            : <p>Taxable <span className="text-[var(--text)]">{fmtNum(taxableValue)}</span> · Tax <span className="text-[var(--text)]">{fmtNum(taxAmount)}</span> · Grand total <span className="text-[var(--text)]">{fmtNum(grandTotal)}</span></p>}
          <p className="mt-1 text-xs italic">{amountInWords(grandTotal, party.currency)}</p>
        </div>
        <div className="flex gap-3">
          <button onClick={onCancel} className={btnGhost}>Cancel</button>
          {onSaveDraft && (
            <button className={btnGhost} onClick={() => onSaveDraft({
              title: [docNo.trim(), buyer.name, orderNo ? "order " + orderNo : "", totalBoxes + " boxes"].filter(Boolean).join(" · "),
              payload: {
                docNo, docDate, type, partyId, quotationRef, orderNo, orderDate, items, extra, taxRate,
                portOfLoading, destinationPort,
                // typed by hand: the details themselves are the draft
                manual: isManual ? manual : undefined,
                terms, paymentTerm, charges,
                buyer: { name: buyer.name, address: buyer.address },
                consignee: consigneeIdx === null || !choices[consigneeIdx] ? null : { name: consignee.name, address: consignee.address },
              },
            })}>Save draft</button>
          )}
          <button className={btn} onClick={() => onSave({
            id: editing ? editing.id : undefined, expectedUpdatedAt: editing ? editing.updatedAt : undefined,
            docNo: docNo.trim(), docDate, type, date: docDate, partyId, quotationRef,
            buyerName: buyer.name, buyerAddress: buyer.address,
            consigneeName: consignee.name, consigneeAddress: consignee.address,
            // Every name on the party travels with the proforma, so the shipment
            // form can still name any of them as the consignee.
            consigneeOptions: Array.from(new Set([...choices.map((c) => c.name), ...(party.consigneeOptions || [])].filter(Boolean))),
            portOfLoading: isIntl ? portOfLoading.trim() : "", destinationPort: isIntl ? destinationPort.trim() : "",
            // The terms as they stand on this form — not re-read from the party.
            paymentTerm: paymentTerm.trim(), shipmentTerm: party.shipmentTerm, conditions: conditionsToText(terms),
            currency: party.currency, exchangeRate: party.currency === "INR" ? 1 : toNumber(exchangeRate),
            buyerOrderNo: orderNo, buyerOrderDate: orderDate, items: linesToSave(), additionalDetails: extra,
            charges: chargesToSave(),
            totalBoxes, totalValue, taxableValue, taxRate, taxAmount,
            grandTotal, linkedFinalInvoiceId: null,
          })}>{editing ? "Save changes" : "Create proforma"}</button>
        </div>
      </div>
    </div>
  );
}

/* The proforma as a printed page. The browser's "Save as PDF" makes the file;
   the Excel download says the same thing from lib/documents.js.            */
// Drawn from proformaModel, as the Word download is (lib/word.js) — one
// description of the proforma, two files. Laid out as decisions/038: the
// letterhead and the proforma's numbers; the buyer, the consignee and the
// shipment details side by side in boxes; the lines; the amount in words; the
// terms; the bank details in a box beside the signature. Sentence case: the
// "pi" class in tokens.css forces no capitals.
function ProformaDocument({ pi, company }) {
  const m = proformaModel(pi, company);
  return (
    <div className="doc house">
      {/* The letterhead sits on a light band of the same colour as the table's
          heading row, with the rule flush beneath it (decisions/040). */}
      <div className="house-head">
        <div>
          <p style={{ fontSize: 18, fontWeight: "bold" }}>{m.companyName}</p>
          <p className="muted" style={{ marginTop: 2, maxWidth: 340 }}>{m.companyAddress}</p>
          <p className="muted" style={{ marginTop: 2 }}>{m.companyIds}</p>
        </div>
        <div style={{ textAlign: "right" }}>
          <h1>{m.title}</h1>
          <table className="house-details">
            <tbody>
              {m.details.map(([name, value], i) => (
                <tr key={name}><td className="muted">{name}</td><td>{i === 0 ? <b>{value}</b> : value}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="rule" />

      {/* Buyer and consignee: two open columns under small headings — no box lines (decisions/039). */}
      <div className="house-two">
        {m.parties.map((p) => (
          <div key={p.label}>
            <p className="house-label">{p.label}</p>
            <p style={{ fontWeight: "bold" }}>{p.name}</p>
            <p className="muted">{p.address}</p>
            {/* db/044: the telephone, the e-mail and the tax number, each
                only when this party has one. */}
            {(p.contact || []).map((line) => <p key={line} className="muted">{line}</p>)}
          </div>
        ))}
      </div>

      {/* Shipment details: a section of its own — the ports, then the terms. */}
      <div className="house-section">
        <p className="house-label">{m.shipment.label}</p>
        <div className="house-two">
          {m.shipment.columns.map((col, i) => (
            <div key={i}>{col.map(([name, value]) => <p key={name}><span className="muted">{name}:</span> {value}</p>)}</div>
          ))}
        </div>
      </div>

      <table className="house-lines">
        <thead>
          <tr>
            {m.columns.map((c) => (
              <th key={c.label} className={c.num ? "num" : undefined} style={c.width ? { width: c.width } : undefined}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {m.lines.map((cells, i) => (
            <tr key={(pi.items[i] && pi.items[i].id) || i}>
              {cells.map((text, j) => <td key={j} className={m.columns[j].num ? "num" : undefined}>{text}</td>)}
            </tr>
          ))}
          {m.totals.map((row, r) => (
            <tr key={r}>
              {row.map((c, j) => (c.bare
                ? <td key={j}></td>
                : <td key={j} colSpan={c.span} className={c.left ? undefined : "num"}>{c.strong ? <b>{c.text}</b> : c.text}</td>))}
            </tr>
          ))}
        </tbody>
      </table>

      <p style={{ marginTop: 8, fontStyle: "italic" }}>{m.words}</p>

      {m.conditions && (
        <div className="house-section">
          <p className="house-label">{m.conditions.label}</p>
          {m.conditions.lines.map((line, i) => <p key={i} style={{ marginTop: i === 0 ? 0 : 2 }}>{line}</p>)}
        </div>
      )}
      {m.additional && <p className="muted" style={{ marginTop: 10 }}>{m.additional}</p>}

      <div className="house-section" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 24 }}>
        <div className="house-box">
          <p className="house-label">{m.bank.title}</p>
          {m.bank.rows.map(([name, value]) => <p key={name}><span className="muted">{name}</span> {value}</p>)}
        </div>
        <div style={{ textAlign: "right" }}>
          <p>For <b>{m.signFor}</b></p>
          <p className="muted" style={{ marginTop: 44 }}>{m.signatory}</p>
        </div>
      </div>
    </div>
  );
}

/* The two kinds of proforma, named the way the console names them
   everywhere else. One list drives the filter and the export (decisions/059). */
const PROFORMA_KINDS = [
  { value: "international", label: "International" },
  { value: "domestic", label: "Private label / India" },
];

function ProformaPage({ initialTab = "open" }) {
  const { store, refresh } = useApp();
  const [form, setForm] = useState(null);           // null | { type, draft, editing }
  const [tab, setTab] = useState(initialTab);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  /* The same three controls as the quotation list (decisions/059). They work
     on what the Open / All tabs are showing, so what is counted, filtered and
     exported is always what is on the screen. */
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [range, setRange] = useState(ALL_DATES);
  const [columns, setColumns] = useState(() => readColumns("proforma", PROFORMA_COLUMNS, PROFORMA_COLUMNS_DEFAULT));
  const chooseColumns = (keys) => { setColumns(keys); writeColumns("proforma", keys); };
  const list = tab === "open" ? store.pis.filter((p) => !p.linkedFinalInvoiceId) : store.pis;
  const drafts = store.drafts.filter((d) => d.kind === "proforma");
  const open = (type, draft = null, editing = null) => { setSaveError(""); setNotice(""); setForm({ type, draft, editing }); };

  // From a draft, the proforma and the draft's retirement are one transaction.
  const createProforma = async (pi) => {
    // Said here so it is said at once; the database checks the same things and
    // is the one that decides (db/013).
    const typed = String(pi.docNo || "").trim();
    if (!typed) { setSaveError("Enter the proforma number."); return; }
    const editingId = form && form.editing ? form.editing.id : null;
    if (store.pis.some((p) => p.id !== editingId && String(p.docNo || "").trim().toUpperCase() === typed.toUpperCase())) {
      setSaveError(`Proforma number ${typed} is already in use. Type a different number.`);
      return;
    }
    const message = await attempt(async () => {
      if (form && form.draft) await call("raise_from_draft", { p_draft: form.draft.id, p: pick(pi, PROFORMA_KEYS) });
      // One function raises and edits: an id in the payload makes it an edit.
      else await call("save_proforma", { p: pick(pi, PROFORMA_KEYS) });
      await refresh();
    });
    setSaveError(message);
    if (!message) { setForm(null); if (editingId) setNotice(`Proforma ${typed} updated.`); }
  };

  const saveDraft = async ({ title, payload }) => {
    const from = form && form.draft;
    const message = await attempt(async () => {
      await call("save_draft", { p: pick({
        kind: "proforma", title, payload,
        id: from ? from.id : undefined, expectedUpdatedAt: from ? from.updatedAt : undefined,
      }, DRAFT_KEYS) });
      await refresh();
    });
    setSaveError(message);
    if (!message) { setForm(null); setNotice("Draft saved. It is listed under Saved drafts — no proforma number has been taken."); }
  };

  const discardDraft = async (d) => {
    const message = await attempt(async () => {
      await call("delete_draft", { p_id: d.id });
      await refresh();
    });
    setSaveError(message);
    if (!message) setNotice("Draft discarded.");
  };

  // Delete (db/022, db/026): asked for twice — Delete, then Confirm — on the row
  // itself. An open proforma goes on its own. An invoiced one goes together
  // with the shipment raised against it, because that shipment's documents
  // cannot be drawn without the proforma; the row says so before Confirm, and
  // the database will not do it unless it is told the shipment goes too.
  const [confirmId, setConfirmId] = useState(null);
  const shipmentOf = (pi) => (pi.linkedFinalInvoiceId ? store.finalInvoices.find((f) => f.id === pi.linkedFinalInvoiceId) || null : null);
  const remove = async (pi) => {
    const invoiced = Boolean(pi.linkedFinalInvoiceId);
    const message = await attempt(async () => {
      await call("delete_proforma", { p_id: pi.id, p_with_shipment: invoiced });
      await refresh();
    });
    setSaveError(message);
    setConfirmId(null);
    if (!message) {
      if (form && form.editing && form.editing.id === pi.id) setForm(null);
      setNotice(invoiced
        ? `Proforma ${pi.docNo} and the shipment raised against it were deleted.`
        : `Proforma ${pi.docNo} was deleted. Its number can be used again.`);
    }
  };

  // Download → PDF: the document is drawn into the print portal and the
  // browser's "Save as PDF" makes the file, named after the proforma.
  const [downloadId, setDownloadId] = useState(null);
  const [printing, setPrinting] = useState(null);
  useEffect(() => {
    if (!printing) return undefined;
    const title = document.title;
    const t = setTimeout(() => {
      document.title = `Proforma ${fileSafe(printing.docNo)}`;
      window.print();
      document.title = title;
      setPrinting(null);
    }, 60);
    return () => clearTimeout(t);
  }, [printing]);

  // Download → Word: the same proforma as the PDF, as a .docx that can be edited.
  const downloadWord = async (pi) => { setSaveError(""); setSaveError(await attempt(() => downloadProformaWord(pi, store.company))); };

  // Download → Excel: the same document as rows.
  const downloadExcel = async (pi) => {
    const message = await attempt(() => exportRows(
      `Proforma-${fileSafe(pi.docNo)}`, "Proforma", proformaSheetRows(pi, store.company), PROFORMA_SHEET_WIDTHS));
    setSaveError(message);
  };

  const unitsOf = (pi) => (pi.items || []).reduce((s, i) => s + unitsFromBoxes(i.boxQty, i.packsPerBox), 0);
  const excelColumns = [
    { label: "Document", value: (p) => p.docNo, width: 24 },
    { label: "Date", value: (p) => fmtDate(p.date), width: 12 },
    { label: "Buyer", value: (p) => p.buyerName, width: 32 },
    { label: "Type", value: (p) => p.type },
    { label: "Order no.", value: (p) => p.buyerOrderNo },
    { label: "Order date", value: (p) => fmtDate(p.buyerOrderDate), width: 12 },
    { label: "Boxes", value: (p) => p.totalBoxes, width: 10 },
    { label: "Units", value: unitsOf, width: 10 },
    { label: "Currency", value: (p) => p.currency, width: 10 },
    { label: "Value", value: (p) => p.grandTotal },
    { label: "Status", value: (p) => (p.linkedFinalInvoiceId ? "Invoiced" : "Open") },
  ];

  const fields = {
    search: (pi) => [pi.docNo, pi.buyerName, pi.buyerOrderNo, pi.type],
    choice: (pi) => pi.type,
    date: (pi) => pi.date,
  };
  const rows = filterRows(list, filter, fields);
  const forExport = rowsForExport(list, range, fields);
  const exportKind = PROFORMA_KINDS.find((k) => k.value === range.choice);
  const shown = shownColumns(PROFORMA_COLUMNS, columns);
  const cells = {
    docNo: (pi) => <td key="docNo" className={td + " font-num text-xs"}>{pi.docNo}</td>,
    date: (pi) => <td key="date" className={td + " text-[var(--muted)]"}>{fmtDate(pi.date)}</td>,
    buyer: (pi) => <td key="buyer" className={td + " font-medium"}>{pi.buyerName}</td>,
    type: (pi) => <td key="type" className={td + " capitalize text-[var(--muted)]"}>{pi.type}</td>,
    orderNo: (pi) => <td key="orderNo" className={td + " text-[var(--muted)]"}>{pi.buyerOrderNo || "—"}</td>,
    orderDate: (pi) => <td key="orderDate" className={td + " text-[var(--muted)]"}>{pi.buyerOrderDate ? fmtDate(pi.buyerOrderDate) : "—"}</td>,
    currency: (pi) => <td key="currency" className={td}>{pi.currency}</td>,
    boxes: (pi) => <td key="boxes" className={tdNum}>{pi.totalBoxes}</td>,
    units: (pi) => <td key="units" className={tdNum}>{unitsOf(pi)}</td>,
    value: (pi) => <td key="value" className={tdNum}>{fmtMoney(pi.grandTotal, pi.currency)}</td>,
    status: (pi) => <td key="status" className={td}>{pi.linkedFinalInvoiceId ? <Chip tone="ok">Invoiced</Chip> : <Chip tone="warn">Open</Chip>}</td>,
  };

  const brief = proformaBrief(list);

  const exportList = async (close) => {
    setExporting(true);
    setSaveError(await attempt(async () => {
      const fileName = await exportExcel("proforma-invoices", excelColumns, forExport);
      logExport({ section: "proforma", fileName, rowCount: forExport.length, span: rangeLabel(range),
        kind: exportKind ? exportKind.label : "", columns: excelColumns.map((c) => c.label).join(", ") });
    }));
    setExporting(false);
    close();
  };

  return (
    <div>
      <PageHead title="Proforma invoices" line={brief.line}
        blurb="Raised against a buyer's purchase order. A proforma leaves the open list once its shipment is invoiced; the record is kept." />
      <Figures items={brief.figures} />

      <div className="mb-5 flex items-center justify-between">
        <div className="flex gap-1 rounded-lg border border-[var(--line)] p-1">
          {[["open", "Open"], ["all", "All"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k}
              className={`rounded-md px-3 py-1.5 text-sm ${tab === k ? "bg-[var(--field)] text-[var(--text)]" : "text-[var(--muted)]"}`}>{l}</button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <ListTools
            total={list.length} matching={rows.length}
            filter={filter} onFilter={setFilter}
            findLabel="Find a proforma" searchLabel="Buyer, proforma no. or order no."
            choiceLabel="Kind" anyChoice="Either kind"
            choices={PROFORMA_KINDS}
            range={range} onRange={setRange} rangeCount={forExport.length}
            rangeText={exportKind ? `${exportKind.label} · ${rangeLabel(range)}` : rangeLabel(range)}
            exportChoices={PROFORMA_KINDS} exportAnyLabel="Both kinds"
            onExport={exportList} exporting={exporting}
            allColumns={PROFORMA_COLUMNS} columns={columns} onColumns={chooseColumns}
            onResetColumns={() => chooseColumns(PROFORMA_COLUMNS_DEFAULT)} resetLabel="Reset to the usual eight" />
          {/* The lit button is the kind of proforma whose form is open — and only that
              one. With no form open neither is lit: nothing has been chosen yet. */}
          {[["international", "International"], ["domestic", "Private label"]].map(([kind, name]) => {
            const lit = Boolean(form) && (form.type === "domestic" ? "domestic" : "international") === kind;
            return (
              <button key={kind} onClick={() => open(kind)} aria-pressed={lit}
                className={(lit ? btn : btnGhost + " py-2") + " flex items-center gap-1.5"}>
                <Plus className="h-4 w-4" /> {name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb-4 text-sm text-[var(--muted)]">
        {isFiltering(filter) ? (
          <React.Fragment>
            {rows.length} of {list.length} shown ·{" "}
            <button onClick={() => setFilter(EMPTY_FILTER)} className="underline">Clear filter</button>
          </React.Fragment>
        ) : `${list.length} proforma invoice${list.length === 1 ? "" : "s"}${tab === "open" ? " open" : ""}`}
      </div>

      <div aria-live="polite">
        {saveError && <p className={errText + " mb-4"}>{saveError}</p>}
        {notice && !saveError && <p className="mb-4 text-sm text-[var(--status-ok)]">{notice}</p>}
      </div>
      {form && <ProformaForm key={form.type + (form.draft ? form.draft.id : "") + (form.editing ? form.editing.id : "")}
        type={form.type} draft={form.draft} editing={form.editing}
        onCancel={() => setForm(null)} onSave={createProforma} onSaveDraft={form.editing ? undefined : saveDraft} />}
      {!form && <DraftList drafts={drafts} onDiscard={discardDraft}
        onResume={(d) => open(d.payload.type === "domestic" ? "domestic" : "international", d)} />}

      <div className={card + " overflow-x-auto"}>
        <table className="w-full">
          <thead className="bg-[var(--panel)]">
            <tr>
              {shown.map((c) => <th key={c.key} className={th + (c.numeric ? " text-right" : "")}>{c.label}</th>)}
              <th className={th + " text-right"}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((pi) => (
              <tr key={pi.id} className="border-t border-[var(--line)]">
                {shown.map((c) => cells[c.key](pi))}
                <td className={td + " whitespace-nowrap text-right"}>
                  {downloadId === pi.id ? (
                    <span className="flex items-center justify-end gap-3">
                      <button onClick={() => { setDownloadId(null); setPrinting(pi); }} className="text-xs text-[var(--accent)]">PDF</button>
                      <button onClick={() => { setDownloadId(null); downloadWord(pi); }} className="text-xs text-[var(--accent)]">Word</button>
                      <button onClick={() => { setDownloadId(null); downloadExcel(pi); }} className="text-xs text-[var(--accent)]">Excel</button>
                      <button onClick={() => setDownloadId(null)} aria-label="Close download options"><X className="h-3.5 w-3.5 text-[var(--muted)]" /></button>
                    </span>
                  ) : confirmId === pi.id && pi.linkedFinalInvoiceId ? (
                    // Invoiced: say plainly what else goes, before anything is deleted.
                    <span className="flex flex-col items-end gap-1 whitespace-normal">
                      <span className="max-w-xs text-xs text-[var(--status-danger)]">
                        {pi.docNo} has been invoiced. Deleting it also deletes
                        {shipmentOf(pi) ? ` shipment ${shipmentOf(pi).docNo}` : " the shipment raised against it"} and
                        its tax invoice, commercial invoice and packing list.
                      </span>
                      <span className="flex items-center gap-3">
                        <button onClick={() => remove(pi)} className="text-xs text-[var(--status-danger)]">Delete both</button>
                        <button onClick={() => setConfirmId(null)} className="text-xs text-[var(--muted)]">Cancel</button>
                      </span>
                    </span>
                  ) : confirmId === pi.id ? (
                    <span className="flex items-center justify-end gap-3">
                      <span className="text-xs text-[var(--status-danger)]">Delete {pi.docNo}?</span>
                      <button onClick={() => remove(pi)} className="text-xs text-[var(--status-danger)]">Confirm</button>
                      <button onClick={() => setConfirmId(null)} className="text-xs text-[var(--muted)]">Cancel</button>
                    </span>
                  ) : (
                    <span className="flex items-center justify-end gap-4">
                      {/* Once a shipment is invoiced against it, a proforma is a record and stays as it is. */}
                      {!pi.linkedFinalInvoiceId && (
                        <button aria-label={`Edit ${pi.docNo}`} className="text-xs text-[var(--accent)]"
                          onClick={() => { open(pi.type === "domestic" ? "domestic" : "international", null, pi); window.scrollTo(0, 0); }}>
                          Edit
                        </button>
                      )}
                      {/* Delete is on every proforma. An invoiced one is asked about differently (above). */}
                      <button aria-label={`Delete ${pi.docNo}`} className="text-xs text-[var(--muted)] hover:text-[var(--status-danger)]"
                        onClick={() => { setSaveError(""); setNotice(""); setDownloadId(null); setConfirmId(pi.id); }}>
                        Delete
                      </button>
                      <button onClick={() => { setConfirmId(null); setDownloadId(pi.id); }} aria-label={`Download ${pi.docNo}`}
                        className="inline-flex items-center gap-1 text-xs text-[var(--accent)]">
                        <Download className="h-3 w-3" /> Download
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={shown.length + 1} className="px-4 py-10 text-center text-sm text-[var(--muted)]">
                {isFiltering(filter)
                  ? "No proforma matches the filter. Clear it to see them all."
                  : tab === "open" ? "No open proforma invoices — every one raised so far has been invoiced." : "No proforma invoices yet."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      {printing && (
        <PrintDocument>
          <ProformaDocument pi={printing} company={store.company} />
        </PrintDocument>
      )}
    </div>
  );
}

/* ----------------------------------------------------------- shipments */
function ShipmentForm({ pi, draft, editing, onSave, onSaveDraft, onCancel, error }) {
  const { store } = useApp();
  const needsRate = pi.currency !== "INR";
  // The buyer's standing shape (db/041). A new invoice starts from it; one
  // already raised keeps the shape it was drawn in.
  const partyShape = (store.parties.find((x) => x.id === pi.partyId) || {}).docFormatId;
  // The form starts from one of three things: the proforma alone, a saved
  // draft, or — when editing — the shipment itself, read into a draft's shape.
  const saved = editing ? {
    exchangeRate: editing.exchangeRate, containerNo: editing.containerNo, vehicleNo: editing.vehicleNo,
    customSeal: editing.customSeal, lineSeal: editing.lineSeal, portOfLoading: editing.portOfLoading || "",
    preCarriage: editing.preCarriage, portOfReceipt: editing.portOfReceipt,
    docNo: editing.docNo, docDate: editing.date,
    incoterm: editing.incoterm, gstPercent: editing.gstPercent, freight: editing.freight,
    otherAdj: editing.otherAdj, otherReason: editing.otherReason, freightInRate: editing.freightInRate,
    taxConsignee: editing.taxInvoice.consignee, commercialCurrency: editing.commercialInvoice.currency,
    commercialConsignee: editing.commercialInvoice.consignee, items: editing.items,
    paymentTerm: editing.paymentTerm, docFormatId: editing.docFormatId,
    // db/050: which proformas this invoice covers, and which containers it
    // fills. An invoice raised before db/050 was read back as a list of one.
    piIds: (editing.proformas || []).map((e) => e.id).filter(Boolean),
    containers: editing.containers,
  } : (draft && draft.payload) || {};
  const [exchangeRate, setExchangeRate] = useState(saved.exchangeRate ?? (needsRate ? "" : "1"));
  /* db/050: a shipment can fill more than one container. The form starts with
     one, as it always had; a second is added when the goods need two. An
     invoice saved before db/050 reads its four single boxes as one container. */
  const blankContainer = { no: "", lineSeal: "", customsSeal: "", vehicleNo: "" };
  const [containers, setContainers] = useState(() =>
    Array.isArray(saved.containers) && saved.containers.length
      ? saved.containers.map((c) => ({ ...blankContainer, ...c }))
      : [{ no: saved.containerNo || "", lineSeal: saved.lineSeal || "",
           customsSeal: saved.customSeal || "", vehicleNo: saved.vehicleNo || "" }]);
  const [portOfLoading, setPortOfLoading] = useState(saved.portOfLoading ?? (pi.portOfLoading || ""));
  const [incoterm, setIncoterm] = useState(saved.incoterm || pi.shipmentTerm || "FOB");
  // IGST on the export invoice stands at 5% unless the desk changes it (spec 3.1).
  const [gstPercent, setGstPercent] = useState(saved.gstPercent ?? 5);
  // How the goods reach the port (db/031) — by road unless it is said
  // otherwise. The shipping bill and the exporter's ref are not asked for:
  // an invoice does not carry them (decisions/052).
  const [preCarriage, setPreCarriage] = useState(saved.preCarriage || "Road");
  /* The payment term on THIS invoice (decisions/064). It starts from the
     proforma's — which started from the party's — because by the time the
     container is stuffed the dates are known and the wording often moves
     with them. Edited here, neither the proforma nor the party changes. */
  const [paymentTerm, setPaymentTerm] = useState(saved.paymentTerm ?? (pi.paymentTerm || ""));
  /* Which shape these documents are drawn in. It is NOT asked for here
     (2026-12-19): the shape was chosen on the buyer, under Party creation,
     and that is the whole point of having chosen it — the invoice, the
     export invoice and the packing list simply come out in it. An invoice
     already raised keeps the shape it was drawn in, whatever the buyer's
     shape has become since; one being raised now follows the buyer's. */
  const shapeId = saved.docFormatId ?? partyShape ?? "";
  // db/042: the credit number, the date, the truck — asked by the shape,
  // answered here, and different on every shipment.
  const [fills, setFills] = useState(() => docFills(saved.docFills));
  // What the shape asks for and what it leaves off. An invoice whose shape
  // has since been put away falls back to the copy frozen onto it, so its
  // boxes do not vanish under the desk.
  const chosenShape = (store.docShapes || []).find((x) => x.id === shapeId);
  const shapeFmt = docFormat(chosenShape ? chosenShape.format : (shapeId ? saved.docFormat : null));
  const askedFor = asked(shapeFmt);
  const setFill = (k, v) => setFills({ ...fills, [k]: v });
  const [portOfReceipt, setPortOfReceipt] = useState(saved.portOfReceipt || "");
  // The number and the date are typed by the desk (db/030). One number goes
  // on all three documents. Left empty, the old automatic series gives one.
  const [docNo, setDocNo] = useState(saved.docNo || "");
  const [docDate, setDocDate] = useState(saved.docDate || todayIST());
  /* A new invoice opens on the proforma's own charges (2026-12-19): the
     freight and any deduction are already in their boxes, to be kept as they
     are, changed, or folded into the rates with the tick below. Editing an
     invoice shows what that invoice was saved with, not the proforma's. */
  const fromPi = chargesForShipment(pi.charges);
  const [freight, setFreight] = useState(saved.freight ?? fromPi.freight);
  // Freight folded into the rate (db/033, spec 5): on a proforma sold FOB and
  // shipped CIF/CFR, the freight is not charged beside the lines — it goes
  // inside the rates.
  const [freightInRate, setFreightInRate] = useState(Boolean(saved.freightInRate));
  const [otherAdj, setOtherAdj] = useState(saved.otherAdj ?? fromPi.otherAdj);
  const [otherReason, setOtherReason] = useState(saved.otherReason || (editing ? "" : fromPi.otherReason));
  const [taxConsignee, setTaxConsignee] = useState(saved.taxConsignee ?? "TO THE ORDER");
  const [commercialCurrency, setCommercialCurrency] = useState(saved.commercialCurrency || pi.currency);
  const [commercialConsignee, setCommercialConsignee] = useState(saved.commercialConsignee ?? pi.consigneeName);
  const [items, setItems] = useState(Array.isArray(saved.items) && saved.items.length
    ? saved.items
    : pi.items.map((i) => ({ ...i, piId: pi.id, piNo: pi.docNo, containerNo: "",
        batchNo: "", mfgDate: todayIST(), expDate: "" })));

  /* db/050 — one invoice, more than one proforma.
     A buyer orders twice, we raise two proformas, and at shipment time the
     buyer asks for a single invoice covering both. The form is opened from
     one of them, which leads: the buyer, the terms, the contacts and the
     document shape all come from it. The rest are ticked below, and their
     lines join the table. Nothing is deleted — ticking one off simply takes
     its lines back out, and the proforma stays open as it was. */
  const [piIds, setPiIds] = useState(() => (saved.piIds && saved.piIds.length ? saved.piIds : [pi.id]));
  const chosenPis = piIds.map((id) => (store.pis || []).find((x) => x.id === id)).filter(Boolean);
  // The buyer's other open proformas. Only the same currency and the same
  // kind can join: a total across two currencies would mean nothing, and an
  // export proforma and a private-label one are different documents.
  const joinable = (store.pis || []).filter((q) => !q.linkedFinalInvoiceId && q.id !== pi.id
    && q.partyId === pi.partyId && q.currency === pi.currency && q.type === pi.type);
  const togglePi = (q) => {
    if (piIds.includes(q.id)) {
      setPiIds(piIds.filter((x) => x !== q.id));
      setItems(items.filter((it) => it.piId !== q.id));
    } else {
      setPiIds([...piIds, q.id]);
      // A fresh id on every joined line: two proformas can carry the same
      // product, and the table is keyed by it.
      setItems([...items, ...(q.items || []).map((i) => ({ ...i, id: tempId(), piId: q.id, piNo: q.docNo,
        containerNo: "", batchNo: "", mfgDate: todayIST(), expDate: "" }))]);
    }
  };

  // The containers that have something in them. A shipment with nothing typed
  // has an empty list, which is not the same as one blank container.
  const filledContainers = containers.filter((c) =>
    (c.no + c.lineSeal + c.customsSeal + c.vehicleNo).trim() !== "");
  // Only a numbered container can hold a line, and the picker only appears
  // once there are two of them to choose between.
  const namedContainers = containers.filter((c) => c.no.trim() !== "");
  const firstContainer = filledContainers[0] || blankContainer;
  /* Renaming a container carries its lines with it, so a half-typed number
     never leaves a line pointing at a container that is no longer there. */
  const setContainer = (i, k, v) => {
    if (k === "no" && containers[i].no !== "") {
      const was = containers[i].no;
      setItems(items.map((it) => (it.containerNo === was ? { ...it, containerNo: v } : it)));
    }
    setContainers(containers.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  };
  /* db/050 — one product, two containers. A single PO can be stuffed into
     two boxes, so one proforma line becomes two shipment lines. The
     arithmetic lives in lib/shipment-lines.js, where it is tested: splitting
     and unsplitting must never invent or lose a box, and undoing a split
     must leave the line reading exactly as it did before. */
  const splitAt = (id) => setItems(splitLine(items, id, todayIST()));
  const dropSplit = (id) => setItems(unsplitLine(items, id));
  const splitEvenly = () => setItems(splitAcross(items, namedContainers.map((c) => c.no), todayIST()));
  const shortLines = boxesShort(items, chosenPis);

  const removeContainer = (i) => {
    const gone = containers[i].no;
    setContainers(containers.filter((_, j) => j !== i));
    if (gone !== "") setItems(items.map((it) => (it.containerNo === gone ? { ...it, containerNo: "" } : it)));
  };
  const [busy, setBusy] = useState(false);

  const upd = (id, k, v) => setItems(items.map((i) => (i.id === id ? { ...i, [k]: v } : i)));

  // Turning the freight on writes the default ticks onto the lines (all of
  // them, or the three biggest by value) so the desk can change them; turning
  // it off puts the proforma's rates back and leaves nothing behind. The
  // server does the same (db/033) whatever the browser sends.
  const toggleFreightInRate = (on) => {
    setFreightInRate(on);
    if (!on) {
      setItems(items.map((it) => {
        const back = { ...it, rate: it.fobRate === undefined || it.fobRate === null || it.fobRate === "" ? it.rate : it.fobRate };
        delete back.fobRate; delete back.freightApplied; delete back.freightPerBox; delete back.rateTyped;
        return back;
      }));
      return;
    }
    const seeded = items.map((it) => ({
      ...it,
      fobRate: it.fobRate === undefined || it.fobRate === null || it.fobRate === "" ? it.rate : it.fobRate,
      freightApplied: undefined,
    }));
    const picked = freightIntoRate({ items: seeded, freight, freightInRate: true }).lines;
    setItems(seeded.map((it, i) => ({ ...it, freightApplied: picked[i].chosen })));
    // A shipment whose freight we book is no longer FOB (spec 5.7). CIF unless
    // the desk says CFR; a term already past FOB is left alone.
    if (!incoterm || incoterm === 'FOB') setIncoterm('CIF');
  };

  // A preview of what the server will compute — the saved figures are the server's.
  const t = shipmentTotals({
    items, type: pi.type, currency: pi.currency, exchangeRate, gstPercent, freight, otherAdj, commercialCurrency,
    freightInRate,
  });
  const missingWeights = items.some((i) => !toNumber(i.netWt) || !toNumber(i.grossWt));

  // One description of the form, used both to raise the shipment and to save it as a draft.
  const current = () => ({
    // An id makes it an edit; the version it was opened from guards against
    // overwriting a colleague's change.
    id: editing ? editing.id : undefined, expectedUpdatedAt: editing ? editing.updatedAt : undefined,
    // db/050: piId is still the first of piIds, and the four single container
    // boxes are still the first container, so an older console reading this
    // same database sees exactly what it saw before.
    piId: pi.id, piIds, docNo, docDate, items, freight, freightInRate, otherAdj, otherReason, gstPercent, exchangeRate,
    commercialCurrency, commercialConsignee, taxConsignee,
    containers: filledContainers,
    containerNo: firstContainer.no, vehicleNo: firstContainer.vehicleNo,
    customSeal: firstContainer.customsSeal, lineSeal: firstContainer.lineSeal,
    portOfLoading, incoterm,
    preCarriage, portOfReceipt, paymentTerm,
    // Which shape these three documents are drawn in (db/041), and what was
    // typed into the lines it asks for on this shipment (db/042).
    docFormatId: shapeId || "",
    docFills: docFills(fills),
  });

  const submit = async () => {
    setBusy(true);
    await onSave(current());
    setBusy(false);
  };

  const saveAsDraft = async () => {
    setBusy(true);
    await onSaveDraft({ title: `${pi.docNo} · ${pi.buyerName}`, refId: pi.id, payload: current() });
    setBusy(false);
  };

  return (
    <div className={card + " mb-6 p-6"}>
      <div className="mb-5 flex items-start justify-between">
        <div>
          <span className="flex items-center gap-2">
            <p className="font-display text-lg">{editing ? `Edit shipment ${editing.docNo}` : `${draft ? "Draft shipment" : "Shipment"} against ${pi.docNo}`}</p>
            <PageNote name="What this form does" text="One pass produces the tax invoice, the commercial invoice and the packing list." />
          </span>
          {editing && <p className="mt-1 text-xs text-[var(--muted)]">Invoiced {fmtDate(editing.date)} against {pi.docNo}. The number and date can be corrected here; every total is worked out again, and the change is recorded in the audit log.</p>}
          {draft && <p className="mt-1 text-xs text-[var(--muted)]">Continuing the draft saved by {draft.savedBy || "—"} · {fmtWhen(draft.updatedAt)}</p>}
          <p className="mt-1 text-xs text-[var(--muted)]">
            {pi.buyerName} · order {pi.buyerOrderNo || "—"} of {fmtDate(pi.buyerOrderDate)}
          </p>
        </div>
        <button onClick={onCancel} aria-label="Close"><X className="h-4 w-4 text-[var(--muted)]" /></button>
      </div>

      {/* db/050: a buyer who ordered twice can ask for one invoice. Ticking a
          proforma brings its lines into the table below; unticking takes them
          back out and leaves that proforma open, untouched. The set is fixed
          when the invoice is raised, so editing one does not offer the list. */}
      {!editing && joinable.length > 0 && (
        <React.Fragment>
          <PanelHead title="Which proformas this invoice covers"
            note="This buyer's other open proformas, in the same currency. Tick one and its lines join this invoice." />
          <div className={panel + " mb-6 p-3"}>
            <p className="text-sm">
              {pi.docNo}
              <span className="text-[var(--muted)]"> · {fmtDate(pi.date)} · the proforma this invoice was opened from</span>
            </p>
            {joinable.map((q) => (
              <label key={q.id} className="mt-2 flex items-center gap-2 text-sm">
                <input type="checkbox" aria-label={`Also invoice ${q.docNo}`}
                  checked={piIds.includes(q.id)} onChange={() => togglePi(q)} />
                <span>{q.docNo}</span>
                <span className="text-[var(--muted)]">· {fmtDate(q.date)} · {(q.items || []).length} lines</span>
              </label>
            ))}
          </div>
        </React.Fragment>
      )}
      {chosenPis.length > 1 && (
        <p className="mb-6 text-sm">
          <span className="text-[var(--muted)]">This invoice covers </span>
          {chosenPis.map((q) => q.docNo).join(" + ")}
          <span className="text-[var(--muted)]">. Every document names them all.</span>
        </p>
      )}

      <PanelHead title="Invoice number & date" note="One number goes on the commercial invoice, the export invoice and the packing list." />
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <Field label="Invoice no." hint="Your own series, up to 16 characters. Left empty, the console gives one.">
          <input className={input} value={docNo} onChange={(e) => setDocNo(e.target.value)} placeholder="SF2627EXP70040" />
        </Field>
        <Field label="Invoice date"><input type="date" className={input} value={docDate} onChange={(e) => setDocDate(e.target.value)} /></Field>
      </div>

      {/* db/042: a shape that leaves the Marks column off does not ask for a
          container or a seal — the documents would not print them. */}
      <PanelHead title={hides(shapeFmt, "marks") ? "Numbers" : "Marks & numbers"} />
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <Field label={`Exchange rate (₹ per ${pi.currency})`} hint={needsRate ? "Needed: the tax invoice is in INR" : "Not needed — this proforma is already in INR"}>
          <input type="number" step="0.01" className={input} value={exchangeRate} disabled={!needsRate}
            onChange={(e) => setExchangeRate(e.target.value)} />
        </Field>
        <Field label="Port of loading"><input className={input} value={portOfLoading} onChange={(e) => setPortOfLoading(e.target.value)} /></Field>
        <Field label="Incoterm">
          <select className={input} value={incoterm} onChange={(e) => setIncoterm(e.target.value)}>
            <option>FOB</option><option>CIF</option><option>CFR</option><option>CNF</option><option>Ex-Factory</option>
          </select>
        </Field>
        <Field label="Destination"><input className={input} value={pi.destinationPort || ""} disabled /></Field>
      </div>

      {/* db/050: one invoice can fill two containers. The first of them is
          what the older screens and exports still read as "the container". */}
      {!hides(shapeFmt, "marks") && (
        <React.Fragment>
          <PanelHead title={containers.length > 1 ? "Containers" : "Container"} className="mb-3"
            note="One to start with. Add a second when the goods go in two, and the packing list breaks by container." />
          {containers.map((c, i) => (
            <div key={i} className={card + " mb-2 grid items-end gap-3 p-3 md:grid-cols-[1.4fr_1.2fr_1fr_1fr_auto]"}>
              <Field label={containers.length > 1 ? `Container ${i + 1} no.` : "Container no."}>
                <input className={input} aria-label={`Container number ${i + 1}`} value={c.no}
                  onChange={(e) => setContainer(i, "no", e.target.value)} />
              </Field>
              <Field label="Vehicle no.">
                <input className={input} aria-label={`Vehicle number ${i + 1}`} value={c.vehicleNo}
                  onChange={(e) => setContainer(i, "vehicleNo", e.target.value)} />
              </Field>
              <Field label="Customs seal">
                <input className={input} aria-label={`Customs seal ${i + 1}`} value={c.customsSeal}
                  onChange={(e) => setContainer(i, "customsSeal", e.target.value)} />
              </Field>
              <Field label="Line seal">
                <input className={input} aria-label={`Line seal ${i + 1}`} value={c.lineSeal}
                  onChange={(e) => setContainer(i, "lineSeal", e.target.value)} />
              </Field>
              <button type="button" className="mb-2.5" aria-label={`Remove container ${i + 1}`}
                disabled={containers.length === 1} onClick={() => removeContainer(i)}>
                <Trash2 className={"h-4 w-4 " + (containers.length === 1
                  ? "text-[var(--faint)]" : "text-[var(--muted)] hover:text-[var(--status-danger)]")} />
              </button>
            </div>
          ))}
          <button type="button" className={btnGhost + " mb-6 flex items-center gap-1.5"}
            onClick={() => setContainers([...containers, { ...blankContainer }])}>
            <Plus className="h-4 w-4" /> Add another container
          </button>
        </React.Fragment>
      )}

      {!hides(shapeFmt, "receipt") && (
        <React.Fragment>
          <PanelHead title="How the goods reach the port" note="Printed on all three documents." />
          <div className="mb-6 grid gap-4 md:grid-cols-4">
            <Field label="Pre-carriage by"><input className={input} value={preCarriage} onChange={(e) => setPreCarriage(e.target.value)} /></Field>
            <Field label="Port of receipt" hint="The customs port the container is taken at">
              <input className={input} value={portOfReceipt} onChange={(e) => setPortOfReceipt(e.target.value)} />
            </Field>
          </div>
        </React.Fragment>
      )}

      {/* db/042: what that shape asks for, answered for this shipment alone. */}
      {askedFor.length > 0 && (
        <div className={panel + " mb-5 p-4"}>
          <PanelHead title={`What "${chosenShape ? chosenShape.name : "this shape"}" asks for`}
            note="These change with every shipment, so they are typed here rather than on the shape. Leave one empty and the document prints a blank line to fill in by hand." />
          <div className="grid gap-4 md:grid-cols-3">
            {askedFor.map((e) => (
              <Field key={e.label} label={e.label}>
                <input className={input} value={fills[e.label] || ""} placeholder="leave empty for a blank line"
                  onChange={(ev) => setFill(e.label, ev.target.value)} />
              </Field>
            ))}
          </div>
        </div>
      )}

      <div className={panel + " mb-5 p-4"}>
        <PanelHead title="Payment term"
          note="Printed on all three documents under Payment terms. It starts as the proforma's wording — reword it for this shipment and neither the proforma nor the party is changed.">
          {pi.paymentTerm && paymentTerm !== pi.paymentTerm && (
            <button type="button" className="text-xs text-[var(--accent)]" onClick={() => setPaymentTerm(pi.paymentTerm)}>Use the proforma's term</button>
          )}
        </PanelHead>
        <textarea rows={2} className={input + " mb-1"} aria-label="Payment term on this invoice"
          placeholder="50% advance with Proforma Invoice confirmation; 50% balance against scanned BL copy."
          value={paymentTerm} onChange={(e) => setPaymentTerm(e.target.value)} />
        {pi.paymentTerm && paymentTerm !== pi.paymentTerm && (
          <p className="text-xs text-[var(--faint)]">On the proforma: {pi.paymentTerm}</p>
        )}
      </div>

      <PanelHead title="Stuffed quantity, batch & dates"
        note="What actually went into each container: the boxes, the batch and its dates. A line can be split so one product travels in two containers.">
        {namedContainers.length > 1 && !items.some((it) => it.splitOf) && (
          <button type="button" className={btnGhost}
            onClick={splitEvenly}>Split every line across the {namedContainers.length} containers</button>
        )}
      </PanelHead>
      <div className={panel + " mb-3 overflow-x-auto"}>
        <table className="w-full">
          <thead>
            <tr>
              <th className={th + " min-w-44"}>Product</th>
              {chosenPis.length > 1 && <th className={th}>From</th>}
              {namedContainers.length > 1 && <th className={th}>Container</th>}
              <th className={th}>Boxes</th><th className={th + " text-right"}>Units</th>
              <th className={th}>Batch</th><th className={th}>MFG</th><th className={th}>EXP</th>
              <th className={th + " text-right"}>Net / gross kg</th>
              <th className={th}>Split</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-t border-[var(--line)]">
                <td className={td + " min-w-44"}>
                  {it.name}
                  {it.splitOf && <span className="whitespace-nowrap text-[var(--muted)]"> · split</span>}
                </td>
                {chosenPis.length > 1 && (
                  <td className={td + " whitespace-nowrap text-[var(--muted)]"}>{it.piNo || pi.docNo}</td>
                )}
                {namedContainers.length > 1 && (
                  <td className="w-40 px-2 py-1.5">
                    <select className={input} aria-label={`Container for ${it.name}`} value={it.containerNo || ""}
                      onChange={(e) => upd(it.id, "containerNo", e.target.value)}>
                      <option value="">Not said</option>
                      {namedContainers.map((c) => <option key={c.no} value={c.no}>{c.no}</option>)}
                    </select>
                  </td>
                )}
                <td className="w-28 px-2 py-1.5"><input type="number" className={input} value={it.boxQty} onChange={(e) => upd(it.id, "boxQty", e.target.value)} /></td>
                <td className={tdNum + " text-[var(--muted)]"}>{unitsFromBoxes(it.boxQty, it.packsPerBox)}</td>
                <td className="w-32 px-2 py-1.5"><input className={input} value={it.batchNo} onChange={(e) => upd(it.id, "batchNo", e.target.value)} /></td>
                <td className="px-2 py-1.5"><input type="date" className={input} value={it.mfgDate} onChange={(e) => upd(it.id, "mfgDate", e.target.value)} /></td>
                <td className="px-2 py-1.5"><input type="date" className={input} value={it.expDate} onChange={(e) => upd(it.id, "expDate", e.target.value)} /></td>
                <td className={tdNum + " whitespace-nowrap text-[var(--muted)]"}>
                  {fmtNum(toNumber(it.boxQty) * toNumber(it.netWt))} / {fmtNum(toNumber(it.boxQty) * toNumber(it.grossWt))}
                </td>
                <td className="whitespace-nowrap px-2 py-1.5">
                  <button type="button" className={btnGhost} aria-label={`Split ${it.name} across containers`}
                    onClick={() => splitAt(it.id)}>Split</button>
                  {it.splitOf && (
                    <button type="button" className="ml-1.5 align-middle" aria-label={`Undo the split of ${it.name}`}
                      onClick={() => dropSplit(it.id)}>
                      <Trash2 className="h-4 w-4 text-[var(--muted)] hover:text-[var(--status-danger)]" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* db/050: with two containers the documents draw the lines in container
          order, each container's marks and seals once against its own block.
          A line nobody assigned cannot be placed in a block, so it falls to
          the end under no container — say so here, while it can still be
          fixed, rather than letting it be found on the printed invoice. */}
      {shortLines.length > 0 && (
        <p className="mb-6 flex items-start gap-2 text-xs text-[var(--status-warn)]">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>
            The boxes on this invoice no longer match what was ordered.{" "}
            {shortLines.map((r) => `${r.name}: ${fmtNum(r.going)} going, ${fmtNum(r.boxes)} ordered`).join("; ")}.{" "}
            A part shipment is fine — this is only here so a split that does not add up is not found on the printed invoice.
          </span>
        </p>
      )}
      {namedContainers.length > 1 && items.some((it) => !it.containerNo) && (
        <p className="mb-6 flex items-start gap-2 text-xs text-[var(--status-warn)]">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
          {items.filter((it) => !it.containerNo).length} of {items.length} lines do not say which container they are packed in, so the invoice and the packing list cannot show them under one. Pick a container against each line above.
        </p>
      )}
      {missingWeights && (
        <p className="mb-6 flex items-start gap-2 text-xs text-[var(--status-warn)]">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
          A line has no net or gross weight on the party master, so the packing list totals will be short. Fill the weights under Party creation and raise the proforma again.
        </p>
      )}

      <PanelHead title="Adjustments" className="mb-3 mt-6"
        note={`In ${pi.currency}, except IGST, which applies to the INR export invoice.`} />
      {!editing && chargeRows(pi.charges).length > 0 && (
        <p className="mb-3 text-xs text-[var(--muted)]">
          Carried from {pi.docNo}:{" "}
          {chargeRows(pi.charges).map((c, i) => (
            <React.Fragment key={c.label + i}>
              {i > 0 && " · "}
              {c.label || "unnamed"}{" "}
              <span className="font-num text-[var(--text)]">{fmtMoney(toNumber(c.amount), pi.currency)}</span>
            </React.Fragment>
          ))}
          . Change them here, or tick the box below to spread the freight into the rates.
        </p>
      )}
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <Field label="IGST % (export invoice)" hint="5% unless this shipment is taxed differently">
          <input type="number" className={input} value={gstPercent} onChange={(e) => setGstPercent(e.target.value)} />
        </Field>
        <Field label={`Freight (${pi.currency})`} hint={freightInRate ? "Spread into the rates below, not charged as a line" : incoterm === "FOB" ? "Add when Das Superfoods books the vessel" : "Already inside " + incoterm}>
          <input type="number" step="0.01" className={input} value={freight} onChange={(e) => setFreight(e.target.value)} />
        </Field>
        <Field label={`Other charge / deduction (${pi.currency})`}><input type="number" step="0.01" className={input} value={otherAdj} onChange={(e) => setOtherAdj(e.target.value)} /></Field>
        {toNumber(otherAdj) !== 0 && (
          <Field label="Reason (required)" className="md:col-span-2"><input className={input} value={otherReason} onChange={(e) => setOtherReason(e.target.value)} /></Field>
        )}
      </div>

      <PanelHead title="Freight" className="mb-3 mt-6" note="For a proforma sold FOB and shipped CIF or CFR." />
      <label className="mb-3 flex items-start gap-2 text-sm text-[var(--text)]">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
          checked={freightInRate} onChange={(e) => toggleFreightInRate(e.target.checked)} />
        <span>
          Freight booked by us — add it into the rate
          <span className="block text-xs text-[var(--faint)]">
            The freight is not printed as a charge. Every ticked product's rate rises by the same
            percentage, so the pack sizes keep their order. Set the incoterm to CIF or CFR above.
          </span>
        </span>
      </label>
      {freightInRate && (
        <React.Fragment>
          {!pi.type || pi.type !== "international" ? (
            <p className="mb-6 flex items-start gap-2 text-xs text-[var(--status-warn)]">
              <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
              Freight goes into the rate on export invoices only. This proforma is domestic.
            </p>
          ) : (
            <React.Fragment>
              <div className={panel + " mb-3 overflow-x-auto"}>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={th}>Product</th>
                      <th className={th}>Carries freight</th>
                      <th className={th + " text-right"}>P.I. rate</th>
                      <th className={th + " text-right"}>Freight %</th>
                      <th className={th + " text-right"}>Freight / box</th>
                      <th className={th + " text-right"}>New rate</th>
                      <th className={th}>Rate typed by hand</th>
                      <th className={th + " text-right"}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it, i) => {
                      const l = t.freightLines[i] || { fob: 0, rate: 0, perBox: 0, pct: 0, chosen: false, boxes: 0 };
                      return (
                        <tr key={it.id} className="border-t border-[var(--line)]">
                          <td className={td}>{it.name}</td>
                          <td className={td}>
                            <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]"
                              checked={l.chosen} onChange={(e) => upd(it.id, "freightApplied", e.target.checked)} />
                          </td>
                          <td className={tdNum}>{fmtNum(l.fob)}</td>
                          <td className={tdNum + " text-[var(--muted)]"}>{l.chosen ? fmtNum(l.pct * 100, 3) + "%" : "—"}</td>
                          <td className={tdNum + " text-[var(--muted)]"}>{l.chosen ? fmtNum(l.perBox) : "—"}</td>
                          <td className={tdNum + " font-medium"}>{fmtNum(l.rate)}</td>
                          <td className="w-28 px-2 py-1.5">
                            <input type="number" step="0.01" className={input} value={it.rateTyped ?? ""}
                              onChange={(e) => upd(it.id, "rateTyped", e.target.value)} />
                          </td>
                          <td className={tdNum}>{fmtNum(l.amount)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mb-6 text-xs text-[var(--muted)]">
                <p>
                  P.I. value <span className="font-num text-[var(--text)]">{fmtMoney(t.fobTotal, pi.currency)}</span>
                  {" + freight "}<span className="font-num text-[var(--text)]">{fmtMoney(toNumber(freight), pi.currency)}</span>
                  {" = "}<span className="font-num text-[var(--text)]">{fmtMoney(t.fobPlusFreight, pi.currency)}</span>
                  {" · invoiced "}<span className="font-num text-[var(--text)]">{fmtMoney(t.docTotal, pi.currency)}</span>
                  {" · spread over "}<span className="font-num text-[var(--text)]">{fmtMoney(t.freightChosenValue, pi.currency)}</span>
                  {" of goods at "}<span className="font-num text-[var(--text)]">{fmtNum(t.freightPct * 100, 3)}%</span>
                </p>
                {t.freightDiff !== 0 && (
                  <p className="mt-1 text-[var(--status-warn)]">
                    Rounding each rate to 2 decimals leaves a difference of{" "}
                    <span className="font-num">{fmtMoney(t.freightDiff, pi.currency)}</span>. Nothing is rounded off to
                    hide it — type a final rate on a line if the buyer needs the total to the cent.
                  </p>
                )}
                {t.freightTooMany && (
                  <p className="mt-1 text-[var(--status-warn)]">
                    Freight can go into at most three products. Untick the others before raising the invoice.
                  </p>
                )}
                <p className="mt-1">This panel is not printed. The documents show the new rate only.</p>
              </div>
            </React.Fragment>
          )}
        </React.Fragment>
      )}

      <PanelHead title="Consignee & currency" />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Field label="Export invoice consignee" hint="Kept as TO THE ORDER so the buyer stays off the shipping bill">
          <input className={input} value={taxConsignee} onChange={(e) => setTaxConsignee(e.target.value)} />
        </Field>
        <Field label="Commercial invoice consignee">
          <select className={input} value={commercialConsignee} onChange={(e) => setCommercialConsignee(e.target.value)}>
            {/* The name already on the shipment stays on offer even if the proforma no longer lists it. */}
            {Array.from(new Set([...(pi.consigneeOptions && pi.consigneeOptions.length ? pi.consigneeOptions : [pi.consigneeName]), commercialConsignee].filter(Boolean)))
              .map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Commercial invoice currency" hint="Set per shipment, not derived from the payment term">
          <select className={input} value={commercialCurrency} onChange={(e) => setCommercialCurrency(e.target.value)}>
            <option value="USD">USD</option><option value="INR">INR</option>
          </select>
        </Field>
      </div>

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <div className={panel + " p-4 text-sm"}>
          <p className="mb-2 text-xs uppercase tracking-wider text-[var(--faint)]">Export invoice · INR</p>
          {t.needsExchangeRate ? (
            <p className="text-[var(--status-warn)]">Enter the exchange rate to see the INR figures.</p>
          ) : (
            <React.Fragment>
              <p className="text-[var(--muted)]">Total <span className="font-num text-[var(--text)]">{fmtMoney(t.inrTotal, "INR")}</span></p>
              <p className="text-[var(--muted)]">IGST <span className="font-num text-[var(--text)]">{fmtMoney(t.gst, "INR")}</span></p>
              <p className="mt-1 font-medium">Grand total <span className="font-num">{fmtMoney(t.grandTotal, "INR")}</span></p>
              <p className="mt-1 text-xs italic text-[var(--muted)]">{amountInWords(t.grandTotal, "INR")}</p>
            </React.Fragment>
          )}
        </div>
        <div className={panel + " p-4 text-sm"}>
          <p className="mb-2 text-xs uppercase tracking-wider text-[var(--faint)]">Commercial invoice · {t.commercialCurrency}</p>
          <p className="text-[var(--muted)]">{commercialConsignee}</p>
          <p className="text-[var(--muted)]">Incoterm {incoterm}</p>
          <p className="mt-1 font-medium font-num">{fmtMoney(t.commercialTotal, t.commercialCurrency)}</p>
        </div>
        <div className={panel + " p-4 text-sm"}>
          <p className="mb-2 text-xs uppercase tracking-wider text-[var(--faint)]">Packing list</p>
          <p className="text-[var(--muted)]"><span className="font-num text-[var(--text)]">{t.boxes}</span> boxes · <span className="font-num text-[var(--text)]">{t.packs}</span> units</p>
          <p className="text-[var(--muted)]">Net <span className="font-num">{fmtNum(t.net, 3)}</span> kg · <span className="font-num">{fmtNum(t.net / 1000, 3)}</span> t</p>
          <p className="text-[var(--muted)]">Gross <span className="font-num">{fmtNum(t.gross, 3)}</span> kg · <span className="font-num">{fmtNum(t.gross / 1000, 3)}</span> t</p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        <span aria-live="polite" className={errText}>{error}</span>
        <button onClick={onCancel} className={btnGhost}>Cancel</button>
        {onSaveDraft && <button onClick={saveAsDraft} disabled={busy} className={btnGhost}>Save draft</button>}
        <button onClick={submit} disabled={busy} className={btn}>{busy ? "Saving…" : editing ? "Save changes" : "Generate document set"}</button>
      </div>
    </div>
  );
}

/* The shipment's three export documents as printed pages, one page each —
   the commercial invoice, the export invoice and the packing list. Drawn from
   shipmentDocModel(): the same description the Word file and the Excel
   workbook are drawn from (decisions/049), in the house style the quotation
   and the proforma are set in. The browser's "Save as PDF" makes the file. */

// A cell given as several texts prints as a line each — the marks and seals,
// the batch with its dates, the description with its weights.
function DocCell({ value, num, rowSpan }) {
  const lines = Array.isArray(value) ? value : [value];
  return (
    // db/050: a marks cell merged down its container's block sits at the top
    // of it, so the number reads level with the first line it covers.
    <td className={num ? "num" : rowSpan > 1 ? "align-top" : undefined} rowSpan={rowSpan > 1 ? rowSpan : undefined}>
      {lines.map((line, i) => <p key={i} style={i === 0 ? undefined : { marginTop: 2 }}>{line}</p>)}
    </td>
  );
}

export function ExportDocument({ m, page }) {
  return (
    <div className="doc house">
      {/* The letterhead on its band, the label the document gives us over it
          ("Exporter", or "Manufacturer/Exporter" on the export invoice). */}
      <div className="house-head">
        <div>
          <p className="house-label">{page.exporterLabel}</p>
          <p style={{ fontSize: 18, fontWeight: "bold" }}>{m.companyName}</p>
          <p className="muted" style={{ marginTop: 2, maxWidth: 340 }}>{m.companyAddress}</p>
          <p className="muted" style={{ marginTop: 2 }}>{m.companyIds}</p>
          {/* db/043: lines of the desk own under the letterhead. */}
          {(m.companyNotes || []).map((n) => <p key={n} className="muted" style={{ marginTop: 2 }}>{n}</p>)}
        </div>
        <div style={{ textAlign: "right" }}>
          <h1>{page.title}</h1>
          {page.subtitle && <p className="muted" style={{ marginTop: 2, maxWidth: 280, marginLeft: "auto" }}>{page.subtitle}</p>}
          <table className="house-details">
            <tbody>
              {page.details.map(([name, value], i) => (
                <tr key={name}><td className="muted">{name}</td><td>{i === 0 ? <b>{value}</b> : (value || "—")}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="rule" />

      {/* Who it is for on the left, how it travels on the right. */}
      <div className="house-two">
        <div>
          {page.left.map((b, k) => (
            <div key={b.label} style={k === 0 ? undefined : { marginTop: 12 }}>
              <p className="house-label">{b.label}</p>
              {b.lines.map((line, i) => (
                <p key={i} className={i === 0 ? undefined : "muted"} style={i === 0 ? { fontWeight: "bold" } : undefined}>{line}</p>
              ))}
            </div>
          ))}
        </div>
        <div>
          {page.right.map((b) => (
            <div key={b.label}>
              <p className="house-label">{b.label}</p>
              {b.lines.map((line, i) => <p key={i}>{line}</p>)}
            </div>
          ))}
        </div>
      </div>

      <table className="house-lines">
        <thead>
          <tr>
            {page.columns.map((c) => (
              <th key={c.label} className={c.num ? "num" : undefined} style={c.width ? { width: c.width } : undefined}>
                {(c.lines || [c.label]).map((line, i) => <p key={i}>{line}</p>)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {page.lines.map((cells, i) => (
            <tr key={i}>
              {cells.map((cell, j) => {
                // db/050: column 0 is the marks. A row inside a merged block
                // draws no cell there — the one above it reaches down.
                const span = j === 0 && page.marksSpan ? page.marksSpan[i] : undefined;
                if (span === 0) return null;
                return <DocCell key={j} value={cell} num={page.columns[j].num} rowSpan={span} />;
              })}
            </tr>
          ))}
          {page.totals.map((row, r) => (
            <tr key={r}>
              {row.map((c, j) => (c.bare
                ? <td key={j}></td>
                : <td key={j} colSpan={c.span} className={c.left ? undefined : "num"}>{c.strong ? <b>{c.text}</b> : c.text}</td>))}
            </tr>
          ))}
        </tbody>
      </table>

      {/* The weights, then the amount in words, then the declaration. */}
      {page.notes.map((note, i) => (
        <p key={note} style={{ marginTop: i === 0 ? 8 : 2, fontWeight: "bold" }}>{note}</p>
      ))}
      {page.words && <p style={{ marginTop: 8, fontStyle: "italic" }}>{page.words}</p>}
      {page.declaration.map((line, i) => (
        <p key={line} className="muted" style={{ marginTop: i === 0 ? 10 : 2 }}>{line}</p>
      ))}

      <div className="house-section" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 24 }}>
        {/* db/043: the whole block goes when the shape leaves it off. */}
        {page.bank ? (
          <div className="house-box">
            <p className="house-label">{page.bank.title}</p>
            {page.bank.rows.map(([name, value]) => <p key={name}><span className="muted">{name}</span> {value}</p>)}
          </div>
        ) : <div />}
        <div style={{ textAlign: "right" }}>
          <p>For <b>{m.signFor}</b></p>
          <p className="muted" style={{ marginTop: 44 }}>{m.signatory}</p>
        </div>
      </div>
    </div>
  );
}

function ShipmentDocuments({ s, pi, company }) {
  const m = shipmentDocModel(s, pi, company);
  return (
    <React.Fragment>
      {m.pages.map((page) => <ExportDocument key={page.title} m={m} page={page} />)}
    </React.Fragment>
  );
}

/* The proforma still waiting to be invoiced, across the top of the Invoice
   page (decisions/061). Three states, and the one it was left in is
   remembered in this browser:

     tiles   one tile each, at most three, then a tile counting the rest
     list    every one of them as a compact table, with its own search,
             scrolling inside itself so the invoice list is never pushed away
     hidden  the header line alone

   Longest wait first, except a draft: someone has already started that one,
   so it comes before anything else. Nothing waiting, no band at all.       */
const WAITING_TILES = 3;
const WAITING_ROWS = 6;

function WaitingBand({ openPis, draftFor, onOpen, onDiscard, confirmDraftId, onConfirmDraft, initialView = "" }) {
  const [view, setView] = useState(() => initialView || readChoice("invoice-waiting", ["tiles", "list", "hidden"], "tiles"));
  const [find, setFind] = useState("");
  const show = (next) => { setView(next); writeChoice("invoice-waiting", next); };

  // A draft first, then the one that has waited longest.
  const queue = openPis.slice().sort((a, b) => {
    const ad = draftFor(a.id) ? 0 : 1, bd = draftFor(b.id) ? 0 : 1;
    if (ad !== bd) return ad - bd;
    return String(a.date || "").localeCompare(String(b.date || ""));
  });
  if (queue.length === 0) return null;

  const needle = find.trim().toLowerCase();
  const found = needle
    ? queue.filter((p) => [p.buyerName, p.docNo].some((v) => String(v || "").toLowerCase().includes(needle)))
    : queue;
  const tiles = queue.slice(0, WAITING_TILES);
  const more = queue.length - tiles.length;

  const act = (p) => {
    const d = draftFor(p.id);
    return (
      <button onClick={() => onOpen(p)} className="flex items-center gap-1 text-sm text-[var(--accent)]">
        {d ? "Continue draft" : "Create invoice"} <ChevronRight className="h-3.5 w-3.5" />
      </button>
    );
  };
  const discard = (p) => {
    const d = draftFor(p.id);
    if (!d) return null;
    return confirmDraftId === d.id ? (
      <span className="flex items-center gap-3">
        <span className="text-xs text-[var(--status-danger)]">Discard this draft?</span>
        <button onClick={() => onDiscard(d)} className="text-xs text-[var(--status-danger)]">Confirm</button>
        <button onClick={() => onConfirmDraft(null)} className="text-xs text-[var(--muted)]">Keep</button>
      </span>
    ) : (
      <button onClick={() => onConfirmDraft(d.id)} className="text-xs text-[var(--muted)] hover:text-[var(--status-danger)]">Discard draft</button>
    );
  };

  return (
    <div className="mb-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium">
          Waiting to be invoiced <span className="ml-1 text-[var(--muted)]">{queue.length}</span>
          {view !== "hidden" && queue.length > 1 && <span className="ml-2 text-xs font-normal text-[var(--faint)]">longest wait first</span>}
        </p>
        <span className="flex items-center gap-3">
          {view === "list" && (
            <input className={input + " w-56 py-1.5 text-xs"} value={find} placeholder="Buyer or proforma no."
              aria-label="Find a proforma waiting to be invoiced" onChange={(e) => setFind(e.target.value)} />
          )}
          {view === "hidden" ? (
            <button onClick={() => show("tiles")} className="flex items-center gap-1 text-xs text-[var(--muted)]">
              Show {queue.length} <ChevronDown className="h-3.5 w-3.5" />
            </button>
          ) : view === "list" ? (
            <button onClick={() => { setFind(""); show("tiles"); }} className="flex items-center gap-1 text-xs text-[var(--muted)]">
              Show fewer <ChevronUp className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button onClick={() => show("hidden")} className="flex items-center gap-1 text-xs text-[var(--muted)]">
              Hide <ChevronDown className="h-3.5 w-3.5" />
            </button>
          )}
        </span>
      </div>

      {view === "tiles" && (
        <div className={`grid gap-3 sm:grid-cols-2 ${more > 0 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
          {tiles.map((p) => (
            <div key={p.id} className={card + " flex flex-col p-4"}>
              <p className="text-sm font-medium">{p.buyerName}</p>
              <p className="font-num text-xs text-[var(--muted)]">
                {p.docNo}{draftFor(p.id) && <span className="ml-2"><Chip tone="warn">Draft</Chip></span>}
              </p>
              <p className="mt-2 text-xs text-[var(--muted)]">{fmtMoney(p.grandTotal, p.currency)} · {p.totalBoxes} boxes</p>
              <p className="flex items-center gap-1 text-xs text-[var(--faint)]"><Clock className="h-3 w-3" /> {waitingText(p.date)}</p>
              {draftFor(p.id) && (
                <p className="text-xs text-[var(--faint)]">Draft saved by {draftFor(p.id).savedBy || "—"} · {fmtWhen(draftFor(p.id).updatedAt)}</p>
              )}
              <div className="mt-3 flex items-center justify-between gap-2">{act(p)}{discard(p)}</div>
            </div>
          ))}
          {more > 0 && (
            <div className={card + " flex flex-col items-center justify-center p-4 text-center"}>
              <p className="font-display text-2xl">+{more}</p>
              <p className="mb-3 text-xs text-[var(--muted)]">more waiting</p>
              <button onClick={() => show("list")} className={btnGhost + " flex items-center gap-1.5 text-xs"}>
                Show all {queue.length} <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {view === "list" && (
        <div className={card + " overflow-hidden"}>
          <div className="max-h-[22rem] overflow-x-auto overflow-y-auto">
            <table className="w-full">
              <thead className="bg-[var(--panel)]">
                <tr>
                  <th className={th}>Proforma</th><th className={th}>Raised</th><th className={th}>Buyer</th>
                  <th className={th + " text-right"}>Boxes</th><th className={th + " text-right"}>Value</th>
                  <th className={th + " text-right"}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {found.map((p) => (
                  <tr key={p.id} className="border-t border-[var(--line)]">
                    <td className={td + " font-num text-xs"}>{p.docNo}</td>
                    <td className={td + " whitespace-nowrap text-xs text-[var(--muted)]"}>{fmtDate(p.date)}<span className="ml-2 text-[var(--faint)]">{waitingText(p.date)}</span></td>
                    <td className={td + " font-medium"}>
                      {p.buyerName}{draftFor(p.id) && <span className="ml-2"><Chip tone="warn">Draft</Chip></span>}
                      {draftFor(p.id) && (
                        <span className="block whitespace-nowrap text-xs font-normal text-[var(--faint)]">Draft saved by {draftFor(p.id).savedBy || "—"} · {fmtWhen(draftFor(p.id).updatedAt)}</span>
                      )}
                    </td>
                    <td className={tdNum}>{p.totalBoxes}</td>
                    <td className={tdNum}>{fmtMoney(p.grandTotal, p.currency)}</td>
                    <td className={td + " whitespace-nowrap text-right"}>
                      <span className="flex items-center justify-end gap-4">{discard(p)}{act(p)}</span>
                    </td>
                  </tr>
                ))}
                {found.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-[var(--muted)]">
                    No proforma waiting matches that.
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          {queue.length > WAITING_ROWS && (
            <p className="border-t border-[var(--line)] bg-[var(--panel)] px-4 py-2 text-center text-xs text-[var(--faint)]">
              {needle
                ? `${found.length} of ${queue.length} match`
                : `${found.length} of ${queue.length} · scroll for the rest`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ShipmentsPage() {
  const { store, refresh } = useApp();
  const [formPiId, setFormPiId] = useState(null);
  const [formDraft, setFormDraft] = useState(null);   // the draft the open form was started from
  const [confirmDraftId, setConfirmDraftId] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [editingId, setEditingId] = useState(null);   // the shipment being edited, if any
  const [downloadId, setDownloadId] = useState(null);
  const [printing, setPrinting] = useState(null);     // { s, pi } while the set is being printed
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  /* The same three controls as the other two lists (decisions/060). An
     invoice has no kind of its own — it takes the kind of the proforma it was
     raised against, which is where International or Private label is decided. */
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [range, setRange] = useState(ALL_DATES);
  const [columns, setColumns] = useState(() => readColumns("invoices", INVOICE_COLUMNS, INVOICE_COLUMNS_DEFAULT));
  const chooseColumns = (keys) => { setColumns(keys); writeColumns("invoices", keys); };

  const openPis = store.pis.filter((p) => !p.linkedFinalInvoiceId);
  const editing = editingId ? store.finalInvoices.find((f) => f.id === editingId) || null : null;
  // If the shipment being edited has gone, the form goes with it rather than
  // turning into a new shipment against a proforma that is already invoiced.
  const pi = formPiId && !(editingId && !editing) ? store.pis.find((p) => p.id === formPiId) : null;
  // A shipment's documents and its edit both need the proforma it was raised
  // against: that is where the pricing basis and the currency live.
  const piOf = (fi) => store.pis.find((p) => p.id === fi.piId) || null;
  const noProforma = (fi) => `The proforma ${fi.piNo} this shipment was raised against could not be loaded, so this cannot be done here.`;
  const closeForm = () => { setFormPiId(null); setEditingId(null); };
  const openEdit = (fi) => {
    setNotice(""); setDownloadId(null); setConfirmId(null);
    if (!piOf(fi)) { setSaveError(noProforma(fi)); return; }
    setSaveError(""); setFormDraft(null); setEditingId(fi.id); setFormPiId(fi.piId);
    window.scrollTo(0, 0);
  };

  // Download → PDF: the three documents are drawn into the print portal and
  // the browser's "Save as PDF" makes the file, named after the shipment.
  useEffect(() => {
    if (!printing) return undefined;
    const title = document.title;
    const t = setTimeout(() => {
      document.title = `Shipment ${fileSafe(printing.s.docNo)}`;
      window.print();
      document.title = title;
      setPrinting(null);
    }, 60);
    return () => clearTimeout(t);
  }, [printing]);

  // Download → Word: the same three documents as the PDF, a page each, as a
  // .docx that can be edited (decisions/047). Excel: one sheet each.
  const download = async (fi, kind) => {
    setDownloadId(null); setNotice("");
    const itsPi = piOf(fi);
    if (!itsPi) { setSaveError(noProforma(fi)); return; }
    setSaveError("");
    if (kind === "pdf") { setPrinting({ s: fi, pi: itsPi }); return; }
    const company = shipmentCompany(fi.company, store.company);
    setSaveError(await attempt(() => (kind === "word"
      ? downloadShipmentWord(fi, itsPi, company)
      : exportBook(`Shipment-${fileSafe(fi.docNo)}`, shipmentSheets(fi, itsPi, company)))));
  };

  // Delete (db/029): asked for twice — Delete, then Confirm — on the row
  // itself. The invoice is retired and the proforma it was raised against is
  // open again, so it can be invoiced afresh; the number is not handed out
  // again. The row says both things before Confirm.
  const [confirmId, setConfirmId] = useState(null);
  const remove = async (fi) => {
    setConfirmId(null);
    const message = await attempt(async () => {
      await call("delete_shipment", { p_id: fi.id });
      await refresh();
    });
    setSaveError(message);
    if (!message) {
      setDetailId((at) => (at === fi.id ? null : at));
      setNotice(`Invoice ${fi.docNo} was deleted. Proforma ${fi.piNo} is open again and can be invoiced afresh.`);
    }
  };
  const detail = detailId ? store.finalInvoices.find((f) => f.id === detailId) : null;
  // At most one live shipment draft per proforma (db/012).
  const draftFor = (piId) => store.drafts.find((d) => d.kind === "shipment" && d.refId === piId) || null;
  const openForm = (p) => { setSaveError(""); setNotice(""); setEditingId(null); setFormDraft(draftFor(p.id)); setFormPiId(p.id); };

  // Invoice number, shipment row and "proforma is now invoiced" are one
  // transaction — and so is retiring the draft, when there is one.
  const createShipment = async (payload) => {
    const was = editing;
    const from = was ? null : formDraft || draftFor(payload.piId);
    const message = await attempt(async () => {
      if (from) await call("raise_from_draft", { p_draft: from.id, p: pick(payload, SHIPMENT_KEYS) });
      // One function invoices and edits: an id in the payload makes it an edit.
      else await call("save_shipment", { p: pick(payload, SHIPMENT_KEYS) });
      await refresh();
    });
    setSaveError(message);
    if (!message) { closeForm(); if (was) setNotice(`Shipment ${was.docNo} updated.`); }
  };

  const saveDraft = async ({ title, refId, payload }) => {
    const message = await attempt(async () => {
      await call("save_draft", { p: pick({
        kind: "shipment", title, refId, payload,
        id: formDraft ? formDraft.id : undefined, expectedUpdatedAt: formDraft ? formDraft.updatedAt : undefined,
      }, DRAFT_KEYS) });
      await refresh();
    });
    setSaveError(message);
    if (!message) { setFormPiId(null); setNotice("Draft saved. The proforma stays open and no invoice number has been taken."); }
  };

  const discardDraft = async (d) => {
    setConfirmDraftId(null);
    const message = await attempt(async () => {
      await call("delete_draft", { p_id: d.id });
      await refresh();
    });
    setSaveError(message);
    if (!message) setNotice("Draft discarded.");
  };

  const excelColumns = [
    { label: "Invoice", value: (f) => f.docNo, width: 22 },
    { label: "Date", value: (f) => fmtDate(f.date), width: 12 },
    { label: "Buyer", value: (f) => f.buyerName, width: 32 },
    { label: "Against proforma", value: (f) => f.piNo, width: 24 },
    { label: "Container", value: (f) => f.containerNo },
    { label: "Boxes", value: (f) => f.packingList.totalBoxes, width: 10 },
    { label: "Units", value: (f) => f.packingList.totalPacks, width: 10 },
    { label: "Net kg", value: (f) => f.packingList.netWeight },
    { label: "Gross kg", value: (f) => f.packingList.grossWeight },
    { label: "Gross tonnes", value: (f) => toNumber(f.packingList.grossWeight) / 1000 },
    { label: "Exchange rate", value: (f) => f.exchangeRate },
    { label: "Export invoice total (INR)", value: (f) => f.taxInvoice.total, width: 26 },
    { label: "IGST (INR)", value: (f) => f.taxInvoice.gst },
    { label: "Export invoice grand total (INR)", value: (f) => f.taxInvoice.grandTotal, width: 30 },
    { label: "Commercial currency", value: (f) => f.commercialInvoice.currency },
    { label: "Commercial value", value: (f) => f.commercialInvoice.total },
  ];

  const kindOf = (fi) => { const its = piOf(fi); return its ? its.type : ""; };
  const fields = {
    search: (fi) => [fi.docNo, fi.buyerName, fi.piNo, fi.containerNo],
    choice: kindOf,
    date: (fi) => fi.date,
  };
  const invoices = store.finalInvoices;
  const rows = filterRows(invoices, filter, fields);
  const forExport = rowsForExport(invoices, range, fields);
  const exportKind = PROFORMA_KINDS.find((k) => k.value === range.choice);
  const shown = shownColumns(INVOICE_COLUMNS, columns);
  const money = (value, currency) => fmtMoney(value, currency);
  const cells = {
    docNo: (fi) => <td key="docNo" className={td + " font-num text-xs"}>{fi.docNo}</td>,
    date: (fi) => <td key="date" className={td + " text-[var(--muted)]"}>{fmtDate(fi.date)}</td>,
    buyer: (fi) => <td key="buyer" className={td}>{fi.buyerName}</td>,
    piNo: (fi) => <td key="piNo" className={td + " font-num text-xs text-[var(--muted)]"}>{fi.piNo}</td>,
    container: (fi) => <td key="container" className={td + " font-num text-xs text-[var(--muted)]"}>{fi.containerNo || "—"}</td>,
    boxes: (fi) => <td key="boxes" className={tdNum}>{fi.packingList.totalBoxes}</td>,
    units: (fi) => <td key="units" className={tdNum}>{fi.packingList.totalPacks}</td>,
    weight: (fi) => <td key="weight" className={tdNum + " text-[var(--muted)]"}>{fmtNum(fi.packingList.netWeight)} / {fmtNum(fi.packingList.grossWeight)}</td>,
    total: (fi) => <td key="total" className={tdNum}>{money(fi.taxInvoice.total, "INR")}</td>,
    igst: (fi) => <td key="igst" className={tdNum}>{money(fi.taxInvoice.gst, "INR")}</td>,
    grand: (fi) => <td key="grand" className={tdNum}>{money(fi.taxInvoice.grandTotal, "INR")}</td>,
    commercial: (fi) => <td key="commercial" className={tdNum}>{money(fi.commercialInvoice.total, fi.commercialInvoice.currency)}</td>,
    exchangeRate: (fi) => <td key="exchangeRate" className={tdNum + " text-[var(--muted)]"}>{fmtNum(fi.exchangeRate)}</td>,
  };

  const brief = invoiceBrief(invoices, openPis);

  const exportList = async (close) => {
    setExporting(true);
    setSaveError(await attempt(async () => {
      const fileName = await exportExcel("shipments", excelColumns, forExport);
      logExport({ section: "shipments", fileName, rowCount: forExport.length, span: rangeLabel(range),
        kind: exportKind ? exportKind.label : "", columns: excelColumns.map((c) => c.label).join(", ") });
    }));
    setExporting(false);
    close();
  };

  return (
    <div>
      <PageHead title="Invoice" line={brief.line}
        blurb="Raised after stuffing, against the boxes actually packed. One entry produces three documents: the tax invoice, the commercial invoice and the packing list." />
      <Figures items={brief.figures} />

      <div aria-live="polite">
        {saveError && <p className={errText + " mb-4"}>{saveError}</p>}
        {notice && !saveError && <p className="mb-4 text-sm text-[var(--status-ok)]">{notice}</p>}
      </div>

      {!pi && (
        <WaitingBand openPis={openPis} draftFor={draftFor}
          onOpen={openForm} onDiscard={discardDraft}
          confirmDraftId={confirmDraftId} onConfirmDraft={setConfirmDraftId} />
      )}

      {pi && <ShipmentForm key={pi.id + (formDraft ? formDraft.id : "") + (editing ? editing.id : "")} pi={pi} draft={formDraft} editing={editing} error={saveError}
        onCancel={closeForm} onSave={createShipment} onSaveDraft={editing ? undefined : saveDraft} />}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--muted)]">
          {isFiltering(filter) ? (
            <React.Fragment>
              {rows.length} of {invoices.length} shown ·{" "}
              <button onClick={() => setFilter(EMPTY_FILTER)} className="underline">Clear filter</button>
            </React.Fragment>
          ) : `${invoices.length} invoice${invoices.length === 1 ? "" : "s"} raised`}
        </p>
        <div className="flex items-center gap-2">
          <ListTools
            total={invoices.length} matching={rows.length}
            filter={filter} onFilter={setFilter}
            findLabel="Find an invoice" searchLabel="Buyer, invoice, proforma or container no."
            choiceLabel="Kind" anyChoice="Either kind" choices={PROFORMA_KINDS}
            range={range} onRange={setRange} rangeCount={forExport.length}
            rangeText={exportKind ? `${exportKind.label} · ${rangeLabel(range)}` : rangeLabel(range)}
            exportChoices={PROFORMA_KINDS} exportAnyLabel="Both kinds"
            onExport={exportList} exporting={exporting}
            allColumns={INVOICE_COLUMNS} columns={columns} onColumns={chooseColumns}
            onResetColumns={() => chooseColumns(INVOICE_COLUMNS_DEFAULT)} resetLabel="Reset to the usual eight" />
        </div>
      </div>
      <div className={card + " overflow-x-auto"}>
        <table className="w-full">
          <thead className="bg-[var(--panel)]">
            <tr>
              {shown.map((c) => <th key={c.key} className={th + (c.numeric ? " text-right" : "")}>{c.label}</th>)}
              <th className={th + " text-right"}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((fi) => (
              <tr key={fi.id} className="border-t border-[var(--line)]">
                {shown.map((c) => cells[c.key](fi))}
                <td className={td + " whitespace-nowrap text-right"}>
                  {downloadId === fi.id ? (
                    <span className="flex items-center justify-end gap-3">
                      <button onClick={() => download(fi, "pdf")} className="text-xs text-[var(--accent)]">PDF</button>
                      <button onClick={() => download(fi, "word")} className="text-xs text-[var(--accent)]">Word</button>
                      <button onClick={() => download(fi, "excel")} className="text-xs text-[var(--accent)]">Excel</button>
                      <button onClick={() => setDownloadId(null)} aria-label="Close download options"><X className="h-3.5 w-3.5 text-[var(--muted)]" /></button>
                    </span>
                  ) : confirmId === fi.id ? (
                    // Say what else changes before anything is deleted.
                    <span className="flex flex-col items-end gap-1 whitespace-normal">
                      <span className="max-w-xs text-xs text-[var(--status-danger)]">
                        Delete {fi.docNo} with its tax invoice, commercial invoice and packing list?
                        Proforma {fi.piNo} becomes open again. The invoice number is not given out again.
                      </span>
                      <span className="flex items-center gap-3">
                        <button onClick={() => remove(fi)} className="text-xs text-[var(--status-danger)]">Confirm</button>
                        <button onClick={() => setConfirmId(null)} className="text-xs text-[var(--muted)]">Cancel</button>
                      </span>
                    </span>
                  ) : (
                    <span className="flex items-center justify-end gap-4">
                      <button onClick={() => setDetailId(detailId === fi.id ? null : fi.id)} className="text-xs text-[var(--accent)]"
                        aria-expanded={detailId === fi.id}>
                        {detailId === fi.id ? "Hide" : "View set"}
                      </button>
                      <button aria-label={`Edit ${fi.docNo}`} onClick={() => openEdit(fi)} className="text-xs text-[var(--accent)]">Edit</button>
                      <button aria-label={`Delete ${fi.docNo}`} className="text-xs text-[var(--muted)] hover:text-[var(--status-danger)]"
                        onClick={() => { setSaveError(""); setNotice(""); setDownloadId(null); setConfirmId(fi.id); }}>
                        Delete
                      </button>
                      <button onClick={() => { setConfirmId(null); setDownloadId(fi.id); }} aria-label={`Download ${fi.docNo}`}
                        className="inline-flex items-center gap-1 text-xs text-[var(--accent)]">
                        <Download className="h-3 w-3" /> Download
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={shown.length + 1} className="px-4 py-10 text-center text-sm text-[var(--muted)]">
                {isFiltering(filter)
                  ? "No invoice matches the filter. Clear it to see them all."
                  : openPis.length > 0
                    ? "No shipments invoiced yet — pick one of the proforma waiting above to raise the first."
                    : "No shipments invoiced yet. A shipment is invoiced against a proforma, so raise one under Proforma first."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      {detail && (
        <div className={card + " mt-6 p-6"}>
          <p className="mb-5 font-display text-lg">Document set — {detail.docNo}</p>
          <div className="grid gap-4 md:grid-cols-3">
            <div className={panel + " p-4 text-sm"}>
              <p className="font-num text-xs text-[var(--accent)]">{detail.taxDocNo}</p>
              <p className="mb-2 text-xs uppercase tracking-wider text-[var(--faint)]">Export invoice · INR</p>
              <p className="text-[var(--muted)]">Consignee {detail.taxInvoice.consignee}</p>
              <p className="text-[var(--muted)]">Total <span className="font-num">{fmtMoney(detail.taxInvoice.total, "INR")}</span> · IGST <span className="font-num">{fmtMoney(detail.taxInvoice.gst, "INR")}</span></p>
              <p className="mt-1 font-medium font-num">{fmtMoney(detail.taxInvoice.grandTotal, "INR")}</p>
              <p className="mt-1 text-xs italic text-[var(--muted)]">{amountInWords(detail.taxInvoice.grandTotal, "INR")}</p>
            </div>
            <div className={panel + " p-4 text-sm"}>
              <p className="font-num text-xs text-[var(--accent)]">{detail.commercialDocNo}</p>
              <p className="mb-2 text-xs uppercase tracking-wider text-[var(--faint)]">Commercial · {detail.commercialInvoice.currency}</p>
              <p className="text-[var(--muted)]">Consignee {detail.commercialInvoice.consignee}</p>
              <p className="text-[var(--muted)]">Incoterm {detail.incoterm} · rate ₹{fmtNum(detail.exchangeRate)}</p>
              <p className="mt-1 font-medium font-num">{fmtMoney(detail.commercialInvoice.total, detail.commercialInvoice.currency)}</p>
            </div>
            <div className={panel + " p-4 text-sm"}>
              <p className="mb-2 text-xs uppercase tracking-wider text-[var(--faint)]">Packing list</p>
              <p className="text-[var(--muted)]">Container {detail.containerNo || "—"} · seal {detail.lineSeal || "—"}</p>
              <p className="text-[var(--muted)]"><span className="font-num">{detail.packingList.totalBoxes}</span> boxes · <span className="font-num">{detail.packingList.totalPacks}</span> units</p>
              <p className="text-[var(--muted)]">Net <span className="font-num">{fmtNum(detail.packingList.netWeight, 3)}</span> kg · Gross <span className="font-num">{fmtNum(detail.packingList.grossWeight, 3)}</span> kg</p>
            </div>
          </div>
          <p className="mt-4 text-xs text-[var(--muted)]">
            Bank details as they stood when this set was generated: {detail.company && detail.company.bankName ? `${detail.company.bankName}, A/C ${detail.company.accountNo}` : "not recorded"}.
          </p>
        </div>
      )}

      {printing && (
        <PrintDocument>
          <ShipmentDocuments s={printing.s} pi={printing.pi} company={shipmentCompany(printing.s.company, store.company)} />
        </PrintDocument>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- reports */
/* One place to take data out of the console, and the record of everything
   taken (decisions/062). The section key is still "analytics" — the address
   and the grant — the same way Company details keeps the key "company".

   Top half: tick the lists, choose the dates and the kind, download one
   workbook with a sheet for each. Bottom half: every Excel download made
   anywhere in the console, newest first, from db/034.                      */
const LOG_SECTIONS = [
  { value: "", label: "Everything" },
  { value: "quotations", label: "Quotations" },
  { value: "proforma", label: "Proforma invoice" },
  { value: "shipments", label: "Invoice" },
  { value: "reports", label: "Reports" },
];
const logWhat = (e) => {
  if (e.section.startsWith("Report")) return e.section;
  const known = LOG_SECTIONS.find((x) => x.value && x.value === e.section);
  if (known) return known.label;
  // Anything else is the name of the list it came from: party-price-list, users, audit-log.
  return e.section.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
};
const logBucket = (e) => (e.section.startsWith("Report") ? "reports" : e.section);

/* ----------------------------------------------------------- analytics */
/* What the desk sold, cut the ways the desk thinks (2026-12-21).

   The owner asked for charts rather than a column of figures, split
   between the export desk and private-label India, counted on the FOB
   price, by party, category, sub-category, brand and month, drillable to
   one buyer's products. lib/analytics.js does every sum; this page only
   chooses what to count and draws it, so the numbers can be tested without
   a browser and cannot drift between the chart and the table.

   Three things are said on screen rather than assumed, because each would
   otherwise make a figure quietly wrong: which desk, which currency, and
   whether freight is inside any of the rates.                              */

const CUTS = [
  { key: "partyName", label: "Buyer", note: "Who bought it" },
  { key: "category", label: "Category", note: "" },
  { key: "subCategory", label: "Sub-category", note: "" },
  { key: "brand", label: "Brand", note: "" },
  { key: "segment", label: "Segment", note: "" },
  { key: "product", label: "Product", note: "" },
];

function Toggle({ options, value, onChange, name }) {
  return (
    <div role="radiogroup" aria-label={name} className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--panel)] p-0.5">
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" aria-checked={value === o.key}
          onClick={() => onChange(o.key)}
          className={"rounded-[6px] px-3 py-1.5 text-sm transition-colors "
            + (value === o.key
              ? "bg-[var(--accent)] text-[var(--accent-ink)]"
              : "text-[var(--muted)] hover:text-[var(--text)]")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function AnalyticsPage() {
  const { store, navigate } = useApp();
  const today = todayIST();
  /* Two dates typed by hand, opened at this financial year so the boxes are
     never blank when they first appear. */
  const [custom, setCustom] = useState(() => {
    const fy = financialYear(today);
    return { from: fy ? fy.from : today, to: today };
  });
  const ranges = useMemo(() => rangesFor(today, custom), [today, custom]);
  const [desk, setDesk] = useState("international");
  const [basis, setBasis] = useState("invoices");
  const [rangeKey, setRangeKey] = useState("fy");
  const [cut, setCut] = useState("partyName");
  const [buyerId, setBuyerId] = useState("");
  /* The export desk reads in dollars by default, because that is the
     currency the desk's own targets and the buyer's own paperwork are in.
     India reads in rupees for the same reason. */
  const [view, setView] = useState("USD");

  const range = ranges.find((r) => r.key === rangeKey) || ranges[0];
  /* The rate book (db/057): the list the desk types, and the one standing
     rate behind it for a date the list does not reach. */
  const standing = useMemo(() => ({
    rates: store.exchangeRates || [],
    standing: toNumber(store.company && store.company.usdRate),
  }), [store.exchangeRates, store.company]);
  const found = useMemo(
    () => salesLines(store, { basis, from: range.from, to: range.to }),
    [store, basis, range.from, range.to]);

  const deskRows = useMemo(() => found.rows.filter((r) => r.desk === desk), [found, desk]);
  const read = useMemo(() => readIn(deskRows, view, standing), [deskRows, view, standing]);
  const moneys = useMemo(() => currenciesIn(read.rows), [read]);
  const [pick, setPick] = useState("");
  const money = view === "doc" ? (moneys.includes(pick) ? pick : (moneys[0] || "")) : view;
  const rows = useMemo(
    () => (view === "doc" ? read.rows.filter((r) => r.currency === money) : read.rows),
    [read, view, money]);

  const sum = useMemo(() => totals(rows), [rows]);
  const months = useMemo(() => byMonth(rows, { from: range.from, to: range.to }), [rows, range]);
  /* Which currencies the months above were BILLED in. One, and the chart
     is the single-colour chart it always was; two, and each column is
     split so the merge can be seen rather than taken on trust. */
  const billed = useMemo(() => billedIn(months, money), [months, money]);
  const ranked = useMemo(() => rankBy(rows, cut, 10), [rows, cut]);
  const split = useMemo(() => pintolaSplit(rows), [rows]);
  const atlas = useMemo(() => mapCountries(rows), [rows]);
  const categories = useMemo(() => rankBy(rows, "category", 3), [rows]);
  const subCats = useMemo(() => rankBy(rows, "subCategory", 6), [rows]);

  /* Orders against invoices on one axis — both are money in the same
     currency, so a second axis is never needed and never drawn. */
  const trend = useMemo(() => {
    const pick2 = (b) => byMonth(
      readIn(salesLines(store, { basis: b, from: range.from, to: range.to }).rows
        .filter((r) => r.desk === desk), view, standing).rows
        .filter((r) => view !== "doc" || r.currency === money),
      { from: range.from, to: range.to });
    const a = pick2("orders"), b = pick2("invoices");
    const keys = [...new Set([...a.map((m) => m.key), ...b.map((m) => m.key)])].sort();
    const at = (list, k) => (list.find((m) => m.key === k) || { value: 0 }).value;
    return keys.map((k) => ({ key: k, label: monthLabel(k), year: k.slice(2, 4), a: at(a, k), b: at(b, k) }));
  }, [store, desk, range, view, standing, money]);

  const stages = useMemo(
    () => pipeline(store, { from: range.from, to: range.to, view, standing })(desk),
    [store, range, view, standing, desk]);
  const ages = useMemo(
    () => openOrderAges(store, { now: today, desk, view, standing }),
    [store, today, desk, view, standing]);
  const alerts = useMemo(
    () => attention(store, { now: today, desk, view, standing }),
    [store, today, desk, view, standing]);

  const buyers = useMemo(() => rankBy(rows, "partyName"), [rows]);
  const buyerRows = useMemo(
    () => (buyerId ? rows.filter((r) => r.partyName === buyerId) : []), [rows, buyerId]);
  const buyerMonths = useMemo(
    () => byMonth(buyerRows, { from: range.from, to: range.to }), [buyerRows, range]);
  const buyerProducts = useMemo(() => rankBy(buyerRows, "product", 8), [buyerRows]);
  const buyerCats = useMemo(() => rankBy(buyerRows, "subCategory", 3), [buyerRows]);
  const buyerSum = useMemo(() => totals(buyerRows), [buyerRows]);

  const deskLabel = (DESKS.find((d) => d.key === desk) || DESKS[0]).label;
  const basisLabel = (BASES.find((b) => b.key === basis) || BASES[0]).label.toLowerCase();
  const cutLabel = (CUTS.find((c) => c.key === cut) || CUTS[0]).label;
  const show = (v) => fmtMoney(v, money);
  const avgOrder = sum.docs ? sum.value / sum.docs : 0;

  return (
    <div>
      <PageHead title="Analytics"
        blurb={`${deskLabel} · ${basisLabel} · ${range.label}${view === "doc" ? "" : ` · read in ${view}`}. Every figure is the goods value — rate times boxes — with freight, discounts and other charges left out, so what you see is the FOB price.`} />

      <PageNote name="How these figures are counted" text={
        "The export desk and private-label India are counted apart and never added together, because one sells abroad and one sells in India. "
        + "Value means the goods value — rate times boxes. Freight, discounts and other charges are left out, which is the FOB price you asked to see. "
        + "A document never changes currency: reading the desk in dollars converts at the rate typed on each document, which is the rate the bank and customs used. Rates come from the paperwork and never from the internet, so last March reads the same next March and every figure here can be tied back to a shipping bill. "
        + "Where a document carries no rate the standing rate from Company details is used, and the page says how many figures that touched. "
        + "Brand, category and sub-category come from the buyer's product file, not from the wording on the paper, so correcting one party file corrects every chart."} />

      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Toggle name="Which desk" options={DESKS} value={desk}
          onChange={(v) => { setDesk(v); setBuyerId(""); setView(v === "india" ? "INR" : "USD"); }} />
        <Toggle name="What to count" options={BASES} value={basis} onChange={setBasis} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Picker icon={CalendarRange} label="Over what period"
            tone={rangeKey === "custom" ? "loud" : "quiet"}
            value={rangeKey} onChange={(e) => setRangeKey(e.target.value)}>
            {ranges.filter((r) => !r.custom).map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            <option value="custom">Chosen dates…</option>
          </Picker>
          {rangeKey === "custom" && (
            <span className="flex items-center gap-1.5">
              <input type="date" aria-label="From this date" value={custom.from}
                className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-sm text-[var(--text)] focus:border-[var(--accent)]"
                onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
              <span className="text-xs text-[var(--muted)]">to</span>
              <input type="date" aria-label="To this date" value={custom.to}
                className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-sm text-[var(--text)] focus:border-[var(--accent)]"
                onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </span>
          )}
          <Picker icon={ArrowLeftRight} label="Which currency to read in" tone={view === "doc" ? "quiet" : "loud"}
            value={view} onChange={(e) => setView(e.target.value)}>
            {MONEY_VIEWS.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
          </Picker>
          {view === "doc" && moneys.length > 1 && (
            <Picker label="Which currency" value={money} onChange={(e) => setPick(e.target.value)}>
              {moneys.map((c) => <option key={c} value={c}>{c} only</option>)}
            </Picker>
          )}
        </div>
      </div>

      <CurrencyNote read={read} view={view} money={money} moneys={moneys} standing={standing}
        sources={rateSources(deskRows, view, standing)} onGo={navigate} />
      {found.freightInRate > 0 && basis === "invoices" && (
        <p className="mb-5 rounded-lg border border-[var(--accent-line)] bg-[var(--accent-soft)] px-4 py-3 text-sm">
          {found.freightInRate === 1 ? "One invoice has" : `${found.freightInRate} invoices have`} the freight folded into the rates,
          so for {found.freightInRate === 1 ? "that one" : "those"} the figure below is not purely FOB. It cannot be separated out
          after the fact — the freight is inside the rate on the line.
        </p>
      )}

      {rows.length === 0 ? (
        <div className={card + " flex flex-col items-center justify-center py-20 text-center"}>
          <ChartColumn className="mb-3 h-6 w-6 text-[var(--muted)]" />
          <p className="text-sm">Nothing to count yet for {deskLabel.toLowerCase()} in {range.label}</p>
          <p className="mt-1 max-w-sm text-xs text-[var(--muted)]">
            {basis === "invoices"
              ? "Try \u201cOrders taken\u201d above — an order shows here before the goods ship."
              : "Nothing was ordered on this desk in this period. Try a wider period above."}
          </p>
        </div>
      ) : (
        <>
          <Figures items={[
            { label: `${basis === "orders" ? "Ordered" : "Shipped"} value`, value: show(sum.value), note: `${money} · ${range.label}` },
            { label: "Average order", value: show(avgOrder), note: `across ${sum.docs} ${basis === "orders" ? "proformas" : "invoices"}` },
            { label: "Boxes", value: Math.round(sum.boxes).toLocaleString("en-IN"), note: basis === "invoices" ? "Shipped" : "On order" },
            { label: "Buyers", value: String(sum.buyers), note: `of ${buyers.length} on this desk` },
            { label: "Open orders", value: String(ages.open), note: ages.oldest ? `oldest ${ages.oldest.days} days` : "none waiting" },
            { label: "Pintola share", value: `${split.ownShare}%`, note: "rest is private label" },
          ]} />

          <Section title="Orders against invoices" first
            note={`Both in ${money}, on one axis — a second axis would let either line be slid until it told whatever story was wanted.`}>
            <div className={card + " p-5"}>
              <TwoSeriesTrend months={trend} names={["Ordered", "Invoiced"]} money={fmtMoney} currency={money} />
              <TrendTable months={trend} money={money} names={["Ordered", "Invoiced"]} />
            </div>
          </Section>

          <div className="mb-8 grid gap-5 lg:grid-cols-2">
            <div className={card + " p-5"}>
              <PanelHead title="The order pipeline"
                note="Quoted, ordered, invoiced — and what share of each stage survived to the next." />
              <Pipeline stages={stages} money={fmtMoney} currency={money} />
            </div>
            <div className={card + " p-5"}>
              <PanelHead title="Where the range sits"
                note={`${categories.length > 3 ? "Top three categories; the rest together." : "By category."}`} />
              <Donut parts={categories} total={sum.value} totalLabel={money}
                money={fmtMoney} currency={money} />
            </div>
          </div>

          <Section title="Month by month"
            note={billed.length > 1
              ? `Every sale in one column, whichever currency it was billed in, read in ${money}. The colours say where each month's figure came from; the total is the column.`
              : `What was ${basis === "orders" ? "ordered" : "shipped"} each month, in ${money}.`}>
            <div className={card + " p-5"}>
              <MonthBars months={months} currency={money} money={fmtMoney} billed={billed} />
              <BilledKey billed={billed} reading={money} />
              <MonthTable months={months} money={money} billed={billed} />
            </div>
          </Section>

          <Section title="Where it came from"
            note={`By ${cutLabel.toLowerCase()}, biggest first. Past the tenth, the rest are one row, so the bars still add up to the figure above.`}
            action={<Toggle name="Cut the sales by" options={CUTS.slice(0, 4)} value={cut} onChange={setCut} />}>
            <div className={card + " p-5"}>
              <RankedBars rows={ranked} money={fmtMoney} currency={money} />
              <RankTable rows={ranked} money={money} total={sum.value} what={cutLabel} />
            </div>
          </Section>

          <Section title="Where the goods went"
            note="Shaded by what each country bought. Point at one — or tab to it — for its figures. Zoom with the buttons, the wheel or a double-click, and drag to move around; country names fill in as there is room for them.">
            <div className={card + " p-5"}>
              <WorldMap countries={atlas.placed} money={fmtMoney} currency={money} />
              <MapKey scale={atlas.scale} money={fmtMoney} currency={money} />
              {atlas.missing.length > 0 && (
                <p className="mt-4 rounded-lg border border-[var(--accent-line)] bg-[var(--accent-soft)] px-4 py-3 text-sm">
                  {`${atlas.missing.length === 1 ? "One country is" : `${atlas.missing.length} countries are`} not on the map: ${atlas.missing.map((c) => `${c.name} (${fmtMoney(c.value, money)})`).join(", ")}. `}
                  {"Its spelling does not match any country, so it is counted in every figure above but cannot be placed. Correct it on the party and it appears here."}
                </p>
              )}
              <CountryTable rows={atlas.all} money={money} />
            </div>
          </Section>

          <div className="mb-8 grid gap-5 lg:grid-cols-2">
            <div className={card + " p-5"}>
              <PanelHead title="Pintola against private label"
                note="Our own brand beside everything we pack under a buyer's label." />
              <SplitBar money={fmtMoney} currency={money}
                left={{ label: "Pintola", value: split.own, note: "our own brand" }}
                right={{ label: "Private label", value: split.other,
                  note: split.otherBrands.length ? `${split.otherBrands.length} brands` : "" }} />
              {split.otherBrands.length > 0 && (
                <p className="mt-4 text-xs text-[var(--muted)]">Packed under: {split.otherBrands.join(", ")}.</p>
              )}
            </div>
            <div className={card + " p-5"}>
              <PanelHead title="Where the range sits by sub-category" note="Biggest first." />
              <RankedBars rows={subCats} money={fmtMoney} currency={money} max={6} nameWidth={180} width={540} />
            </div>
          </div>

          <div className="mb-8 grid gap-5 lg:grid-cols-5">
            <div className={card + " p-5 lg:col-span-3"}>
              <PanelHead title="Orders still waiting"
                note="Taken but not shipped, by how long they have been open." />
              {ages.open === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--muted)]">Nothing is waiting — every order on this desk has shipped.</p>
              ) : (
                <>
                  <AgeBars buckets={ages.buckets} money={fmtMoney} currency={money} />
                  {ages.oldest && (
                    <p className="mt-4 text-xs text-[var(--muted)]">
                      {`Oldest: ${ages.oldest.docNo} for ${ages.oldest.buyer}, open ${ages.oldest.days} days.`}
                    </p>
                  )}
                </>
              )}
            </div>
            <div className={card + " p-5 lg:col-span-2"}>
              <PanelHead title="Worth a look" note="Facts already on file, not guesses." />
              {alerts.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--muted)]">Nothing needs chasing on this desk.</p>
              ) : (
                <ul className="space-y-4">
                  {alerts.map((a) => (
                    <li key={a.key} className="flex gap-3">
                      <span className={"mt-1.5 h-2 w-2 shrink-0 rounded-full "
                        + (a.tone === "warn" ? "bg-[var(--status-warn)]" : "bg-[var(--series-2)]")} />
                      <div>
                        <p className="text-sm text-[var(--text)]">{a.title}</p>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">{a.body}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <Section title="One buyer in detail"
            note="Pick a buyer to see their months, their range and what they actually buy."
            action={
              <Picker icon={UsersIcon} label="Which buyer" tone={buyerId ? "loud" : "quiet"}
                value={buyerId} onChange={(e) => setBuyerId(e.target.value)}>
                <option value="">Choose a buyer…</option>
                {buyers.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
              </Picker>}>
            {!buyerId ? (
              <div className={card + " px-5 py-12 text-center"}>
                <p className="text-sm text-[var(--muted)]">No buyer chosen yet.</p>
              </div>
            ) : (
              <div className={card + " p-5"}>
                <Figures items={[
                  { label: "Their value", value: show(buyerSum.value), note: `${Math.round((sum.value ? buyerSum.value / sum.value : 0) * 1000) / 10}% of the desk` },
                  { label: "Boxes", value: Math.round(buyerSum.boxes).toLocaleString("en-IN"), note: "" },
                  { label: basis === "invoices" ? "Invoices" : "Proformas", value: String(buyerSum.docs), note: "In this period" },
                ]} />
                <MonthBars months={buyerMonths} currency={money} money={fmtMoney} billed={billedIn(buyerMonths, money)} />
                <BilledKey billed={billedIn(buyerMonths, money)} reading={money} />
                <div className="mt-6 grid gap-6 lg:grid-cols-2">
                  <div>
                    <h4 className="mb-3 text-sm font-medium">What they buy</h4>
                    <RankedBars rows={buyerProducts} money={fmtMoney} currency={money} max={8} nameWidth={200} width={540} />
                  </div>
                  <div>
                    <h4 className="mb-3 text-sm font-medium">Their range</h4>
                    <Donut parts={buyerCats} total={buyerSum.value} totalLabel={money}
                      money={fmtMoney} currency={money} size={160} />
                  </div>
                </div>
                <RankTable rows={buyerProducts} money={money} total={buyerSum.value} what="Product" />
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  );
}

/* What reading the desk in one currency cost, said plainly. A converted
   figure that does not admit it was converted is the thing that makes a
   person stop trusting a dashboard. */
function CurrencyNote({ read, view, money, moneys, standing, sources = {}, onGo }) {
  if (view === "doc") {
    if (moneys.length <= 1) return null;
    return (
      <p className="mb-5 text-sm text-[var(--muted)]">
        {`This desk holds ${moneys.length} currencies (${moneys.join(", ")}). Only ${money} is counted below — the two are never added. Switch to “All in USD” above to see the whole desk at once.`}
      </p>
    );
  }
  if (read.converted === 0 && read.dropped === 0) return null;
  return (
    <div className="mb-5 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-sm">
      <p className="text-[var(--text)]">
        {`${read.converted} of ${read.converted + (read.rows.length - read.converted)} product lines were converted into ${view}.`}
      </p>
      <ul className="mt-1.5 space-y-1 text-xs text-[var(--muted)]">
        {sources.list > 0 && (
          <li>{`${sources.list} used the customs rate for their own document date, from the rate list in Company details.`}</li>
        )}
        {read.estimated > 0 && (
          <li>
            {`${read.estimated} fell back to the standing rate of ₹${fmtNum(standing.standing || 0)} per USD, because the rate list reaches no further back than their date. `}
            {"Add the notification for that date and they read at the right rate."}
          </li>
        )}
        {read.dropped > 0 && (
          <li>
            {`${read.dropped} lines could not be converted and are left out of every figure above`}
            {Object.keys(read.droppedBy || {}).length > 0
              ? ` — ${Object.entries(read.droppedBy).map(([c, v]) => fmtMoney(v, c)).join(" and ")} of sales.`
              : "."}
            {" Add the customs rate for that date to the rate list in Company details and they join the rest, in one graph."}
          </li>
        )}
        {onGo && (
          <li>
            <button type="button" onClick={() => onGo("company")}
              className="underline decoration-[var(--line)] underline-offset-2 hover:text-[var(--text)]">
              Open the rate list in Company details
            </button>
          </li>
        )}
        <li>Rates come from the paperwork, never from the internet, so these figures read the same next year as they do today.</li>
      </ul>
    </div>
  );
}

/* Every chart on this page has the same figures underneath it in a table.
   A bar is read at a glance; a table is read for the number, printed, and
   reached by a screen reader — so both are always there. */
function MonthTable({ months, money, billed = [] }) {
  if (!months.length) return null;
  // The same split the columns are stacked by, in figures — a colour is
  // never the only way to read which currency a month was billed in.
  const cols = billed.length > 1 ? billed : [];
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-xs text-[var(--muted)] hover:text-[var(--text)]">Show these figures as a table</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[420px] border-collapse">
          <thead><tr>
            <th className={th}>Month</th>
            {cols.map((c) => <th key={c} className={th + " text-right"}>{`Billed in ${c}`}</th>)}
            <th className={th + " text-right"}>Value</th>
          </tr></thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.key} className="border-t border-[var(--line)]">
                <td className={td}>{m.label} {m.year}</td>
                {cols.map((c) => (
                  <td key={c} className={tdNum}>{(m.parts || {})[c] ? fmtMoney(m.parts[c], money) : "—"}</td>
                ))}
                <td className={tdNum}>{fmtMoney(m.value, money)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function CountryTable({ rows, money }) {
  if (!rows.length) return null;
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-xs text-[var(--muted)] hover:text-[var(--text)]">Show these figures as a table</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse">
          <thead><tr>
            <th className={th}>Country</th>
            <th className={th + " text-right"}>Value</th>
            <th className={th + " text-right"}>Share</th>
            <th className={th + " text-right"}>Buyers</th>
            <th className={th + " text-right"}>Boxes</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-[var(--line)]">
                <td className={td}>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                      style={{ background: r.step < 0 ? "var(--map-blank)" : `var(--map-${r.step})` }} />
                    {r.name}
                    {!r.place && <span className="text-xs text-[var(--muted)]">· not on the map</span>}
                  </span>
                </td>
                <td className={tdNum}>{fmtMoney(r.value, money)}</td>
                <td className={tdNum}>{`${r.share}%`}</td>
                <td className={tdNum}>{r.buyers}</td>
                <td className={tdNum}>{r.boxes.toLocaleString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function TrendTable({ months, money, names }) {
  if (!months.length) return null;
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-xs text-[var(--muted)] hover:text-[var(--text)]">Show these figures as a table</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse">
          <thead><tr>
            <th className={th}>Month</th>
            <th className={th + " text-right"}>{names[0]}</th>
            <th className={th + " text-right"}>{names[1]}</th>
            <th className={th + " text-right"}>Still to ship</th>
          </tr></thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.key} className="border-t border-[var(--line)]">
                <td className={td}>{m.label} {m.year}</td>
                <td className={tdNum}>{fmtMoney(m.a, money)}</td>
                <td className={tdNum}>{fmtMoney(m.b, money)}</td>
                <td className={tdNum + " text-[var(--muted)]"}>{fmtMoney(Math.max(0, m.a - m.b), money)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function RankTable({ rows, money, total, what }) {
  if (!rows.length) return null;
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-xs text-[var(--muted)] hover:text-[var(--text)]">Show these figures as a table</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse">
          <thead><tr>
            <th className={th}>{what}</th>
            <th className={th + " text-right"}>Value</th>
            <th className={th + " text-right"}>Share</th>
            <th className={th + " text-right"}>Boxes</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-[var(--line)]">
                <td className={td}>{r.label}</td>
                <td className={tdNum}>{fmtMoney(r.value, money)}</td>
                <td className={tdNum}>{total ? `${Math.round((r.value / total) * 1000) / 10}%` : "—"}</td>
                <td className={tdNum}>{Math.round(r.boxes).toLocaleString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function ReportsPage() {
  const { store, user, can } = useApp();
  const parts = REPORT_PARTS.filter((part) => can(part.section));
  const [picked, setPicked] = useState(() => parts.map((part) => part.key));
  const [range, setRange] = useState(ALL_DATES);
  const [kind, setKind] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [logFilter, setLogFilter] = useState("");
  const [logBusy, setLogBusy] = useState(false);

  const toggle = (key) => setPicked((old) => (old.includes(key) ? old.filter((k) => k !== key) : [...old, key]));
  const counts = reportCounts(store, range, kind, picked);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const kindLabel = (REPORT_KINDS.find((k) => k.value === kind) || REPORT_KINDS[0]).label;

  const download = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const when = fmtWhen(new Date().toISOString());
      const actor = user ? user.email : "";
      const { sheets, total: rows } = reportSheets(store, { range, kind, picked, when, actor });
      const fileName = await exportReport("das-superfoods-report", sheets);
      logExport({ section: reportWhat(picked), fileName, rowCount: rows,
        span: rangeLabel(range), kind: kind ? kindLabel : "",
        columns: parts.filter((part) => picked.includes(part.key)).map((part) => part.label).join(", ") });
      setNotice(`${fileName} — ${rows} row${rows === 1 ? "" : "s"} downloaded.`);
    } catch (e) {
      setError("The report could not be created. Try a smaller date range, or reload the page.");
    }
    setBusy(false);
  };

  const log = store.exports.filter((e) => !logFilter || logBucket(e) === logFilter);
  const logRows = log.map((e) => ({ ...e, when: fmtWhen(e.at), what: logWhat(e) }));

  const downloadLog = async () => {
    setLogBusy(true);
    try {
      const fileName = await exportExcel("downloads", LOG_COLUMNS, logRows);
      logExport({ section: "reports", fileName, rowCount: logRows.length, span: "the download log" });
    } catch (e) { setError("The download log could not be exported."); }
    setLogBusy(false);
  };

  return (
    <div>
      <PageHead title="Reports" blurb="Take the console's data out as Excel: tick Quotations, Proforma invoices and Invoices, choose the dates and the kind, and one workbook arrives with a sheet for each. Underneath, every Excel download made anywhere in the console — who took it, when, how many rows, and the file they got." />

      <div aria-live="polite">
        {error && <p className={errText + " mb-4"}>{error}</p>}
        {notice && !error && <p className="mb-4 text-sm text-[var(--status-ok)]">{notice}</p>}
      </div>

      {parts.length === 0 ? (
        <div className={card + " p-6 text-sm text-[var(--muted)]"}>
          A report is built from Quotations, Proforma invoice and Invoice. This account holds none of
          those three, so there is nothing to report on yet — ask an admin for one of them.
        </div>
      ) : (
        <div className={card + " mb-8 p-6"}>
          <p className="mb-5 text-sm font-medium">Build a report</p>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_17rem]">
            <div>
              <p className="mb-2 text-xs uppercase tracking-wide text-[var(--muted)]">What goes in</p>
              <div className="space-y-2">
                {parts.map((part) => (
                  <label key={part.key} className="flex items-center justify-between gap-3 rounded-lg border border-[var(--line)] px-3 py-2 text-sm">
                    <span className="flex items-center gap-2.5">
                      <input type="checkbox" checked={picked.includes(part.key)} onChange={() => toggle(part.key)} />
                      {part.label}
                    </span>
                    <span className="font-num text-xs text-[var(--muted)]">{picked.includes(part.key) ? counts[part.key] : "—"}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs uppercase tracking-wide text-[var(--muted)]">Dates</p>
              <div className="mb-3 flex gap-1 rounded-lg border border-[var(--line)] p-1">
                {[["all", "All"], ["month", "By month"], ["range", "By date"]].map(([mode, label]) => (
                  <button key={mode} onClick={() => setRange({ ...range, mode })}
                    className={`flex-1 rounded-md px-2 py-1.5 text-xs ${range.mode === mode ? "bg-[var(--field)] text-[var(--text)]" : "text-[var(--muted)]"}`}>
                    {label}
                  </button>
                ))}
              </div>
              {range.mode === "month" && (
                <input type="month" className={input} aria-label="Month to report on"
                  value={range.month} onChange={(e) => setRange({ ...range, month: e.target.value })} />
              )}
              {range.mode === "range" && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-[var(--muted)]">From
                    <input type="date" className={input + " mt-1"} value={range.from}
                      onChange={(e) => setRange({ ...range, from: e.target.value })} />
                  </label>
                  <label className="text-xs text-[var(--muted)]">To
                    <input type="date" className={input + " mt-1"} value={range.to}
                      onChange={(e) => setRange({ ...range, to: e.target.value })} />
                  </label>
                </div>
              )}
              <p className="mt-3 text-xs uppercase tracking-wide text-[var(--muted)]">Kind</p>
              <select className={input + " mt-2"} aria-label="Which kind of business to report on"
                value={kind} onChange={(e) => setKind(e.target.value)}>
                {REPORT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
              {kind && picked.includes("quotations") && (
                <p className="mt-2 text-xs text-[var(--faint)]">A quotation is not marked International or Private label, so every quotation in the dates is included.</p>
              )}
            </div>

            <aside className={panel + " flex flex-col p-4"}>
              <p className="text-xs uppercase tracking-wide text-[var(--muted)]">This report</p>
              <p className="mt-2 font-display text-3xl">{total}</p>
              <p className="text-xs text-[var(--muted)]">row{total === 1 ? "" : "s"} in all</p>
              <p className="mt-3 text-xs text-[var(--muted)]">{rangeLabel(range)}</p>
              <p className="text-xs text-[var(--muted)]">{kindLabel}</p>
              <button onClick={download} disabled={busy || picked.length === 0 || total === 0}
                className={btn + " mt-4 flex items-center justify-center gap-1.5"}>
                <FileDown className="h-4 w-4" /> {busy ? "Preparing…" : "Download report"}
              </button>
              <p className="mt-2 text-xs text-[var(--faint)]">
                {picked.length === 0 ? "Tick at least one list." : total === 0 ? "Nothing falls in these dates." : "One .xlsx file, a sheet for each list ticked."}
              </p>
            </aside>
          </div>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium">Downloads so far <span className="ml-1 text-[var(--muted)]">{logRows.length}</span></p>
        <div className="flex items-center gap-2">
          <select className={input + " w-48 py-1.5 text-xs"} aria-label="Which downloads to show"
            value={logFilter} onChange={(e) => setLogFilter(e.target.value)}>
            {LOG_SECTIONS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
          <button onClick={downloadLog} disabled={logBusy || logRows.length === 0}
            className={btnGhost + " flex items-center gap-1.5 text-xs"}>
            <FileSpreadsheet className="h-4 w-4" /> {logBusy ? "Preparing…" : "Export this list"}
          </button>
        </div>
      </div>

      <div className={card + " overflow-x-auto"}>
        <table className="w-full">
          <thead className="bg-[var(--panel)]">
            <tr>
              <th className={th}>When</th><th className={th}>Who</th><th className={th}>What</th>
              <th className={th + " text-right"}>Rows</th><th className={th}>Dates</th>
              <th className={th}>Kind</th><th className={th}>File</th>
            </tr>
          </thead>
          <tbody>
            {logRows.map((e) => (
              <tr key={e.id} className="border-t border-[var(--line)]">
                <td className={td + " whitespace-nowrap text-xs text-[var(--muted)]"}>{e.when}</td>
                <td className={td + " text-xs"}>{e.actor}</td>
                <td className={td + " font-medium"}>{e.what}</td>
                <td className={tdNum}>{e.rowCount}</td>
                <td className={td + " text-xs text-[var(--muted)]"}>{e.span || "every date"}</td>
                <td className={td + " text-xs text-[var(--muted)]"}>{e.kind || "—"}</td>
                <td className={td + " font-num text-xs text-[var(--muted)]"}>{e.fileName}</td>
              </tr>
            ))}
            {logRows.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-[var(--muted)]">
                {store.exports.length === 0
                  ? "No Excel download has been made yet. Every one from here on is listed here — from this page, and from the export icon on the Quotations, Proforma invoice and Invoice lists."
                  : "No download of that kind. Choose Everything to see them all."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- company */
function CompanyPage() {
  const { store, refresh } = useApp();
  const [draft, setDraft] = useState(store.company);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty = COMPANY_KEYS.some((k) => (draft[k] || "") !== (store.company[k] || ""));
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  // A colleague's save arrives live; adopt it unless this screen has unsaved edits.
  useEffect(() => { if (!dirtyRef.current) setDraft(store.company); }, [store.company]);

  const set = (k, v) => { setDraft({ ...draft, [k]: v }); setSaved(false); };

  const save = async () => {
    setBusy(true);
    const message = await attempt(async () => {
      await call("save_company", { p: pick(draft, COMPANY_KEYS) });
      await refresh();
    });
    setBusy(false);
    setSaveError(message);
    if (!message) setSaved(true);
  };

  return (
    <div>
      <PageHead title="Company profile" blurb="The exporter's registered name, address, GST, IEC and bank account. Each is copied onto a shipment's invoices when the shipment is created; editing here never changes a document already issued." />
      <div className={card + " max-w-3xl p-6"}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Company name" className="md:col-span-2"><input className={input} value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Registered address" className="md:col-span-2"><input className={input} value={draft.address} onChange={(e) => set("address", e.target.value)} /></Field>
          <Field label="GST no."><input className={input} value={draft.gstNo} onChange={(e) => set("gstNo", e.target.value)} /></Field>
          <Field label="IEC code"><input className={input} value={draft.iecCode} onChange={(e) => set("iecCode", e.target.value)} /></Field>
          {/* db/056. Used only where a document carries no rate of its own,
              and Analytics marks every figure it touched as an estimate. It
              never appears on a document and never changes a total. */}
          <Field label="Standing rate (₹ per USD)" className="md:col-span-2"
            hint="A working rate for reading the sales in one currency. It is not printed on anything and does not change a single invoice — Analytics falls back to it only where a document has no rate of its own, and says so when it does.">
            <input type="number" step="0.01" min="0" className={input} value={draft.usdRate || ""}
              placeholder="e.g. 84.50" onChange={(e) => set("usdRate", e.target.value)} />
          </Field>
        </div>

        <PanelHead title="Bank details for transfer" className="mb-4 mt-7"
          note="Printed on every proforma exactly as typed here, so the buyer knows where to send the payment. Check each one against the bank's own letter." />
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Account name" hint="The name the account is held in, as the bank has it" className="md:col-span-2">
            <input className={input} value={draft.accountName || ""} onChange={(e) => set("accountName", e.target.value)} />
          </Field>
          <Field label="Bank"><input className={input} value={draft.bankName} onChange={(e) => set("bankName", e.target.value)} /></Field>
          <Field label="Account number"><input className={input} value={draft.accountNo} onChange={(e) => set("accountNo", e.target.value)} /></Field>
          <Field label="Branch" hint="Branch name and its address" className="md:col-span-2">
            <input className={input} value={draft.bankBranch || ""} onChange={(e) => set("bankBranch", e.target.value)} />
          </Field>
          <Field label="Swift code"><input className={input} value={draft.swift} onChange={(e) => set("swift", e.target.value)} /></Field>
          {/* Back on the owner's instruction (decisions/068). Kept as typed,
              upper-cased on the way into the database. */}
          <Field label="IFSC code" hint="The branch's code for a transfer inside India — eleven characters, four letters then a zero then six more, as the bank's letter gives it.">
            <input className={input} value={draft.ifsc || ""} placeholder="HDFC0000123"
              onChange={(e) => set("ifsc", e.target.value.toUpperCase())} />
          </Field>
        </div>
        {draft.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(draft.ifsc.trim()) && (
          <p className="mt-3 text-xs text-[var(--status-warn)]">
            That does not look like an IFSC — they run four letters, a zero, then six characters, as in HDFC0000123. It is saved as typed; check it against the bank's letter.
          </p>
        )}
        <div className="mt-6 flex items-center justify-end gap-4" aria-live="polite">
          {saveError && <span className={errText}>{saveError}</span>}
          {saved && !dirty && <span className="flex items-center gap-1 text-xs text-[var(--status-ok)]"><Check className="h-3.5 w-3.5" /> Saved</span>}
          <button disabled={!dirty || busy} className={btn} onClick={save}>{busy ? "Saving…" : "Save changes"}</button>
        </div>
      </div>

      <RateList />
    </div>
  );
}

/* THE RATE LIST (db/057). The owner: "we have to rate for the invoice date,
   when invoice created... it is fixed on invoice date finalized", and then
   "we will put manualy Exchnage rate there".

   One row per customs notification. A document finds its own rate by its own
   date, so nothing is typed twice and a figure can always be traced to a
   notification number someone can hold up.

   It sits under the company profile rather than in a section of its own,
   because that is where the standing rate already lives and because the
   grants that govern one should govern the other. */
function RateList() {
  const { store, refresh, can } = useApp();
  const rows = store.exchangeRates || [];
  const mayEdit = can("company");
  const blank = { id: "", effectiveFrom: "", usdRate: "", notification: "", note: "" };
  const [draft, setDraft] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [removing, setRemoving] = useState(null);

  const set = (k, v) => { setDraft((d) => ({ ...d, [k]: v })); setProblem(""); };

  const save = async () => {
    setBusy(true);
    const message = await attempt(async () => {
      await call("save_exchange_rate", { p: pick(draft, EXCHANGE_RATE_KEYS) });
      await refresh();
    });
    setBusy(false);
    setProblem(message);
    if (!message) setDraft(blank);
  };

  const remove = async (row) => {
    setBusy(true);
    const message = await attempt(async () => {
      await call("save_exchange_rate", { p: { id: row.id, remove: true } });
      await refresh();
    });
    setBusy(false);
    setProblem(message);
    setRemoving(null);
  };

  return (
    <div className={card + " mt-6 max-w-3xl p-6"}>
      <PanelHead title="Exchange rates for reading the sales"
        note="The customs EXPORT rate, rupees per US dollar, as each notification gives it. A document is read at the rate in force on its own date — change the date and the rate follows it. Nothing here is printed on any document or changes any total." />

      {rows.length === 0 ? (
        <p className="rounded-lg border border-[var(--accent-line)] bg-[var(--accent-soft)] px-4 py-3 text-sm">
          No rates yet, so sales invoiced in rupees cannot be read in dollars and are left out of the dollar figures in Analytics. Add the notification covering each of those dates below.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse">
            <thead><tr>
              <th className={th}>Rate applies from</th>
              <th className={th + " text-right"}>₹ per US$</th>
              <th className={th}>Notification</th>
              <th className={th}>Note</th>
              {mayEdit && <th className={th + " text-right"}>Actions</th>}
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-[var(--line)]">
                  <td className={td}>{fmtDate(r.effectiveFrom)}</td>
                  <td className={tdNum}>{fmtNum(r.usdRate, 4)}</td>
                  <td className={td}>{r.notification || "—"}</td>
                  <td className={td + " text-[var(--muted)]"}>{r.note || ""}</td>
                  {mayEdit && (
                    <td className={td + " text-right whitespace-nowrap"}>
                      <button type="button" className="text-xs text-[var(--accent)] disabled:opacity-40" disabled={busy}
                        onClick={() => { setDraft({ id: r.id, effectiveFrom: r.effectiveFrom, usdRate: String(r.usdRate), notification: r.notification, note: r.note }); setProblem(""); }}>
                        Edit
                      </button>
                      <button type="button" className="ml-3 text-xs text-[var(--accent)] disabled:opacity-40" disabled={busy}
                        onClick={() => setRemoving(r)}>Remove</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mayEdit && (
        <>
          <PanelHead title={draft.id ? "Change this rate" : "Add a rate"} className="mb-4 mt-7"
            note={draft.id
              ? "Correcting a rate corrects every figure that was read at it — that is what this list is for."
              : "Take the EXPORT column of the notification, not the import one. They differ, and they look alike."} />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Rate applies from" hint="The date the notification takes effect — midnight of the day after it is issued.">
              <input type="date" className={input} value={draft.effectiveFrom}
                onChange={(e) => set("effectiveFrom", e.target.value)} />
            </Field>
            <Field label="₹ per US$ (export rate)" hint="The export column, not the import one.">
              <input type="number" step="0.0001" min="0" className={input} value={draft.usdRate}
                placeholder="e.g. 92.40" onChange={(e) => set("usdRate", e.target.value)} />
            </Field>
            <Field label="Notification no." hint="So anyone can check this figure against the paper.">
              <input className={input} value={draft.notification} placeholder="e.g. 33/2026"
                onChange={(e) => set("notification", e.target.value)} />
            </Field>
            <Field label="Note" hint="Optional.">
              <input className={input} value={draft.note} onChange={(e) => set("note", e.target.value)} />
            </Field>
          </div>
          <div className="mt-5 flex items-center justify-end gap-4" aria-live="polite">
            {problem && <span className={errText}>{problem}</span>}
            {draft.id && (
              <button type="button" className={btnGhost} disabled={busy}
                onClick={() => { setDraft(blank); setProblem(""); }}>Cancel</button>
            )}
            <button className={btn} disabled={busy || !draft.effectiveFrom || !draft.usdRate} onClick={save}>
              {busy ? "Saving…" : draft.id ? "Save this rate" : "Add this rate"}
            </button>
          </div>
        </>
      )}

      <Dialog open={Boolean(removing)} onClose={() => setRemoving(null)} title="Remove this rate?">
        {removing && (
          <>
            <p className="text-sm text-[var(--text)]">
              {`The rate of ₹${fmtNum(removing.usdRate, 4)} per US dollar, in force from ${fmtDate(removing.effectiveFrom)}.`}
            </p>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Every document on or after that date will fall back to the rate before it, or be left out of the dollar figures if there is none. Nothing is deleted from the record — the change is kept in the audit log.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button className={btnGhost} onClick={() => setRemoving(null)} disabled={busy}>Keep it</button>
              <button className={btn} onClick={() => remove(removing)} disabled={busy}>{busy ? "Removing…" : "Remove it"}</button>
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}

/* --------------------------------------------------------------- users */
// A password a person can read out over the phone: no look-alike characters.
function generatePassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(14);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

// The eight tick-boxes. Used when adding an account and when changing one.
function SectionPicker({ value, onChange, locked }) {
  const held = new Set(value);
  const toggle = (key) => {
    const next = new Set(held);
    if (next.has(key)) next.delete(key); else next.add(key);
    onChange(ALL_SECTION_KEYS.filter((k) => next.has(k)));
  };
  return (
    <fieldset>
      <legend className={label}>Section access</legend>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
        {SECTIONS.map((s) => (
          <label key={s.key} className="flex items-start gap-2 text-sm text-[var(--text)]">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" disabled={locked}
              checked={locked ? true : held.has(s.key)} onChange={() => toggle(s.key)} />
            <span>
              {s.label}
              <span className="block text-xs text-[var(--faint)]">{s.note}</span>
            </span>
          </label>
        ))}
      </div>
      {!locked && (
        <div className="mt-3 flex gap-4 text-xs">
          <button type="button" onClick={() => onChange(ALL_SECTION_KEYS)} className="text-[var(--accent)]">Tick all</button>
          <button type="button" onClick={() => onChange([])} className="text-[var(--muted)]">Clear</button>
        </div>
      )}
    </fieldset>
  );
}

function UsersPage() {
  const { store, refresh, user, isAdmin } = useApp();
  const blank = { name: "", email: "", password: "", role: "staff", sections: [] };
  const [form, setForm] = useState(blank);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState("");
  const [pageError, setPageError] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const [passwordFor, setPasswordFor] = useState(null);     // { id, email, value }
  const [auditFilter, setAuditFilter] = useState("");
  const [showAudit, setShowAudit] = useState(false);

  const set = (k, v) => { setForm({ ...form, [k]: v }); setFormError(""); };

  const createUser = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setFormError("Name is required.");
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return setFormError("Enter a valid email address.");
    if (form.password.length < 8) return setFormError("The password must be at least 8 characters.");
    if (form.role !== "admin" && form.sections.length === 0) {
      return setFormError("Tick at least one section — an account with none cannot open anything.");
    }
    setBusy(true);
    const message = await attempt(async () => {
      await adminApi("create", {
        email: form.email.trim(), password: form.password, full_name: form.name.trim(),
        role: form.role, sections: form.sections,
      });
      await refresh();
    });
    setBusy(false);
    if (message) return setFormError(message);
    setCreated({ email: form.email.trim(), password: form.password });
    setForm(blank); setShowPassword(false);
  };

  const change = async (u, patch) => {
    const message = await attempt(async () => {
      await call("set_user_access", { p_user: u.id, p: patch });
      await refresh();
    });
    setPageError(message);
  };

  const toggleSection = (u, key) => {
    const held = new Set(u.sections || []);
    if (held.has(key)) held.delete(key); else held.add(key);
    change(u, { sections: ALL_SECTION_KEYS.filter((k) => held.has(k)) });
  };

  const savePassword = async () => {
    if (passwordFor.value.length < 8) return setPageError("The password must be at least 8 characters.");
    const message = await attempt(() => adminApi("set_password", { user_id: passwordFor.id, password: passwordFor.value }));
    setPageError(message);
    if (!message) { setCreated({ email: passwordFor.email, password: passwordFor.value, reset: true }); setPasswordFor(null); refresh(); }
  };

  const accessText = (u) => (u.role === "admin" ? "All sections"
    : SECTIONS.filter((s) => (u.sections || []).includes(s.key)).map((s) => s.label).join(", ") || "None");

  const userColumns = [
    { label: "Name", value: (u) => u.name, width: 26 },
    { label: "Email", value: (u) => u.email, width: 32 },
    { label: "Role", value: (u) => u.role, width: 10 },
    ...SECTIONS.map((s) => ({
      label: s.label, width: 12,
      value: (u) => (u.role === "admin" || (u.sections || []).includes(s.key) ? "Yes" : ""),
    })),
    { label: "Status", value: (u) => (u.active ? "Active" : "Deactivated"), width: 14 },
    { label: "Last sign-in", value: (u) => (u.lastLogin ? fmtWhen(u.lastLogin) : "never") },
  ];
  const auditColumns = [
    { label: "When (IST)", value: (a) => fmtWhen(a.at), width: 20 },
    { label: "User", value: (a) => a.user, width: 30 },
    { label: "Action", value: (a) => a.action, width: 26 },
    { label: "Detail", value: (a) => a.detail, width: 60 },
  ];

  const filteredAudit = store.audit.filter((a) =>
    !auditFilter || (a.action + " " + a.user + " " + (a.detail || "")).toLowerCase().includes(auditFilter.toLowerCase()));

  return (
    <div>
      <PageHead
        title="Users & access"
        blurb="Each menu section is a separate grant. An account opens only the sections ticked for it; an admin holds all eight. Every change is written to the audit log. Click a section on someone's row to grant or revoke it — it takes effect at once, without them signing out."
      />

      {!isAdmin && (
        <div className={panel + " mb-6 flex items-start gap-3 p-4 text-sm text-[var(--muted)]"}>
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>You can see the accounts and the audit log. Adding an account, changing access or setting a password needs an administrator.</span>
        </div>
      )}

      {isAdmin && (
        <form onSubmit={createUser} className={card + " mb-6 p-6"}>
          <p className="mb-5 text-sm font-medium">Add a user</p>
          <div className="mb-6 grid gap-5 lg:grid-cols-4">
            <Field label="Name"><input className={input} value={form.name} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="Email"><input type="email" className={input} value={form.email} autoComplete="off" onChange={(e) => set("email", e.target.value)} /></Field>
            <Field label="Password" hint="At least 8 characters">
              <span className="flex gap-2">
                <input type={showPassword ? "text" : "password"} className={input} value={form.password} autoComplete="new-password"
                  onChange={(e) => set("password", e.target.value)} />
                <button type="button" className={btnGhost + " shrink-0"} onClick={() => { set("password", generatePassword()); setShowPassword(true); }}>Generate</button>
              </span>
            </Field>
            <Field label="Role" hint={form.role === "admin" ? "An admin can open and change everything" : "Staff open only what is ticked below"}>
              <select className={input} value={form.role} onChange={(e) => set("role", e.target.value)}>
                <option value="staff">Staff (custom access)</option>
                <option value="admin">Admin (full access)</option>
              </select>
            </Field>
          </div>
          <SectionPicker value={form.sections} onChange={(v) => set("sections", v)} locked={form.role === "admin"} />
          <div className="mt-5 flex items-center justify-between">
            <span aria-live="polite" className={errText}>{formError}</span>
            <button type="submit" disabled={busy} className={btn}>{busy ? "Creating…" : "Create user"}</button>
          </div>
        </form>
      )}

      {created && (
        <div role="status" className={card + " mb-6 flex items-start justify-between gap-4 border-[var(--accent)]/40 p-5"}>
          <div>
            <p className="text-sm font-medium">{created.reset ? "Password updated for" : "Account created for"} {created.email}</p>
            <p className="mt-1 font-num text-lg text-[var(--accent)]">{created.password}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Shown once. Pass it on in person or by phone — not by email or chat — and ask them to change it from the key icon in the header after signing in.
            </p>
          </div>
          <button onClick={() => setCreated(null)} aria-label="Dismiss"><X className="h-4 w-4 text-[var(--muted)]" /></button>
        </div>
      )}

      <div aria-live="polite">{pageError && <p className={errText + " mb-4"}>{pageError}</p>}</div>

      <div className="mb-3 flex items-center justify-end">
        <ExcelButton name="users" columns={userColumns} rows={store.users} />
      </div>
      <div className={card + " overflow-x-auto"}>
        <table className="w-full">
          <thead className="bg-[var(--panel)]">
            <tr>
              <th className={th}>Name</th><th className={th}>Email</th><th className={th}>Role</th>
              <th className={th}>Section access</th><th className={th}>Last sign-in</th>
              {isAdmin && <th className={th + " text-right"}>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {store.users.map((u) => (
              <tr key={u.id} className="border-t border-[var(--line)] align-top">
                <td className={td + " font-medium"}>{u.name}{u.id === user.id && <span className="ml-2 text-xs text-[var(--muted)]">you</span>}</td>
                <td className={td + " text-[var(--muted)]"}>{u.email}</td>
                <td className={td}>
                  {u.role === "admin" ? <Chip tone="accent">Admin</Chip> : <Chip>Staff</Chip>}
                  {!u.active && <span className="ml-2"><Chip tone="off">Deactivated</Chip></span>}
                </td>
                <td className={td}>
                  {u.role === "admin" ? <span className="text-xs text-[var(--muted)]">All sections</span> : (
                    <span className="flex max-w-md flex-wrap gap-1.5">
                      {SECTIONS.map((s) => {
                        const on = (u.sections || []).includes(s.key);
                        return isAdmin ? (
                          <button key={s.key} onClick={() => toggleSection(u, s.key)} aria-pressed={on}
                            title={(on ? "Revoke " : "Grant ") + s.label}>
                            <Chip tone={on ? "ok" : "off"}>{s.label}</Chip>
                          </button>
                        ) : (on ? <Chip key={s.key} tone="ok">{s.label}</Chip> : null);
                      })}
                      {!isAdmin && (u.sections || []).length === 0 && <span className="text-xs text-[var(--faint)]">None</span>}
                    </span>
                  )}
                </td>
                <td className={td + " text-xs text-[var(--muted)]"}>{u.lastLogin ? fmtWhen(u.lastLogin) : "never"}</td>
                {isAdmin && (
                  <td className={td + " text-right"}>
                    {passwordFor && passwordFor.id === u.id ? (
                      <span className="flex items-center justify-end gap-2">
                        <input type="text" aria-label={"New password for " + u.email} className={input + " w-44"} value={passwordFor.value}
                          onChange={(e) => setPasswordFor({ ...passwordFor, value: e.target.value })} />
                        <button onClick={() => setPasswordFor({ ...passwordFor, value: generatePassword() })} className="text-xs text-[var(--muted)]">Generate</button>
                        <button onClick={savePassword} className="text-xs text-[var(--accent)]">Save</button>
                        <button onClick={() => setPasswordFor(null)} className="text-xs text-[var(--muted)]">Cancel</button>
                      </span>
                    ) : (
                      <span className="flex items-center justify-end gap-4 whitespace-nowrap">
                        <button onClick={() => { setPageError(""); setPasswordFor({ id: u.id, email: u.email, value: "" }); }}
                          className="flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--text)]">
                          <KeyRound className="h-3 w-3" /> Set password
                        </button>
                        {u.id !== user.id && (
                          <React.Fragment>
                            <button onClick={() => change(u, u.role === "admin" ? { role: "staff", sections: [] } : { role: "admin" })}
                              className="text-xs text-[var(--muted)] hover:text-[var(--text)]">
                              {u.role === "admin" ? "Make staff" : "Make admin"}
                            </button>
                            <button onClick={() => change(u, { active: !u.active })}
                              className="text-xs text-[var(--muted)] hover:text-[var(--status-danger)]">
                              {u.active ? "Deactivate" : "Reactivate"}
                            </button>
                          </React.Fragment>
                        )}
                      </span>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {store.users.length === 0 && (
              <tr><td colSpan={isAdmin ? 6 : 5} className="px-4 py-10 text-center text-sm text-[var(--muted)]">No accounts yet — add the first one above.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-4 max-w-4xl text-xs leading-relaxed text-[var(--muted)]">
        Note: raising a proforma picks its buyer from the party master, so a person who needs Proforma also needs Party creation.
        Shipments can read proformas without the Proforma grant, because a shipment is always raised against one.
        Deactivating blocks an account at once without removing anything it created — accounts are never deleted, so the
        audit trail always has a name behind it.
      </p>

      <div className="mt-8 flex items-center gap-3">
        <button onClick={() => setShowAudit(!showAudit)} aria-expanded={showAudit} className={btnGhost + " flex items-center gap-1.5"}>
          <History className="h-4 w-4" /> {showAudit ? "Hide" : "Show"} audit log
        </button>
        <ExcelButton name="audit-log" columns={auditColumns} rows={filteredAudit} />
      </div>

      {showAudit && (
        <div className="mt-5">
          <div className="mb-3 flex items-center gap-3">
            <input className={input + " max-w-sm"} placeholder="Filter by user, action or detail" aria-label="Filter the audit log"
              value={auditFilter} onChange={(e) => setAuditFilter(e.target.value)} />
            <span className="text-xs text-[var(--muted)]">Newest {store.audit.length} events. The log is append-only: no one can edit or remove an entry.</span>
          </div>
          <div className={card + " overflow-hidden"}>
            <table className="w-full">
              <thead className="bg-[var(--panel)]">
                <tr><th className={th}>When (IST)</th><th className={th}>User</th><th className={th}>Action</th><th className={th}>Detail</th></tr>
              </thead>
              <tbody>
                {filteredAudit.slice(0, 150).map((a) => (
                  <tr key={a.id} className="border-t border-[var(--line)] align-top">
                    <td className={td + " w-40 font-num text-xs text-[var(--muted)]"}>{fmtWhen(a.at)}</td>
                    <td className={td + " w-56 text-xs text-[var(--muted)]"}>{a.user}</td>
                    <td className={td + " w-56"}>{a.action}</td>
                    <td className={td + " text-xs text-[var(--muted)]"}>{a.detail}</td>
                  </tr>
                ))}
                {filteredAudit.length === 0 && (
                  <tr><td colSpan={4} className="px-4 py-10 text-center text-sm text-[var(--muted)]">
                    {auditFilter ? "Nothing matches that filter." : "Nothing has been logged yet."}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

// Exported for tests/render.test.jsx, which draws every screen against sample data.
export {
  AppCtx, SignIn, Overview, PartiesPage, PartyForm, QuotationsPage, QuotationForm, QuotationDocument, ProformaDocument, WaitingBand,
  ProformaPage, ProformaForm, ShipmentsPage, ShipmentForm, ShipmentDocuments, AnalyticsPage, ReportsPage, CompanyPage, UsersPage,
  ChangePasswordDialog, CommandPalette, BrandHome,
};
