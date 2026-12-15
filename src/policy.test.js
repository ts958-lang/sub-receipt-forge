import { describe, it, expect } from 'vitest';
import {
  PRESETS,
  normalizeRules,
  evaluatePerson,
  evaluateGroup,
  describeForPdf,
  formatCents,
} from './policy.js';

const person = (overrides = {}) => ({
  name: 'Ava',
  foodCents: 2000,
  alcoholCents: 0,
  taxCents: 160,
  tipCents: 400,
  ...overrides,
});

describe('alcohol handling', () => {
  it('excludes alcohol plus its proportional share of tax and tip', () => {
    // subtotal 3000, alcohol 1000 -> alcohol tax 100 of 300, alcohol tip 200 of 600
    const r = evaluatePerson(
      person({ foodCents: 2000, alcoholCents: 1000, taxCents: 300, tipCents: 600 }),
      'standard',
    );
    expect(r.totalCents).toBe(3900);
    expect(r.excludedCents).toBe(1300);
    expect(r.reimbursableCents).toBe(2600);
    expect(r.claimableCents).toBe(2600);
    expect(r.status).toBe('compliant');
    expect(r.findings.map((f) => f.code)).toEqual(['alcohol_excluded']);
  });

  it('respects explicit alcoholTaxCents / alcoholTipCents from math.js', () => {
    const r = evaluatePerson(
      person({
        foodCents: 2000,
        alcoholCents: 1000,
        taxCents: 300,
        tipCents: 600,
        alcoholTaxCents: 101,
        alcoholTipCents: 199,
      }),
      'standard',
    );
    expect(r.excludedCents).toBe(1000 + 101 + 199);
  });

  it('reimburses alcohol when the policy allows it', () => {
    const r = evaluatePerson(
      person({ alcoholCents: 1000, taxCents: 240, tipCents: 600 }),
      { alcohol: 'allow' },
    );
    expect(r.excludedCents).toBe(0);
    expect(r.reimbursableCents).toBe(r.totalCents);
  });

  it('flags an error in block mode when any alcohol is present', () => {
    const r = evaluatePerson(person({ alcoholCents: 500 }), 'strict', {
      businessPurpose: 'Recruiting dinner',
      attendees: ['Ava', 'Ben'],
    });
    expect(r.status).toBe('non_compliant');
    expect(r.canSubmit).toBe(false);
    expect(r.findings.some((f) => f.code === 'alcohol_not_allowed')).toBe(true);
  });

  it('does not flag block mode when there is no alcohol', () => {
    const r = evaluatePerson(person({ taxCents: 160, tipCents: 360 }), 'strict', {
      businessPurpose: 'Recruiting dinner',
      attendees: ['Ava', 'Ben'],
    });
    expect(r.status).toBe('compliant');
  });
});

describe('tip cap', () => {
  it('reduces the claim by the tip over the cap', () => {
    // 30% tip on 5000, cap 20% -> allowed 1000, excess 500
    const r = evaluatePerson(person({ foodCents: 5000, taxCents: 0, tipCents: 1500 }), 'standard');
    expect(r.status).toBe('adjusted');
    expect(r.claimableCents).toBe(6500 - 500);
    expect(r.findings.find((f) => f.code === 'tip_over_cap').excessCents).toBe(500);
  });

  it('does not flag a tip that is exactly at the cap after rounding', () => {
    // 20% of 3333 = 666.6 -> allowed rounds to 667
    const r = evaluatePerson(person({ foodCents: 3333, taxCents: 0, tipCents: 667 }), 'standard');
    expect(r.status).toBe('compliant');
  });

  it('measures the tip on the reimbursable part only', () => {
    // food 2000 + alcohol 1000, tip 600 (20% of 3000). Reimbursable tip = 400 on 2000 = 20%.
    const r = evaluatePerson(
      person({ foodCents: 2000, alcoholCents: 1000, taxCents: 0, tipCents: 600 }),
      'standard',
    );
    expect(r.findings.some((f) => f.code === 'tip_over_cap')).toBe(false);
  });
});

describe('per-person cap', () => {
  it('caps the claim and reports the excess', () => {
    // total 9000 + 700 + 1000 = 10700, cap 7500
    const r = evaluatePerson(person({ foodCents: 9000, taxCents: 700, tipCents: 1000 }), 'standard');
    expect(r.reimbursableCents).toBe(10700);
    expect(r.claimableCents).toBe(7500);
    expect(r.status).toBe('adjusted');
    expect(r.findings.find((f) => f.code === 'meal_over_cap').excessCents).toBe(3200);
  });

  it('applies the tip cap first, then the meal cap, without double counting', () => {
    // food 8000, tip 3000 (37.5%): allowed tip 1600, excess 1400 -> claimable 9600-1400... then capped to 7500
    const r = evaluatePerson(person({ foodCents: 8000, taxCents: 0, tipCents: 3000 }), 'standard');
    expect(r.claimableCents).toBe(7500);
    const codes = r.findings.map((f) => f.code);
    expect(codes).toContain('tip_over_cap');
    expect(codes).toContain('meal_over_cap');
  });

  it('does nothing when caps are null', () => {
    const r = evaluatePerson(person({ foodCents: 90000, tipCents: 50000 }), 'lenient');
    expect(r.status).toBe('compliant');
    expect(r.claimableCents).toBe(r.reimbursableCents);
  });
});

