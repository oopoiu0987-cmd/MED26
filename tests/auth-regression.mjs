// Focused source-level hook/element harness, not a browser or React DOM E2E test.
// All Supabase calls and storage are mocked; no real credentials or network calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const tick = () => new Promise(resolve => setImmediate(resolve));
const session = (id = 'A') => ({ access_token: `fixture-token-${id}`, user: { id, email: `${id}@example.test` } });
const role = value => ({ data: value === null ? null : { role: value }, error: null });

function hookHarness() {
  let slots = [], cursor = 0, pending = [], component, tree, dirty = false;
  const contexts = [];
  const equalDeps = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const react = {
    createContext(value) {
      const context = { value, Provider: function TestProvider() {} };
      contexts.push(context);
      return context;
    },
    useContext(context) { return context.value; },
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { value: typeof initial === 'function' ? initial() : initial };
      return [slots[index].value, value => {
        const next = typeof value === 'function' ? value(slots[index].value) : value;
        if (!Object.is(slots[index].value, next)) { slots[index].value = next; dirty = true; }
      }];
    },
    useMemo(fn, deps) {
      const index = cursor++;
      if (!slots[index] || !equalDeps(slots[index].deps, deps)) slots[index] = { value: fn(), deps };
      return slots[index].value;
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const previous = slots[index];
      if (!previous || !equalDeps(previous.deps, deps)) {
        slots[index] = { deps, cleanup: previous?.cleanup };
        pending.push(() => {
          slots[index].cleanup?.();
          slots[index].cleanup = effect();
        });
      }
    },
    useSyncExternalStore(_subscribe, snapshot) { return snapshot(); },
  };
  const render = () => {
    cursor = 0; pending = []; dirty = false;
    tree = component();
    for (const run of pending) run();
    if (contexts[0] && tree?.props?.value) contexts[0].value = tree.props.value;
    return tree;
  };
  return {
    react, contexts,
    mount(fn) { component = fn; return render(); },
    render,
    get tree() { return tree; },
    async flush() {
      await tick();
      for (let i = 0; i < 20; i++) {
        if (dirty) render();
        await tick();
        if (!dirty) return tree;
      }
      throw new Error('Hook harness did not settle');
    },
    unmount() { for (const slot of slots) slot?.cleanup?.(); },
  };
}

function storage() {
  const values = new Map();
  return {
    values, failReads: false, failWrites: false,
    getItem(key) { if (this.failReads) throw new Error('Storage blocked'); return values.get(key) ?? null; },
    setItem(key, value) { if (this.failWrites) throw new Error('Quota exceeded'); values.set(key, value); },
    removeItem(key) { values.delete(key); },
  };
}

function environment(base = '/') {
  const window = new EventTarget();
  window.location = { origin: 'https://example.test', search: '', hash: '' };
  return { window, localStorage: storage(), sessionStorage: storage(), base };
}

function load(relative, mocks, env) {
  const source = readFileSync(root + relative, 'utf8')
    .replaceAll('import.meta.env.BASE_URL', JSON.stringify(env.base));
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  const mockRequire = name => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name === 'react/jsx-runtime') return require(name);
    throw new Error(`Unmocked import: ${name}`);
  };
  new Function('require', 'module', 'exports', 'window', 'localStorage', 'sessionStorage', 'URL', 'URLSearchParams', 'Event', compiled)(
    mockRequire, module, module.exports, env.window, env.localStorage, env.sessionStorage, URL, URLSearchParams, Event,
  );
  return module.exports;
}

function provider({ base = '/', configured = true, initial = deferred(), roles = [] } = {}) {
  const env = environment(base), hooks = hookHarness();
  const calls = [], queries = [];
  let callback, unsubscribed = false;
  const backend = {
    auth: {
      getSession: () => initial.promise,
      onAuthStateChange(fn) { callback = fn; return { data: { subscription: { unsubscribe() { unsubscribed = true; } } } }; },
      async signInWithOAuth(request) { calls.push(request); return { error: null }; },
      async signOut() { callback('SIGNED_OUT', null); return { error: null }; },
    },
    from(table) {
      return {
        select(columns) {
          return {
            eq(column, id) {
              queries.push({ table, columns, column, id });
              return { maybeSingle: () => {
                const next = roles.shift();
                if (next === undefined) throw new Error('Role fixture missing');
                return next?.promise ?? Promise.resolve(next);
              } };
            },
          };
        },
      };
    },
  };
  const deployment = load('src/lib/deployment.ts', {}, env);
  const auth = load('src/lib/auth.tsx', {
    react: hooks.react,
    './deployment': deployment,
    './supabase': { isSupabaseConfigured: configured, supabase: configured ? backend : null },
  }, env);
  hooks.mount(() => auth.AuthProvider({ children: null }));
  return {
    env, hooks, auth, deployment, backend, initial, calls, queries,
    emit(event, next) { callback(event, next); },
    get value() { return hooks.tree.props.value; },
    get unsubscribed() { return unsubscribed; },
  };
}

