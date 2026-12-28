import { StreamableFile } from '@nestjs/common';
import { ExportFileOptions } from '../dto/export-file-options.dto';
import { ExportPreviewModel } from '../entity/export-preview.model';
import { ExportDocument } from './export-document';
import { renderPdf } from './export-pdf';
import { headingLines, renderXlsx } from './export-xlsx';

const MIME = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

const pdfOf = (doc: ExportDocument, options: ExportFileOptions) =>
  renderPdf(doc, {
    orientation: options.orientation ?? 'landscape',
    signatures: options.signatures ?? false,
  });

/** ไฟล์ดาวน์โหลดตามรูปแบบที่เลือก */
export async function toExportFile(
  doc: ExportDocument,
  options: ExportFileOptions,
  filename: string,
): Promise<StreamableFile> {
  const format = options.format ?? 'xlsx';
  const buffer =
    format === 'pdf' ? await pdfOf(doc, options) : await renderXlsx(doc);
  return new StreamableFile(buffer, {
    type: MIME[format],
    disposition: `attachment; filename="${filename}.${format}"`,
    length: buffer.length,
  });
}

/** ตัวอย่างจากเอกสารชุดเดียวกับไฟล์จริง */
export async function toExportPreview(
  doc: ExportDocument,
  options: ExportFileOptions,
  counts: { total: number; shown: number },
): Promise<ExportPreviewModel> {
  const format = options.format ?? 'xlsx';
  return {
    format,
    ...counts,
    heading: headingLines(doc),
    sheets: format === 'xlsx' ? doc.sheets : [],
    pdf:
      format === 'pdf' ? (await pdfOf(doc, options)).toString('base64') : null,
  };
}
