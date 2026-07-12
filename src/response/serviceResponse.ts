import { ApiProperty } from '@nestjs/swagger';
import { format } from 'date-fns';

// รูปแบบ timestamp แบบไม่มี timezone (เทียบเท่า SQL TIMESTAMP ไม่ใช่ TIMESTAMPTZ)
const TIMESTAMP_FORMAT = 'yyyy-MM-dd HH:mm:ss';

/**
 * มาตรฐาน response envelope ของทุก API ในระบบ
 *
 * ใช้ได้ 2 แบบ:
 * 1) ให้ service สร้างและระบุ type เอง เช่น `ServiceResponse<UserModel[]>`
 *    แล้ว return ออกมา — `ResponseInterceptor` จะปล่อยผ่านโดยไม่ห่อซ้ำ
 * 2) return "data ดิบ" จาก controller — interceptor จะห่อเป็น ServiceResponse ให้เอง
 *
 * ตัวอย่างผลลัพธ์:
 * {
 *   "success": true,
 *   "message": "Success",
 *   "timestamp": "2026-07-12 10:00:00",
 *   "data": { ... }
 * }
 */
export class ServiceResponse<T = unknown> {
  @ApiProperty({ example: true, description: 'ระบุว่า request สำเร็จหรือไม่' })
  success: boolean;

  @ApiProperty({ example: 'Success', description: 'ข้อความอธิบายผลลัพธ์' })
  message: string;

  @ApiProperty({
    example: '2026-07-12 10:00:00',
    description: 'เวลาที่สร้าง response (local time, ไม่มี timezone)',
  })
  timestamp: string;

  @ApiProperty({
    nullable: true,
    description: 'ข้อมูลที่ตอบกลับ (null เมื่อไม่มีข้อมูลหรือเกิดข้อผิดพลาด)',
  })
  data: T | null;

  constructor(success = false, message = '', data: T | null = null) {
    this.success = success;
    this.message = message;
    this.timestamp = format(new Date(), TIMESTAMP_FORMAT);
    this.data = data;
  }

  /** ตอบกลับสำเร็จ พร้อมข้อมูล */
  static ok<T>(data: T, message = 'Success'): ServiceResponse<T> {
    return new ServiceResponse<T>(true, message, data);
  }

  /** ตอบกลับสำเร็จสำหรับการสร้างข้อมูลใหม่ (HTTP 201) */
  static created<T>(data: T, message = 'Created'): ServiceResponse<T> {
    return new ServiceResponse<T>(true, message, data);
  }

  /** ตอบกลับสำเร็จแบบไม่มีข้อมูล (เช่น การลบ) */
  static empty(message = 'Success'): ServiceResponse<null> {
    return new ServiceResponse<null>(true, message, null);
  }

  /** ตอบกลับกรณีเกิดข้อผิดพลาด (ปกติ `HttpExceptionFilter` จะเรียกให้เอง) */
  static fail<T = null>(message: string, data: T | null = null): ServiceResponse<T> {
    return new ServiceResponse<T>(false, message, data);
  }
}
