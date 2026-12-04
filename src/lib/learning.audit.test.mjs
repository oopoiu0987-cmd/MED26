// Executes transpiled production modules with local hook/API doubles. No browser,
// credentials, network, added dependency, or production database is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function loadModule(path, mocks, globals = {}) {
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: (name) => {
    if (!(name in mocks)) throw new Error(`Missing mock: ${name}`);
    return mocks[name];
  }, Object, Array, Map, Set, Promise, Error, JSON, Number, Date, URLSearchParams, console: { error() {} }, ...globals }, { filename: path });
  return exports;
}
function harness() {
  const slots = []; let cursor = 0, dirty = false, effects = [], output, run;
  const depsEqual = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!slots[i]) slots[i] = { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, (next) => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; dirty = true; }];
    },
    useRef(initial) { const i = cursor++; return (slots[i] ??= { current: initial }); },
    useEffect(fn, deps) {
      const i = cursor++, old = slots[i];
      if (!old || !depsEqual(old.deps, deps)) {
        slots[i] = { deps, cleanup: old?.cleanup };
        effects.push(() => { old?.cleanup?.(); slots[i].cleanup = fn(); });
      }
    },
    useCallback(fn, deps) { const i = cursor++; if (!slots[i] || !depsEqual(slots[i].deps, deps)) slots[i] = { deps, value: fn }; return slots[i].value; },
  };
  const render = () => {
    cursor = 0; dirty = false; output = run();
    const jobs = effects; effects = []; jobs.forEach((fn) => fn());
    return output;
  };
  return { react, mount(fn) { run = fn; render(); return this; }, render, get value() { return output; }, async settle() {
    for (let i = 0; i < 8; i++) { await new Promise((resolve) => setImmediate(resolve)); if (dirty) render(); }
    return output;
  }, unmount() { slots.forEach((slot) => slot?.cleanup?.()); } };
}
class UserError extends Error {}
function learningFixture() {
  const h = harness();
  let auth = { ready: true, user: null };
  const storage = new Map();
  const guest = { answers: {}, bookmarks: [] };
  const calls = { checked: [], recorded: [], writes: [], reads: [] };
  let check = async () => ({ isCorrect: true, correctIndex: 0, explanation: '' });
  let progress = async () => new Map();
  let bookmarks = async () => new Set();
  let write = async () => ({ error: null });
  let read = async () => ({ data: [], error: null });
  const client = { from(table) {
    const query = { table, eq: [], range: null };
    const chain = {
      select(columns) { query.columns = columns; return chain; },
      eq(column, value) { query.eq.push([column, value]); return chain; },
      in() { return chain; }, order() { return chain; },
      range(start, end) { query.range = [start, end]; return chain; },
      upsert(row, options) { query.row = row; query.options = options; query.kind = 'upsert'; return chain; },
      delete() { query.kind = 'delete'; return chain; },
      then(resolve, reject) {
        if (query.kind) { calls.writes.push(query); return write(query).then(resolve, reject); }
        calls.reads.push(query); return read(query).then(resolve, reject);
      },
    };
    return chain;
  } };
  const module = loadModule('src/lib/learning.ts', {
    react: h.react, './auth': { useAuth: () => auth }, './errors': { describeError: () => 'تعذّر الحفظ.', UserError },
    './supabase': { supabase: client },
    './quiz': {
      checkAnswer: (...args) => { calls.checked.push(args); return check(...args); },
      loadRegisteredProgress: (...args) => progress(...args), loadRegisteredBookmarks: (...args) => bookmarks(...args),
      addBookmark: async () => {}, removeBookmark: async () => {},
    },
    './guestProgress': {
      getGuestProgress: () => guest,
      recordGuestAnswer: (...args) => { calls.recorded.push(args); },
      clearGuestAnswers: () => {}, toggleGuestBookmark: () => true,
    },
  }, { localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) } });
  return { h, module, storage, guest, calls, setAuth(value) { auth = value; }, setCheck(value) { check = value; }, setProgress(value) { progress = value; }, setBookmarks(value) { bookmarks = value; }, setWrite(value) { write = value; }, setRead(value) { read = value; } };
}

