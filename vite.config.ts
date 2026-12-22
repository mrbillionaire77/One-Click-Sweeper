import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function normalizeBasePath(rawBase?: string): string {
  const trimmed = rawBase?.trim().replace(/^["']|["']$/g, '').trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

const GOOGLE_SITE_VERIFICATION_REGEX = /^[A-Za-z0-9_-]{16,128}$/;

function parseGoogleSiteVerificationToken(rawToken?: string): string | null {
  const token = rawToken?.trim();
  if (!token || !GOOGLE_SITE_VERIFICATION_REGEX.test(token)) {
    return null;
  }
  return token;
}

export default defineConfig(({ command }) => {
  if (command === 'build') {
    process.env.NODE_ENV = 'production';
  }
  const base = normalizeBasePath(process.env.VITE_BASE_PATH);
  const googleSiteVerification = parseGoogleSiteVerificationToken(
    process.env.GOOGLE_SITE_VERIFICATION,
  );

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      // Strip production Meta CSP only during local `vite dev` so Vite's dev client preamble can execute.
      {
        name: 'strip-meta-csp-in-dev',
        apply: 'serve' as const,
        transformIndexHtml(html: string) {
          return html.replace(
            /\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*\/>\s*/i,
            '\n',
          );
        },
      },
      // Optional static Google Search Console verification tag at build time (zero network requests).
      {
        name: 'optional-google-site-verification',
        apply: 'build' as const,
        transformIndexHtml(html: string) {
          if (!googleSiteVerification) {
            return html;
          }
          return html.replace(
            '</head>',
            `    <meta name="google-site-verification" content="${googleSiteVerification}" />\n  </head>`,
          );
        },
      },
      // Preserves unbundled src/assets if present in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build' as const,
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        includeManifestIcons: false,
        manifest: {
          id: base,
          name: 'One-Click Sweeper',
          short_name: 'Sweeper',
          description:
            '100% client-side, open-source, bilingual EVM HD wallet sweeper for consolidating ERC-20 tokens and native gas balances.',
          theme_color: '#0D0D0D',
          background_color: '#0D0D0D',
          display: 'standalone',
          start_url: base,
          scope: base,
          icons: [
            {
              src: `${base}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          // Explicitly zero runtimeCaching so Workbox NEVER intercepts cross-origin HTTPS JSON-RPC calls
          // (keeps /sw.js compliant with strict `connect-src 'self'` CSP in public/_headers).
          runtimeCaching: [],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    worker: {
      format: 'iife' as const,
      rolldownOptions: {
        output: {
          codeSplitting: false,
        },
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        '@scure/bip32',
        '@scure/bip39',
        'viem',
        'zod',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
