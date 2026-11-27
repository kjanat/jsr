// Copyright 2024 the JSR authors. All rights reserved. MIT license.
import { assertEquals } from "jsr:@std/assert@1.0.15";
import { frontendAssetCacheControl } from "./asset_paths.ts";

Deno.test("frontend/static files and directories have a bounded cache lifetime", async () => {
  const staticDir = new URL("./static/", import.meta.url);
  for await (const entry of Deno.readDir(staticDir)) {
    // Any filename beneath a public directory should use the same policy.
    const path = entry.isDirectory
      ? `${entry.name}/nested/file.xyz`
      : entry.name;
    const request = new Request(new URL(path, "https://jsr.io"));
    assertEquals(
      frontendAssetCacheControl(request),
      "public, max-age=3600",
      path,
    );
  }
});

Deno.test("asset routing respects methods and public path boundaries", () => {
  for (
    const path of [
      "/@scope/pkg/1.0.0/assets/index.js",
      "/assets-preview/index.js",
      "/fonts-preview/file.woff2",
      "/logo.svg/edit",
      "/_jsr_docs/about.md",
    ]
  ) {
    assertEquals(
      frontendAssetCacheControl(new Request("https://jsr.io" + path)),
      null,
      path,
    );
  }
  const asset = "https://jsr.io/assets/chunks/editor-123456789abc.wasm?v=1";
  assertEquals(
    frontendAssetCacheControl(new Request(asset, { method: "POST" })),
    null,
  );
  assertEquals(
    frontendAssetCacheControl(new Request(asset, { method: "HEAD" })),
    "public, max-age=31536000, immutable",
  );
});
