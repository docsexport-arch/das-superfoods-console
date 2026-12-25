// The sections sit in a column down the left, which an arrow folds away and
// brings back (decisions/043). Class prevented: the column drawn but the page
// left behind it; a folded column still reachable by keyboard; the choice
// forgotten between visits; a section opened on a phone leaving the column
// over the page; the old row across the top left behind as well.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(ROOT, "src", "app.jsx"), "utf8").replace(/\r\n/g, "\n");
const shell = app.slice(app.indexOf("function App()"), app.indexOf("function Stat("));

describe("the column of sections", () => {
  it("is a column down the left, not a row across the top", () => {
    expect(shell).toContain('<aside id="sections" aria-label="Sections"');
    expect(shell).toContain("fixed inset-y-0 left-0 z-40 flex w-64 flex-col");
    expect(shell).toContain('<nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-5">');
    // the row that used to run across the top is gone
    expect(shell).not.toContain('<nav aria-label="Sections" className="mx-auto flex max-w-7xl gap-7');
  });

  it("holds every section the account may open, the one in view marked", () => {
    expect(shell).toContain("{sections.filter((s) => !s.group).map((s) => (");
    expect(shell).toContain("here={Boolean(current) && current.key === s.key}");
    expect(app).toContain('aria-current={here ? "page" : undefined}');
  });

  it("the arrow folds it away from the column's head, and brings it back from the top bar (decisions/044)", () => {
    expect(shell).toContain('onClick={() => setNavOpen(false)} aria-expanded aria-controls="sections"');
    expect(shell).toContain('aria-label="Hide the sections" title="Hide the sections"');
    expect(shell).toContain('onClick={() => setNavOpen(true)} aria-expanded={false} aria-controls="sections"');
    expect(shell).toContain('aria-label="Show the sections" title="Show the sections"');
    expect(shell.match(/<PanelLeft className="h-4 w-4" \/>/g)).toHaveLength(2);
  });

  it("the top bar carries neither the arrow nor the page's name while the column is showing (decisions/044)", () => {
    // everything on the left of the bar belongs to the folded state
    const bar = shell.slice(shell.indexOf('<div className="flex items-center gap-3 whitespace-nowrap">'), shell.indexOf('<div className="flex items-center gap-2">'));
    expect(bar).toContain("{!navOpen && (");
    expect(bar).not.toContain("current.label");
    expect(shell).not.toContain('{current ? current.label : ""}');
  });

  it("folded, the column is not drawn at all — nothing of it is left for a keyboard to reach", () => {
    expect(shell).toContain("{navOpen && (\n        <aside id=\"sections\"");
    expect(shell).not.toContain("translateX(-100%)");
  });

  it("the page takes the width the column leaves, and all of it when folded", () => {
    expect(shell).toContain('<div className={navOpen ? "md:pl-64" : ""}>');
  });

  it("the choice is remembered, and a narrow screen starts folded", () => {
    expect(app).toContain('const NAV_KEY = "das-superfoods-erp/sections-open";');
    expect(shell).toContain('window.localStorage.setItem(NAV_KEY, navOpen ? "open" : "shut")');
    expect(shell).toContain("return window.innerWidth >= 768;");
  });

  it("on a narrow screen the column lies over the page, and gets out of the way once a section is chosen", () => {
    expect(shell).toContain("const narrow = () => { try { return window.innerWidth < 768; } catch (e) { return false; } };");
    expect(shell).toContain("const goToSection = (key) => { setActive(key); if (narrow()) setNavOpen(false); };");
    // the three ways into a section all go through it
    expect(shell).toContain("onGo={goToSection}");
    expect(app).toContain("onClick={() => onGo(section.key)}");
    expect(shell).toContain("onNavigate={goToSection} sections={sections}");
    expect(shell).toContain("<Overview onNavigate={goToSection} />");
    expect(shell).toContain('className="fixed inset-0 z-30 bg-[var(--scrim)] md:hidden"');
  });

  it("the console is named large at the head of the column, and in the top bar while the column is away", () => {
    /* The name is drawn by BrandHome in both places since 2026-12-25, when
       it became the way back to the overview. The sizes it keeps are pinned
       there; what matters here is that the head of the column and the top bar
       both use it, and that the small-caps line still sits under the name. */
    expect(shell).toContain('<BrandHome onGo={goToSection} canGo={allowed("overview")} />');
    expect(shell).toContain('<BrandHome onGo={goToSection} canGo={allowed("overview")} variant="bar" />');
    expect(app).toContain('"font-display text-2xl font-semibold leading-none tracking-tight"');
    expect(app).toContain('"font-display text-xl font-semibold tracking-tight"');
    expect(app).toContain('text-[11px] uppercase tracking-[0.22em] text-[var(--muted)]">Export console');
  });
});

describe("the Settings heading (decisions/046)", () => {
  it("stands at the foot of the column, holding what belongs under it", () => {
    // what configures the console, rather than recording work: Company details, then Users
    expect(app).toContain('{ key: "company", label: "Company details", note: "registered details and bank particulars", group: "Settings"');
    expect(app).toContain('{ key: "users", label: "Users", note: "see accounts and the audit log — only an admin can change them", group: "Settings"');
    const list = app.slice(app.indexOf("const SECTIONS = ["), app.indexOf("const ALL_SECTION_KEYS"));
    expect([...list.matchAll(/key: "([a-z]+)"[^\n]*group: "Settings"/g)].map((m) => m[1])).toEqual(["company", "users"]);
    expect(shell).toContain('const underSettings = sections.filter((s) => s.group === "Settings");');
    expect(shell).toContain("<span className=\"flex items-center gap-2\"><Settings className=\"h-4 w-4\" /> Settings</span>");
    // it is drawn after the plain sections, not among them
    expect(shell.indexOf("{sections.filter((s) => !s.group).map((s) => (")).toBeLessThan(shell.indexOf("underSettings.length > 0"));
  });

  it("opens and shuts, and opens by itself while one of its pages is in view", () => {
    expect(shell).toContain('const settingsShowing = settingsOpen || Boolean(current && current.group === "Settings");');
    expect(shell).toContain("onClick={() => setSettingsOpen(!settingsShowing)}");
    expect(shell).toContain('aria-expanded={settingsShowing} aria-controls="settings-items"');
    expect(shell).toContain("{settingsShowing && (");
  });

  it("is a heading, not a section: no Settings page, no Settings permission", () => {
    const list = app.slice(app.indexOf("const SECTIONS = ["), app.indexOf("const ALL_SECTION_KEYS"));
    expect(list).not.toMatch(/key: "settings"/);
    expect(app).not.toMatch(/key === "settings"/);
    // every section still answers to a key the database knows
    expect(list.match(/key: "([a-z]+)"/g)).toEqual(['key: "overview"', 'key: "parties"', 'key: "quotations"', 'key: "proforma"', 'key: "shipments"', 'key: "analytics"', 'key: "reports"', 'key: "company"', 'key: "users"']);
  });

  it("nothing is shown to an account that may not open it", () => {
    expect(shell).toContain("{underSettings.length > 0 && (");
    // underSettings comes from the sections this account may open
    expect(shell).toContain("const sections = SECTIONS.filter((s) => allowed(s.key));");
  });
});
