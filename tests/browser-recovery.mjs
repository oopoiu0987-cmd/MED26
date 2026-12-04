import { chromium, APP_BASE } from './playwright-runtime.mjs';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  executablePath: process.env.MED26_CHROMIUM || '/usr/bin/chromium',
  headless: true,
  args: ['--no-sandbox'],
});
try {
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  let exhausted = false,
    recovered = false,
    recoveries = 0;
  const pending = {
    job: {
      id: '00000000-0000-0000-0000-000000000020',
      status: 'pending',
      completed: 1,
      total: 3,
      pages: 6,
      coveredPages: 6,
      error: null,
      review: null,
      adaptive: true,
      completedParts: 1,
    },
    questions: [],
    warnings: [],
  };
  await page.route('https://**/*', (route) => route.abort());
  await page.route('http://127.0.0.1:54321/**', async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === 'list') {
      await route.fulfill({ json: { jobs: [] } });
      return;
    }
    if (body.action === 'process') {
      exhausted = true;
      await route.fulfill({ status: 409, json: { error: 'retry_limit', retryAfter: 60 } });
      return;
    }
    if (body.action === 'recover') {
      recovered = true;
      recoveries++;
      await route.fulfill({
        json: {
          ...pending,
          job: { ...pending.job, retryAfter: 1, retryLimitReached: false, recoveryAvailable: false },
        },
      });
      return;
    }
    await route.fulfill({
      json: {
        ...pending,
        job: {
          ...pending.job,
          retryLimitReached: exhausted && !recovered,
          recoveryAvailable: exhausted && !recovered,
        },
      },
    });
  });
  await page.goto(`${APP_BASE}/tests/fixtures/ai-import.html`);
  await page
    .getByRole('checkbox', { name: 'أوافق على إرسال الملف وأتعهد بمراجعة الدقة العلمية والإجابات.' })
    .check();
  await page.getByRole('button', { name: 'تأكيد وتجهيز المعالجة', exact: true }).click();
  const run = page.getByRole('button', { name: 'بدء / استئناف المعالجة', exact: true });
  await run.click();
  const recover = page.getByRole('button', {
    name: 'استرداد محدود بدفعات أصغر — الاحتفاظ بالنتائج',
    exact: true,
  });
  await recover.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Recovery controls overflow mobile viewport',
  );
  assert.equal(await run.isDisabled(), true);
  assert.equal(
    await page.getByText(/الانتظار للحصة المجانية/).count(),
    0,
    'Exhaustion displayed a countdown',
  );
  await recover.click();
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('button')).some(
      (b) => b.textContent?.trim() === 'بدء / استئناف المعالجة' && !b.disabled,
    ),
  );
  await page.getByText(/الانتظار للحصة المجانية/).waitFor({ state: 'hidden' });
  assert.equal(await run.isEnabled(), true);
  assert.equal(recoveries, 1);
  assert.ok(await page.getByText(/صفحة هدف واحدة/).count());
  await page.reload();
  console.log('retry exhaustion: no countdown, explicit bounded recovery, completed-page progress retained');
} finally {
  await browser.close();
}
