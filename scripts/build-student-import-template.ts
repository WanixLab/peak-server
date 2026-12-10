import { writeFileSync } from 'fs';
import { resolve } from 'path';
import { buildStudentImportTemplate } from '../src/modules/academic-data/student/student-import-template';

/** สร้างไฟล์ฐานเทมเพลตนำเข้านักศึกษา — ค่าเริ่มต้นเขียนลง peak-client/public/templates */
const target = resolve(
  process.argv[2] ??
    '../peak-client/public/templates/student-import-template.xlsx',
);
void buildStudentImportTemplate().then((buffer) => {
  writeFileSync(target, buffer);
  console.log(`Wrote ${target}`);
});
