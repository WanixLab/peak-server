import { Type, applyDecorators } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, getSchemaPath } from '@nestjs/swagger';
import { ServiceResponse } from '../dto/service-response.dto';

interface ApiServiceResponseOptions {
  /** คืนค่าเป็น array ของ model หรือไม่ */
  isArray?: boolean;
  description?: string;
}

/**
 * ประกาศให้ Swagger รู้ว่า endpoint ตอบกลับเป็น `ServiceResponse<Model>`
 * (แก้ปัญหา generic ที่ @nestjs/swagger มองไม่เห็นเอง)
 *
 * @example
 * @ApiServiceResponse(UserModel, { isArray: true })
 * @Get()
 * findAll() { ... }
 */
export const ApiServiceResponse = <TModel extends Type<unknown>>(
  model: TModel,
  options: ApiServiceResponseOptions = {},
) => {
  const dataSchema = options.isArray
    ? { type: 'array', items: { $ref: getSchemaPath(model) } }
    : { $ref: getSchemaPath(model) };

  return applyDecorators(
    ApiExtraModels(ServiceResponse, model),
    ApiOkResponse({
      description: options.description,
      schema: {
        allOf: [
          { $ref: getSchemaPath(ServiceResponse) },
          { properties: { data: dataSchema } },
        ],
      },
    }),
  );
};
