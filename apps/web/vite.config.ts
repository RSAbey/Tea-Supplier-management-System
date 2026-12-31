import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Another client is another folder in /brands, chosen when the site is built.
const client = process.env['BRAND'] ?? 'andaradeniya';
const brandFile = fileURLToPath(new URL(`../../brands/${client}/brand.json`, import.meta.url));
const brand = JSON.parse(readFileSync(brandFile, 'utf8')) as { appName: string; colors: { primary: string } };
const api = { '/api': 'http://localhost:3000' };

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'brand-html',
      transformIndexHtml: (html) =>
        html.replaceAll('%APP_NAME%', brand.appName).replaceAll('%PRIMARY%', brand.colors.primary),
    },
  ],
  resolve: { alias: { '@brand': brandFile } },
  // The site and API share one origin here and in production, so the session cookie stays strict.
  server: { proxy: api },
  preview: { proxy: api },
});
