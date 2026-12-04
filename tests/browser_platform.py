"""Local mocked integration fixtures, NOT live Supabase/OAuth/visual verification.
Run only against a local Vite/preview server with synthetic Supabase settings.
MED26_APP_URL selects the local base; MED26_ROUTER=hash supports GitHub Pages builds.
"""
import asyncio,base64,json,time,math,io,os,shutil
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright,expect
from PIL import Image,ImageDraw
APP_BASE=os.environ.get('MED26_APP_URL','http://localhost:5173/').rstrip('/')+'/'
if urlparse(APP_BASE).hostname not in ('localhost','127.0.0.1','::1'):
 raise ValueError('MED26_APP_URL must be a local server; fixtures are not a live-site test')
ROUTER=os.environ.get('MED26_ROUTER','hash' if urlparse(APP_BASE).path!='/' else 'browser')
if ROUTER not in ('hash','browser'):raise ValueError('MED26_ROUTER must be hash or browser')
def app_url(path):
 return APP_BASE+('#'+path if ROUTER=='hash' else path.lstrip('/'))
OUT=Path('work/screenshots');OUT.mkdir(parents=True,exist_ok=True)
ID=lambda n:f'90000000-0000-0000-0000-{n:012d}'
USER=ID(3); Q=ID(40); Q2=ID(41); BANK=ID(30); LESSON=ID(20); SUBJECT=ID(10);DECK=ID(50); CARD=ID(60)
image=Image.new('RGB',(1000,360),'white');draw=ImageDraw.Draw(image)
for y in range(0,360,18):draw.line((0,y,1000,y),fill='#f5d4d8')
for x in range(0,1000,18):draw.line((x,0,x,360),fill='#f5d4d8')
points=[]
for x in range(1000):
 t=x%180;y=180+math.sin(t/8)*5
 if 60<t<65:y=180+(t-60)*12
 if 65<=t<75:y=240-(t-65)*17
 if 75<=t<85:y=70+(t-75)*11
 points.append((x,y))
