// Copyright 2024 the JSR authors. All rights reserved. MIT license.

import { assertEquals } from "@std/assert";
import { isDocsDiffSourceRoute, route } from "./main.ts";
import type { PartialBucket, WorkerEnv } from "./types.ts";

Deno.test("isDocsDiffSourceRoute matches doc pages", () => {
  for (
    const path of [
      "/@scope/pkg/doc",
      "/@scope/pkg/doc/",
      "/@scope/pkg/doc/all_symbols",
      "/@scope/pkg/doc/~/Foo",
      "/@scope/pkg/doc/mod.ts/~/Foo.bar",
      "/@scope/pkg@1.2.3/doc",
      "/@scope/pkg@1.2.3/doc/~/Foo",
    ]
  ) {
    assertEquals(isDocsDiffSourceRoute(path), true, path);
  }
});

Deno.test("isDocsDiffSourceRoute matches diff pages", () => {
  for (
    const path of [
      "/@scope/pkg/diff/1.0.0...2.0.0",
      "/@scope/pkg/diff/1.0.0...2.0.0/all_symbols",
      "/@scope/pkg/diff/1.0.0...2.0.0/~/Foo",
      "/@scope/pkg/diff/...2.0.0/mod.ts/~/Foo",
    ]
  ) {
    assertEquals(isDocsDiffSourceRoute(path), true, path);
  }
});

Deno.test("isDocsDiffSourceRoute matches source pages", () => {
  for (
    const path of [
      "/@scope/pkg/1.2.3",
      "/@scope/pkg/1.2.3/mod.ts",
      "/@scope/pkg/1.2.3/src/foo.ts",
      "/@scope/pkg/1.2.3-beta.1/mod.ts",
    ]
  ) {
    assertEquals(isDocsDiffSourceRoute(path), true, path);
  }
});

Deno.test("isDocsDiffSourceRoute ignores other routes", () => {
  for (
    const path of [
      "/",
      "/@scope",
      "/@scope/pkg",
      "/@scope/pkg/score",
      "/@scope/pkg/versions",
      "/@scope/pkg/dependencies",
      "/@scope/pkg/meta.json",
      "/api/scopes/scope/packages/pkg/versions/1.2.3/docs",
      "/packages",
    ]
  ) {
    assertEquals(isDocsDiffSourceRoute(path), false, path);
  }
});

// The lb keys its bucket cache entries under a reserved path prefix on the
// public origin (see BUCKET_CACHE_PREFIX). Nothing is served from there, and
// `route` must reject such requests before reaching a backend — otherwise a
// crafted request could plant a frontend response under a bucket cache key.
Deno.test("route rejects the reserved bucket-cache namespace", async () => {
  const unreachable = (what: string) => () => {
    throw new Error(`${what} must not be consulted`);
  };
  const bucket = {
    get: unreachable("bucket"),
    head: unreachable("bucket"),
  } as unknown as PartialBucket;
  const env: WorkerEnv = {
    REGISTRY_API_URL: "https://api.invalid/",
    FRONTEND: { fetch: unreachable("frontend") } as unknown as Fetcher,
    PUBLIC_ASSET_ROOTS: [],
    ROOT_DOMAIN: "jsr.io",
    API_DOMAIN: "api.jsr.io",
    NPM_DOMAIN: "npm.jsr.io",
    NPM_BUCKET: bucket,
    MODULES_BUCKET: bucket,
  };

  for (
    const url of [
      "https://jsr.io/__bucket-cache",
      "https://jsr.io/__bucket-cache/@scope/pkg/meta.json",
      "https://npm.jsr.io/__bucket-cache/@jsr/scope__pkg",
      "https://api.jsr.io/__bucket-cache/api/scopes/scope",
    ]
  ) {
    const res = await route(new Request(url), env);
    assertEquals(res.status, 404, url);
  }

  // A path that merely starts with the same characters is a normal route: it
  // still reaches the frontend, which this env makes throw — surfacing as the
  // proxy's 502 rather than the 404 above.
  const res = await route(
    new Request("https://jsr.io/__bucket-cache-not-really"),
    env,
  );
  assertEquals(res.status, 502);
});

