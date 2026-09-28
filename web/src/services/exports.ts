import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateTime } from './format';

/**
 * Excel and PDF export, produced in the browser.
 *
 * The server already returns the rows for the on-screen report, so building
 * the file here means no second code path that could disagree with what the
 * person is looking at.
 */

export interface ExportColumn<T> {
  header: string;
  key: keyof T | ((row: T) => string | number);
  width?: number;
}

function valueOf<T>(row: T, column: ExportColumn<T>): string | number {
  const value =
    typeof column.key === 'function' ? column.key(row) : (row[column.key as keyof T] as unknown);
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value;
  return String(value);
}

export function exportToExcel<T>(
  rows: T[],
  columns: ExportColumn<T>[],
  fileName: string,
  sheetName = 'Report'
) {
  const data = rows.map((row) => {
    const record: Record<string, string | number> = {};
    for (const column of columns) record[column.header] = valueOf(row, column);
    return record;
  });

  const worksheet = XLSX.utils.json_to_sheet(data, {
    header: columns.map((column) => column.header),
  });

  worksheet['!cols'] = columns.map((column) => ({ wch: column.width || 18 }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, fileName);
}

export function exportToPdf<T>(
  rows: T[],
  columns: ExportColumn<T>[],
  fileName: string,
  options: { title: string; subtitle?: string }
) {
  // Landscape: these reports are wide, and portrait squeezes the names.
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(15);
  doc.text(options.title, 40, 40);

  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text(`Kartar Valves Pvt Ltd`, 40, 56);
  if (options.subtitle) doc.text(options.subtitle, 40, 68);
  doc.text(`Generated ${formatDateTime(new Date().toISOString())}`, 40, options.subtitle ? 80 : 68);

  autoTable(doc, {
    startY: options.subtitle ? 94 : 82,
    head: [columns.map((column) => column.header)],
    body: rows.map((row) => columns.map((column) => String(valueOf(row, column)))),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 248, 250] },
    margin: { left: 40, right: 40 },
  });

  doc.save(fileName);
}

export function stampedFileName(base: string, extension: string): string {
  const stamp = new Date().toISOString().slice(0, 10);
  return `${base}-${stamp}.${extension}`;
}
