import { Parser as Json2CsvParser } from 'json2csv';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export interface ExportResult {
  filename: string;
  mimeType: string;
  base64: string;
}

/** Build a CSV file (base64) from an array of flat row objects. */
export function toCsv(rows: Record<string, any>[], name: string): ExportResult {
  const parser = new Json2CsvParser({});
  const csv = rows.length ? parser.parse(rows) : '';
  return {
    filename: `${name}.csv`,
    mimeType: 'text/csv',
    base64: Buffer.from(csv, 'utf-8').toString('base64'),
  };
}

/** Build an XLSX file (base64) from rows; columns inferred from first row. */
export async function toExcel(rows: Record<string, any>[], name: string): Promise<ExportResult> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(name.slice(0, 28) || 'Report');
  const cols = rows.length ? Object.keys(rows[0]) : [];
  ws.columns = cols.map((c) => ({ header: c, key: c, width: 20 }));
  ws.getRow(1).font = { bold: true };
  rows.forEach((r) => ws.addRow(r));
  const buffer = await wb.xlsx.writeBuffer();
  return {
    filename: `${name}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    base64: Buffer.from(buffer).toString('base64'),
  };
}

/** Build a simple tabular PDF (base64) from rows. */
export function toPdf(rows: Record<string, any>[], title: string): Promise<ExportResult> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c as Buffer));
      doc.on('end', () => {
        resolve({
          filename: `${title}.pdf`,
          mimeType: 'application/pdf',
          base64: Buffer.concat(chunks).toString('base64'),
        });
      });

      doc.fontSize(16).fillColor('#14304f').text(title, { align: 'left' });
      doc.moveDown(0.5);
      doc.fontSize(8).fillColor('#666').text(`Generated: ${new Date().toISOString()}`);
      doc.moveDown(0.5);

      const cols = rows.length ? Object.keys(rows[0]) : [];
      const colWidth = cols.length ? (doc.page.width - 72) / cols.length : 0;

      // header
      doc.fontSize(8).fillColor('#fff');
      let x = 36;
      const headerY = doc.y;
      doc.rect(36, headerY, doc.page.width - 72, 16).fill('#14304f');
      cols.forEach((c) => {
        doc.fillColor('#fff').text(String(c), x + 3, headerY + 4, { width: colWidth - 6, ellipsis: true });
        x += colWidth;
      });
      doc.moveDown();

      // rows
      doc.fillColor('#222');
      rows.forEach((r, i) => {
        let rx = 36;
        const ry = doc.y;
        if (i % 2 === 0) doc.rect(36, ry, doc.page.width - 72, 14).fill('#f4f7fa').fillColor('#222');
        cols.forEach((c) => {
          doc.fillColor('#222').fontSize(7.5).text(String(r[c] ?? ''), rx + 3, ry + 3, { width: colWidth - 6, ellipsis: true });
          rx += colWidth;
        });
        doc.moveDown(0.6);
        if (doc.y > doc.page.height - 40) doc.addPage();
      });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export async function exportRows(
  rows: Record<string, any>[],
  name: string,
  format: 'CSV' | 'EXCEL' | 'PDF'
): Promise<ExportResult> {
  if (format === 'CSV') return toCsv(rows, name);
  if (format === 'EXCEL') return toExcel(rows, name);
  return toPdf(rows, name);
}
