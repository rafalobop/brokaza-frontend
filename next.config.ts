import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// Fase 0 (KAN-150): Next.js hace de proxy same-origin hacia el Express legacy.
// El navegador solo habla con el origen de Next.js -> nunca hay CORS ni cookies
// cross-origin, porque el rewrite resuelve el proxy server-side (ver §3 de
// MIGRATION_PLAN.md, "camino de menor riesgo").
const backendOrigin = process.env.BACKEND_ORIGIN ?? "http://localhost:3000";

// KAN-239: el panel admin (matchouse/src/adminRoutes.ts#mountAdminRouter) es una rama del
// backend activada solo cuando `req.hostname === config.adminHost` — no hay forma de que un
// único BACKEND_ORIGIN sirva a la vez las rutas de tenant y las de admin (mismos paths
// `/api/auth/*`, distinta cookie/allowlist). Se resuelve con un prefijo de path propio
// (`/admin/api/*`) hacia un origin separado — en producción, `ADMIN_BACKEND_ORIGIN` apunta a la
// URL pública del host admin, así el Host que le llega a Express coincide con `config.adminHost`
// sin ningún truco adicional. Default = backendOrigin a propósito: sin configurar nada extra,
// `pnpm dev` local sigue funcionando igual que antes (el backend sin ADMIN_HOST simplemente
// nunca monta esas rutas, así que devuelven 404 — mismo comportamiento que hoy). Ver
// docs/admin-auth-design.md (Opción C) para el resto del análisis.
const adminBackendOrigin = process.env.ADMIN_BACKEND_ORIGIN ?? backendOrigin;

// Headers de seguridad para todo lo que sirve Next.js (el backend ya manda los suyos vía Helmet
// para las respuestas de /api/*, pero el HTML de la app lo sirve este origen, no Express).
// - frame-ancestors 'none' + X-Frame-Options DENY: la app no se embebe en ningún iframe, así que
//   bloquea clickjacking (un sitio ajeno que cargue app.brokaza.com invisible encima de sus botones).
// - La CSP es deliberadamente mínima (sin script-src/style-src): una CSP completa con Next.js
//   necesita nonces por request en el proxy y revisar Leaflet/OSM, Sentry y el script de tema de
//   layout.tsx — queda como paso aparte. Estas directivas no afectan la carga de recursos.
// - HSTS: los navegadores lo ignoran sobre http://localhost, así que no rompe el dev local.
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async rewrites() {
    return [
      { source: "/admin/api/:path*", destination: `${adminBackendOrigin}/api/:path*` },
      { source: "/api/:path*", destination: `${backendOrigin}/api/:path*` },
      // Sin /internal/*: el webhook interno (trigger de Postgres -> POST
      // /internal/property-match-check) le pega directo al backend (Vault app_url =
      // dominio de Express). Exponerlo también a través del frontend solo agregaba superficie.
      { source: "/health", destination: `${backendOrigin}/health` },
    ];
  },
};

// KAN-322: sube source maps a Sentry en el build para que los stack traces reportados
// muestren código fuente en vez de bundle minificado. Sin `SENTRY_AUTH_TOKEN` (no seteado en
// dev/CI sin credenciales) el plugin se desactiva solo y el build sigue igual que antes.
export default withSentryConfig(nextConfig, {
  silent: true,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
});
