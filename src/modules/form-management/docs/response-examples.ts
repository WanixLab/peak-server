import { ApiResponse } from '@nestjs/swagger';

const timestamp = '2026-08-23 10:30:00';

function success<T>(data: T, message: string) {
  return { success: true, message, timestamp, data };
}

export function ApiFormResponseExample(
  example: unknown,
  status = 200,
  description?: string,
) {
  return ApiResponse({
    status,
    description,
    schema: { example },
  });
}

const auditFields = {
  is_active: true,
  created_by: 'admin',
  created_at: '2026-08-23T10:00:00.000Z',
  updated_by: null,
  updated_at: null,
};

export const FORM_RESPONSE_EXAMPLES = {
  metadata: success(
    {
      field_types: [
        'text',
        'textarea',
        'number',
        'date',
        'datetime',
        'radio',
        'checkbox',
        'dropdown',
        'yes_no',
      ],
      validation_types: [
        'min_length',
        'max_length',
        'min',
        'max',
        'regex',
        'email',
      ],
      scoring_types: ['numeric', 'option', 'manual'],
      condition_operators: [
        'equals',
        'not_equals',
        'greater_than',
        'contains',
        'is_empty',
      ],
      condition_actions: ['show', 'hide', 'enable', 'disable'],
    },
    'Success',
  ),

  categories: success(
    [
      {
        id: '5cebe2c0-76ad-42ff-84ec-7e2aa7233521',
        name: 'แบบประเมินการสอน',
        description: 'แบบประเมินคุณภาพการจัดการเรียนการสอน',
        ...auditFields,
      },
    ],
    'Form categories retrieved successfully',
  ),

  category: success(
    {
      id: '5cebe2c0-76ad-42ff-84ec-7e2aa7233521',
      name: 'แบบประเมินการสอน',
      description: 'แบบประเมินคุณภาพการจัดการเรียนการสอน',
      ...auditFields,
    },
    'Form category created successfully',
  ),

  tags: success(
    [
      {
        id: 'c194e44f-f30a-4ea3-a867-a8c1419da628',
        name: 'ประจำภาคเรียน',
        description: 'ใช้กับแบบประเมินที่ทำทุกภาคเรียน',
        ...auditFields,
      },
    ],
    'Form tags retrieved successfully',
  ),

  tag: success(
    {
      id: 'c194e44f-f30a-4ea3-a867-a8c1419da628',
      name: 'ประจำภาคเรียน',
      description: 'ใช้กับแบบประเมินที่ทำทุกภาคเรียน',
      ...auditFields,
    },
    'Form tag created successfully',
  ),

  forms: success(
    {
      items: [
        {
          id: '378fd911-29db-45dc-8fc5-e1569512a1c1',
          status_id: '13c59bec-5104-494f-9485-bd1c51bf4140',
          department_id: 'b47f13c9-95af-4704-a0e2-17dd5e89d032',
          form_category_id: '5cebe2c0-76ad-42ff-84ec-7e2aa7233521',
          code: 'TEACHING-001',
          name: 'แบบประเมินการสอน',
          description: 'สำหรับนักศึกษาประเมินผู้สอน',
          is_template: false,
          is_private: true,
          statuses: {
            id: '13c59bec-5104-494f-9485-bd1c51bf4140',
            code: 'DRAFT',
            name: 'Draft',
          },
          departments: {
            id: 'b47f13c9-95af-4704-a0e2-17dd5e89d032',
            code: 'CPE',
            name: 'วิศวกรรมคอมพิวเตอร์',
          },
          form_categories: {
            id: '5cebe2c0-76ad-42ff-84ec-7e2aa7233521',
            name: 'แบบประเมินการสอน',
          },
          tags: [
            {
              id: 'c194e44f-f30a-4ea3-a867-a8c1419da628',
              name: 'ประจำภาคเรียน',
              description: 'ใช้กับแบบประเมินที่ทำทุกภาคเรียน',
            },
          ],
          versions: [
            {
              id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
              status_id: '13c59bec-5104-494f-9485-bd1c51bf4140',
              version_no: 1,
              name: 'ฉบับร่างครั้งที่ 1',
              description: null,
              published_at: null,
              created_at: '2026-08-23T10:00:00.000Z',
            },
          ],
          ...auditFields,
        },
      ],
      total_count: 1,
    },
    'Forms retrieved successfully',
  ),

  form: success(
    {
      id: '378fd911-29db-45dc-8fc5-e1569512a1c1',
      status_id: '13c59bec-5104-494f-9485-bd1c51bf4140',
      department_id: 'b47f13c9-95af-4704-a0e2-17dd5e89d032',
      form_category_id: '5cebe2c0-76ad-42ff-84ec-7e2aa7233521',
      code: 'TEACHING-001',
      name: 'แบบประเมินการสอน',
      description: 'สำหรับนักศึกษาประเมินผู้สอน',
      is_template: false,
      is_private: true,
      tags: [
        {
          id: 'c194e44f-f30a-4ea3-a867-a8c1419da628',
          name: 'ประจำภาคเรียน',
          description: 'ใช้กับแบบประเมินที่ทำทุกภาคเรียน',
        },
      ],
      versions: [
        {
          id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
          version_no: 1,
          name: 'ฉบับร่างครั้งที่ 1',
          published_at: null,
        },
      ],
      ...auditFields,
    },
    'Form retrieved successfully',
  ),

  versions: success(
    [
      {
        id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
        form_id: '378fd911-29db-45dc-8fc5-e1569512a1c1',
        status_id: '13c59bec-5104-494f-9485-bd1c51bf4140',
        version_no: 1,
        name: 'ฉบับร่างครั้งที่ 1',
        description: null,
        published_at: null,
        statuses: {
          id: '13c59bec-5104-494f-9485-bd1c51bf4140',
          code: 'DRAFT',
          name: 'Draft',
        },
        ...auditFields,
      },
    ],
    'Form versions retrieved successfully',
  ),

  version: success(
    {
      id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
      status_id: '13c59bec-5104-494f-9485-bd1c51bf4140',
      form_id: '378fd911-29db-45dc-8fc5-e1569512a1c1',
      version_no: 1,
      name: 'ฉบับร่างครั้งที่ 1',
      description: null,
      published_at: null,
      forms: {
        id: '378fd911-29db-45dc-8fc5-e1569512a1c1',
        code: 'TEACHING-001',
        name: 'แบบประเมินการสอน',
        is_template: false,
        is_private: true,
      },
      statuses: {
        id: '13c59bec-5104-494f-9485-bd1c51bf4140',
        code: 'DRAFT',
        name: 'Draft',
      },
      form_sections: [
        {
          id: '99062bf6-eabd-47e5-84d0-d4aef14d7d99',
          form_version_id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
          label: 'คุณภาพการสอน',
          description: 'ประเมินภาพรวมของผู้สอน',
          sort_order: 1,
          form_fields: [
            {
              id: '1a3b9c5d-8502-451a-a6a4-c008367483d3',
              form_section_id: '99062bf6-eabd-47e5-84d0-d4aef14d7d99',
              field_code: 'TEACHING_QUALITY',
              field_type: 'radio',
              label: 'ผู้สอนอธิบายเนื้อหาได้ชัดเจน',
              description: null,
              placeholder: null,
              default_value: null,
              is_required: true,
              is_read_only: false,
              sort_order: 1,
              form_field_validations: [],
              form_field_scoring: {
                id: 'ddad77f0-b131-41bf-b7cc-254dd91d109f',
                scoring_type: 'option',
                min_score: '1.00',
                max_score: '5.00',
                weight: '100.00',
                can_use_decimal: false,
              },
              form_field_options: [
                {
                  id: '29f10632-0a79-4b0f-b33e-6597762f7648',
                  option_code: 'EXCELLENT',
                  label: 'ดีมาก',
                  value: '5',
                  score: '5.00',
                  sort_order: 1,
                },
              ],
              form_field_conditions_form_field_conditions_source_field_idToform_fields:
                [],
              ...auditFields,
            },
          ],
          ...auditFields,
        },
      ],
      rubrics: [],
      ...auditFields,
    },
    'Form version schema retrieved successfully',
  ),

  readiness: success(
    {
      form_version_id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
      is_ready: true,
      published_at: null,
      issues: [],
    },
    'Form version is ready for publish and assignment',
  ),

  section: success(
    {
      id: '99062bf6-eabd-47e5-84d0-d4aef14d7d99',
      form_version_id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
      label: 'คุณภาพการสอน',
      description: 'ประเมินภาพรวมของผู้สอน',
      sort_order: 1,
      ...auditFields,
    },
    'Form section created successfully',
  ),

  field: success(
    {
      id: '1a3b9c5d-8502-451a-a6a4-c008367483d3',
      form_section_id: '99062bf6-eabd-47e5-84d0-d4aef14d7d99',
      field_code: 'TEACHING_QUALITY',
      field_type: 'radio',
      label: 'ผู้สอนอธิบายเนื้อหาได้ชัดเจน',
      description: null,
      placeholder: null,
      default_value: null,
      is_required: true,
      is_read_only: false,
      sort_order: 1,
      ...auditFields,
    },
    'Form field created successfully',
  ),

  validation: success(
    {
      id: '64219941-74d5-4f71-acd4-61d10c37bc21',
      field_id: '1a3b9c5d-8502-451a-a6a4-c008367483d3',
      validation_type: 'max_length',
      value_text: null,
      value_number: '500.0000',
      error_message: 'กรอกได้ไม่เกิน 500 ตัวอักษร',
      ...auditFields,
    },
    'Field validation created successfully',
  ),

  scoring: success(
    {
      id: 'ddad77f0-b131-41bf-b7cc-254dd91d109f',
      field_id: '1a3b9c5d-8502-451a-a6a4-c008367483d3',
      scoring_type: 'option',
      min_score: '1.00',
      max_score: '5.00',
      weight: '100.00',
      can_use_decimal: false,
      ...auditFields,
    },
    'Field scoring saved successfully',
  ),

  option: success(
    {
      id: '29f10632-0a79-4b0f-b33e-6597762f7648',
      field_id: '1a3b9c5d-8502-451a-a6a4-c008367483d3',
      option_code: 'EXCELLENT',
      label: 'ดีมาก',
      value: '5',
      score: '5.00',
      sort_order: 1,
      ...auditFields,
    },
    'Field option created successfully',
  ),

  condition: success(
    {
      id: '481e70c4-70aa-43d8-bf5a-b1dfa62c7dc3',
      source_field_id: '1a3b9c5d-8502-451a-a6a4-c008367483d3',
      target_field_id: 'af8ce833-b815-4457-9198-7d5937875c68',
      operator: 'equals',
      compare_value: '5',
      action_type: 'show',
      sort_order: 1,
      ...auditFields,
    },
    'Field condition created successfully',
  ),

  deleted: success(null, 'Deleted successfully'),
} as const;

