import { Injectable } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';

export type TemplateData = Record<string, string | number | null | undefined>;

const TEMPLATE_DIR = join(__dirname, 'templates');

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * อ่านไฟล์ HTML ใน ./templates แล้วแทนค่าตัวแปร
 *   {{name}}   = แทนแบบ escape HTML (ค่าจากผู้ใช้)
 *   {{{name}}} = แทนแบบดิบ (ใช้กับ HTML ที่ระบบสร้างเองเท่านั้น)
 * คอมเมนต์ HTML <!-- --> ถูกตัดทิ้งก่อนส่ง
 * ทุกฉบับถูกห่อด้วย layout.html
 */
@Injectable()
export class MailTemplateRenderer {
  private readonly cache = new Map<string, string>();

  render(template: string, title: string, data: TemplateData): string {
    const body = this.fill(this.load(template), data);
    return this.fill(this.load('layout'), { ...data, title, content: body });
  }

  private load(name: string): string {
    if (!/^[a-z0-9-]+$/.test(name)) {
      throw new Error(`Invalid mail template name: ${name}`);
    }
    // โหมด dev อ่านไฟล์ใหม่ทุกครั้ง แก้ template แล้วเห็นผลทันที
    const cached =
      process.env.NODE_ENV === 'production' ? this.cache.get(name) : undefined;
    if (cached) return cached;
    const raw = readFileSync(join(TEMPLATE_DIR, `${name}.html`), 'utf8');
    const html = raw.replace(/<!--[\s\S]*?-->/g, '');
    this.cache.set(name, html);
    return html;
  }

  private fill(html: string, data: TemplateData): string {
    const valueOf = (key: string) => {
      const value = data[key];
      return value == null ? '' : String(value);
    };
    return html
      .replace(/\{\{\{\s*([\w.]+)\s*\}\}\}/g, (_, key: string) => valueOf(key))
      .replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key: string) =>
        escapeHtml(valueOf(key)),
      );
  }
}
