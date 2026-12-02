const STORAGE_KEY = "lokalink-demo-orders";
const CHANGE_EVENT = "lokalink-demo-orders-change";

export const DEMO_BUSINESS_NAME = "Ayam Geprek Arnold";
export const DEMO_DELIVERY_FEE = 5000;

export function getDemoOrders() {
  if (typeof window === "undefined") return [];

  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (!stored) return [];

  let orders;
  try {
    orders = JSON.parse(stored);
  } catch {
    throw new Error("Data simulasi pesanan rusak. Bersihkan data demo lalu coba lagi.");
  }

  if (!Array.isArray(orders)) {
    throw new Error("Data simulasi pesanan tidak valid. Bersihkan data demo lalu coba lagi.");
  }

  return orders;
}

export function addDemoOrder(order) {
  if (typeof window === "undefined") {
    throw new Error("Pesanan demo hanya dapat dibuat di browser.");
  }
  if (!order?.id || !order.order_number) {
    throw new Error("Data pesanan demo tidak lengkap.");
  }

  const orders = getDemoOrders();
  if (orders.some((item) => item.id === order.id)) {
    throw new Error("Pesanan demo dengan ID tersebut sudah ada.");
  }

  const nextOrders = [order, ...orders];
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextOrders));
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return nextOrders;
}

export function updateDemoOrder(orderId, changes) {
  const orders = getDemoOrders();
  const index = orders.findIndex((order) => order.id === orderId);
  if (index === -1) return null;

  const nextOrders = orders.map((order, orderIndex) =>
    orderIndex === index
      ? { ...order, ...changes, updated_at: new Date().toISOString() }
      : order,
  );
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextOrders));
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return nextOrders;
}

export function clearDemoOrders() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeToDemoOrders(listener) {
  if (typeof window === "undefined") return () => {};

  const onChange = () => listener();
  const onStorage = (event) => {
    if (event.key === STORAGE_KEY || event.key === null) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