export const RUBRIC_RESPONSE_EXAMPLES = {
  metadata: success(
    {
      formula_types: ['sum', 'average', 'weighted_sum', 'weighted_average'],
      scoring_modes: ['FIELD', 'LEVEL'],
    },
    'Success',
  ),

  list: success(
    [
      {
        id: 'c32f40d2-ac41-4b18-9e31-1b1f8823a4c7',
        form_version_id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
        name: 'เกณฑ์ประเมินคุณภาพการสอน',
        formula_type: 'weighted_average',
        scoring_mode: 'FIELD',
        pass_threshold: '60.00',
        rubric_criteria: [],
        ...auditFields,
      },
    ],
    'Rubrics retrieved successfully',
  ),

  rubric: success(
    {
      id: 'c32f40d2-ac41-4b18-9e31-1b1f8823a4c7',
      status_id: '13c59bec-5104-494f-9485-bd1c51bf4140',
      form_version_id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
      name: 'เกณฑ์ประเมินคุณภาพการสอน',
      description: 'สรุปคะแนนแบบถ่วงน้ำหนัก',
      formula_type: 'weighted_average',
      pass_threshold: '60.00',
      rubric_criteria: [
        {
          id: '25f50b91-662b-4770-8c4d-738a2b82c705',
          label: 'ความชัดเจนในการสอน',
          weight: '100.00',
          rubric_levels: [],
        },
      ],
      ...auditFields,
    },
    'Rubric retrieved successfully',
  ),

  criterion: success(
    {
      id: '25f50b91-662b-4770-8c4d-738a2b82c705',
      rubric_id: 'c32f40d2-ac41-4b18-9e31-1b1f8823a4c7',
      field_id: '1a3b9c5d-8502-451a-a6a4-c008367483d3',
      label: 'ความชัดเจนในการสอน',
      description: 'พิจารณาความเข้าใจง่ายของเนื้อหา',
      weight: '100.00',
      sort_order: 1,
      ...auditFields,
    },
    'Rubric criterion created successfully',
  ),

  level: success(
    {
      id: 'ae0749c9-a8d7-44f4-972f-d8e52bde150b',
      rubric_criteria_id: '25f50b91-662b-4770-8c4d-738a2b82c705',
      level_no: 5,
      score: '5.00',
      label: 'ดีมาก',
      description: 'อธิบายชัดเจนและมีตัวอย่างเหมาะสม',
      sort_order: 1,
      ...auditFields,
    },
    'Rubric level created successfully',
  ),
} as const;

