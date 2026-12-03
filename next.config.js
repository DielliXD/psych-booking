const os = require("os");
const withNextIntl = require("next-intl/plugin")();

// Dev only: lets devices on the same Wi-Fi load the dev server (this machine's LAN
// addresses plus DEV_ORIGINS).
function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((iface) => iface && iface.family === "IPv4" && !iface.internal)
    .map((iface) => iface.address);
}

const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();
const isDev = process.env.NODE_ENV !== "production";

// 'unsafe-inline' scripts are needed by Next's inline bootstrap and the theme script while
// pages are static (nonces would make every page dynamic).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${supabaseOrigin ? ` ${supabaseOrigin}` : ""}`,
  "font-src 'self'",
  "media-src 'self'",
  `connect-src 'self'${supabaseOrigin ? ` ${supabaseOrigin} ${supabaseOrigin.replace(/^https/, "wss")}` : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // No other site may show ours in a frame (clickjacking). Older browsers read this one.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Links to other sites only reveal our domain, never the full address.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The site needs no camera, microphone, location or payments; nobody may ask for them.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  // Always HTTPS once visited (browsers ignore this on plain-http localhost).
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Pages whose address holds a private token: send no referrer at all.
      { source: "/:locale/manage/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      { source: "/:locale/login/confirm", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      {
        // The hero video + poster: cache for a week, refresh quietly after that
        source: "/animations/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
      },
    ];
  },
  allowedDevOrigins: [
    ...lanAddresses(),
    ...(process.env.DEV_ORIGINS ? process.env.DEV_ORIGINS.split(",").map((s) => s.trim()) : []),
  ],
};

module.exports = withNextIntl(nextConfig);