Deno.test("cached package pages and public assets do not spend the render quota", async () => {
  const overview = "https://jsr.io/@scope/pkg";
  const docs = overview + "/doc";
  const settings = overview + "/settings";
  const chunk = "https://jsr.io/assets/chunks/client-entry-AbCd12345678.js";
  const logo = "https://jsr.io/brand/node.svg?__frsh_c=build";
  const renders: string[] = [];
  let frontendChecks = 0;
  let docsChecks = 0;
  let docsCached = false;
  const cacheDescriptor = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        match(req: Request) {
          if (
            req.url === overview || req.url === settings ||
            (req.url === docs && docsCached)
          ) {
            return Promise.resolve(new Response("cached anonymous page"));
          }
          return Promise.resolve(undefined);
        },
      },
    },
  });

  const bucket: PartialBucket = {
    get: () => {
      throw new Error("unexpected R2 get");
    },
    head: () => {
      throw new Error("unexpected R2 head");
    },
  };
  const env: WorkerEnv = {
    ROOT_DOMAIN: "jsr.io",
    API_DOMAIN: "api.jsr.io",
    NPM_DOMAIN: "npm.jsr.io",
    REGISTRY_API_URL: "https://api.invalid",
    MODULES_BUCKET: bucket,
    NPM_BUCKET: bucket,
    PUBLIC_ASSET_ROOTS: ["brand/"],
    FRONTEND_RATELIMIT: {
      limit({ key }) {
        assertEquals(key, "192.0.2.1");
        return Promise.resolve({ success: ++frontendChecks <= 2 });
      },
    },
    DOCS_RATELIMIT: {
      limit() {
        return Promise.resolve({ success: ++docsChecks === 1 });
      },
    },
    FRONTEND: {
      fetch(req: Request) {
        if (req.url === chunk || req.url === logo) {
          assertEquals(req.headers.get("Cookie"), null);
          assertEquals(req.headers.get("Authorization"), null);
          assertEquals(req.headers.get("If-None-Match"), '"asset"');
          return Promise.resolve(new Response(null, { status: 304 }));
        }
        renders.push(req.url);
        return Promise.resolve(new Response("rendered"));
      },
    } as Fetcher,
  };
  const request = (url: string, headers?: HeadersInit) => {
    const allHeaders = new Headers(headers);
    allHeaders.set("CF-Connecting-IP", "192.0.2.1");
    return route(new Request(url, { headers: allHeaders }), env);
  };

  try {
    // Real misses still consume both limits for Docs and only the general
    // limit for Settings. The authenticated request cannot reuse anonymous HTML.
    assertEquals(await (await request(docs)).text(), "rendered");
    assertEquals((await request(docs)).status, 429);
    const privatePage = await request(settings, { Cookie: "token=test" });
    assertEquals(await privatePage.text(), "rendered");
    assertEquals(privatePage.headers.get("Cache-Control"), "private, no-store");

    const denied = await request(overview + "/versions");
    assertEquals(denied.status, 429);
    assertEquals(denied.headers.get("Retry-After"), "60");
    assertEquals(await denied.text(), "Too Many Requests");

    docsCached = true;
    assertEquals(await (await request(docs)).text(), "cached anonymous page");

    // Initial navigation and eight reloads still work with an exhausted quota.
    for (let load = 0; load <= 8; load++) {
      const page = await request(overview);
      assertEquals(page.status, 200);
      assertEquals(await page.text(), "cached anonymous page");
      for (
        const [url, cacheControl] of [
          [chunk, "public, max-age=31536000, immutable"],
          [logo, "public, max-age=3600"],
        ]
      ) {
        const asset = await request(url, {
          Cookie: "token=test",
          Authorization: "Bearer test",
          "If-None-Match": '"asset"',
        });
        assertEquals(asset.status, 304);
        assertEquals(asset.headers.get("Cache-Control"), cacheControl);
      }
    }
    assertEquals(renders, [docs, settings]);
    assertEquals(frontendChecks, 3);
    assertEquals(docsChecks, 2);
  } finally {
    if (cacheDescriptor) {
      Object.defineProperty(globalThis, "caches", cacheDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, "caches");
    }
  }
});