export const TEMPLATE_RESPONSE_EXAMPLES = {
  list: success(
    {
      items: [
        {
          id: '53afe1d8-5800-4ee6-9f51-b60f06d9fcca',
          code: 'TPL-TEACHING',
          name: 'แม่แบบประเมินการสอน',
          is_template: true,
          is_private: false,
          tags: [],
          versions: [],
          ...auditFields,
        },
      ],
      total_count: 1,
    },
    'Forms retrieved successfully',
  ),

  detail: success(
    {
      id: '53afe1d8-5800-4ee6-9f51-b60f06d9fcca',
      code: 'TPL-TEACHING',
      name: 'แม่แบบประเมินการสอน',
      description: 'แม่แบบกลางสำหรับนำไปสร้างฟอร์มจริง',
      is_template: true,
      is_private: false,
      tags: [],
      versions: [
        {
          id: '9e83132c-e6a9-482a-8bbd-b6402046c100',
          version_no: 1,
          name: 'Template version 1',
          published_at: '2026-08-23T10:00:00.000Z',
        },
      ],
      ...auditFields,
    },
    'Form retrieved successfully',
  ),

  instantiated: success(
    {
      form: {
        id: '378fd911-29db-45dc-8fc5-e1569512a1c1',
        code: 'TEACHING-001',
        name: 'แบบประเมินการสอน ภาคเรียน 1/2569',
        is_template: false,
        is_private: true,
        tags: [],
        versions: [
          {
            id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
            version_no: 1,
            name: 'ฉบับร่างครั้งที่ 1',
            published_at: null,
          },
        ],
        ...auditFields,
      },
      version: {
        id: '9882ca0d-1533-4693-8f13-423cc36f32ab',
        version_no: 1,
        name: 'ฉบับร่างครั้งที่ 1',
        form_sections: [],
        rubrics: [],
        ...auditFields,
      },
    },
    'Form created from template successfully',
  ),
} as const;