draw.line(points,fill='#3c2869',width=3);draw.text((20,20),'SYNTHETIC TEST IMAGE',fill='#3c2869');buf=io.BytesIO();image.save(buf,format='PNG');PNG=buf.getvalue()
question={'id':Q,'bank_id':BANK,'position':0,'body':'Which structure initiates the normal cardiac impulse?','choices':['Sinoatrial node','Atrioventricular node']}
question2={**question,'id':Q2,'position':1,'body':'Which ECG interval represents ventricular depolarization?','choices':['QRS complex','PR interval']}
feedback={'is_correct':True,'correct_index':0,'explanation':'العقدة الجيبية Sinoatrial node هي المنظّم الطبيعي لضربات القلب. تُربط المعلومة بالوظيفة الفسيولوجية لفهمها واسترجاعها.'}
media={'id':ID(70),'question_id':Q,'kind':'question','path':f'{Q}/{ID(70)}.webp','alt':'تخطيط توضيحي للتدريب — عينة اختبار','category':'ECG'}
deck={'id':DECK,'lesson_id':LESSON,'title':'Cardiology · أساسيات القلب','is_published':True}
card={'id':CARD,'deck_id':DECK,'front':'What is the normal cardiac pacemaker?','back':'العقدة الجيبية Sinoatrial node — تقع في الأذين الأيمن Right atrium.','position':0}
bank={'id':BANK,'lesson_id':LESSON,'title':'Cardiology · بنك القلب','description':'مراجعة منظمة لأساسيات القلب','question_count':2,'pdf_path':f'{BANK}/test.pdf','sort_order':0,'is_published':True}
async def scenario(p,role='student',width=1280,height=900,theme='dark',open_session=False,backend_url='http://127.0.0.1:54321'):
 context=await BROWSER.new_context(viewport={'width':width,'height':height},device_scale_factor=1,service_workers='block')
 # Page-level mock routes take precedence. Anything unmatched and remote is aborted.
 async def no_live_network(route):
  if urlparse(route.request.url).hostname in ('localhost','127.0.0.1','::1'):
   return await route.continue_()
  await route.abort()
 await context.route('**/*',no_live_network)
 page=await context.new_page();page.set_default_timeout(15000);page.on('dialog',lambda d:asyncio.create_task(d.accept()));errors=[];calls=[];attempt_answers={};flags=[]
 abandoned=[False]
 page.on('pageerror',lambda e:errors.append(str(e)))
 payload=base64.urlsafe_b64encode(json.dumps({'sub':USER,'exp':int(time.time())+36000,'role':'authenticated','aud':'authenticated'}).encode()).decode().rstrip('=')
 token=f'eyJhbGciOiJIUzI1NiJ9.{payload}.test'
 session={'access_token':token,'refresh_token':'test-refresh-token','token_type':'bearer','expires_in':36000,'expires_at':int(time.time())+36000,'user':{'id':USER,'aud':'authenticated','role':'authenticated','email':'fixture@example.test','app_metadata':{'provider':'google'},'user_metadata':{'full_name':'طالب MED26'},'created_at':'2026-01-01T00:00:00Z'}}
 await page.add_init_script((f"localStorage.setItem('sb-{urlparse(backend_url).hostname.split('.')[0]}-auth-token',JSON.stringify({json.dumps(session)}));" if role!='guest' else '')+f"localStorage.setItem('med26-theme','{theme}');"+f"localStorage.setItem('med26-academic-context-v2',JSON.stringify({{year:'second_medicine',module:'MSS'}}));localStorage.setItem('med26-academic-context-v2:{USER}',JSON.stringify({{year:'second_medicine',module:'MSS'}}));")
 async def route_handler(route):
  req=route.request;u=urlparse(req.url);path=u.path;params=parse_qs(u.query);method=req.method;name=path.rsplit('/',1)[-1];calls.append((method,path))
  cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
  async def respond(data,status=200):
   if 'application/vnd.pgrst.object+json' in req.headers.get('accept','') and isinstance(data,list):data=data[0] if data else None
   await route.fulfill(status=status,headers=cors,content_type='application/json',body=json.dumps(data))
  if method=='OPTIONS':return await route.fulfill(status=204,headers=cors)
  if path=='/fixture.png':return await route.fulfill(status=200,headers=cors,content_type='image/png',body=PNG)
  if path.endswith('/auth/v1/user'):return await respond(session['user'])
  if path.endswith('/auth/v1/logout'):return await route.fulfill(status=204,headers=cors)
  if '/storage/v1/object/sign/' in path and method=='POST':return await respond({'signedURL':'/object/sign/question-pdfs/test.pdf?token=test' if 'question-pdfs' in path else '/object/sign/fixture.png?token=test'})
  if path.endswith('/fixture.png'):return await route.fulfill(status=200,headers=cors,content_type='image/png',body=PNG)
  if '/storage/v1/object/' in path:
   if method=='POST':return await respond({'Key':'test','Id':ID(71)})
   if method=='GET' and path.endswith('.pdf'):
    # A real one-page, local PDF fixture for exercising PDF.js rendering.
    from reportlab.pdfgen import canvas
    b=io.BytesIO();c=canvas.Canvas(b,pagesize=(400,400));c.drawString(25,350,'MED26 PDF CROP TEST');c.rect(30,40,300,270);c.showPage();c.save()
    return await route.fulfill(status=200,headers=cors,content_type='application/pdf',body=b.getvalue())
   return await respond([])
  if '/rpc/' in path:
   body=json.loads(req.post_data or '{}')
   if name=='student_dashboard':
    day=time.strftime('%Y-%m-%d');return await respond({'answered':24,'correct':18,'streak':3,'due':4,'topics':[{'subject_id':SUBJECT,'subject_title':'Cardiovascular System','lesson_id':LESSON,'lesson_title':'Cardiac Physiology','total':40,'answered':24,'correct':18}], 'weekly':[{'day':day,'answered':8,'correct':6}],'continue':{'bank_id':BANK,'bank_title':bank['title']},'recent':[{'question_id':Q,'bank_id':BANK,'bank_title':bank['title'],'body':question['body'],'is_correct':True,'answered_at':time.strftime('%Y-%m-%dT10:00:00Z')}]})
   if name=='student_bank_catalog':return await respond([{'id':BANK,'title':bank['title'],'lesson_id':LESSON,'lesson_title':'Cardiac Physiology','subject_id':SUBJECT,'subject_title':'Cardiovascular System','question_count':2}])
   if name=='exam_status':return await respond({'open':None,'attempts':[],'stats':{'attempt_count':0,'completed_count':0,'latest':None,'best':None}})
   if name=='exam_catalog':return await respond([{'id':BANK,'title':bank['title'],'lesson_id':LESSON,'lesson_title':'Cardiac Physiology','subject_id':SUBJECT,'subject_title':'Cardiovascular System','count':2}])
   if name in ('review_queue','review_queue_for_filter'):return await respond([{**question,'wrong':True,'saved':True,'difficult':True,'due':True}])
   if name in ('check_answer','answer_feedback'):return await respond(feedback)
   if name in ('start_exam','start_custom_exam'):return await respond({'attempt_id':ID(80),'time_limit_seconds':0,'remaining_seconds':0,'answers':attempt_answers,'flags':flags,'questions':[question,question2]})
   if name=='abandon_exam':abandoned[0]=True;return await respond(None)
   if name=='save_exam_answer':attempt_answers[body['p_question_id']]=body['p_selected'];return await respond(None)
   if name=='flag_exam_question':flags.append(body['p_question']);return await respond(None)
   if name in ('finish_exam','score_guest_exam','get_deep_dive'):return await respond({'score':1,'total':2,'items':[{'question_id':q['id'],'bank_id':BANK,'topic':'Cardiac Physiology','position':i,'body':q['body'],'choices':q['choices'],'selected':attempt_answers.get(q['id']),'correct_index':0,'is_correct':q['id'] in attempt_answers, 'explanation':feedback['explanation']} for i,q in enumerate([question,question2])]})
   if name=='staff_list_questions':return await respond([{**q,'correct_index':0,'explanation':feedback['explanation'],'archived_at':None} for q in [question,question2]])
   if name=='list_owner_activity':return await respond([{'id':1,'actor_id':USER,'actor_name':'Fixture owner','actor_email':'fixture@example.test','actor_role':'owner','action':'publish','entity':'question_banks','entity_id':BANK,'entity_label':'Fixture published bank','details':{},'created_at':'2026-11-13T10:00:00Z'}])
   if name=='replace_bank_questions':return await respond(len(body.get('p_items',[])))
   if name=='staff_overview':return await respond({'subjects':1,'lessons':1,'banks':1,'published':1,'questions':2,'reports':1})
   return await respond(None)
  if '/rest/v1/' in path:
   if name=='profiles':return await respond([{'id':USER,'role':role,'email':'fixture@example.test','full_name':'Test admin'}])
   if name=='question_banks':return await respond([bank])
   if name=='subjects':return await respond([{'id':SUBJECT,'title':'Cardiovascular System','description':'Physiology and clinical integration','sort_order':0,'is_published':True}])
   if name=='lessons':return await respond([{'id':LESSON,'subject_id':SUBJECT,'title':'Cardiac Physiology','is_published':True}])
   if name=='questions':return await respond([question,question2])
   if name=='progress':return await respond([])
   if name=='bookmarks':return await respond([])
   if name=='quiz_attempts':return await respond([{'id':ID(80),'bank_id':BANK,'total':2}] if open_session and not abandoned[0] else [])
   if name=='question_reviews':return await respond([{'difficult':False}])
   if name=='question_media':
    return await respond([media] if params.get('kind')!=['eq.explanation'] and (params.get('question_id') in ([f'eq.{Q}'],None)) else [])
   if name=='question_details':return await respond([{'high_yield':'اربط وظيفة المنظّم الطبيعي بالقلب مع Sinoatrial node.','option_rationales':['المصدر الطبيعي للإشارة','محطة توصيل الإشارة']}])
   if name=='flashcard_decks':return await respond([deck])
   if name=='flashcards':return await respond([card])
   if name=='flashcard_reviews':return await respond([])
   if name=='question_reports':return await respond([{'id':ID(90),'question_id':Q,'message':'Please review the ECG annotation.','status':'open','resolution':'','created_at':'2026-11-13T10:00:00Z'}])
   if name=='activity_log':return await respond([{'id':1,'actor_id':USER,'action':'publish','entity':'question_banks','entity_id':BANK,'created_at':'2026-11-13T10:00:00Z'}])
   return await respond([])
  return await respond({'unexpected':path},404)
 await page.route(backend_url+'/**',route_handler)
 return context,page,errors,calls

