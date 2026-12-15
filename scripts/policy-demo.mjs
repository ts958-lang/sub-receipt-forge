
// Run with:  node scripts/policy-demo.mjs
// Shows the policy engine on a sample 4-person team dinner.
import { evaluateGroup, describeForPdf, formatCents } from '../src/policy.js';

// Integer-only helper for the demo: round(subtotal * percent / 100)
const pct = (cents, percent) => Math.floor((2 * cents * percent + 100) / 200);

const diners = [
  { name: 'Ava', foodCents: 2800, alcoholCents: 1400, tipPct: 20 },
  { name: 'Ben', foodCents: 3200, alcoholCents: 0, tipPct: 20 },
  { name: 'Chloe', foodCents: 9800, alcoholCents: 0, tipPct: 20 }, // expensive entree
  { name: 'Dev', foodCents: 2400, alcoholCents: 2200, tipPct: 30 }, // big tipper
];

const people = diners.map((d) => {
  const subtotal = d.foodCents + d.alcoholCents;
  return {
    name: d.name,
    foodCents: d.foodCents,
    alcoholCents: d.alcoholCents,
    taxCents: pct(subtotal, 8),
    tipCents: pct(subtotal, d.tipPct),
  };
});

function run(label, preset, meta) {
  const { results, summary } = evaluateGroup(people, preset, meta);
  console.log(`\n=== ${label} ===`);
  for (const r of results) {
    console.log(
      `\n${r.name}: total ${formatCents(r.totalCents)}, excluded ${formatCents(r.excludedCents)}, claimable ${formatCents(r.claimableCents)}`,
    );
    for (const line of describeForPdf(r)) console.log(`  ${line}`);
  }
  console.log(
    `\nTable total ${formatCents(summary.totalCents)} | claimable ${formatCents(summary.claimableCents)} | ` +
      `compliant ${summary.counts.compliant}, adjusted ${summary.counts.adjusted}, not compliant ${summary.counts.non_compliant}`,
  );
}

run('Standard policy ($75 cap, 20% tip cap, alcohol excluded)', 'standard', {});
run('Strict policy, details NOT filled in', 'strict', {});
run('Strict policy, details filled in', 'strict', {
  businessPurpose: 'Recruiting dinner',
  attendees: diners.map((d) => d.name),
});
