import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'fs';
import { join } from 'path';

export type TemplateData = Record<string, string | number | null | undefined>;

/** ส่วน mail.branding / labels / templates ใน app.setting.json */
export interface MailBranding {
  logoUrl: string;
  logoSize: number;
  brandName: string;
  tagline: string;
  salutation: string;
  signOff: string;
  signature: string;
  footerNote: string;
  linkFallback: string;
  copyright: string;
  colors: {
    header: string;
    primary: string;
    accent: string;
    background: string;
  };
}
export type MailTexts = Record<string, string>;

export interface RenderedMail {
  subject: string;
  html: string;
}

const TEMPLATE_DIR = join(__dirname, 'templates');

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const isComment = (key: string) => key.startsWith('$');

/**
 * อ่านไฟล์ HTML ใน ./templates แล้วแทนค่าตัวแปร
 *   {{name}}   = แทนแบบ escape HTML (ค่าจากผู้ใช้)
 *   {{{name}}} = แทนแบบดิบ (ใช้กับ HTML ที่ระบบสร้างเองเท่านั้น)
 * คอมเมนต์ HTML <!-- --> ถูกตัดทิ้งก่อนส่ง ทุกฉบับถูกห่อด้วย layout.html
 *
 * ข้อความ/โลโก้/ลายเซ็น/สี มาจาก app.setting.json (mail.branding, mail.labels, mail.templates)
 * ใน template ใช้เป็น {{brand.xxx}} {{color.xxx}} {{label.xxx}} {{text.xxx}}
 * ข้อความจาก config แทนตัวแปรของ template ได้ เช่น "มีงานประเมินใหม่: {{title}}"
 */
@Injectable()
export class MailTemplateRenderer {
  private readonly cache = new Map<string, string>();
  private readonly appUrl: string;
  private readonly subjectPrefix: string;
  private readonly branding: MailBranding;
  private readonly labels: MailTexts;
  private readonly texts: Record<string, MailTexts>;

  constructor(config: ConfigService) {
    this.appUrl = config.get<string>('notification.appUrl') ?? '';
    this.subjectPrefix = config.get<string>('mail.subjectPrefix') ?? '';
    this.branding = config.get<MailBranding>('mail.branding')!;
    this.labels = config.get<MailTexts>('mail.labels') ?? {};
    this.texts = config.get<Record<string, MailTexts>>('mail.templates') ?? {};
  }

  /** ชื่อ template ทั้งหมดที่มีข้อความใน config (ใช้กับ API ส่งทดสอบ) */
  get templateNames(): string[] {
    return Object.keys(this.texts).filter((k) => !isComment(k));
  }

  /**
   * สร้างหัวเรื่อง + HTML ของอีเมล
   * fallbackSubject ใช้เมื่อ template นั้นไม่มี subject ใน config
   */
  render(
    template: string,
    data: TemplateData,
    fallbackSubject = '',
  ): RenderedMail {
    const base: TemplateData = {
      year: new Date().getFullYear(),
      appUrl: this.appUrl,
      ...data,
    };
    // ข้อความจาก config — escape ก่อน แล้วแทนตัวแปร (escape เช่นกัน) ผลลัพธ์ใช้ใน template ด้วย {{{ }}}
    const resolve = (text: string) => this.fill(escapeHtml(text), base);
    const vars: TemplateData = { ...base };
    for (const [key, value] of Object.entries(this.brandVars())) {
      vars[key] = typeof value === 'string' ? resolve(value) : value;
    }
    for (const [key, value] of Object.entries(this.labels)) {
      if (!isComment(key)) vars[`label.${key}`] = resolve(value);
    }
    const texts = this.texts[template] ?? {};
    for (const [key, value] of Object.entries(texts)) {
      if (!isComment(key)) vars[`text.${key}`] = resolve(value);
    }

    const subjectText = texts.subject
      ? this.fillPlain(texts.subject, base)
      : fallbackSubject;
    const heading = (vars['text.heading'] as string) || escapeHtml(subjectText);
    const body = this.fill(this.load(template), vars);
    const html = this.fill(this.load('layout'), {
      ...vars,
      heading,
      title: subjectText,
      content: body,
    });
    return { subject: `${this.subjectPrefix}${subjectText}`, html };
  }

  private brandVars(): TemplateData {
    const b = this.branding;
    const logoUrl = this.resolveUrl(b.logoUrl);
    return {
      'brand.name': b.brandName,
      'brand.tagline': b.tagline,
      'brand.salutation': b.salutation,
      'brand.signOff': b.signOff,
      'brand.signature': b.signature,
      'brand.footerNote': b.footerNote,
      'brand.linkFallback': b.linkFallback,
      'brand.copyright': b.copyright,
      'brand.logoUrl': logoUrl,
      'brand.logoSize': b.logoSize,
      // ไม่ตั้ง logoUrl = ซ่อนรูป
      'brand.logoDisplay': logoUrl ? 'inline-block' : 'none',
      'color.header': b.colors.header,
      'color.primary': b.colors.primary,
      'color.accent': b.colors.accent,
      'color.background': b.colors.background,
    };
  }

  /** "/x.png" → appUrl ของ env นั้น + path, "http..." → ใช้ตรงๆ */
  private resolveUrl(url: string): string {
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    return `${this.appUrl}${url.startsWith('/') ? '' : '/'}${url}`;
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

  /** แทนตัวแปรแบบไม่ escape — ใช้กับหัวเรื่องอีเมล (ข้อความล้วน) */
  private fillPlain(text: string, data: TemplateData): string {
    return text.replace(/\{\{\{?\s*([\w.]+)\s*\}?\}\}/g, (_, key: string) => {
      const value = data[key];
      return value == null ? '' : String(value);
    });
  }
}
