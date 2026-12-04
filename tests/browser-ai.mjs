// Setup: npm install --prefix work/tools playwright@1.56.1 (verification only).
// Start Vite with fake VITE_SUPABASE_URL=http://127.0.0.1:54321 and VITE_SUPABASE_PUBLISHABLE_KEY=test-placeholder.
import { chromium, APP_BASE } from './playwright-runtime.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const browser = await chromium.launch({
  executablePath: process.env.MED26_CHROMIUM || '/usr/bin/chromium',
  headless: true,
  args: ['--no-sandbox'],
});
const bank = '00000000-0000-0000-0000-000000000010',
  id = '00000000-0000-0000-0000-000000000020';
const q = {
  body: 'Source-grounded medical question',
  choices: ['Option A', 'Option B'],
  correctIndex: null,
  explanation: 'Metoprolol يثبط Beta 1 receptor وفق المصدر.',
  distractors: ['صحيح وفق المصدر: Beta 1', 'غير صحيح: Beta 2'],
  highYield: 'Exam point.',
  sourcePage: 1,
  warning: 'No supplied answer key',
  imageDependent: false,
  answerEvidence: '',
};
const result = {
  job: {
    id,
    bankId: bank,
    status: 'complete',
    completed: 1,
    total: 1,
    pages: 1,
    coveredPages: 1,
    mode: 'extract',
    error: null,
    review: null,
  },
  questions: [q, { ...q, body: 'Duplicate stem', correctIndex: 0, warning: '' }],
  warnings: [],
};
await mkdir('work/screenshots', { recursive: true });
try {
  for (const [name, width, height, dark] of [
    ['mobile', 390, 844, false],
    ['ipad', 820, 1180, true],
    ['desktop', 1440, 1000, true],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await page.route('https://**/*', (route) => route.abort());
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let processCalls = 0,
      imports = 0;
    await page.route('http://127.0.0.1:54321/**', async (route) => {
      const req = route.request();
      let body = {};
      try {
        body = req.postDataJSON() ?? {};
      } catch {}
      if (req.url().includes('/functions/v1/ai-import')) {
        let response =
          body.action === 'list'
            ? { jobs: [] }
            : body.action === 'start' || (body.action === 'status' && processCalls < 2)
              ? { ...result, job: { ...result.job, status: 'pending', completed: 0 }, questions: [] }
              : result;
        if (body.action === 'process') {
          processCalls++;
          if (processCalls === 1) {
            await route.fulfill({ status: 429, json: { error: 'provider_busy', retryAfter: 1 } });
            return;
          }
        }
        await route.fulfill({ json: response });
        return;
      }
      if (req.url().includes('/rpc/ai_import_save_review')) {
        await route.fulfill({ json: null });
        return;
      }
      if (req.url().includes('/rpc/ai_import_approve')) {
        imports++;
        assert.equal(body.p_items.length, 1);
        assert.equal(body.p_items[0].correct_index, 0);
        assert.ok(body.p_items[0].explanation.includes(q.explanation));
        for (const rationale of q.distractors) assert.ok(body.p_items[0].explanation.includes(rationale));
        await route.fulfill({ json: 1 });
        return;
      }
      await route.fulfill({ json: {} });
    });
    await page.goto(`${APP_BASE}/tests/fixtures/ai-import.html`);
    if (dark) await page.evaluate(() => document.documentElement.classList.add('dark'));
    await page
      .getByRole('checkbox', { name: 'أوافق على إرسال الملف وأتعهد بمراجعة الدقة العلمية والإجابات.' })
      .check();
    await page.getByRole('button', { name: 'تأكيد وتجهيز المعالجة', exact: true }).click();
    await page.getByRole('button', { name: 'بدء / استئناف المعالجة', exact: true }).waitFor();
    assert.equal(processCalls, 0, 'Processing began before coverage was visible');
    await page.screenshot({ path: `work/screenshots/${name}-progress.png` });
    await page.getByRole('button', { name: 'بدء / استئناف المعالجة', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'الخدمة مشغولة' }).waitFor();
    await page.getByRole('button', { name: 'بدء / استئناف المعالجة', exact: true }).click();
    await page.getByText('اكتملت المعالجة — جاهزة للمراجعة').waitFor();
    await page.locator('summary').filter({ hasText: 'Source-grounded medical question' }).click();
    const approval = page.getByRole('checkbox', { name: 'أعتمد هذا السؤال وأختاره للاستيراد' }).first();
    assert.equal(await approval.isDisabled(), true, 'Missing answer was approvable');
    await page.getByRole('radio', { name: 'Option 1 is correct' }).first().check();
    assert.equal(await approval.isDisabled(), true, 'Warning bypassed');
    await page
      .getByRole('checkbox', { name: 'راجعت التحذير والمصدر وصلاحية السؤال دون الصورة.' })
      .first()
      .check();
    await approval.check();
    await page.getByRole('button', { name: 'حفظ المراجعة', exact: true }).click();
    await page.getByRole('button', { name: 'حُفظت المراجعة', exact: true }).waitFor();
    assert.equal(
      await page
        .locator('textarea')
        .first()
        .evaluate((el) => getComputedStyle(el).direction),
      'ltr',
    );
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Horizontal overflow',
    );
    assert.equal(
      await page
        .locator('textarea[id^=ai-exp-]')
        .first()
        .evaluate((el) => getComputedStyle(el).direction),
      'rtl',
    );
    await page.screenshot({ path: `work/screenshots/${name}-review.png` });
    await page.getByRole('button', { name: '٥ · استيراد 1 سؤالاً معتمداً إلى المسودة', exact: true }).click();
    await page.waitForFunction(() => document.body.dataset.imported === '1');
    assert.equal(imports, 1);
    assert.deepEqual(errors, []);
    console.log(
      `${name}: privacy, preview, retry, answer review, duplicate exclusion, save and import passed`,
    );
    await page.close();
  }
  const page = await browser.newPage();
  await page.goto(`${APP_BASE}/tests/fixtures/ai-import.html?explanations`);
  const paragraphs = page.locator('p');
  await paragraphs.first().waitFor();
  assert.equal(await paragraphs.first().getAttribute('dir'), 'rtl');
  assert.equal(
    await paragraphs.first().textContent(),
    'Metoprolol يثبط Beta 1 receptor.\nنقطة امتحانية — receptor selectivity',
  );
  assert.equal(await paragraphs.nth(1).getAttribute('dir'), 'auto');
  assert.ok(await paragraphs.first().locator('bdi[dir=ltr]').count());
  await page.close();
} finally {
  await browser.close();
}
