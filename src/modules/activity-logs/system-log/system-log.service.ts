import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { startOfDay } from 'date-fns';
import {
  LogSettings,
  LogType,
  logDir,
  logFileDate,
} from '../../../logging/log-files';
import { ServiceResponse } from '../../../response';
import type {
  ApplicationLogLevel,
  ListApplicationLogsDto,
  ListRequestLogsDto,
  RequestLogResult,
} from './dto/list-system-logs.dto';
import type {
  ApplicationLogModel,
  PagedApplicationLogModel,
  PagedRequestLogModel,
  RequestLogModel,
} from './entity/system-log.model';

/** 1 บรรทัดในไฟล์ log */
interface LogLine {
  time: string;
  level: string;
  msg?: string;
  reqId?: string;
  context?: string;
  err?: { stack?: string };
  method?: string;
  url?: string;
  status?: number | null;
  durationMs?: number;
  ip?: string;
  username?: string;
  userAgent?: string;
  error?: string;
}

interface ScanOptions<T, G extends string> {
  query: ListApplicationLogsDto | ListRequestLogsDto;
  toModel: (line: LogLine, id: string) => T;
  /** ข้อความที่ค้นได้ของรายการ */
  searchText: (item: T) => (string | null)[];
  /** ตัวกรองที่มีผลกับยอดรวมด้วย */
  matches?: (item: T) => boolean;
  groupOf: (item: T) => G;
  /** กลุ่มที่เลือก — กรองเฉพาะรายการ ไม่กระทบ counts */
  group?: G;
  counts: Record<G, number>;
}

const toLevel = (level: string): ApplicationLogLevel => {
  if (level === 'error' || level === 'fatal') return 'ERROR';
  return level === 'warn' ? 'WARN' : 'INFO';
};

const toResult = (status: number | null): RequestLogResult => {
  if (status !== null && status >= 500) return 'SERVER_ERROR';
  return status === null || status >= 400 ? 'CLIENT_ERROR' : 'SUCCESS';
};

/** อ่าน application log / request log จากไฟล์ที่ src/logging เขียนไว้ */
@Injectable()
export class SystemLogService {
  constructor(private readonly config: ConfigService) {}

  async findApplicationLogs(query: ListApplicationLogsDto) {
    const result: PagedApplicationLogModel = await this.scan<
      ApplicationLogModel,
      ApplicationLogLevel
    >('application', {
      query,
      toModel: (line, id) => ({
        id,
        time: line.time,
        level: toLevel(line.level),
        context: line.context ?? null,
        message: line.msg ?? '',
        stack: line.err?.stack ?? null,
        request_id: line.reqId ?? null,
      }),
      searchText: (item) => [
        item.message,
        item.context,
        item.stack,
        item.request_id,
      ],
      groupOf: (item) => item.level,
      group: query.level,
      counts: { ERROR: 0, WARN: 0, INFO: 0 },
    });
    return ServiceResponse.ok(
      result,
      'Application logs retrieved successfully',
    );
  }

  async findRequestLogs(query: ListRequestLogsDto) {
    const result: PagedRequestLogModel = await this.scan<
      RequestLogModel,
      RequestLogResult
    >('request', {
      query,
      toModel: (line, id) => ({
        id,
        time: line.time,
        result: toResult(line.status ?? null),
        method: line.method ?? '',
        url: line.url ?? '',
        status_code: line.status ?? null,
        duration_ms: line.durationMs ?? 0,
        ip: line.ip ?? null,
        username: line.username ?? null,
        user_agent: line.userAgent ?? null,
        error: line.error ?? null,
        request_id: line.reqId ?? '',
      }),
      searchText: (item) => [
        item.url,
        item.username,
        item.ip,
        item.error,
        item.request_id,
      ],
      matches: (item) => !query.method || item.method === query.method,
      groupOf: (item) => item.result,
      group: query.result,
      counts: { SUCCESS: 0, CLIENT_ERROR: 0, SERVER_ERROR: 0 },
    });
    return ServiceResponse.ok(result, 'Request logs retrieved successfully');
  }

  /** ไล่อ่านทีละไฟล์จากใหม่ไปเก่า เก็บไว้ใน memory เฉพาะรายการของไฟล์ที่กำลังอ่าน */
  private async scan<T, G extends string>(
    type: LogType,
    options: ScanOptions<T, G>,
  ) {
    const { query, counts } = options;
    const from = query.from ? new Date(query.from) : startOfDay(new Date());
    const to = query.to ? new Date(query.to) : new Date();
    if (from > to) throw new BadRequestException('from must be before to');

    const dir = logDir(this.config.get<LogSettings>('log')!, type);
    const keyword = query.keyword?.trim().toLowerCase();
    const start = query.page * query.page_size;
    const end = start + query.page_size;
    const items: T[] = [];
    let total = 0;

    for (const file of await this.listFiles(dir, type, from, to)) {
      const found: T[] = [];
      let lineNo = 0;
      const lines = createInterface({
        input: createReadStream(join(dir, file), 'utf8'),
        crlfDelay: Infinity,
      });
      for await (const raw of lines) {
        lineNo += 1;
        const line = this.parse(raw);
        if (!line) continue;
        const time = Date.parse(line.time);
        if (!(time >= from.getTime() && time <= to.getTime())) continue;

        const item = options.toModel(line, `${file}:${lineNo}`);
        if (options.matches && !options.matches(item)) continue;
        if (
          keyword &&
          !options
            .searchText(item)
            .some((text) => text?.toLowerCase().includes(keyword))
        ) {
          continue;
        }
        const group = options.groupOf(item);
        counts[group] += 1;
        if (!options.group || options.group === group) found.push(item);
      }

      // ในไฟล์เรียงเก่าไปใหม่ — กลับลำดับแล้วตัดเฉพาะช่วงของหน้าที่ขอ
      if (total < end && total + found.length > start) {
        found.reverse();
        items.push(...found.slice(Math.max(0, start - total), end - total));
      }
      total += found.length;
    }

    return { items, total_count: total, counts };
  }

  /** ไฟล์ log ในช่วงวันที่ เรียงใหม่สุดก่อน */
  private async listFiles(dir: string, type: LogType, from: Date, to: Date) {
    const pattern = new RegExp(
      `^${type}\\.(\\d{4}-\\d{2}-\\d{2})\\.(\\d+)\\.log$`,
    );
    const [first, last] = [logFileDate(from), logFileDate(to)];
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (error) {
      // ยังไม่มีโฟลเดอร์ = ยังไม่มี log
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    return names
      .flatMap((name) => {
        const match = pattern.exec(name);
        return match && match[1] >= first && match[1] <= last
          ? [{ name, date: match[1], no: Number(match[2]) }]
          : [];
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no)
      .map((file) => file.name);
  }

  /** บรรทัดที่เขียนไม่จบ (เช่นไฟดับ) อ่านไม่ได้ — ข้าม */
  private parse(raw: string): LogLine | null {
    try {
      return JSON.parse(raw) as LogLine;
    } catch {
      return null;
    }
  }
}