test('guest checklist survives loading/remount and malformed stored values are rejected', async () => {
  const f = learningFixture();
  f.storage.set('med26-completed-banks:guest', '{"bank-a":true,"bank-b":"true"}');
  assert.deepEqual(f.module.readCompletedBanks('med26-completed-banks:guest'), { 'bank-a': true });
  f.h.mount(() => f.module.useBankChecklist());
  await f.h.settle();
  assert.deepEqual(f.h.value.completed, { 'bank-a': true });
  assert.equal(f.h.value.canToggle, true);
  await f.h.value.toggle('bank-b'); await f.h.settle();
  assert.deepEqual(JSON.parse(f.storage.get('med26-completed-banks:guest')), { 'bank-a': true, 'bank-b': true });
  assert.equal(f.calls.writes.length, 0);
  f.h.unmount();
  const remounted = learningFixture();
  for (const [key, value] of f.storage) remounted.storage.set(key, value);
  remounted.h.mount(() => remounted.module.useBankChecklist()); await remounted.h.settle();
  assert.equal(remounted.h.value.completed['bank-b'], true);
  f.storage.set('invalid', 'null'); assert.equal(Object.keys(f.module.readCompletedBanks('invalid')).length, 0);
  f.storage.set('invalid', '[]'); assert.equal(Object.keys(f.module.readCompletedBanks('invalid')).length, 0);
});

test('checklist waits for auth, uses explicit identity/DO NOTHING, catches failed writes without false completion', async () => {
  const f = learningFixture();
  f.setAuth({ ready: false, user: { id: 'student' } });
  f.h.mount(() => f.module.useBankChecklist()); await f.h.settle();
  assert.equal(f.calls.reads.length, 0);
  f.setAuth({ ready: true, user: { id: 'student' } }); f.h.render(); await f.h.settle();
  f.setWrite(async () => ({ error: { code: '42501' } }));
  await f.h.value.toggle('bank'); await f.h.settle();
  assert.equal(f.h.value.completed.bank, undefined);
  assert.ok(f.h.value.error);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.writes[0].row)), { user_id: 'student', bank_id: 'bank' });
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.writes[0].options)), { onConflict: 'user_id,bank_id', ignoreDuplicates: true });
});

test('checklist duplicate clicks are serialized; late saves cannot write a different account or guest storage', async () => {
  const f = learningFixture(); const save = deferred();
  f.setAuth({ ready: true, user: { id: 'student' } });
  f.h.mount(() => f.module.useBankChecklist()); await f.h.settle();
  f.setWrite(() => save.promise);
  const toggle = f.h.value.toggle;
  const first = toggle('bank'); const duplicate = toggle('bank');
  await new Promise((r) => setImmediate(r));
  assert.equal(f.calls.writes.length, 1);
  f.setAuth({ ready: true, user: null }); f.h.render(); await f.h.settle();
  save.resolve({ error: null }); await Promise.all([first, duplicate]); await f.h.settle();
  assert.deepEqual(f.h.value.completed, {});
  assert.equal(f.storage.has('med26-completed-banks:guest'), false);
});

test('checklist paginates beyond Supabase default row limit', async () => {
  const f = learningFixture();
  f.setAuth({ ready: true, user: { id: 'student' } });
  f.setRead(async (query) => ({ data: query.range[0] === 0 ? Array.from({ length: 1000 }, (_, i) => ({ bank_id: `bank-${i}` })) : [{ bank_id: 'bank-1000' }], error: null }));
  f.h.mount(() => f.module.useBankChecklist()); await f.h.settle();
  assert.equal(Object.keys(f.h.value.completed).length, 1001);
  assert.deepEqual(f.calls.reads.map((query) => query.range), [[0, 999], [1000, 1999]]);
});

test('learning rejects double submissions and late answers after switching banks/accounts', async () => {
  const f = learningFixture(), answer = deferred(); let bank = 'bank-a';
  f.setCheck(() => answer.promise);
  f.h.mount(() => f.module.useLearning(bank)); await f.h.settle();
  const submit = f.h.value.submit;
  const first = submit('question-a', 0);
  await assert.rejects(submit('question-a', 0), /جارٍ حفظ/);
  bank = 'bank-b'; f.setAuth({ ready: true, user: { id: 'student' } }); f.h.render(); await f.h.settle();
  answer.resolve({ isCorrect: true, correctIndex: 0, explanation: '' });
  await assert.rejects(first, /تغيّر الحساب أو البنك/); await f.h.settle();
  assert.equal(f.calls.checked.length, 1);
  assert.equal(f.calls.recorded.length, 0);
  assert.equal(f.h.value.answers.size, 0);
});

