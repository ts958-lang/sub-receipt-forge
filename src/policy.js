/**
 * src/policy.js - expense-policy engine for per-person sub-receipts.
 *
 * Pure functions, integer cents only, no DOM. It sits on top of the numbers
 * src/math.js already produces and never changes how the split is computed.
 *
 * Input per person (all integer cents):
 *   { name, foodCents, alcoholCents, taxCents, tipCents,
 *     alcoholTaxCents?, alcoholTipCents? }
 *
 *   foodCents / alcoholCents  the person's item shares BEFORE tax and tip
 *   taxCents / tipCents       the person's full shares (alcohol's part included)
 *   alcoholTaxCents / alcoholTipCents
 *                             optional. If math.js already allocates alcohol's
 *                             share of tax and tip, pass those so the numbers
 *                             match to the cent. Otherwise they are derived
 *                             proportionally from alcohol's share of the subtotal.
 *
 * Output per person: status ('compliant' | 'adjusted' | 'non_compliant'),
 * the amounts (total, excluded, reimbursable, claimable) and a list of findings.
 */

export const ALCOHOL_MODES = ['exclude', 'allow', 'block'];

/**
 * Illustrative presets. Real organizations will have their own numbers; pass a
 * custom rules object with the same shape to override any of them.
 *
 *   alcohol            'exclude' = remove it from the claim (default)
 *                      'allow'   = reimburse it
 *                      'block'   = remove it AND flag an error (dry policy)
 *   maxPerPersonCents  cap on the reimbursable total per person, or null
 *   maxTipBasisPoints  cap on tip as % of pre-tax reimbursable amount
 *                      (2000 = 20.00%), or null
 *   requiredFields     keys that must be present in the `meta` argument
 */
export const PRESETS = Object.freeze({
  lenient: {
    label: 'Lenient',
    alcohol: 'exclude',
    maxPerPersonCents: null,
    maxTipBasisPoints: null,
    requiredFields: [],
  },
  standard: {
    label: 'Standard',
    alcohol: 'exclude',
    maxPerPersonCents: 7500,
    maxTipBasisPoints: 2000,
    requiredFields: [],
  },
  strict: {
    label: 'Strict',
    alcohol: 'block',
    maxPerPersonCents: 5000,
    maxTipBasisPoints: 1800,
    requiredFields: ['businessPurpose', 'attendees'],
  },
});

const DEFAULT_RULES = Object.freeze({
  label: 'Custom',
  alcohol: 'exclude',
  maxPerPersonCents: null,
  maxTipBasisPoints: null,
  requiredFields: [],
});

const FIELD_LABELS = {
  businessPurpose: 'business purpose',
  attendees: 'attendee list',
  date: 'date',
  merchant: 'merchant',
  eventName: 'event name',
};

const STATUS_TEXT = {
  compliant: 'COMPLIANT',
  adjusted: 'ADJUSTED TO POLICY',
  non_compliant: 'NOT COMPLIANT',
};

/* ---------- small integer helpers ---------- */

const isCents = (v) => Number.isInteger(v) && v >= 0;

/** round-half-up of (a * b / c) using integers only. Returns 0 if c is 0. */
const divRound = (a, b, c) => (c === 0 ? 0 : Math.floor((2 * a * b + c) / (2 * c)));

