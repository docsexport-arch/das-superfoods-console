// A document number is used once and never again (db/051, db/052).
//
// The owner, 2026-12-19: "already used invoice, proforma and quotation number
// not used again, you will notify me to not able to save this because already
// done the documents on particular number."
//
// Invoice numbers are typed by the desk (db/030), and nothing stopped the same
// one being typed twice — the database already holds such a pair. Two
// documents on one number is an audit failure: the buyer, the bank and the
// customs file all key on it.
//
// Class prevented: a second invoice on a number already issued; the same
// number slipping through in lower case or with a stray space; a number freed
// up by deleting the document it belonged to; a refusal the desk cannot read
// because the message was swallowed into "something went wrong"; and — found
// by db/051's own proof run — an existing invoice that could never be edited
// again because its number also sat on a deleted row.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { EXPECTED_MIGRATION } from "../src/lib/migrations.js";
import { humanise } from "../src/lib/db.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, "db", f), "utf8");
const guard = read("051_a_number_is_used_once.sql");
const fix = read("052_a_row_keeps_its_own_number.sql");

describe("a number is used once", () => {
  it("the console expects both migrations", () => {
    expect(EXPECTED_MIGRATION).toBe(52);
    expect(guard).toContain("values (51, '051_a_number_is_used_once')");
    expect(fix).toContain("values (52, '052_a_row_keeps_its_own_number')");
  });

  it("guards all three kinds of document, by their own names", () => {
    for (const [table, kind] of [
      ["shipments", "Invoice"], ["proformas", "Proforma invoice"], ["quotations", "Quotation"],
    ]) {
      expect(guard).toContain(`on public.${table}\n  for each row execute function public.guard_doc_no('${kind}')`);
    }
  });

  /* The rule is in the database, not the browser: a second tab, or a console
     running yesterday's code, cannot get round a trigger. */
  it("sits in the database, before the row is written", () => {
    expect(guard).toContain("before insert or update of doc_no");
    expect(guard).toContain("security definer");
  });

  it("a number on a DELETED document stays used", () => {
    // No deleted_at filter in the trigger's look-up — that is the whole point.
    const look = guard.slice(guard.indexOf("select exists"), guard.indexOf("if v_taken"));
    expect(look).not.toContain("deleted_at");
  });

  it("case and stray spaces do not make a new number", () => {
    expect(guard).toContain("upper(btrim(coalesce(new.doc_no, '')))");
    expect(guard).toContain("upper(btrim(coalesce(doc_no, %L)))");
  });

  it("the unique indexes cover live rows only, so the deleted pair is not rewritten", () => {
    for (const t of ["shipments", "proformas", "quotations"]) {
      expect(guard).toContain(`create unique index if not exists ${t}_doc_no_once`);
    }
    expect(guard).toContain("where deleted_at is null and btrim(doc_no) <> ''");
  });

  /* The one db/051's proof run caught. SF2627EXP70047 sits on a live invoice
     AND on a deleted one, so "does another row carry this number?" said yes
     and the live invoice could never be opened again. */
  it("a row keeps its own number, so an invoice can still be edited", () => {
    expect(fix).toContain("if tg_op = 'UPDATE' and upper(btrim(coalesce(old.doc_no, ''))) = v_key then");
    expect(fix).toContain("return new;");
  });

  /* A refusal nobody can read is a refusal nobody can act on. PT### codes are
     passed to the screen word for word; everything else becomes "something
     went wrong on the server". */
  it("the desk is told why, in its own words", () => {
    expect(guard).toContain("errcode = 'PT409'");
    expect(guard).toContain("has already been used");
    expect(guard).toContain("use the next free number");
    const said = "Invoice number \"SF2627EXP70047\" has already been used.";
    expect(humanise({ code: "PT409", message: said })).toBe(said);
    expect(humanise({ code: "23505", message: said })).not.toBe(said);
  });
});