test('learning never carries previous account answers into a failed new-account load', async () => {
  const f = learningFixture();
  f.setAuth({ ready: true, user: { id: 'student-a' } });
  f.setProgress(async () => new Map([['question-a', { selected: 0, isCorrect: true }]]));
  f.h.mount(() => f.module.useLearning('bank')); await f.h.settle();
  assert.equal(f.h.value.answers.size, 1);
  f.setAuth({ ready: true, user: { id: 'student-b' } });
  f.setProgress(async () => { throw new Error('offline'); }); f.h.render(); await f.h.settle();
  assert.ok(f.h.value.error); assert.equal(f.h.value.answers.size, 0);
  await assert.rejects(f.h.value.submit('question-b', 0), /انتظر تحميل/);
});

test('corrupted guest answer entries do not crash learning or become valid feedback', async () => {
  const f = learningFixture();
  f.guest.answers = { null: null, bad: { selected: '0', correct: true }, valid: { selected: 1, correct: false } };
  f.h.mount(() => f.module.useLearning('bank')); await f.h.settle();
  assert.equal(f.h.value.error, null); assert.equal(f.h.value.answers.size, 1);
  assert.equal(f.h.value.answers.get('valid').isCorrect, false);
});

function catalogFixture() {
  const queries = []; let response = () => ({ data: [], error: null });
  const client = { from(table) {
    const query = { table, filters: [], orders: [] }; queries.push(query);
    const chain = {
      select(columns) { query.columns = columns; return chain; },
      eq(key, value) { query.filters.push([key, value]); return chain; },
      order(key) { query.orders.push(key); return chain; },
      range(start, end) { query.range = [start, end]; return chain; },
      maybeSingle() { query.single = true; return chain; },
      then(resolve, reject) { return Promise.resolve(response(query)).then(resolve, reject); },
    }; return chain;
  } };
  client.rpc = (name) => client.from(`rpc:${name}`);
  const module = loadModule('src/lib/catalog.ts', { './supabase': { supabase: client }, './errors': { UserError } });
  return { module, queries, setResponse(value) { response = value; } };
}
const uuid = '33000000-0000-0000-0000-000000000020';
test('every catalog/deck student query enforces publication including all ancestors', async () => {
  const f = catalogFixture(); f.setResponse((query) => ({ data: query.single ? null : [], error: null }));
  await f.module.listSubjects(); await f.module.getSubject(uuid);
  await f.module.listLessons(uuid); await f.module.getLesson(uuid);
  await f.module.listBanks(uuid); await f.module.getBank(uuid);
  await f.module.listPublishedDecks(); await f.module.loadPublishedDeck(uuid, 'student');
  for (const query of f.queries) {
    if (query.table === 'flashcard_reviews') { assert.ok(query.filters.some(([key, value]) => key === 'user_id' && value === 'student')); continue; }
    const filters = Object.fromEntries(query.filters);
    if (query.table === 'flashcards') {
      assert.equal(filters['flashcard_decks.is_published'], true);
      assert.equal(filters['flashcard_decks.lessons.is_published'], true);
      assert.equal(filters['flashcard_decks.lessons.subjects.is_published'], true);
    } else {
      assert.equal(filters.is_published, true);
      if (query.table === 'lessons') assert.equal(filters['subjects.is_published'], true);
      if (query.table === 'question_banks' || query.table === 'flashcard_decks') {
        assert.equal(filters['lessons.is_published'], true); assert.equal(filters['lessons.subjects.is_published'], true);
      }
    }
  }
});

test('catalog traverses 1001 rows, preserves stable tie-break ordering, and propagates errors', async () => {
  const f = catalogFixture();
  f.setResponse((query) => ({ data: query.range[0] === 0 ? Array.from({ length: 1000 }, (_, i) => ({ id: String(i), title: 'Same title', description: null })) : [{ id: '1000', title: 'Last', description: null }], error: null }));
  assert.equal((await f.module.listSubjects()).length, 1001);
  assert.deepEqual(f.queries.map((query) => query.range), [[0, 999], [1000, 1999]]);
  assert.deepEqual(f.queries[0].orders, ['sort_order', 'title', 'id']);
  const error = { code: 'offline' }; f.setResponse(() => ({ data: null, error }));
  await assert.rejects(f.module.listSubjects(), (value) => value === error);
  const unavailable = loadModule('src/lib/catalog.ts', { './supabase': { supabase: null }, './errors': { UserError } });
  await assert.rejects(unavailable.listSubjects(), /غير مهيأة/);
});

