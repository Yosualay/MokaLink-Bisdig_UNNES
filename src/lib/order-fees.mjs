const commissionTiers = [
  { maxSubtotal: 50000, rateBps: 800 },
  { maxSubtotal: 100000, rateBps: 600 },
  { maxSubtotal: 200000, rateBps: 400 },
  { maxSubtotal: Number.POSITIVE_INFINITY, rateBps: 300 },
];

const commissionableCategories = new Set(["Makanan", "Minuman"]);

export function getAdminCommissionRateBps(foodSubtotal) {
  if (!Number.isSafeInteger(foodSubtotal) || foodSubtotal < 0) {
    throw new RangeError("Subtotal makanan harus berupa bilangan bulat positif atau nol.");
  }
  if (foodSubtotal === 0) return 0;
  return commissionTiers.find((tier) => foodSubtotal <= tier.maxSubtotal).rateBps;
}

export function calculateOrderAdminFee(entries) {
  if (!Array.isArray(entries)) {
    throw new TypeError("Item keranjang untuk menghitung biaya admin tidak valid.");
  }

  const foodSubtotal = entries.reduce((subtotal, entry) => {
    if (!commissionableCategories.has(entry.business.category)) return subtotal;
    const itemSubtotal = entry.product.price * entry.quantity;
    if (!Number.isSafeInteger(itemSubtotal) || itemSubtotal < 0) {
      throw new RangeError("Harga atau jumlah produk tidak valid untuk menghitung biaya admin.");
    }
    return subtotal + itemSubtotal;
  }, 0);

  if (!Number.isSafeInteger(foodSubtotal)) {
    throw new RangeError("Subtotal makanan terlalu besar untuk menghitung biaya admin.");
  }

  const rateBps = getAdminCommissionRateBps(foodSubtotal);
  return {
    base: foodSubtotal,
    rateBps,
    amount: Math.round(foodSubtotal * rateBps / 10000),
  };
}