/** Display only: 12345 -> "$123.45" */
export const formatCents = (cents) =>
  `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

/** Display only: 2000 basis points -> "20.0%" */
const formatBasisPoints = (bp) => {
  const tenths = divRound(bp, 1, 10);
  return `${Math.floor(tenths / 10)}.${tenths % 10}%`;
};

const isMissing = (v) =>
  v === undefined ||
  v === null ||
  (typeof v === 'string' && v.trim() === '') ||
  (Array.isArray(v) && v.length === 0);

/* ---------- rules ---------- */

/** Accepts a preset name ('standard') or a rules object; returns a validated copy. */
export function normalizeRules(input = 'standard') {
  let base = input;
  if (typeof input === 'string') {
    base = PRESETS[input];
    if (!base) {
      throw new Error(
        `Unknown policy preset "${input}". Options: ${Object.keys(PRESETS).join(', ')}`,
      );
    }
  }
  const rules = {
    ...DEFAULT_RULES,
    ...base,
    requiredFields: [...(base?.requiredFields ?? [])],
  };
  if (!ALCOHOL_MODES.includes(rules.alcohol)) {
    throw new Error(`rules.alcohol must be one of ${ALCOHOL_MODES.join(', ')}`);
  }
  for (const key of ['maxPerPersonCents', 'maxTipBasisPoints']) {
    if (rules[key] !== null && !isCents(rules[key])) {
      throw new Error(`rules.${key} must be null or a non-negative integer`);
    }
  }
  return rules;
}

/* ---------- evaluation ---------- */

/**
 * Check one person's sub-receipt against a policy.
 * @param {object} person  see file header
 * @param {string|object} rulesInput  preset name or rules object
 * @param {object} meta  optional receipt-level info: { businessPurpose, attendees, date, merchant, ... }
 */
export function evaluatePerson(person, rulesInput = 'standard', meta = {}) {
  const rules = normalizeRules(rulesInput);
  const name = person.name ?? 'Unnamed';

  for (const key of ['foodCents', 'alcoholCents', 'taxCents', 'tipCents']) {
    if (!isCents(person[key])) {
      throw new TypeError(`${name}: ${key} must be a non-negative integer number of cents (got ${person[key]})`);
    }
  }
  const { foodCents, alcoholCents, taxCents, tipCents } = person;
  const subtotalCents = foodCents + alcoholCents;

  const alcoholTaxCents = person.alcoholTaxCents ?? divRound(taxCents, alcoholCents, subtotalCents);
  const alcoholTipCents = person.alcoholTipCents ?? divRound(tipCents, alcoholCents, subtotalCents);
  if (!isCents(alcoholTaxCents) || alcoholTaxCents > taxCents) {
    throw new RangeError(`${name}: alcoholTaxCents must be between 0 and taxCents`);
  }
  if (!isCents(alcoholTipCents) || alcoholTipCents > tipCents) {
    throw new RangeError(`${name}: alcoholTipCents must be between 0 and tipCents`);
  }

  const totalCents = subtotalCents + taxCents + tipCents;
  const alcoholTotalCents = alcoholCents + alcoholTaxCents + alcoholTipCents;
  const excludesAlcohol = rules.alcohol !== 'allow';
  const excludedCents = excludesAlcohol ? alcoholTotalCents : 0;
  const reimbursableCents = totalCents - excludedCents;

  const findings = [];
  const add = (code, severity, message, excessCents = 0) =>
    findings.push({ code, severity, message, excessCents });

  // 1. Alcohol
  if (excludedCents > 0) {
    add(
      'alcohol_excluded',
      'info',
      `Alcohol excluded: ${formatCents(excludedCents)} (items plus their share of tax and tip).`,
    );
  }
  if (rules.alcohol === 'block' && alcoholCents > 0) {
    add(
      'alcohol_not_allowed',
      'error',
      'Policy does not allow alcohol on this receipt. Remove it from the claim before submitting.',
      alcoholTotalCents,
    );
  }

  // 2. Tip cap, measured on the reimbursable part only
  let claimableCents = reimbursableCents;
  const reimbursableSubtotal = subtotalCents - (excludesAlcohol ? alcoholCents : 0);
  const reimbursableTip = tipCents - (excludesAlcohol ? alcoholTipCents : 0);
  if (rules.maxTipBasisPoints !== null && reimbursableSubtotal > 0) {
    const allowedTip = divRound(reimbursableSubtotal, rules.maxTipBasisPoints, 10000);
    if (reimbursableTip > allowedTip) {
      const excess = reimbursableTip - allowedTip;
      const actualBp = divRound(reimbursableTip, 10000, reimbursableSubtotal);
      add(
        'tip_over_cap',
        'warning',
        `Tip is ${formatBasisPoints(actualBp)} of the pre-tax amount; policy allows ${formatBasisPoints(rules.maxTipBasisPoints)}. ${formatCents(excess)} is not claimable.`,
        excess,
      );
      claimableCents -= excess;
    }
  }

  // 3. Per-person cap
  if (rules.maxPerPersonCents !== null && claimableCents > rules.maxPerPersonCents) {
    const excess = claimableCents - rules.maxPerPersonCents;
    add(
      'meal_over_cap',
      'warning',
      `Claim of ${formatCents(claimableCents)} exceeds the ${formatCents(rules.maxPerPersonCents)} per-person limit. Claim is capped at ${formatCents(rules.maxPerPersonCents)}.`,
      excess,
    );
    claimableCents = rules.maxPerPersonCents;
  }

  // 4. Required receipt-level fields
  for (const field of rules.requiredFields) {
    if (isMissing(meta?.[field])) {
      add('missing_field', 'error', `Missing required field: ${FIELD_LABELS[field] ?? field}.`);
    }
  }

  const hasError = findings.some((f) => f.severity === 'error');
  const hasWarning = findings.some((f) => f.severity === 'warning');
  const status = hasError ? 'non_compliant' : hasWarning ? 'adjusted' : 'compliant';

  return {
    name,
    ruleLabel: rules.label,
    status,
    canSubmit: !hasError,
    totalCents,
    excludedCents,
    reimbursableCents,
    claimableCents,
    findings,
  };
}

/**
 * Evaluate everyone at the table. Returns per-person results plus a summary.
 */
export function evaluateGroup(people, rulesInput = 'standard', meta = {}) {
  const rules = normalizeRules(rulesInput);
  const results = people.map((p) => evaluatePerson(p, rules, meta));
  const summary = results.reduce(
    (acc, r) => {
      acc.totalCents += r.totalCents;
      acc.excludedCents += r.excludedCents;
      acc.claimableCents += r.claimableCents;
      acc.counts[r.status] += 1;
      return acc;
    },
    {
      totalCents: 0,
      excludedCents: 0,
      claimableCents: 0,
      counts: { compliant: 0, adjusted: 0, non_compliant: 0 },
    },
  );
  return { rules, results, summary };
}

/**
 * Plain-text lines for the PDF footer. Uses only ASCII so jsPDF's built-in
 * fonts render it correctly.
 */
export function describeForPdf(result) {
  const lines = [`Policy: ${result.ruleLabel} - ${STATUS_TEXT[result.status]}`];
  for (const f of result.findings) lines.push(`- ${f.message}`);
  lines.push(`Claimable amount: ${formatCents(result.claimableCents)}`);
  return lines;
}
