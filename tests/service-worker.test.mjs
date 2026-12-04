// Executes the actual worker with fake network/CacheStorage. No browser or live backend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(process.env.MED26_SW_TEST_SOURCE || 'public/sw.js', 'utf8');
function worker(base = 'https://test.invalid/MED26/') {
  const listeners = new Map(), stores = new Map(), requests = [], precached = [];
  let online = true, result = () => new Response('fresh', { headers: { 'content-type': 'text/html' } });
  let claims = 0, skips = 0, storageFails = false;
  const key = (request) => typeof request === 'string' ? new URL(request, base).href : request.url;
  const store = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const data = stores.get(name);
    return {
      match: async (request) => data.get(key(request))?.clone(),
      put: async (request, response) => { data.set(key(request), response.clone()); },
      keys: async () => [...data.keys()].map((url) => ({ url })),
      delete: async (request) => data.delete(key(request)),
      addAll: async (urls) => {
        for (const url of urls) {
          const absolute = key(url); precached.push(absolute);
          data.set(absolute, new Response(absolute.endsWith('.webmanifest') ? '{}' : 'old shell', {
            headers: { 'content-type': absolute.endsWith('.webmanifest') ? 'application/manifest+json' : 'text/html' },
          }));
        }
      },
    };
  };
  const caches = {
    open: async (name) => { if (storageFails) throw new Error('storage denied'); return store(name); },
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (request) => {
      for (const data of stores.values()) if (data.has(key(request))) return data.get(key(request)).clone();
    },
  };
  const self = {
    registration: { scope: base },
    addEventListener: (name, fn) => listeners.set(name, fn),
    clients: { claim: async () => { claims++; } },
    skipWaiting: async () => { skips++; },
  };
  vm.runInNewContext(source, {
    self, caches, URL, Response,
    fetch: async (request) => {
      requests.push(key(request));
      if (!online) throw new TypeError('offline');
      return result(request);
    },
  });
  async function dispatch(name, request) {
    const waits = []; let response;
    listeners.get(name)?.({ request, waitUntil: (p) => waits.push(p), respondWith: (p) => { response = p; } });
    const value = response ? await response : undefined;
    await Promise.all(waits);
    return value;
  }
  return {
    base, stores, requests, precached,
    install: () => dispatch('install'), activate: () => dispatch('activate'),
    request: (path, options = {}) => dispatch('fetch', {
      url: new URL(path, base).href, method: 'GET', mode: 'cors', headers: new Headers(), ...options,
    }),
    offline: () => { online = false; },
    respond: (fn) => { result = fn; },
    denyStorage: () => { storageFails = true; },
    stats: () => ({ claims, skips }),
  };
}

test('install follows registration scope, not a hard-coded /MED26 path, and waits safely', async () => {
  for (const path of ['/', '/MED26/', '/another/']) {
    const w = worker(`https://test.invalid${path}`); await w.install();
    assert.ok(w.precached.every((url) => url.startsWith(w.base)));
    assert.ok(w.precached.includes(`${w.base}index.html`));
    assert.equal(w.stats().skips, 0, 'must not replace an active exam tab immediately');
  }
});

test('never intercepts Supabase/private/API/OAuth/search/range/non-GET traffic', async () => {
  const w = worker(); await w.install();
  for (const [path, options] of [
    ['https://private.supabase.co/rest/v1/profiles', {}],
    ['https://private.supabase.co/storage/v1/object/sign/private.pdf?token=synthetic', {}],
    ['api/profile', {}], ['auth/callback?code=synthetic', { mode: 'navigate' }],
    ['auth/callback', { mode: 'navigate' }], ['?code=synthetic', { mode: 'navigate' }],
    ['assets/app-abc.js', { method: 'POST' }],
    ['assets/app-abc.js', { headers: new Headers({ authorization: 'Bearer synthetic' }) }],
    ['assets/app-abc.js', { headers: new Headers({ range: 'bytes=0-10' }) }],
    ['https://test.invalid/other/assets/app-abc.js', {}],
  ]) assert.equal(await w.request(path, options), undefined, path);
  assert.equal(w.requests.length, 0);
});

test('HTML is network-first and cached HTML is navigation-only offline fallback', async () => {
  const w = worker(); await w.install();
  const fresh = await w.request('./', { mode: 'navigate' });
  assert.equal(await fresh.text(), 'fresh');
  assert.equal(w.requests.length, 1, 'cached shell must not freeze the deployment');
  w.offline();
  assert.equal(await (await w.request('./', { mode: 'navigate' })).text(), 'fresh');
  const missing = await w.request('assets/missing-123.js');
  assert.equal(missing.type, 'error');
  assert.notEqual(missing.headers.get('content-type'), 'text/html');
});

test('cache only successful public static responses; do not persist HTTP failures/private responses', async () => {
  for (const [status, headers] of [[404, {}], [500, {}], [200, { 'cache-control': 'no-store' }], [200, { 'cache-control': 'private' }], [200, { 'content-type': 'text/html' }]]) {
    const w = worker(); await w.install();
    w.respond(() => new Response('uncacheable', { status, headers }));
    await w.request('assets/app-abc.js');
    const stored = [...w.stores.values()].some((data) => data.has(`${w.base}assets/app-abc.js`));
    assert.equal(stored, false, `${status} ${JSON.stringify(headers)}`);
  }
});

test('hashed application assets use cache after one successful fetch', async () => {
  const w = worker(); await w.install();
  w.respond(() => new Response('bundle', { headers: { 'content-type': 'text/javascript' } }));
  assert.equal(await (await w.request('assets/app-abc.js')).text(), 'bundle');
  w.offline();
  assert.equal(await (await w.request('assets/app-abc.js')).text(), 'bundle');
  assert.equal(w.requests.length, 1);
});

test('activation removes only this app/scope caches and the dangerous legacy cache', async () => {
  const w = worker(); await w.install();
  const current = [...w.stores.keys()][0];
  w.stores.set('med26-shell-%2FMED26%2F-v0', new Map());
  w.stores.set('med26-shell-v1', new Map());
  w.stores.set('med26-shell-%2Fother%2F-v2', new Map());
  w.stores.set('another-app', new Map());
  await w.activate();
  assert.ok(w.stores.has(current));
  assert.equal(w.stores.has('med26-shell-v1'), false);
  assert.equal(w.stores.has('med26-shell-%2FMED26%2F-v0'), false);
  assert.ok(w.stores.has('med26-shell-%2Fother%2F-v2'));
  assert.ok(w.stores.has('another-app'));
  assert.equal(w.stats().claims, 1);
});

test('blocked CacheStorage does not replace a successful network response with an error', async () => {
  const w = worker(); w.denyStorage();
  assert.equal(await (await w.request('./', { mode: 'navigate' })).text(), 'fresh');
});

test('asset cache has a hard cap across successive deployments without evicting the shell', async () => {
  const w = worker(); await w.install();
  w.respond(() => new Response('bundle', { headers: { 'content-type': 'text/javascript' } }));
  for (let index = 0; index < 85; index++) await w.request(`assets/app-${index}.js`);
  const data = [...w.stores.values()][0];
  assert.equal([...data.keys()].filter((url) => url.includes('/assets/')).length, 80);
  assert.ok(data.has(`${w.base}index.html`));
  assert.equal(data.has(`${w.base}assets/app-0.js`), false);
  assert.ok(data.has(`${w.base}assets/app-84.js`));
});
