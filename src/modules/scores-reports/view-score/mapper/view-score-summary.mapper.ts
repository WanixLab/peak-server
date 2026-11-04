import {
  ViewScoreResultState,
  ViewScoreSummaryQueryDto,
} from '../dto/view-score-summary-query.dto';
import {
  CourseAverageModel,
  ScoreBandModel,
  ViewScoreItemModel,
  ViewScoreSummaryModel,
} from '../entity/view-score.model';

/** ช่วงคะแนน (%) ของกราฟการกระจาย — ปลายบนนับรวม (เช่น 59.999 ยังอยู่ช่วง 50–59) */
const SCORE_BANDS = [
  { label: '< 50', min: 0, max: 49.999 },
  { label: '50–59', min: 50, max: 59.999 },
  { label: '60–69', min: 60, max: 69.999 },
  { label: '70–79', min: 70, max: 79.999 },
  { label: '80–100', min: 80, max: 100 },
];

const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** คะแนน (%) ของผู้ถูกประเมิน — null เมื่อยังไม่มีคะแนน */
const scoreOf = (item: ViewScoreItemModel) =>
  item.result?.score_percent ?? null;

/** ผลลัพธ์ของผู้ถูกประเมิน — ตรงกับ resultStateFor ฝั่งหน้าเว็บ */
export function resultStateOf(item: ViewScoreItemModel): ViewScoreResultState {
  const submitted = item.evaluators.filter((e) => e.submitted_at).length;
  const total = item.evaluators.length;
  if (item.result?.is_passed === true) return 'PASSED';
  if (item.result?.is_passed === false) return 'FAILED';
  if (submitted > 0 && submitted === total) return 'COMPLETED';
  if (submitted > 0) return 'PARTIAL';
  return 'PENDING';
}

/** ตัวกรองชุดเดียวกับตารางหน้า score/view-scores */
export function filterViewScoreItems(
  items: ViewScoreItemModel[],
  query: ViewScoreSummaryQueryDto,
): ViewScoreItemModel[] {
  const search = query.search?.trim().toLocaleLowerCase('th');
  return items.filter((item) => {
    const { assignment, target } = item;
    const haystack =
      `${target.name} ${target.code} ${assignment.title} ${assignment.course.course_code} ${assignment.course.name}`.toLocaleLowerCase(
        'th',
      );
    return (
      (!search || haystack.includes(search)) &&
      (!query.faculty_id ||
        assignment.course.faculty.id === query.faculty_id) &&
      (!query.course_id || assignment.course.id === query.course_id) &&
      (!query.evaluation_type ||
        assignment.evaluation_type === query.evaluation_type) &&
      (!query.target_type || target.type === query.target_type) &&
      (!query.result_state || resultStateOf(item) === query.result_state)
    );
  });
}

function distributionOf(items: ViewScoreItemModel[], scored: number) {
  const bands = SCORE_BANDS.map((band) => ({
    ...band,
    courses: new Map<string, { course_name: string; count: number }>(),
    count: 0,
  }));
  for (const item of items) {
    const score = scoreOf(item);
    if (score == null) continue;
    const band = bands.find((b) => score >= b.min && score <= b.max);
    if (!band) continue;
    band.count += 1;
    const { course_code, name } = item.assignment.course;
    const course = band.courses.get(course_code) ?? {
      course_name: name,
      count: 0,
    };
    course.count += 1;
    band.courses.set(course_code, course);
  }
  return bands.map((band): ScoreBandModel => ({
    label: band.label,
    min: band.min,
    max: band.max === 100 ? 100 : Math.floor(band.max),
    count: band.count,
    share: scored ? Math.round((band.count / scored) * 1000) / 1000 : 0,
    courses: Array.from(band.courses, ([course_code, course]) => ({
      course_code,
      ...course,
    })).sort((a, b) => b.count - a.count),
  }));
}

function courseAveragesOf(items: ViewScoreItemModel[]): CourseAverageModel[] {
  const courses = new Map<
    string,
    { course_code: string; course_name: string; scores: number[] }
  >();
  for (const item of items) {
    const score = scoreOf(item);
    if (score == null) continue;
    const { id, course_code, name } = item.assignment.course;
    const course = courses.get(id) ?? {
      course_code,
      course_name: name,
      scores: [],
    };
    course.scores.push(score);
    courses.set(id, course);
  }
  return Array.from(courses, ([course_id, course]) => ({
    course_id,
    course_code: course.course_code,
    course_name: course.course_name,
    average: round1(mean(course.scores)),
    results: course.scores.length,
  })).sort((a, b) => b.average - a.average);
}

/** ตัวเลขสรุป + ข้อมูลกราฟของหน้า score/view-scores จากแถวที่ผ่านตัวกรองแล้ว */
export function toViewScoreSummary(
  items: ViewScoreItemModel[],
): ViewScoreSummaryModel {
  const scores = items.flatMap((item) => {
    const score = scoreOf(item);
    return score == null ? [] : [score];
  });
  const states = items.map(resultStateOf);
  const judged = items.filter((item) => item.result?.is_passed != null).length;
  const passed = states.filter((state) => state === 'PASSED').length;
  const evaluators = items.reduce(
    (sum, item) => sum + item.evaluators.length,
    0,
  );
  const submitted = items.reduce(
    (sum, item) => sum + item.evaluators.filter((e) => e.submitted_at).length,
    0,
  );

  const distribution = distributionOf(items, scores.length);
  const top = distribution.reduce<ScoreBandModel | null>(
    (best, band) => (band.count > (best?.count ?? 0) ? band : best),
    null,
  );

  return {
    total: items.length,
    scored: scores.length,
    average: scores.length ? round1(mean(scores)) : null,
    pass_rate: judged ? Math.round((passed / judged) * 100) : null,
    pending: states.filter((state) => state === 'PENDING').length,
    completion: evaluators ? Math.round((submitted / evaluators) * 100) : 0,
    distribution,
    top_band: top,
    course_averages: courseAveragesOf(items),
  };
}
