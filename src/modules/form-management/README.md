# Form Management API

ทุก endpoint อยู่ใต้ `/api`, ใช้ Bearer token และทำ soft delete ผ่าน `is_active`.
Swagger/Scalar แสดงตัวอย่าง success response ของทุก endpoint จาก
`docs/response-examples.ts`.

## Lifecycle

1. สร้าง category/tag ตามต้องการ
2. สร้าง form และเลือกสร้าง version แรกพร้อมกันได้
3. ตั้งค่า version ผ่าน Section → Field → Validation / Scoring / Option / Condition
4. ตั้งค่า Rubric → Criterion → Level
5. ตรวจ `GET /form-builder/versions/:id/readiness`
6. Publish ผ่าน `POST /form-builder/versions/:id/publish`
7. Assignment ในอนาคตใช้งาน `form_version_id` และอ่าน snapshot จาก
   `GET /form-builder/versions/:id`

Version ที่ publish แล้วหรือมี active assignment จะถูกล็อก หากต้องแก้ให้สร้าง version ใหม่โดยส่ง
`source_version_id` ไปที่ `POST /form-builder/forms/:formId/versions`.

## Endpoint groups

### Form Builder

- `GET /form-builder/metadata`
- CRUD category: `/form-builder/categories`
- CRUD tag: `/form-builder/tags`
- CRUD และ filter form: `/form-builder/forms`
- Replace tags: `PUT /form-builder/forms/:id/tags`
- List/create version: `/form-builder/forms/:formId/versions`
- Full schema/update/delete: `/form-builder/versions/:id`
- Readiness: `GET /form-builder/versions/:id/readiness`
- Publish: `POST /form-builder/versions/:id/publish`
- Create section: `POST /form-builder/versions/:versionId/sections`
- Update/delete section: `/form-builder/sections/:id`
- Create field: `POST /form-builder/sections/:sectionId/fields`
- Update/delete field: `/form-builder/fields/:id`
- Validation: `/form-builder/fields/:fieldId/validations`, `/form-builder/validations/:id`
- Scoring: `/form-builder/fields/:fieldId/scoring`
- Option: `/form-builder/fields/:fieldId/options`, `/form-builder/options/:id`
- Condition: `/form-builder/fields/:sourceFieldId/conditions`, `/form-builder/conditions/:id`

### Scoring Rubric

- Formula metadata: `GET /scoring-rubric/metadata`
- List/create: `/scoring-rubric/versions/:versionId/rubrics`
- Get/update/delete: `/scoring-rubric/rubrics/:id`
- Criterion: `/scoring-rubric/rubrics/:rubricId/criteria`, `/scoring-rubric/criteria/:id`
- Level: `/scoring-rubric/criteria/:criterionId/levels`, `/scoring-rubric/levels/:id`

### Template Library

- List: `GET /template-library`
- Detail: `GET /template-library/:id`
- Clone เป็น form จริงพร้อม draft version: `POST /template-library/:id/instantiate`

โมดูลนี้ยังไม่สร้างหรือแก้ข้อมูลในตาราง `evaluation_assignments` และตารางลูกของ assignment.
