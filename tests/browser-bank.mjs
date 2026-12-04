// Authenticated dashboard integration with fake Supabase HTTP responses.
import { chromium, APP_BASE } from './playwright-runtime.mjs';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  executablePath: process.env.MED26_CHROMIUM || '/usr/bin/chromium',
  headless: true,
  args: ['--no-sandbox'],
});
const user = '00000000-0000-0000-0000-000000000001',
  bank = '00000000-0000-0000-0000-000000000010';
try {
  for (const role of ['admin', 'student']) {
    const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
    await page.addInitScript(
      ({ user }) => {
        const payload = btoa(
          JSON.stringify({
            sub: user,
            exp: 4102444800,
            iat: 1700000000,
            role: 'authenticated',
            aud: 'authenticated',
          }),
        );
        localStorage.setItem(
          'sb-127-auth-token',
          JSON.stringify({
            access_token: `e30.${payload}.test`,
            refresh_token: 'test-only-refresh',
            expires_at: 4102444800,
            expires_in: 3600,
            token_type: 'bearer',
            user: { id: user, aud: 'authenticated', role: 'authenticated' },
          }),
        );
      },
      { user },
    );
    await page.route('https://**/*', (route) => route.abort());
    await page.route('http://127.0.0.1:54321/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      const rows = {
        '/rest/v1/profiles': { role },
        '/rest/v1/question_banks': {
          id: bank,
          lesson_id: 'lesson',
          title: 'Phase 7 integration bank',
          description: '',
          sort_order: 0,
          is_published: false,
          pdf_path: `${bank}/source.pdf`,
          question_count: 0,
        },
        '/rest/v1/lessons': { id: 'lesson', subject_id: 'subject', title: 'Lesson', sort_order: 0 },
        '/rest/v1/subjects': { id: 'subject', title: 'Subject', sort_order: 0 },
        '/rest/v1/rpc/staff_list_questions': [],
        '/functions/v1/ai-import': { jobs: [] },
        '/auth/v1/user': { id: user, role: 'authenticated', aud: 'authenticated' },
      };
      await route.fulfill({ json: rows[path] ?? {} });
    });
    await page.goto(`${APP_BASE}/admin/banks/${bank}`);
    if (role === 'student') {
      await page.getByText('غير مصرح', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'الاستيراد الذكي بالذكاء الاصطناعي' }).count(), 0);
    } else {
      await page.getByRole('button', { name: 'الاستيراد الذكي بالذكاء الاصطناعي' }).click();
      await page.getByRole('dialog', { name: 'الاستيراد الذكي بالذكاء الاصطناعي' }).waitFor();
      await page.getByRole('button', { name: 'إغلاق', exact: true }).click();
      await page.getByRole('button', { name: 'استيراد JSON', exact: true }).click();
      await page.getByRole('dialog', { name: 'استيراد أسئلة من JSON' }).waitFor();
      await page.getByRole('button', { name: 'إغلاق', exact: true }).click();
      await page.getByRole('button', { name: 'إضافة سؤال', exact: true }).click();
      await page.getByRole('dialog', { name: 'إضافة سؤال' }).waitFor();
      await page.getByLabel('نص السؤال', { exact: true }).fill('Focus stays while typing');
      assert.equal(
        await page.getByLabel('نص السؤال', { exact: true }).inputValue(),
        'Focus stays while typing',
      );
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'عرض الملف', exact: true }).waitFor();
    }
    console.log(`${role}: dashboard integration passed`);
    await page.close();
  }
} finally {
  await browser.close();
}
