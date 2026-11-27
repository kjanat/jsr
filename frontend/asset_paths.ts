// Copyright 2024 the JSR authors. All rights reserved. MIT license.

// Vite writes content-hashed client assets here. Files with stable names
// belong in frontend/static, outside this directory.
export const VITE_ASSETS_DIR = "assets";

export function frontendAssetCacheControl(
  request: Request,
  publicAssetRoots: readonly string[],
): string | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const { pathname } = new URL(request.url);
  if (pathname.startsWith(`/${VITE_ASSETS_DIR}/`)) {
    return "public, max-age=31536000, immutable";
  }
  // Compare the first URL segment to the names from frontend/static.
  const [, root, child] = pathname.split("/", 3);
  let name: string;
  try {
    name = decodeURIComponent(root);
  } catch {
    return null;
  }
  if (name.includes("/")) return null;
  const key = child === undefined ? name : name + "/";
  return publicAssetRoots.includes(key) ? "public, max-age=3600" : null;
}
