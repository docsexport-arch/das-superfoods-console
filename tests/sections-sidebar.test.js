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
    expect(shell).toContain("{sections.map((s) => {");
    expect(shell).toContain("const here = Boolean(current) && current.key === s.key;");
    expect(shell).toContain('aria-current={here ? "page" : undefined}');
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
    expect(shell).toContain("onClick={() => goToSection(s.key)}");
    expect(shell).toContain("onNavigate={goToSection} sections={sections}");
    expect(shell).toContain("<Overview onNavigate={goToSection} />");
    expect(shell).toContain('className="fixed inset-0 z-30 bg-[var(--scrim)] md:hidden"');
  });

  it("the console is named large at the head of the column, and in the top bar while the column is away", () => {
    expect(shell).toContain('<p className="font-display text-2xl font-semibold leading-none tracking-tight">Das Superfoods</p>');
    expect(shell).toContain('<p className="mt-2 text-[11px] uppercase tracking-[0.22em] text-[var(--muted)]">Export console</p>');
    expect(shell).toContain('<span className="font-display text-xl font-semibold tracking-tight">Das Superfoods</span>');
  });
});