function elements(tree) {
  const found = [];
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if ('props' in node) { found.push(node); walk(node.props.children); }
  };
  walk(tree);
  return found;
}
const text = node => {
  if (node === undefined || node === null || typeof node === 'boolean') return '';
  if (Array.isArray(node)) return node.map(text).join('');
  return typeof node === 'object' ? text(node.props?.children) : String(node);
};

function page(relative, authValue, { path = '/subjects', search = '', state = null, context = {}, env = environment() } = {}) {
  const hooks = hookHarness(), navigation = [];
  const deployment = load('src/lib/deployment.ts', {}, env);
  const fakeAuth = {
    useAuth: () => authValue,
    useAcademicContext: () => context,
    academicYears: [
      { value: 'second_medicine', label: 'السنة الثانية', detail: 'طب وجراحة' },
      { value: 'third_medicine', label: 'السنة الثالثة', detail: 'طب وجراحة' },
    ],
    saveAcademicContext: (id, choice) => {
      env.localStorage.setItem(id ? `med26-academic-context-v2:${id}` : 'med26-academic-context-v2', JSON.stringify(choice));
    },
  };
  const mocks = {
    react: hooks.react,
    'react-router-dom': {
      useLocation: () => ({ pathname: path, search, state }),
      useSearchParams: () => [new URLSearchParams(search)],
      useNavigate: () => (to, options) => navigation.push({ to, options }),
      Navigate: 'Navigate', Link: 'Link', NavLink: 'NavLink', Outlet: 'Outlet',
    },
    '../lib/auth': fakeAuth,
    '../lib/deployment': deployment,
    '../lib/supabase': { backend: { error: null } },
    '../components/admin/ui': { Notice: 'Notice', LoadingBlock: 'LoadingBlock' },
    './admin/ui': { Notice: 'Notice', LoadingBlock: 'LoadingBlock' },
    './ThemeToggle': { default: 'ThemeToggle' },
    '../components/PageHeader': { default: 'PageHeader' },
    '../components/EmptyState': { default: 'EmptyState' },
  };
  const component = load(relative, mocks, env).default;
  hooks.mount(component);
  return { hooks, navigation, env, get tree() { return hooks.tree; } };
}

const student = { configured: true, loading: false, ready: true, sessionError: false, retrySession() {}, user: session().user, role: 'student', isStaff: false, roleError: false, retryRole() {} };

test('safe return paths normalize dot/case/encoded routes and reject setup loops/external URLs', () => {
  const env = environment(), d = load('src/lib/deployment.ts', {}, env);
  for (const path of [null, '//evil.test', '/\\evil.test', '/%2f%2fevil', '/%5cevil', '/%00evil', '/x/../entry?next=/admin', '/ENTRY/', '/e%6etry', '/onboarding', '/modules?x=1', '/%2e%2e/entry', '/auth/callback']) {
    assert.equal(d.safeReturnPath(path), '/subjects', String(path));
  }
  assert.equal(d.safeReturnPath('/banks/id/study?queue=saved'), '/banks/id/study?queue=saved');
  assert.equal(d.authCallbackUrl('https://user.github.io', '/MED26/'), 'https://user.github.io/MED26/#/auth/callback');
  assert.equal(d.authCallbackUrl('https://example.test'), 'https://example.test/auth/callback');
});

test('a newer auth event wins over a slow initial getSession result and clears loading', async () => {
  const p = provider({ roles: [role('student')] });
  assert.equal(p.value.ready, false);
  p.emit('SIGNED_IN', session('B'));
  await p.hooks.flush();
  assert.equal(p.value.user.id, 'B');
  assert.equal(p.value.ready, true);
  p.initial.resolve({ data: { session: session('A') } });
  await p.hooks.flush();
  assert.equal(p.value.user.id, 'B');
  assert.deepEqual(p.queries.map(q => q.id), ['B']);
  p.hooks.unmount();
});

