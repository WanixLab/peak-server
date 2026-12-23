/** 12 → "HELP-000012" */
export const formatRequestNo = (no: number): string =>
  `HELP-${String(no).padStart(6, '0')}`;

/** "HELP-000012", "help-12" หรือ "12" → 12 (ไม่ใช่เลขคำขอ → null) */
export function parseRequestNo(text: string): number | null {
  const match = /^(?:HELP-)?(\d{1,9})$/i.exec(text.trim());
  return match ? Number(match[1]) : null;
}
