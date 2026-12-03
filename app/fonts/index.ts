import localFont from "next/font/local";

// Self-hosted variable fonts (OFL): no request to Google. The latin subset includes ë and ç.

export const bricolage = localFont({
  src: "./bricolage.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
  // Headlines: match the fallback's metrics so the swap doesn't shift layout
  adjustFontFallback: "Arial",
});

export const figtree = localFont({
  src: "./figtree.woff2",
  variable: "--font-figtree",
  weight: "300 900",
  display: "swap",
  adjustFontFallback: "Arial",
});
