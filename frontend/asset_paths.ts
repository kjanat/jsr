// Copyright 2024 the JSR authors. All rights reserved. MIT license.

// These URL namespaces are reserved for public frontend assets. Keep the LB
// and frontend Worker in sync so a missing file never falls through to SSR.
export function frontendAssetCacheControl(request: Request): string | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const { pathname } = new URL(request.url);
  if (/^\/assets\/[\w.-]+-[\w-]{8}\.(?:js|css)$/.test(pathname)) {
    return "public, max-age=31536000, immutable";
  }
  if (
    pathname === "/logo-square.svg" ||
    /^\/logos\/[\w-]+\.svg$/.test(pathname) ||
    /^\/fonts\/[\w-]+\/[\w-]+\.(?:woff2|ttf)$/.test(pathname)
  ) {
    return "public, max-age=3600";
  }
  return null;
}
