import { Prisma } from '@prisma/client';

type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

/** คะแนนของ criteria 1 ข้อ (ใช้ได้ทั้งของผู้ประเมินคนเดียวและค่าเฉลี่ยของทุกคน) */
export interface CriterionScore {
  raw: Decimal;
  max: Decimal;
  /** น้ำหนักของ criteria เป็น % (rubric แบบ weighted_* รวมกันต้องได้ 100) */
  weight: Decimal;
}

export interface ScoreTotal {
  total: Decimal;
  max: Decimal;
  percent: Decimal | null;
}

const ZERO = new Decimal(0);
const HUNDRED = new Decimal(100);

const sum = (values: Decimal[]) =>
  values.reduce((acc, value) => acc.plus(value), ZERO);

/** คะแนนถ่วงน้ำหนักของ criteria 1 ข้อ = raw / max x weight (หน่วยเป็น % ของทั้งชุด) */
export function weightedScoreOf(item: CriterionScore): Decimal | null {
  return item.max.gt(0) ? item.raw.div(item.max).times(item.weight) : null;
}

/**
 * รวมคะแนนหลาย criteria ตาม rubrics.formula_type
 *  - sum              : Σraw / Σmax
 *  - average          : เฉลี่ย raw / เฉลี่ย max
 *  - weighted_sum     : Σ(raw/max x w)  เทียบกับ  Σw
 *  - weighted_average : Σ(raw/max x w) / Σw x 100  เทียบกับ  100
 * แบบ weighted แปลงแต่ละข้อเป็นสัดส่วนของคะแนนเต็มข้อนั้นก่อนถ่วง weight
 * ข้อที่เต็มต่างกัน (เช่น 5 กับ 10) จึงมีน้ำหนักตาม weight ที่ตั้งไว้จริง
 * weighted_sum กับ weighted_average ได้ร้อยละเท่ากันเสมอ ต่างกันแค่สเกลของคะแนนรวม
 * (เมื่อได้ครบทุก criteria Σw = 100 สองแบบจะได้คะแนนเท่ากันด้วย)
 */
export function totalOf(
  formulaType: string,
  items: CriterionScore[],
): ScoreTotal | null {
  if (items.length === 0) return null;

  let total: Decimal;
  let max: Decimal;
  switch (formulaType) {
    case 'average': {
      const n = new Decimal(items.length);
      total = sum(items.map((i) => i.raw)).div(n);
      max = sum(items.map((i) => i.max)).div(n);
      break;
    }
    case 'weighted_sum':
    case 'weighted_average': {
      const scored = items.filter((i) => i.max.gt(0));
      const weights = sum(scored.map((i) => i.weight));
      if (weights.lte(0)) return null;
      const earned = sum(scored.map((i) => weightedScoreOf(i)!));
      if (formulaType === 'weighted_sum') {
        total = earned;
        max = weights;
      } else {
        total = earned.div(weights).times(HUNDRED);
        max = HUNDRED;
      }
      break;
    }
    case 'sum':
    default:
      total = sum(items.map((i) => i.raw));
      max = sum(items.map((i) => i.max));
      break;
  }

  return {
    total,
    max,
    percent: max.gt(0) ? total.div(max).times(HUNDRED) : null,
  };
}

/**
 * ผ่านเมื่อคะแนนร้อยละ >= pass_threshold (pass_threshold เป็น % 0–100)
 * ไม่ได้ตั้งเกณฑ์ หรือคิดร้อยละไม่ได้ (คะแนนเต็ม 0) = null
 */
export function isPassed(
  percent: Decimal | null,
  passThreshold: Decimal | null,
): boolean | null {
  if (passThreshold == null || percent == null) return null;
  return percent.gte(passThreshold);
}

/** ปัดเป็นทศนิยม 2 ตำแหน่งตามคอลัมน์ Decimal(10,2) / Decimal(5,2) */
export function round2(value: Decimal): Decimal;
export function round2(value: Decimal | null): Decimal | null;
export function round2(value: Decimal | null): Decimal | null {
  return value == null ? null : value.toDecimalPlaces(2);
}
