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
// The repo stores CRLF; the assertions below are written with plain \n.
const read = (f) => readFileSync(join(root, "db", f), "utf8").replace(/\r\n/g, "\n");
const guard = read("051_a_number_is_used_once.sql");
const fix = read("052_a_row_keeps_its_own_number.sql");
const freed = read("053_a_deleted_number_comes_back.sql");

describe("a number is used once", () => {
  it("the console expects both migrations", () => {
    expect(EXPECTED_MIGRATION).toBeGreaterThanOrEqual(53);
    expect(guard).toContain("values (51, '051_a_number_is_used_once')");
    expect(fix).toContain("values (52, '052_a_row_keeps_its_own_number')");
    expect(freed).toContain("values (53, '053_a_deleted_number_comes_back')");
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

  /* db/051 blocked a used number for ever, deleted documents included. The
     owner corrected it the same day: "if we delete the invoice, the invoice
     number should usable. not blocked for whole system." An invoice raised by
     mistake and removed within the hour has sent nothing to anybody, and the
     series must not grow a permanent hole because of a typo. */
  it("a number comes back into use when its document is deleted", () => {
    const look = freed.slice(freed.indexOf("select exists"), freed.indexOf("if v_taken"));
    expect(look).toContain("and deleted_at is null");
  });

  it("trigger and index now say the same thing: live rows only", () => {
    expect(guard).toContain("where deleted_at is null and btrim(doc_no) <> ''");
    expect(freed).toContain("and deleted_at is null)'");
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
    expect(freed).toContain("errcode = 'PT409'");
    expect(freed).toContain("is already in use");
    expect(freed).toContain("use the next free number");
    const said = "Invoice number \"SF2627EXP70047\" is already in use.";
    expect(humanise({ code: "PT409", message: said })).toBe(said);
    expect(humanise({ code: "23505", message: said })).not.toBe(said);
  });
});