async def layout_case(p,width,height,theme):
 c,page,errors,calls=await scenario(p,width=width,height=height,theme=theme)
 try:
  await page.goto(app_url('/dashboard'));await expect(page.get_by_text('أسئلة أجبت عنها',exact=True)).to_be_visible();await expect(page.get_by_text('24',exact=True)).to_be_visible()
  await page.screenshot(path=str(OUT/f'dashboard-{width}-{theme}.png'),full_page=True)
  assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'overflow dashboard {width}'
  await page.goto(app_url('/flashcards'));await page.get_by_role('combobox').select_option(DECK)
  await expect(page.get_by_role('button',name='إظهار الإجابة',exact=True)).to_be_visible();await page.get_by_role('button',name='إظهار الإجابة',exact=True).click();await expect(page.get_by_text('العقدة الجيبية Sinoatrial node — تقع في الأذين الأيمن Right atrium.',exact=False)).to_be_visible()
  await page.get_by_role('button',name='جيدة · تباعد تدريجي').click();await expect(page.get_by_text('لا توجد بطاقات مستحقة',exact=True)).to_be_visible()
  await page.goto(app_url('/review'));await expect(page.get_by_text(question['body'],exact=True)).to_be_visible();await page.get_by_role('button',name='Sinoatrial node',exact=True).click();await expect(page.get_by_text('إجابة صحيحة',exact=True)).to_be_visible();await page.screenshot(path=str(OUT/f'review-{width}-{theme}.png'),full_page=True)
  await page.get_by_role('button',name='تكبير الصورة:',exact=False).click();await expect(page.get_by_role('dialog')).to_be_visible();await page.get_by_role('button',name='تكبير +',exact=True).click();await page.keyboard.press('Escape');await expect(page.get_by_role('dialog')).to_have_count(0)
  await page.get_by_role('button',name='الإبلاغ عن خطأ').click();await page.get_by_role('textbox').fill('The ECG label needs checking.');await page.get_by_role('button',name='إرسال البلاغ').click();await expect(page.get_by_text('تم إرسال البلاغ للمراجعة.')).to_be_visible();await page.get_by_role('button',name='إغلاق',exact=True).click();await page.get_by_text('بلاغاتي · الحالة ورد الإدارة',exact=True).click();await expect(page.get_by_text('Please review the ECG annotation.',exact=True)).to_be_visible()
  await page.goto(app_url('/simulator'));await page.get_by_role('checkbox',name='Cardiac Physiology').check();await page.get_by_label('امتحان بوقت محدد',exact=True).uncheck();await page.get_by_role('button',name='بدء الامتحان',exact=True).click();await expect(page.get_by_text('دون توقيت',exact=True)).to_be_visible()
  assert not await page.get_by_text('إجابة صحيحة',exact=True).count()
  await page.get_by_role('button',name='Sinoatrial node',exact=True).click();await page.get_by_role('button',name='تعليم للمراجعة لاحقاً').click();await page.reload();await expect(page.get_by_role('button',name='◆ معلّم للمراجعة')).to_be_visible();await page.get_by_role('button',name='تسليم الامتحان',exact=True).click();await expect(page.get_by_role('dialog')).to_be_visible();await page.get_by_role('button',name='تسليم',exact=True).click();await expect(page.get_by_text('نتيجة الامتحان',exact=True)).to_be_visible();await expect(page.get_by_text('أداء المحاضرات',exact=True)).to_be_visible()
  assert not errors,errors
  print(f'PASS MOCK browser student {width}x{height} {theme}: dashboard, flashcards, review, report, simulator, answer save, flag/resume, confirmation/results',flush=True)
 finally:await c.close()