test('same-user re-login discards the old owner role; token renewal revalidates without resetting study state', async () => {
  const second = deferred(), refreshed = deferred();
  const p = provider({ roles: [role('owner'), second, refreshed] });
  p.initial.resolve({ data: { session: session() } });
  await p.hooks.flush();
  assert.equal(p.value.isStaff, true);
  p.emit('SIGNED_OUT', null); await p.hooks.flush();
  assert.equal(p.value.role, null);
  p.emit('SIGNED_IN', session()); await p.hooks.flush();
  assert.equal(p.value.ready, false);
  assert.equal(p.value.isStaff, false);
  second.resolve(role('student')); await p.hooks.flush();
  assert.equal(p.value.ready, true);
  assert.equal(p.value.role, 'student');
  p.emit('TOKEN_REFRESHED', session()); await p.hooks.flush();
  assert.equal(p.value.ready, true);
  assert.equal(p.queries.length, 3);
  refreshed.resolve(role('admin')); await p.hooks.flush();
  assert.equal(p.value.isStaff, true);
  assert.equal(p.value.ready, true);
  p.emit('SIGNED_IN', session()); await p.hooks.flush();
  assert.equal(p.queries.length, 3);
  assert.equal(p.value.ready, true);
  p.hooks.unmount();
});

test('late previous-account role results are ignored', async () => {
  const old = deferred(), current = deferred();
  const p = provider({ roles: [old, current] });
  p.initial.resolve({ data: { session: session('A') } }); await p.hooks.flush();
  p.emit('SIGNED_IN', session('B')); await p.hooks.flush();
  current.resolve(role('student')); await p.hooks.flush();
  old.resolve(role('owner')); await p.hooks.flush();
  assert.equal(p.value.user.id, 'B');
  assert.equal(p.value.role, 'student');
  p.hooks.unmount();
});

test('rejected/missing/invalid role is an explicit retriable failure, not a student fallback', async () => {
  for (const bad of [role(null), role('unexpected'), { data: null, error: { code: 'network' } }]) {
    const p = provider({ roles: [bad, role('admin')] });
    p.initial.resolve({ data: { session: session() } }); await p.hooks.flush();
    assert.equal(p.value.ready, true); assert.equal(p.value.roleError, true);
    assert.equal(p.value.role, null); assert.equal(p.value.isStaff, false);
    p.value.retryRole(); await p.hooks.flush();
    assert.equal(p.value.roleError, false); assert.equal(p.value.isStaff, true);
    p.hooks.unmount();
  }
  const rejected = deferred();
  const p = provider({ roles: [rejected] });
  p.initial.resolve({ data: { session: session() } }); await p.hooks.flush();
  rejected.reject(new Error('offline')); await p.hooks.flush();
  assert.equal(p.value.roleError, true); assert.equal(p.value.ready, true);
  p.hooks.unmount();
});

test('initial failures and unmount settle safely without applying stale events', async () => {
  const p = provider();
  p.emit('INITIAL_SESSION', null);
  p.initial.reject(new Error('offline')); await p.hooks.flush();
  assert.equal(p.value.loading, false); assert.equal(p.value.user, null);
  assert.equal(p.value.sessionError, true); assert.equal(p.value.ready, false);
  assert.equal(p.value.isGuest, false);
  p.hooks.unmount(); assert.equal(p.unsubscribed, true);
  p.emit('SIGNED_IN', session('B')); await p.hooks.flush();
  assert.equal(p.value.user, null);
  const guest = provider({ configured: false });
  assert.equal(guest.value.ready, true); assert.equal(guest.value.configured, false);
  guest.hooks.unmount();
});

test('resolved getSession errors are retriable and cannot silently save work as a guest', async () => {
  const p = provider({ roles: [role('student')] });
  p.initial.resolve({ data: { session: null }, error: { message: 'offline' } });
  await p.hooks.flush();
  assert.equal(p.value.sessionError, true); assert.equal(p.value.isGuest, false);
  p.backend.auth.getSession = async () => ({ data: { session: session() }, error: null });
  p.value.retrySession(); await p.hooks.flush();
  assert.equal(p.value.sessionError, false); assert.equal(p.value.ready, true);
  assert.equal(p.value.user.id, 'A'); assert.equal(p.value.role, 'student');
  p.hooks.unmount();
});

