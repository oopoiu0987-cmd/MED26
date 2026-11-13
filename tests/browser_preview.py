"""Built-app preview regression. All backend traffic is mocked and production access aborts."""
import asyncio,sys,os,shutil,json,re
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright,expect
import browser_platform as fixtures
ORIGIN='https://deploy-preview-4--poetic-daffodil-d1058f.netlify.app'
STAGE='https://staging.supabase.co'
async def mount(page):
 async def static(route):
  parsed=urlparse(route.request.url)
  response=await route.fetch(url='http://localhost:5174'+parsed.path+('?' + parsed.query if parsed.query else ''))
  await route.fulfill(response=response)
 await page.route(ORIGIN+'/**',static)
 # A test failure, rather than a real request, if any frontend path escapes into production.
 async def deny(route):raise AssertionError('Production access attempted: '+urlparse(route.request.url).hostname)
 await page.route('https://production.supabase.co/**',deny)
 await page.route('https://poetic-daffodil-d1058f.netlify.app/**',deny)
async def test_redirects(p):
 c,page,errors,calls=await fixtures.scenario(p,role='guest',backend_url=STAGE)
 try:
  await mount(page);await page.goto(ORIGIN+'/admin/platform')
  await expect(page).to_have_url(ORIGIN+'/entry?next=%2Fadmin%2Fplatform')
  auth=[]
  async def authorize(route):
   auth.append(parse_qs(urlparse(route.request.url).query))
   await route.fulfill(status=200,content_type='text/html',body='<h1>Isolated OAuth fixture</h1>')
  await page.route(STAGE+'/auth/v1/authorize?**',authorize)
  await page.get_by_role('button',name='الدخول',exact=True).click();await expect(page.get_by_text('Isolated OAuth fixture')).to_be_visible()
  assert auth[0]['redirect_to']==[ORIGIN+'/auth/callback']
  # Only a path is stored locally; the registered callback URL stays exact.
  assert auth[0]['code_challenge_method']==['s256'] and auth[0]['code_challenge']
  assert not errors,errors
  print('PASS built preview: admin return path, exact preview callback, PKCE and staging-only authorize URL',flush=True)
 finally:await c.close()
 c,page,errors,calls=await fixtures.scenario(p,role='admin',backend_url=STAGE)
 try:
  await mount(page);await page.add_init_script("sessionStorage.setItem('med26-auth-return','/admin/platform')");await page.goto(ORIGIN+'/auth/callback')
  await expect(page.get_by_text('إدارة المنصة',exact=True)).to_be_visible();assert page.url==ORIGIN+'/admin/platform'
  for label,path in [('المحتوى','/admin/subjects'),('مركز المنصة','/admin/platform'),('الرئيسية','/admin')]:
   await page.get_by_role('navigation',name='أقسام لوحة الإدارة').get_by_role('link',name=label,exact=True).click()
   assert page.url==ORIGIN+path,page.url
  await page.goto(ORIGIN+'/auth/callback?next=https%3A%2F%2Fevil.invalid')
  await expect(page).to_have_url(ORIGIN+'/subjects')
  assert not errors,errors
  print('PASS built preview: callback session restoration, admin navigation remains on preview, hostile next rejected',flush=True)
 finally:await c.close()
async def test_attachments(p):
 c,page,errors,calls=await fixtures.scenario(p,role='student',backend_url=STAGE)
 try:
  await mount(page)
  async def missing(route):await route.fulfill(status=404,content_type='application/json',body='{"code":"PGRST205","message":"PRIVATE INTERNAL SCHEMA"}')
  await page.route(STAGE+'/rest/v1/question_media?**',missing)
  await page.goto(ORIGIN+f'/banks/{fixtures.BANK}/study')
  await expect(page.get_by_text('Which structure initiates the normal cardiac impulse?',exact=True)).to_be_visible()
  await expect(page.get_by_text('لم يكتمل إعداد ميزات المنصة',exact=False)).to_be_visible()
  assert '0009' in await page.locator('body').inner_text()
  assert 'PRIVATE INTERNAL SCHEMA' not in await page.locator('body').inner_text()
  await page.unroute(STAGE+'/rest/v1/question_media?**',missing)
  await page.get_by_role('button',name='إعادة المحاولة',exact=True).click()
  await expect(page.get_by_alt_text(fixtures.media['alt'],exact=True)).to_be_visible()
  assert await page.get_by_alt_text(fixtures.media['alt'],exact=True).evaluate('(img)=>img.complete && img.naturalWidth>0')
  async def forbidden(route):await route.fulfill(status=403,content_type='application/json',body='{"code":"42501","message":"PRIVATE POLICY DETAIL"}')
  await page.route(STAGE+'/rest/v1/question_media?**',forbidden)
  await page.reload();await expect(page.get_by_text('ليست لديك صلاحية لتنفيذ هذا الإجراء.',exact=False)).to_be_visible()
  assert 'PRIVATE POLICY DETAIL' not in await page.locator('body').inner_text()
  assert '0009' not in await page.locator('body').inner_text()
  assert not errors,errors
  print('PASS built preview: missing 0009 diagnosed safely, retry restores authorized staged attachment without public fallback',flush=True)
 finally:await c.close()
