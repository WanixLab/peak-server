import { SetMetadata } from '@nestjs/common';

export const RESPONSE_MESSAGE_KEY = 'response_message';

/**
 * กำหนดข้อความ (message) ให้กับ response ของ handler
 *
 * @example
 * @ResponseMessage('ดึงรายชื่อสมาชิกสำเร็จ')
 * @Get()
 * findAll() { ... }
 */
export const ResponseMessage = (message: string) =>
  SetMetadata(RESPONSE_MESSAGE_KEY, message);