const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: 'Fragment' };
const component = (name) => ({ default: name });
function pageMocks(states, h = harness()) {
  let index = 0;
  const mocks = {
    react: h.react, 'react/jsx-runtime': jsx,
    'react-router-dom': { useParams: () => ({ subjectId: 'subject-a', lessonId: 'lesson' }), Link: 'Link' },
    '../lib/useAsync': { useAsync: () => states[index++] }, '../lib/catalog': { getSubject() {}, getLesson() {}, listLessons() {}, listBanks() {} },
    '../components/admin/ui': { ActionButton: 'ActionButton' },
    '../components/Breadcrumbs': component('Breadcrumbs'), '../components/ContentCard': component('ContentCard'),
    '../components/EmptyState': component('EmptyState'), '../components/PageHeader': component('PageHeader'), '../components/SkeletonList': component('SkeletonList'),
    './NotFoundPage': component('NotFoundPage'),
  };
  return mocks;
}
const success = (data) => ({ data, error: null, loading: false, reload() {} });
test('lesson route under a different subject renders NotFound, not false academic breadcrumbs', () => {
  const module = loadModule('src/pages/LessonPage.tsx', pageMocks([success({ title: 'A' }), success({ subjectId: 'subject-b', title: 'Other lesson' }), success([{ id: 'bank' }])]));
  assert.equal(module.default().type, 'NotFoundPage');
});
test('subject/lesson parent load errors are visible, not an ellipsis/empty content success', () => {
  const failed = { loading: false, error: new Error('offline'), reload() {} };
  const subject = loadModule('src/pages/SubjectPage.tsx', pageMocks([failed, success([])]));
  assert.equal(subject.default().type, 'EmptyState');
  const lesson = loadModule('src/pages/LessonPage.tsx', pageMocks([success({ title: 'A' }), failed, success([])]));
  assert.equal(lesson.default().type, 'EmptyState');
});

function descendants(node) {
  if (!node || typeof node !== 'object') return [];
  const children = node.props?.children;
  return [node, ...(Array.isArray(children) ? children : [children]).flatMap(descendants)];
}
test('simulator submit resumes saved bank rather than applying chosen new configuration', () => {
  const h = harness(), navigated = [];
  const catalog = [{ id: 'new-bank', lesson_id: 'lesson', lesson_title: 'Lesson', subject_id: 'subject', subject_title: 'Subject', count: 50 }];
  let call = 0;
  const module = loadModule('src/pages/SimulatorPage.tsx', {
    react: h.react, 'react/jsx-runtime': jsx,
    'react-router-dom': { Link: 'Link', useNavigate: () => (value) => navigated.push(value) },
    '../components/ConfirmDialog': component('ConfirmDialog'), '../lib/useAction': { useAction: () => ({ busy: false, error: null }) },
    '../lib/platform': { rpc() {}, getExamCatalog() {}, platformClient() {} },
    '../lib/auth': { useAuth: () => ({ ready: true, user: { id: 'student' } }) },
    '../lib/useAsync': { useAsync: () => (call++ % 2 === 0 ? success(catalog) : success({ id: 'attempt', bank_id: 'saved-bank', total: 10 })) },
    '../components/PageHeader': component('PageHeader'), '../components/EmptyState': component('EmptyState'),
    '../components/admin/ui': { ActionButton: 'ActionButton', LoadingBlock: 'LoadingBlock', Notice: 'Notice', inputCls: '' },
  });
  const workspace = module.default(); h.mount(() => workspace.type());
  const form = descendants(h.value).find((node) => node.type === 'form');
  assert.equal(form.props.noValidate, true);
  form.props.onSubmit({ preventDefault() {} });
  assert.deepEqual(navigated, ['/banks/saved-bank/exam']);
  const submit = descendants(form).find((node) => node.type === 'ActionButton' && node.props.type === 'submit');
  assert.equal(submit.props.disabled, false, 'saved session should not require a new lesson selection');
});