async def test_ai_import(p):
 c,page,errors,calls=await fixtures.scenario(p,role='admin',backend_url=STAGE)
 try:
  await mount(page)
  cors={'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'*'}
  async def reply(route,value,status=200):await route.fulfill(status=status,headers=cors,content_type='application/json',body=json.dumps(value))
  async def bank(route):await reply(route,[dict(fixtures.bank,is_published=False)])
  await page.route(STAGE+'/rest/v1/question_banks?**',bank)
  question={'body':'Synthetic image-dependent AI review question','choices':['A','B'],'correctIndex':0,'explanation':'شرح تجريبي للمراجعة البشرية','distractors':['صحيح','خطأ'],'highYield':'Test point','sourcePage':1,'warning':'Verify source image manually','imageDependent':True,'answerEvidence':'1: A'}
  job={'id':fixtures.ID(95),'bankId':fixtures.BANK,'bucket':'question-pdfs','path':fixtures.bank['pdf_path'],'status':'pending','completed':0,'total':1,'pages':1,'coveredPages':1,'mode':'extract','error':None,'importedCount':None,'review':None}
  attempts=[];approved=[]
  async def edge(route):
   if route.request.method=='OPTIONS':return await route.fulfill(status=204,headers=cors)
   body=json.loads(route.request.post_data);action=body['action']
   if action=='list':return await reply(route,{'jobs':[{'id':job['id'],'status':job['status'],'created_at':'2026-11-13T10:00:00Z'}]} if job['status']=='complete' else {'jobs':[]})
   if action=='process':
    attempts.append(action)
    if len(attempts)==1:return await reply(route,{'error':'provider_unavailable','retryAfter':0},503)
    job.update(status='complete',completed=1)
   return await reply(route,{'job':job,'questions':[question] if job['status']=='complete' else [],'warnings':[]})
  async def save(route):
   job['review']=json.loads(route.request.post_data)['p_review'];await reply(route,None)
  async def approve(route):
   approved.extend(json.loads(route.request.post_data)['p_items']);await reply(route,1)
  await page.route(STAGE+'/functions/v1/ai-import',edge)
  await page.route(STAGE+'/rest/v1/rpc/ai_import_save_review',save)
  await page.route(STAGE+'/rest/v1/rpc/ai_import_approve',approve)
  await page.goto(ORIGIN+f'/admin/banks/{fixtures.BANK}')
  await page.get_by_role('button',name='الاستيراد الذكي بالذكاء الاصطناعي',exact=False).click()
  await page.get_by_role('checkbox',name='أوافق على إرسال الملف',exact=False).check()
  await page.get_by_role('button',name='تأكيد وتجهيز المعالجة').click()
  await page.get_by_role('button',name='بدء / استئناف المعالجة').click()
  await expect(page.get_by_text('حدث عطل مؤقت لدى Gemini',exact=False)).to_be_visible()
  await page.get_by_role('button',name='بدء / استئناف المعالجة').click()
  await expect(page.locator('summary').get_by_text('Synthetic image-dependent AI review question',exact=True)).to_be_visible()
  select=page.get_by_role('checkbox',name='أعتمد هذا السؤال وأختاره للاستيراد')
  await expect(select).to_be_disabled()
  await page.get_by_role('checkbox',name='راجعت التحذير والمصدر',exact=False).check();await select.check()
  await page.get_by_role('button',name='حفظ المراجعة',exact=True).click();await expect(page.get_by_role('button',name='حُفظت المراجعة')).to_be_visible()
  assert job['review'][0]['reviewed'] and job['review'][0]['selected']
  await page.get_by_role('button',name='إغلاق — تبقى المهمة محفوظة').click()
  await page.get_by_role('button',name='الاستيراد الذكي بالذكاء الاصطناعي',exact=False).click()
  await page.get_by_label('استئناف مهمة محفوظة').select_option(job['id'])
  await expect(page.get_by_role('checkbox',name='أعتمد هذا السؤال وأختاره للاستيراد')).to_be_checked()
  await page.get_by_role('button',name=re.compile('استيراد 1 سؤالاً معتمداً')).click()
  await expect(page.get_by_text('تم استيراد 1 سؤالاً معتمداً إلى المسودة.',exact=True)).to_be_visible()
  assert len(approved)==1 and approved[0]['body']==question['body']
  assert not errors,errors
  print('PASS built preview: isolated AI preparation, provider failure/retry, image-warning gate, persisted human review, resume and draft-only approval',flush=True)
 finally:await c.close()
async def main():
 async with async_playwright() as p:
  fixtures.BROWSER=await p.chromium.launch(executable_path=os.environ.get('MED26_CHROMIUM') or shutil.which('chromium'),headless=True,args=['--no-sandbox'])
  try:await asyncio.gather(test_redirects(p),test_attachments(p),test_ai_import(p))
  finally:await fixtures.BROWSER.close()
if __name__=='__main__':asyncio.run(main())