test('production and subpath Google requests both preserve a safe return path; storage failure does not crash login', async () => {
  for (const base of ['/', '/MED26/']) {
    const p = provider({ base });
    await p.value.signInWithGoogle('/admin/platform?tab=content');
    assert.equal(p.env.sessionStorage.getItem('med26-auth-return'), '/admin/platform?tab=content');
    assert.equal(p.calls[0].provider, 'google');
    assert.equal(p.calls[0].options.redirectTo, p.deployment.authCallbackUrl(p.env.window.location.origin, base));
    p.env.sessionStorage.failWrites = true;
    await p.value.signInWithGoogle('/subjects');
    assert.equal(p.calls.length, 2);
    assert.equal(p.env.sessionStorage.getItem('med26-auth-return'), null);
    p.hooks.unmount();
  }
});

test('academic parser rejects null, arrays, unknown years, and mismatched modules', () => {
  const p = provider({ configured: false });
  for (const raw of ['null', 'false', '[]', 'bad json', '{}', '{"year":"unknown","module":"MSS"}']) assert.deepEqual(p.auth.parseAcademicContext(raw), {});
  assert.deepEqual(p.auth.parseAcademicContext('{"year":"second_medicine","module":"MSS"}'), { year: 'second_medicine', module: 'MSS' });
  assert.equal(p.auth.parseAcademicContext('{"year":"third_medicine","module":"MSS"}').module, undefined);
  p.hooks.unmount();
});

test('academic saves are account-scoped and preserve legacy data; failed saves never replace data', () => {
  const p = provider({ configured: false });
  const key = 'med26-academic-context-v2';
  const legacy = '{"year":"second_medicine","module":"MSS"}';
  p.env.localStorage.setItem(key, legacy);
  let notifications = 0;
  p.env.window.addEventListener('med26-academic-change', () => notifications++);
  p.auth.saveAcademicContext('A', { year: 'third_medicine' });
  p.auth.saveAcademicContext('B', { year: 'second_medicine', module: 'MSS' });
  assert.equal(notifications, 2);
  assert.equal(p.env.localStorage.getItem(key), legacy);
  assert.equal(JSON.parse(p.env.localStorage.getItem(`${key}:A`)).year, 'third_medicine');
  assert.equal(JSON.parse(p.env.localStorage.getItem(`${key}:B`)).module, 'MSS');
  p.env.localStorage.failWrites = true;
  assert.throws(() => p.auth.saveAcademicContext('A', { year: 'second_medicine' }));
  assert.equal(JSON.parse(p.env.localStorage.getItem(`${key}:A`)).year, 'third_medicine');
  p.hooks.unmount();
});

test('Layout keeps entry accessible, blocks unresolved roles, and preserves full academic return path', () => {
  for (const path of ['/entry', '/ENTRY/', '/e%6etry']) {
    const p = page('src/components/Layout.tsx', student, { path });
    assert.notEqual(p.tree.type, 'Navigate', path);
    assert.ok(elements(p.tree).some(e => e.type === 'Outlet'));
  }
  const choice = page('src/components/Layout.tsx', student, { path: '/banks/id/study', search: '?queue=saved' });
  assert.equal(choice.tree.type, 'Navigate');
  assert.equal(choice.tree.props.to, '/onboarding');
  assert.equal(choice.tree.props.state.from, '/banks/id/study?queue=saved');
  const moduleChoice = page('src/components/Layout.tsx', student, { context: { year: 'second_medicine' } });
  assert.equal(moduleChoice.tree.props.to, '/modules');
  const pending = page('src/components/Layout.tsx', { ...student, ready: false });
  assert.ok(elements(pending.tree).some(e => e.type === 'LoadingBlock'));
  assert.ok(!elements(pending.tree).some(e => e.type === 'Outlet'));
  const failed = page('src/components/Layout.tsx', { ...student, roleError: true });
  assert.ok(elements(failed.tree).some(e => e.type === 'Notice'));
  assert.notEqual(failed.tree.type, 'Navigate');
  const unavailable = page('src/components/Layout.tsx', { ...student, user: null, ready: false, sessionError: true });
  assert.ok(elements(unavailable.tree).some(e => e.type === 'Notice'));
  assert.ok(!elements(unavailable.tree).some(e => e.type === 'Outlet'));
});