test('flashcards respect future schedules, serialize grading, advance without skipping and offer a server refresh', async () => {
  const h = harness(), grade = deferred(); let calls = 0, reloads = 0, grades = 0;
  const cards = [{ id: 'a', front: 'A', back: 'A back' }, { id: 'b', front: 'B', back: 'B back' }, { id: 'c', front: 'C', back: 'C back' }];
  const reviews = [{ card_id: 'c', due_at: new Date(Date.now() + 86400000).toISOString() }];
  const module = loadModule('src/pages/FlashcardsPage.tsx', {
    react: h.react, 'react/jsx-runtime': jsx,
    '../lib/auth': { useAuth: () => ({ ready: true, user: { id: 'student' } }) },
    '../lib/platform': { gradeCard: async () => { grades++; await grade.promise; } },
    '../lib/catalog': { listPublishedDecks() {}, loadPublishedDeck() {} },
    '../lib/useAction': { useAction: () => ({ busy: false, error: null, run: async (fn) => fn() }) },
    '../lib/useAsync': { useAsync: (_load, key) => {
      if (calls++ % 2 === 0) return success([{ id: uuid, title: 'Deck' }]);
      return { ...success(key.startsWith('|') ? null : { cards, reviews }), reload: () => { reloads++; } };
    } },
    '../components/PageHeader': component('PageHeader'), '../components/EmptyState': component('EmptyState'),
    '../components/quiz/MedicalExplanation': component('MedicalExplanation'),
    '../components/admin/ui': { ActionButton: 'ActionButton', LoadingBlock: 'LoadingBlock', Notice: 'Notice', inputCls: '' },
  });
  const workspace = module.default(); h.mount(() => workspace.type());
  descendants(h.value).find((node) => node.type === 'select').props.onChange({ target: { value: uuid } }); h.render();
  assert.equal(descendants(h.value).find((node) => node.type === 'MedicalExplanation').props.text, 'A');
  descendants(h.value).find((node) => node.type === 'button').props.onClick(); h.render();
  const gradeButton = descendants(h.value).find((node) => node.type === 'ActionButton' && node.key === 0);
  const first = gradeButton.props.onClick(); const duplicate = gradeButton.props.onClick();
  assert.equal(grades, 1);
  grade.resolve(); await Promise.all([first, duplicate]); await h.settle();
  assert.equal(descendants(h.value).find((node) => node.type === 'MedicalExplanation').props.text, 'B');
  reviews.push({ card_id: 'a', due_at: new Date(Date.now() + 86400000).toISOString() });
  descendants(h.value).find((node) => node.type === 'ActionButton' && node.props.children === 'تحديث البطاقات المستحقة').props.onClick(); h.render();
  assert.equal(reloads, 1);
  assert.equal(descendants(h.value).find((node) => node.type === 'MedicalExplanation').props.text, 'B');
  descendants(h.value).find((node) => node.type === 'input' && node.props.type === 'checkbox').props.onChange({ target: { checked: true } }); h.render();
  assert.equal(descendants(h.value).find((node) => node.type === 'MedicalExplanation').props.text, 'A', 'free study should include future-due cards');
});

test('published task RPC paginates 1001 banks, keeps actual question counts and never silently falls back', async () => {
  const f = catalogFixture();
  f.setResponse((query) => ({ data: query.range[0] === 0 ? Array.from({ length: 1000 }, (_, i) => ({ id: String(i), title: 'Bank', lesson_id: 'lesson', lesson_title: 'Lesson', subject_id: 'subject', subject_title: 'Subject', question_count: '7' })) : [{ id: 'last', title: 'Last', question_count: 3 }], error: null }));
  const banks = await f.module.listPublishedBankTasks();
  assert.equal(banks.length, 1001); assert.equal(banks[0].questionCount, 7); assert.equal(banks[1000].questionCount, 3);
  assert.deepEqual(f.queries.map((query) => query.range), [[0, 999], [1000, 1999]]);
  const error = { code: 'PGRST202' }; f.setResponse(() => ({ data: null, error }));
  await assert.rejects(f.module.listPublishedBankTasks(), (value) => value === error);
  assert.ok(f.queries.every((query) => query.table === 'rpc:student_bank_catalog'));
});
