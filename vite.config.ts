import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { resolve } from "node:path";

// Sito a più pagine statiche: la pagina vera (index) e due segnaposto legali.
// /admin: area riservata (protetta da Cloudflare Access).
export default defineConfig({
  plugins: [react()],
  build: {
    // Niente file incorporati nel CSS come data:, la CSP (font-src 'self') li bloccherebbe.
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        privacy: resolve(__dirname, "privacy.html"),
        cookie: resolve(__dirname, "cookie.html"),
        notfound: resolve(__dirname, "404.html"),
        admin: resolve(__dirname, "admin.html"),
      },
    },
  },
});
