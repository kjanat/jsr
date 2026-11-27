// Copyright 2024 the JSR authors. All rights reserved. MIT license.

// Vite writes content-hashed client assets here. Files with stable names
// belong in frontend/static, outside this directory.
export const VITE_ASSETS_DIR = "assets";

// Only these public namespaces belong to the ASSETS binding. Other paths
// can be application pages even when they look like files (e.g. package docs).
const publicDirectories = [
  "/fonts/",
  "/images/",
  "/logos/",
  "/schema/",
  "/scripts/",
];
const publicFiles = new Set([
  "/favicon.ico",
  "/logo-animated.svg",
  "/logo-square.svg",
  "/logo.png",
  "/logo.svg",
  "/opensearch.xml",
  "/robots.txt",
]);

export function frontendAssetCacheControl(request: Request): string | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const { pathname } = new URL(request.url);
  if (pathname.startsWith(`/${VITE_ASSETS_DIR}/`)) {
    return "public, max-age=31536000, immutable";
  }
  if (
    publicFiles.has(pathname) ||
    publicDirectories.some((prefix) => pathname.startsWith(prefix))
  ) {
    return "public, max-age=3600";
  }
  return null;
}
