const STORAGE_KEY = "lokalink-demo-freemium";
const CHANGE_EVENT = "lokalink-demo-freemium-change";

export const DEMO_BUSINESS_ID = "ayam-geprek-arnold";

export function getDemoFreemiumEnabled() {
  if (typeof window === "undefined") return false;
  const enabled = window.localStorage.getItem(STORAGE_KEY);
  if (enabled === null) return false;
  if (enabled !== "true") {
    throw new Error("Status Freemium demo tidak valid. Reset status demo lalu coba lagi.");
  }
  return true;
}

export function setDemoFreemiumEnabled(enabled) {
  if (typeof window === "undefined") {
    throw new Error("Status Freemium demo hanya dapat diubah di browser.");
  }
  if (typeof enabled !== "boolean") {
    throw new TypeError("Status Freemium harus berupa boolean.");
  }

  if (enabled) {
    window.localStorage.setItem(STORAGE_KEY, "true");
  } else {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeToDemoFreemium(listener) {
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
