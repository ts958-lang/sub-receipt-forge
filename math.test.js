import { describe, it, expect } from "vitest";
import { alloc, calc, ALC, toC, sumA } from "./math.js";

const mkState = (items, people, tax, tip) => ({
  people: people.map((name, i) => ({ id: i + 1, name })),
  items: items.map((it, i) => ({ id: i + 1, name: it.name || "x", qty: it.qty || 1, unit: it.unit, alcohol: !!it.alcohol, assigned: it.who })),
  tax, tip
});

describe("alloc", () => {
  it("always sums exactly to the total", () => {
    for (const [t, w] of [[100, [1, 1, 1]], [1, [1, 1, 1]], [999, [333, 333, 334]], [12345, [7, 13, 29, 51]], [5, [0, 0, 5]]])
      expect(sumA(alloc(t, w))).toBe(t);
  });
  it("gives the odd cent deterministically to the first person", () => expect(alloc(100, [1, 1, 1])).toEqual([34, 33, 33]));
  it("returns zeros with no weights or no total", () => { expect(alloc(100, [0, 0])).toEqual([0, 0]); expect(alloc(0, [1, 2])).toEqual([0, 0]); });
});

describe("calc", () => {
  it("reconciles a 3-way split with odd cents, tax and tip", () => {
    const S = mkState([{ unit: 1000, who: [1, 2, 3] }, { unit: 2501, who: [1] }, { unit: 1333, who: [2, 3] }], ["A", "B", "C"], 313, 777);
    const C = calc(S);
    expect(C.ok).toBe(true);
    expect(C.got).toBe(C.master);
    expect(C.master).toBe(1000 + 2501 + 1333 + 313 + 777);
  });
  it("flags unassigned items as not reconciled", () => {
    const C = calc(mkState([{ unit: 1000, who: [1] }, { unit: 500, who: [] }], ["A"], 100, 100));
    expect(C.unassigned).toBe(500);
    expect(C.ok).toBe(false);
  });
  it("is not ok with no people", () => expect(calc(mkState([{ unit: 100, who: [] }], [], 0, 0)).ok).toBe(false));
  it("ignores assignments to removed people", () => {
    const S = mkState([{ unit: 1000, who: [1, 99] }], ["A"], 0, 0);
    expect(calc(S).list[0].sub).toBe(1000);
  });
  it("allocates tax/tip proportionally", () => {
    const C = calc(mkState([{ unit: 3000, who: [1] }, { unit: 1000, who: [2] }], ["A", "B"], 400, 800));
    expect(C.list.map(d => d.tax)).toEqual([300, 100]);
    expect(C.list.map(d => d.tip)).toEqual([600, 200]);
  });
  it("splits out alcohol incl. its share of tax and tip", () => {
    const C = calc(mkState([{ unit: 2000, who: [1] }, { unit: 2000, who: [1], alcohol: true }], ["A"], 400, 800));
    const d = C.list[0];
    expect(d.alcAll).toBe(2000 + 200 + 400);
    expect(d.reimb).toBe(d.total - d.alcAll);
  });
  it("handles quantity", () => expect(calc(mkState([{ qty: 2, unit: 850, who: [1] }], ["A"], 0, 0)).itemsSub).toBe(1700));
});

describe("helpers", () => {
  it("detects alcohol keywords", () => {
    for (const n of ["Hazy IPA", "Spicy Margarita", "Pinot Noir (glass)", "House Wine"]) expect(ALC.test(n)).toBe(true);
    for (const n of ["Grilled Salmon", "Sparkling Water", "Pineapple Juice"]) expect(ALC.test(n)).toBe(false);
  });
  it("parses money strings to cents", () => { expect(toC("$12.34")).toBe(1234); expect(toC("abc")).toBe(0); expect(toC("1,050.5")).toBe(105050); });
});
