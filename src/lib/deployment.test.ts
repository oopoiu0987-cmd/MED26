import { test } from "node:test";
import assert from "node:assert/strict";
import {
  backendConfiguration,
  safeReturnPath,
  authCallbackUrl,
} from "./deployment.ts";
import { throwPlatformError } from "./platformErrors.ts";
import { describeError } from "./errors.ts";
import { importCorsPolicy } from "../../supabase/functions/ai-import/core.ts";
const host = "deploy-preview-4--poetic-daffodil-d1058f.netlify.app";
const env = {
  url: "https://production.supabase.co",
  key: "production-placeholder",
  stagingUrl: "https://staging.supabase.co",
  stagingKey: "staging-placeholder",
  productionUrl: "https://production.supabase.co",
};
test("preview uses only dedicated staging settings and never inherits production", () => {
  const config = backendConfiguration(host, env);
  assert.equal(config.url, env.stagingUrl);
  assert.equal(config.key, env.stagingKey);
  for (const missing of [
    "stagingUrl",
    "stagingKey",
    "productionUrl",
  ] as const) {
    const blocked = backendConfiguration(host, {
      ...env,
      [missing]: undefined,
    });
    assert.equal(blocked.url, undefined);
    assert.equal(blocked.key, undefined);
    assert.ok(blocked.error);
  }
  assert.ok(
    backendConfiguration(host, { ...env, stagingUrl: env.productionUrl }).error,
  );
  assert.ok(
    backendConfiguration("arbitrary-host.invalid", {
      url: env.url,
      key: env.key,
      context: "deploy-preview",
    }).error,
  );
});
test("production config is unchanged; malformed staging endpoints fail closed", () => {
  assert.equal(
    backendConfiguration("poetic-daffodil-d1058f.netlify.app", env).url,
    env.url,
  );
  for (const stagingUrl of [
    "http://staging.supabase.co",
    "https://staging.supabase.co.evil.invalid",
    "https://user:password@staging.supabase.co",
    "https://staging.supabase.co/private",
    "https://staging.supabase.co?x=1",
  ])
    assert.ok(backendConfiguration(host, { ...env, stagingUrl }).error);
});
test("auth callback preserves preview origin and requested admin route without open redirects", () => {
  const url = new URL(authCallbackUrl(`https://${host}`));
  assert.equal(url.origin, `https://${host}`);
  assert.equal(url.pathname, "/auth/callback");
  assert.equal(url.search, "");
  assert.equal(
    safeReturnPath("/admin/banks/test?tab=images"),
    "/admin/banks/test?tab=images",
  );
  for (const value of [
    "//evil.invalid",
    "https://evil.invalid",
    "/\\evil.invalid",
    "/%2f%2fevil.invalid",
    "/%5cevil",
    "/auth/callback?next=/admin",
    "/entry",
    "/\n/evil",
    "/%00evil",
  ])
    assert.equal(safeReturnPath(value), "/subjects");
});
test("missing 0009 is actionable; permission failures retain their meaning and private diagnostics stay hidden", () => {
  for (const code of [
    "PGRST205",
    "PGRST204",
    "PGRST202",
    "42P01",
    "42703",
    "42883",
  ]) {
    try {
      throwPlatformError({ code, message: "PRIVATE" });
    } catch (error) {
      const text = describeError(error);
      assert.match(text, /0009/);
      assert.ok(!text.includes("PRIVATE"));
    }
  }
  try {
    throwPlatformError({ code: "42501", message: "PRIVATE" });
  } catch (error) {
    assert.match(describeError(error), /صلاحية/);
    assert.doesNotMatch(describeError(error), /0009/);
  }
});
test("production CORS ignores preview configuration and preserves exact existing origins", () => {
  const policy = importCorsPolicy({
    mode: "production",
    previewOrigins: `https://${host}`,
  });
  assert.ok(policy.valid);
  assert.equal(policy.origins.length, 2);
  assert.ok(!policy.origins.includes(`https://${host}`));
});
test("staging CORS requires separate project identity and explicit exact HTTPS preview origins", () => {
  const cfg = {
    mode: "staging",
    supabaseUrl: "https://staging.supabase.co",
    stagingRef: "staging",
    productionRef: "production",
    previewOrigins: `https://${host}`,
  };
  assert.deepEqual(importCorsPolicy(cfg), {
    valid: true,
    origins: [`https://${host}`],
  });
  for (const change of [
    { productionRef: "staging" },
    { stagingRef: undefined },
    { productionRef: undefined },
    { supabaseUrl: "https://production.supabase.co" },
    { previewOrigins: "*" },
    { previewOrigins: "null" },
    { previewOrigins: "http://localhost:5173" },
    { previewOrigins: `https://${host}.evil.invalid` },
    { previewOrigins: "https://poetic-daffodil-d1058f.netlify.app" },
    { mode: "stagin" },
  ])
    assert.equal(importCorsPolicy({ ...cfg, ...change }).valid, false);
});