test('OAuth callback honors return targets, rejects hostile targets, and retains them on role failure', () => {
  const env = environment(); env.sessionStorage.setItem('med26-auth-return', '/admin/platform');
  const callback = page('src/pages/AuthCallbackPage.tsx', { ...student, isStaff: true, role: 'admin' }, { env });
  assert.equal(callback.tree.type, 'Navigate'); assert.equal(callback.tree.props.to, '/admin/platform');
  assert.equal(env.sessionStorage.getItem('med26-auth-return'), null);
  const hostile = page('src/pages/AuthCallbackPage.tsx', student, { search: '?next=https://evil.test' });
  assert.equal(hostile.tree.props.to, '/onboarding');
  env.sessionStorage.setItem('med26-auth-return', '/banks/id/study');
  const failed = page('src/pages/AuthCallbackPage.tsx', { ...student, roleError: true }, { env });
  assert.equal(failed.tree.type, 'Notice');
  assert.equal(env.sessionStorage.getItem('med26-auth-return'), '/banks/id/study');
});

test('HashRouter OAuth cancellation and outer query errors display an error instead of content/setup', () => {
  const env = environment('/MED26/');
  env.window.location.hash = '#error=access_denied&error_description=Cancelled';
  const layout = page('src/components/Layout.tsx', student, { env, path: '/' });
  assert.equal(layout.tree.type, 'Navigate');
  assert.match(layout.tree.props.to, /^\/auth\/callback\?error=access_denied/);
  const callback = page('src/pages/AuthCallbackPage.tsx', { ...student, ready: false }, { env });
  assert.equal(callback.tree.type, 'Notice');
  env.window.location.hash = '#/auth/callback';
  env.window.location.search = '?error_code=cancelled';
  const outer = page('src/pages/AuthCallbackPage.tsx', student, { env });
  assert.equal(outer.tree.type, 'Notice');
});

test('academic selection preserves return state and handles blocked writes without navigation', async () => {
  const state = { from: '/banks/id/study?queue=saved' };
  const year = page('src/pages/OnboardingPage.tsx', student, { state });
  elements(year.tree).find(e => e.type === 'button').props.onClick();
  assert.equal(year.navigation[0].to, '/modules');
  assert.equal(year.navigation[0].options.state.from, state.from);
  const modulePage = page('src/pages/ModulesPage.tsx', student, { state, context: { year: 'second_medicine' } });
  elements(modulePage.tree).find(e => e.type === 'button').props.onClick();
  assert.equal(modulePage.navigation[0].to, state.from);
  const blocked = page('src/pages/OnboardingPage.tsx', student);
  blocked.env.localStorage.failWrites = true;
  elements(blocked.tree).find(e => e.type === 'button').props.onClick(); await blocked.hooks.flush();
  assert.equal(blocked.navigation.length, 0);
  assert.ok(elements(blocked.tree).some(e => e.props.role === 'alert'));
  const blockedModule = page('src/pages/ModulesPage.tsx', student, { context: { year: 'second_medicine' } });
  blockedModule.env.localStorage.failWrites = true;
  elements(blockedModule.tree).find(e => e.type === 'button').props.onClick(); await blockedModule.hooks.flush();
  assert.equal(blockedModule.navigation.length, 0);
  assert.ok(elements(blockedModule.tree).some(e => e.props.role === 'alert'));
});

test('ModulesPage waits for auth and missing year returns to setup without losing target', () => {
  const pending = page('src/pages/ModulesPage.tsx', { ...student, ready: false });
  assert.equal(pending.tree.type, 'LoadingBlock');
  const missing = page('src/pages/ModulesPage.tsx', student, { state: { from: '/dashboard' } });
  assert.equal(missing.tree.props.to, '/onboarding');
  assert.equal(missing.tree.props.state.from, '/dashboard');
});

test('continue as guest signs out the current account first, and failed logout does not navigate', async () => {
  let signedOut = 0;
  const auth = { ...student, signInWithGoogle: async () => {}, signOut: async () => { signedOut++; } };
  const entry = page('src/pages/EntryPage.tsx', auth, { path: '/entry' });
  await elements(entry.tree).find(e => e.type === 'button' && text(e).includes('متابعة كضيف')).props.onClick();
  assert.equal(signedOut, 1); assert.equal(entry.navigation[0].to, '/onboarding');
  const failure = page('src/pages/EntryPage.tsx', { ...auth, signOut: async () => { throw new Error('offline'); } }, { path: '/entry' });
  await elements(failure.tree).find(e => e.type === 'button' && text(e).includes('متابعة كضيف')).props.onClick();
  await failure.hooks.flush();
  assert.equal(failure.navigation.length, 0);
  assert.ok(elements(failure.tree).some(e => e.props.role === 'alert'));
});
