// Copyright 2024 the JSR authors. All rights reserved. MIT license.
import { assertEquals } from "jsr:@std/assert@1.0.15";
import { frontendAssetCacheControl } from "./asset_paths.ts";

Deno.test("root files match exactly and static directories own their subtree", () => {
  const roots = ["release notes.xml", "brand art/"];
  const policy = (path: string) =>
    frontendAssetCacheControl(new Request("https://jsr.io" + path), roots);

  assertEquals(policy("/release%20notes.xml?v=1"), "public, max-age=3600");
  assertEquals(policy("/brand%20art/nested/icon.svg"), "public, max-age=3600");
  for (
    const path of [
      "/release%20notes.xml/edit",
      "/brand%20art",
      "/brand%20art-preview/icon.svg",
      "/brand%20art%2F",
      "/bad%/icon.svg",
      "/@scope/pkg/1.0.0/assets/index.js",
      "/assets-preview/index.js",
      "/_jsr_docs/about.md",
    ]
  ) {
    assertEquals(policy(path), null, path);
  }
});

Deno.test("only safe methods use the asset path", () => {
  const asset = "https://jsr.io/assets/chunks/editor-123456789abc.wasm?v=1";
  assertEquals(
    frontendAssetCacheControl(new Request(asset, { method: "POST" }), []),
    null,
  );
  assertEquals(
    frontendAssetCacheControl(new Request(asset, { method: "HEAD" }), []),
    "public, max-age=31536000, immutable",
  );
});