async def admin_case(p):
 c,page,errors,calls=await scenario(p,role='owner',width=1024,height=1366)
 try:
  await page.goto(app_url('/admin/platform'));await expect(page.get_by_text('إدارة المنصة',exact=True)).to_be_visible();await page.get_by_role('button',name='مراجعة البلاغ',exact=True).click();await page.get_by_role('dialog').get_by_role('combobox').select_option('resolved');await page.get_by_role('dialog').get_by_role('textbox').fill('Verified and corrected.');await page.get_by_role('button',name='حفظ',exact=True).click()
  await page.get_by_role('button',name='البطاقات التعليمية',exact=True).click();await page.get_by_role('combobox').select_option(DECK);await expect(page.get_by_text(card['front'],exact=True)).to_be_visible()
  await page.get_by_role('button',name='البحث والاستعادة',exact=True).click();await expect(page.get_by_text(question['body'],exact=True)).to_be_visible();await page.get_by_role('checkbox',name='تحديد السؤال').first.check();await page.get_by_role('button',name='أرشفة المحدد (1)').click();await page.get_by_role('button',name='تأكيد',exact=True).click()
  await page.get_by_role('button',name='سجل النشاط',exact=True).click();await expect(page.get_by_text('Fixture published bank',exact=False)).to_be_visible()
  await page.goto(app_url(f'/admin/banks/{BANK}'));await page.get_by_role('button',name='الصور والشرح',exact=True).first.click();await expect(page.get_by_role('dialog',name='صور السؤال والشرح العلمي')).to_be_visible();await page.get_by_role('button',name='عرض الصفحة',exact=True).click();await expect(page.get_by_role('button',name='استخدام الجزء المحدد')).to_be_visible(timeout=25000);await page.get_by_role('button',name='استخدام الجزء المحدد').click();await expect(page.get_by_alt_text('معاينة الصورة قبل الاعتماد')).to_be_visible()
  await page.get_by_label('وصف الصورة لإمكانية الوصول',exact=False).fill('Verified synthetic ECG test')
  await page.get_by_role('checkbox',name='تحقّقت يدوياً',exact=False).check();await page.get_by_role('button',name='حفظ الصورة المعتمدة').click();await expect(page.get_by_text('تم الحفظ.',exact=True)).to_be_visible()
  await page.screenshot(path=str(OUT/'admin-assets-ipad.png'),full_page=True)
  assert not errors,errors
  print('PASS MOCK browser admin: reports, decks, bulk archive, audit, PDF.js real rendering/crop, image verification and upload',flush=True)
 finally:await c.close()