describe('required fields', () => {
  it('flags missing business purpose and attendees', () => {
    const r = evaluatePerson(person(), 'strict', {});
    expect(r.status).toBe('non_compliant');
    expect(r.findings.filter((f) => f.code === 'missing_field')).toHaveLength(2);
  });

  it('treats blank strings and empty arrays as missing', () => {
    const r = evaluatePerson(person(), 'strict', { businessPurpose: '   ', attendees: [] });
    expect(r.findings.filter((f) => f.code === 'missing_field')).toHaveLength(2);
  });

  it('passes when fields are provided', () => {
    const r = evaluatePerson(person({ taxCents: 160, tipCents: 360 }), 'strict', {
      businessPurpose: 'Client dinner',
      attendees: ['Ava', 'Ben'],
    });
    expect(r.findings.some((f) => f.code === 'missing_field')).toBe(false);
  });
});

describe('validation', () => {
  it('rejects non-integer or negative cents', () => {
    expect(() => evaluatePerson(person({ foodCents: 10.5 }))).toThrow(TypeError);
    expect(() => evaluatePerson(person({ tipCents: -1 }))).toThrow(TypeError);
  });

  it('rejects unknown presets and bad rules', () => {
    expect(() => normalizeRules('nope')).toThrow(/Unknown policy preset/);
    expect(() => normalizeRules({ alcohol: 'sometimes' })).toThrow();
    expect(() => normalizeRules({ maxPerPersonCents: 75.5 })).toThrow();
  });

  it('rejects alcohol tax/tip larger than the person tax/tip', () => {
    expect(() =>
      evaluatePerson(person({ alcoholCents: 100, alcoholTaxCents: 999 })),
    ).toThrow(RangeError);
  });

  it('does not mutate the shared presets', () => {
    const before = JSON.stringify(PRESETS);
    const rules = normalizeRules('strict');
    rules.requiredFields.push('date');
    expect(JSON.stringify(PRESETS)).toBe(before);
  });
});

describe('group and PDF helpers', () => {
  const people = [
    person({ name: 'Ava', foodCents: 2800, alcoholCents: 1400, taxCents: 336, tipCents: 840 }),
    person({ name: 'Ben', foodCents: 3200, taxCents: 256, tipCents: 640 }),
    person({ name: 'Chloe', foodCents: 9800, taxCents: 784, tipCents: 2000 }),
  ];

  it('summarizes totals and status counts', () => {
    const { results, summary } = evaluateGroup(people, 'standard');
    expect(results).toHaveLength(3);
    expect(summary.totalCents).toBe(results.reduce((s, r) => s + r.totalCents, 0));
    expect(summary.claimableCents).toBe(results.reduce((s, r) => s + r.claimableCents, 0));
    expect(summary.counts.adjusted).toBe(1); // Chloe is over the cap
    expect(summary.counts.compliant).toBe(2);
  });

  it('produces ASCII-only PDF lines', () => {
    const { results } = evaluateGroup(people, 'standard');
    for (const r of results) {
      const lines = describeForPdf(r);
      expect(lines[0]).toMatch(/^Policy: Standard - /);
      expect(lines.at(-1)).toMatch(/^Claimable amount: \$\d+\.\d{2}$/);
      for (const line of lines) expect(/^[\x20-\x7E]*$/.test(line)).toBe(true);
    }
  });

  it('formats cents without floats', () => {
    expect(formatCents(0)).toBe('$0.00');
    expect(formatCents(5)).toBe('$0.05');
    expect(formatCents(123456)).toBe('$1234.56');
  });
});

describe('invariants on random receipts', () => {
  // Small deterministic PRNG so failures are reproducible.
  let seed = 123456789;
  const rand = (n) => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed % n;
  };

  it('keeps the money consistent across 1000 random cases and all presets', () => {
    const presets = ['lenient', 'standard', 'strict'];
    for (let i = 0; i < 1000; i++) {
      const food = rand(20000);
      const alcohol = rand(3) === 0 ? 0 : rand(8000);
      const tax = rand(2000);
      const tip = rand(6000);
      const p = { name: `P${i}`, foodCents: food, alcoholCents: alcohol, taxCents: tax, tipCents: tip };
      for (const preset of presets) {
        const r = evaluatePerson(p, preset, { businessPurpose: 'x', attendees: ['a'] });
        expect(r.totalCents).toBe(food + alcohol + tax + tip);
        expect(r.reimbursableCents + r.excludedCents).toBe(r.totalCents);
        expect(r.claimableCents).toBeLessThanOrEqual(r.reimbursableCents);
        expect(r.claimableCents).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(r.claimableCents)).toBe(true);
        const excessSum = r.findings
          .filter((f) => f.code === 'tip_over_cap' || f.code === 'meal_over_cap')
          .reduce((s, f) => s + f.excessCents, 0);
        expect(r.claimableCents).toBe(r.reimbursableCents - excessSum);
      }
    }
  });
});
