/**
 * Conditional logic of a form (form_field_conditions), evaluated on the server
 * the same way the client does (peak-client conditionalLogic.ts), so scoring
 * skips fields the evaluator could not see or fill in.
 */

export interface ConditionFieldInput {
  id: string;
  is_read_only: boolean;
}

export interface ConditionRuleInput {
  source_field_id: string;
  target_field_id: string;
  operator: string;
  compare_value: string | null;
  action_type: string;
}

/** Answer as the client sees it: text, number, boolean, or option values. */
export type ConditionAnswer = string | number | boolean | string[] | undefined;

const isEmpty = (value: ConditionAnswer) =>
  value == null || value === '' || (Array.isArray(value) && !value.length);

const plainText = (value: string) =>
  /<[a-z][\s\S]*>/i.test(value)
    ? value
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|li|h[1-6]|blockquote|pre|div|tr|td|th)>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
    : value;

export function matchesCondition(
  rule: Pick<ConditionRuleInput, 'operator' | 'compare_value'>,
  value: ConditionAnswer,
): boolean {
  if (rule.operator === 'is_empty') return isEmpty(value);
  if (rule.operator === 'is_not_empty') return !isEmpty(value);
  if (isEmpty(value)) return false;
  const compare = rule.compare_value ?? '';
  const equal = Array.isArray(value)
    ? value.some((item) => item === compare)
    : String(value) === compare;
  const contains = Array.isArray(value)
    ? equal
    : (typeof value === 'string' ? plainText(value) : String(value)).includes(
        compare,
      );
  switch (rule.operator) {
    case 'equals':
      return equal;
    case 'not_equals':
      return !equal;
    case 'contains':
      return contains;
    case 'not_contains':
      return !contains;
    default: {
      if (
        Array.isArray(value) ||
        typeof value === 'boolean' ||
        !compare.trim()
      ) {
        return false;
      }
      const a = Number(value);
      const b = Number(compare);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
      switch (rule.operator) {
        case 'greater_than':
          return a > b;
        case 'greater_than_or_equal':
          return a >= b;
        case 'less_than':
          return a < b;
        case 'less_than_or_equal':
          return a <= b;
        default:
          return false;
      }
    }
  }
}

/**
 * Fields that are hidden or disabled for these answers. A hidden or disabled
 * source never triggers its rules; reference loops count as inactive.
 */
export function inactiveFieldIds(
  fields: ConditionFieldInput[],
  rules: ConditionRuleInput[],
  answers: Map<string, ConditionAnswer>,
): Set<string> {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const rulesOf = new Map<string, ConditionRuleInput[]>();
  for (const rule of rules) {
    const list = rulesOf.get(rule.target_field_id) ?? [];
    list.push(rule);
    rulesOf.set(rule.target_field_id, list);
  }

  const states = new Map<string, boolean>();
  const visiting = new Set<string>();
  const isActive = (id: string): boolean => {
    const cached = states.get(id);
    if (cached !== undefined) return cached;
    const field = byId.get(id);
    if (!field || visiting.has(id)) return false;
    visiting.add(id);
    const own = rulesOf.get(id) ?? [];
    const matches = (rule: ConditionRuleInput) =>
      byId.has(rule.source_field_id) &&
      isActive(rule.source_field_id) &&
      matchesCondition(rule, answers.get(rule.source_field_id));
    const of = (action: string) => own.filter((r) => r.action_type === action);
    const visible = of('show').every(matches) && !of('hide').some(matches);
    const enabled =
      !field.is_read_only &&
      of('enable').every(matches) &&
      !of('disable').some(matches);
    visiting.delete(id);
    states.set(id, visible && enabled);
    return visible && enabled;
  };

  return new Set(fields.filter((f) => !isActive(f.id)).map((f) => f.id));
}
