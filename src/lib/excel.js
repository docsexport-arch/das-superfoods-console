import { todayIST } from "./format.js";

// A cell beginning = + - @ (or a tab / carriage return) is executed as a
// formula by Excel. Text that came from a user is prefixed so it stays text.
// Numbers are passed through untouched — a negative amount is not a formula.
export function defang(value) {
  if (typeof value !== "string") return value;
  return /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}

// columns: [{ label, value: (row) => cell, width? }]
export function buildSheetData(columns, rows) {
  return [
    columns.map((c) => c.label),
    ...rows.map((row) => columns.map((c) => {
      const v = c.value(row);
      return v === null || v === undefined ? "" : defang(v);
    })),
  ];
}

// Rows that are already laid out (a document, not a table): every text cell
// is still defanged, numbers are left as numbers.
export const defangRows = (rows) =>
  rows.map((row) => row.map((cell) => (cell === null || cell === undefined ? "" : defang(cell))));

export async function exportRows(fileName, sheetName, rows, widths = []) {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet(defangRows(rows));
  sheet["!cols"] = widths.map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName.slice(0, 31));
  XLSX.writeFile(book, `${fileName}.xlsx`);
}

// Several laid-out sheets in one workbook: sheets = [{ name, rows, widths }].
export async function exportBook(fileName, sheets) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  for (const { name, rows, widths = [] } of sheets) {
    const sheet = XLSX.utils.aoa_to_sheet(defangRows(rows));
    sheet["!cols"] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(book, sheet, name.slice(0, 31));
  }
  XLSX.writeFile(book, `${fileName}.xlsx`);
}

// SheetJS is loaded on demand: it is large, and only an export needs it.
export async function exportExcel(name, columns, rows) {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet(buildSheetData(columns, rows));
  sheet["!cols"] = columns.map((c) => ({ wch: c.width || 18 }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, name.slice(0, 31));
  const fileName = `${name}-${todayIST()}.xlsx`;
  XLSX.writeFile(book, fileName);
  return fileName;
}

/* A workbook of several sheets, each either a column list with rows
   (decisions/062) or rows already laid out. Used by the Reports section,
   where one file carries quotations, proforma and invoices at once. */
export async function exportReport(fileName, sheets) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  for (const s of sheets) {
    const data = s.columns ? buildSheetData(s.columns, s.rows) : defangRows(s.rows);
    const sheet = XLSX.utils.aoa_to_sheet(data);
    sheet["!cols"] = (s.columns ? s.columns.map((c) => c.width || 18) : (s.widths || [])).map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(book, sheet, s.name.slice(0, 31));
  }
  const name = `${fileName}-${todayIST()}.xlsx`;
  XLSX.writeFile(book, name);
  return name;
}
