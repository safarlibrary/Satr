import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// يحقن preload للصورة الأولى والخطوط العربية الأساسية في index.html، عشان المتصفح يبدأ تحميلها
// مع الصفحة بدل ما ينتظر السكربت يشتغل ثم يكتشفها (أسماء الملفات فيها هاش، فنقرأها من ناتج البناء).
function preloadCritical() {
  return {
    name: "satr-preload-critical",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const names = Object.keys(ctx.bundle ?? {});
        const tags = [];
        const hero = names.find((n) => /assets\/mishmish-(?!guard)[\w-]+\.webp$/.test(n));
        if (hero) tags.push({ tag: "link", attrs: { rel: "preload", as: "image", href: `/${hero}`, type: "image/webp", fetchpriority: "high" }, injectTo: "head-prepend" });
        for (const w of ["1-400", "4-700", "5-800"]) {
          const f = names.find((n) => new RegExp(`assets/baloo-bhaijaan-2-${w}-[\\w-]+\\.woff2$`).test(n));
          if (f) tags.push({ tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", href: `/${f}`, crossorigin: "" }, injectTo: "head-prepend" });
        }
        if (!process.env.VITE_STATIC_PREVIEW) tags.push({ tag: "link", attrs: { rel: "preload", as: "fetch", href: "/api/catalog", crossorigin: "anonymous" }, injectTo: "head-prepend" });
        return tags;
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadCritical()],
  base: "/",
  server: { port: 5173 },
  build: { outDir: "dist", assetsInlineLimit: 0 },
});
