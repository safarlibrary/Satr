import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { StoreProvider } from "./lib/store";
import "./styles/index.css";

// بعد كل تحديث للموقع تتغيّر أسماء ملفات الكود. لو صفحة مفتوحة قديمة طلبت ملف ما عاد موجود (مثل الخريطة)، نحدّث الصفحة مرة وحدة.
window.addEventListener("vite:preloadError", () => {
  try {
    if (sessionStorage.getItem("satr-reloaded")) return;
    sessionStorage.setItem("satr-reloaded", "1");
  } catch {}
  window.location.reload();
});

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
