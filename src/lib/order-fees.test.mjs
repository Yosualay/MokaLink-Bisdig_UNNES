import assert from "node:assert/strict";
import test from "node:test";
import { calculateOrderAdminFee, getAdminCommissionRateBps } from "./order-fees.mjs";

test("admin commission applies the configured rates at each subtotal boundary", () => {
  const cases = [
    [0, 0],
    [50000, 800],
    [50001, 600],
    [100000, 600],
    [100001, 400],
    [200000, 400],
    [200001, 300],
  ];

  for (const [subtotal, expectedRate] of cases) {
    assert.equal(getAdminCommissionRateBps(subtotal), expectedRate);
  }
});

test("admin fee only includes food and beverage items in the fee base", () => {
  const fee = calculateOrderAdminFee([
    { business: { category: "Makanan" }, product: { price: 20000 }, quantity: 2 },
    { business: { category: "Minuman" }, product: { price: 5000 }, quantity: 1 },
    { business: { category: "Laundry" }, product: { price: 30000 }, quantity: 1 },
  ]);

  assert.deepEqual(fee, { base: 45000, rateBps: 800, amount: 3600 });
});

test("non-food-only orders do not receive an admin fee", () => {
  const fee = calculateOrderAdminFee([
    { business: { category: "Laundry" }, product: { price: 30000 }, quantity: 1 },
  ]);

  assert.deepEqual(fee, { base: 0, rateBps: 0, amount: 0 });
});