async def permission_case(p):
 c,page,errors,calls=await scenario(p)
 try:
  await page.goto(app_url('/admin/platform'));await expect(page.get_by_text('غير مصرح',exact=True)).to_be_visible();assert not any('/rpc/staff_overview' in path for _,path in calls)
  print('PASS MOCK browser student staff-route denial (mocked identity; SQL independently tests server denial)',flush=True)
 finally:await c.close()
async def regression_case(p):
 c,page,errors,calls=await scenario(p,role='guest',width=390,height=844)
 try:
  await page.goto(app_url('/dashboard'));await expect(page.get_by_text('رحلتك تبدأ من هنا',exact=True)).to_be_visible();assert not any('/rpc/student_dashboard' in path for _,path in calls)
  await page.goto(app_url(f'/banks/{BANK}/study'));await expect(page.get_by_text(question['body'],exact=True)).to_be_visible();await page.get_by_role('button',name='Sinoatrial node',exact=True).click();await expect(page.get_by_text('إجابة صحيحة',exact=True)).to_be_visible()
  assert Q in await page.evaluate("JSON.parse(localStorage.getItem('med26-guest-progress')).answers")
  await page.goto(app_url(f'/banks/{BANK}/deep-dive'));await expect(page.get_by_text('التعمّق يتطلب تسجيل الدخول',exact=True)).to_be_visible();assert not errors,errors
  print('PASS MOCK browser guest: empty dashboard, original Study, local progress, Deep Dive sign-in boundary',flush=True)
 finally:await c.close()
 c,page,errors,calls=await scenario(p,role='admin',width=390,height=844)
 try:
  await page.goto(app_url(f'/admin/banks/{BANK}'));assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'mobile admin header overflow'
  await page.get_by_role('button',name='استيراد JSON',exact=True).click()
  fixture=json.dumps([{'body':'Imported test question','choices':['A','B'],'correctIndex':0,'explanation':'شرح'}]).encode()
  await page.locator('input[type=file][accept*=json]').set_input_files({'name':'questions.json','mimeType':'application/json','buffer':fixture})
  await expect(page.get_by_text('Imported test question',exact=True)).to_be_visible();await page.get_by_role('button',name='استيراد',exact=True).click();await expect(page.get_by_text('تم استيراد 1 سؤالاً.',exact=True)).to_be_visible()
  await page.goto(app_url(f'/banks/{BANK}/deep-dive'));await expect(page.get_by_text('وضع التعمّق',exact=True)).to_be_visible();await expect(page.get_by_text(question['body'],exact=True)).to_be_visible()
  await page.goto(app_url('/entry'));await page.get_by_role('button',name='تسجيل الخروج',exact=True).click();await expect(page.get_by_text('الدخول بحساب Google',exact=True)).to_be_visible()
  assert not errors,errors
  print('PASS MOCK browser original JSON importer, Deep Dive, mobile admin layout and sign-out',flush=True)
 finally:await c.close()

