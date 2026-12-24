import { constants } from 'node:fs';
import { access, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { format } from 'date-fns';
import pino from 'pino';
import type { DestinationStream, Logger } from 'pino';
import pinoRoll from 'pino-roll';

/** ชนิดของ log ที่เก็บเป็นไฟล์ — ใช้เป็นชื่อโฟลเดอร์และชื่อไฟล์ด้วย */
export type LogType = 'application' | 'request';

export interface LogSettings {
  /** โฟลเดอร์เก็บ log (relative = เทียบกับที่รัน server) */
  dir: string;
  level: string;
  /** ขนาดสูงสุดต่อไฟล์ เช่น 10m */
  maxFileSize: string;
  /** จำนวนไฟล์ที่เก็บต่อชนิด (ไม่รวมไฟล์ที่กำลังเขียน) เกินแล้วลบไฟล์เก่าสุด */
  maxFiles: number;
}

const LOG_DATE_FORMAT = 'yyyy-MM-dd';

/** โฟลเดอร์ของแต่ละชนิด แยกกันเพราะ pino-roll นับเลขไฟล์จากทุกไฟล์ในโฟลเดอร์ */
export const logDir = (settings: LogSettings, type: LogType) =>
  join(resolve(settings.dir), type);

/** วันที่ (เวลาเครื่อง) แบบเดียวกับในชื่อไฟล์ <type>.<yyyy-MM-dd>.<ลำดับ>.log */
export const logFileDate = (date: Date) => format(date, LOG_DATE_FORMAT);

const flushers: (() => void)[] = [];

/** เขียน log ที่ค้างลงไฟล์ก่อนปิด process */
export function flushLogs(): void {
  for (const flush of flushers) {
    try {
      flush();
    } catch {
      // ไฟล์ยังไม่เปิดหรือเปิดไม่ได้ — ปิด process ต่อ
    }
  }
}

// pino-pretty เป็น devDependency ไม่มีใน image target production (prod, uat)
let consoleStream: DestinationStream | undefined;
function getConsoleStream(): DestinationStream {
  consoleStream ??= ['production', 'uat'].includes(process.env.NODE_ENV ?? '')
    ? pino.destination(1)
    : pino.transport({
        target: 'pino-pretty',
        options: { singleLine: true },
      });
  return consoleStream;
}

/**
 * logger ที่เขียนทั้ง console และไฟล์ <dir>/<type>/<type>.<วันที่>.<ลำดับ>.log
 * (JSON บรรทัดละรายการ) ขึ้นไฟล์ใหม่ทุกวันหรือเมื่อเกินขนาด
 * เขียนไฟล์ไม่ได้ = เหลือ console อย่างเดียว ไม่ทำให้ server ล้ม
 */
export async function createFileLogger(
  type: LogType,
  settings: LogSettings,
): Promise<Logger> {
  const streams: { level: 'trace'; stream: DestinationStream }[] = [
    { level: 'trace', stream: getConsoleStream() },
  ];
  const reportError = (error: unknown) =>
    console.error(`Cannot write ${type} log file: ${String(error)}`);

  try {
    const dir = logDir(settings, type);
    await mkdir(dir, { recursive: true });
    await access(dir, constants.W_OK);
    const file = await pinoRoll({
      file: join(dir, type),
      extension: '.log',
      dateFormat: LOG_DATE_FORMAT,
      frequency: 'daily',
      size: settings.maxFileSize,
      limit: { count: settings.maxFiles, removeOtherLogFiles: true },
      // ดิสก์เต็ม: ทิ้ง log ส่วนเกินแทนการกิน memory ไปเรื่อย ๆ
      maxLength: 10 * 1024 * 1024,
    });
    file.on('error', reportError);
    flushers.push(() => file.flushSync());
    streams.push({
      level: 'trace',
      stream: {
        write: (line) => {
          try {
            file.write(line);
          } catch (error) {
            reportError(error);
          }
        },
      },
    });
  } catch (error) {
    reportError(error);
  }

  return pino(
    {
      level: settings.level,
      base: undefined,
      timestamp: () =>
        `,"time":"${format(new Date(), "yyyy-MM-dd'T'HH:mm:ss.SSSxxx")}"`,
      formatters: { level: (label) => ({ level: label }) },
      redact: [
        'password',
        '*.password',
        'req.headers.authorization',
        'req.headers.cookie',
      ],
    },
    pino.multistream(streams),
  );
}
