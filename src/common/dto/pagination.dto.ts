import { Type as NestType, applyDecorators } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ServiceResponse } from '../../response';

/**
 * query params มาตรฐานสำหรับ endpoint ที่ทำ server-side pagination
 * (ให้แต่ละ endpoint extend แล้วเพิ่ม filter เฉพาะของตัวเองได้)
 */
export class PaginationQueryDto {
  @ApiPropertyOptional({
    default: 0,
    minimum: 0,
    description: 'เลขหน้า (เริ่มที่ 0)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  page: number = 0;

  @ApiPropertyOptional({
    default: 25,
    minimum: 1,
    maximum: 200,
    description: 'จำนวนรายการต่อหน้า',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  page_size: number = 25;

  @ApiPropertyOptional({
    description: 'คำค้นหา (ค้นในฟิลด์ที่ endpoint นั้นกำหนด)',
  })
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({ description: 'ฟิลด์ที่ใช้ sort (ขึ้นกับ endpoint)' })
  @IsOptional()
  @IsString()
  sort_field?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sort_dir: 'asc' | 'desc' = 'asc';
}

/**
 * ผลลัพธ์แบบแบ่งหน้า — ใช้เป็น generic mixin เพราะ TypeScript generic เดี่ยว ๆ
 * ไม่มี runtime type ให้ Swagger อ่าน ต้อง gen class จริงผ่านฟังก์ชันนี้
 *
 * @example
 * export class PagedGroupPermission extends PagedResult(GroupPermissionModel) {}
 */
export function PagedResult<T>(ItemClass: NestType<T>) {
  class PagedResultClass {
    @ApiProperty({ type: ItemClass, isArray: true })
    items!: T[];

    @ApiProperty({ description: 'จำนวนรายการทั้งหมด (ไม่ใช่แค่หน้านี้)' })
    total_count!: number;
  }
  return PagedResultClass;
}

/**
 * ประกาศให้ Swagger รู้ว่า endpoint ตอบกลับเป็น `ServiceResponse<PagedResult<Model>>`
 *
 * @example
 * @ApiPaginatedResponse(GroupPermissionModel)
 * @Get()
 * findAll() { ... }
 */
export const ApiPaginatedResponse = <TModel extends NestType<unknown>>(
  model: TModel,
  description?: string,
) => {
  const pagedSchema = {
    type: 'object',
    properties: {
      items: { type: 'array', items: { $ref: getSchemaPath(model) } },
      total_count: { type: 'number' },
    },
  };

  return applyDecorators(
    ApiExtraModels(ServiceResponse, model),
    ApiOkResponse({
      description,
      schema: {
        allOf: [
          { $ref: getSchemaPath(ServiceResponse) },
          { properties: { data: pagedSchema } },
        ],
      },
    }),
  );
};