async def abandon_case(p):
 c,page,errors,calls=await scenario(p,open_session=True)
 try:
  await page.goto(app_url('/simulator'));await expect(page.get_by_text('لديك امتحان محفوظ · 2 سؤالاً',exact=True)).to_be_visible();await page.get_by_role('button',name='ترك الجلسة المحفوظة').click();await page.get_by_role('button',name='ترك الجلسة',exact=True).click();await expect(page.get_by_text('لديك امتحان محفوظ · 2 سؤالاً',exact=True)).to_have_count(0);assert not errors,errors
  print('PASS MOCK browser abandon: explicit confirmation closes the stored session; SQL verifies retained answers and unchanged progress',flush=True)
 finally:await c.close()

async def main():
 print(f'MOCK-ONLY browser integration at {APP_BASE} ({ROUTER}); no live database/OAuth or push delivery validation',flush=True)
 global BROWSER
 async with async_playwright() as p:
  BROWSER=await p.chromium.launch(executable_path=os.environ.get('MED26_CHROMIUM') or shutil.which('chromium'),headless=True,args=['--no-sandbox'])
  semaphore=asyncio.Semaphore(2)
  async def limited(w,h,t):
   async with semaphore:await layout_case(p,w,h,t)
  try:
   await asyncio.gather(*(limited(w,h,t) for w,h in [(390,844),(820,1180),(1440,1000)] for t in ['light','dark']))
   await admin_case(p);await permission_case(p);await regression_case(p);await abandon_case(p)
  finally:await BROWSER.close()
if __name__=='__main__':asyncio.run(main())
