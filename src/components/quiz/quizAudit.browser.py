"""Local React regression tests only: fake Supabase, no live services or paid calls.
Run: python3 src/components/quiz/quizAudit.browser.py
Requires the existing Python Playwright environment and /usr/bin/chromium.
Starts a private Vite process with synthetic env values and terminates it on exit.
"""
import asyncio
import base64
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import tempfile
import time
from urllib.parse import parse_qs, urlparse
from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[3]
ID = lambda n: f"b3200000-0000-0000-0000-{n:012d}"
USER, BANK, LESSON, SUBJECT, Q, Q2, ATTEMPT = map(ID, [1, 30, 20, 10, 40, 41, 80])
BACKEND = "http://127.0.0.1:54329"
QUESTION = {"id": Q, "bank_id": BANK, "position": 0, "body": "Local audit question one", "choices": ["Choice A", "Choice B"]}
QUESTION2 = {**QUESTION, "id": Q2, "position": 1, "body": "Local audit question two"}

async def fixture(browser, base, signed=False, initial_progress=False, fail_save=False, count=2, pdf=False, media=False, fail_pdf=False):
    context = await browser.new_context(viewport={"width": 1100, "height": 950})
    page = await context.new_page()
    page.set_default_timeout(15000)
    errors, calls, answers, bookmarks = [], [], {}, set()
    progress = {Q: {"selected_index": 1, "is_correct": False}} if initial_progress else {}
    questions = [QUESTION, QUESTION2] if count == 2 else [{**QUESTION, "id": ID(1000+i), "position": i} for i in range(count)]
    save_number = 0
    pdf_number = 0
    page.on("pageerror", lambda error: errors.append(str(error)))
    session = {"access_token": "e30." + base64.urlsafe_b64encode(json.dumps({"sub": USER, "exp": 4102444800, "role": "authenticated", "aud": "authenticated"}).encode()).decode().rstrip("=") + ".test", "refresh_token": "test-only", "expires_at": 4102444800, "expires_in": 3600, "token_type": "bearer", "user": {"id": USER, "aud": "authenticated", "role": "authenticated", "email": "quiz@example.test", "app_metadata": {"provider": "google"}, "user_metadata": {}}}
    storage = {}
    if signed:
        storage["sb-127-auth-token"] = session
        storage[f"med26-academic-context-v2:{USER}"] = {"year": "second_medicine", "module": "MSS"}
    elif initial_progress:
        storage["med26-guest-progress"] = {"answers": {Q: {"selected": 1, "correct": False, "answeredAt": "2026-01-01T00:00:00Z"}}, "bookmarks": []}
    await page.add_init_script("for (const [key,value] of Object.entries(" + json.dumps(storage) + ")) localStorage.setItem(key, JSON.stringify(value));")

    def result(selected):
        return {"score": sum(value == 0 for value in selected.values()), "total": len(questions), "items": [{"question_id": q["id"], "bank_id": BANK, "position": i, "body": q["body"], "choices": q["choices"], "selected": selected.get(q["id"]), "correct_index": 0, "is_correct": selected.get(q["id"]) == 0, "explanation": "PRIVATE LOCAL EXPLANATION", "topic": "Audit"} for i, q in enumerate(questions)]}

    async def handler(route):
        nonlocal save_number, pdf_number
        request = route.request
        u = urlparse(request.url)
        if u.netloc == urlparse(base).netloc:
            return await route.continue_()
        if not request.url.startswith(BACKEND + "/"):
            return await route.abort()  # Never contact external services.
        name = u.path.rsplit("/", 1)[-1]
        data = json.loads(request.post_data or "{}") if request.method in ("POST", "PATCH") else {}
        calls.append((request.method, name, data, u.query))
        headers = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}
        async def respond(value, status=200):
            if "application/vnd.pgrst.object+json" in request.headers.get("accept", "") and isinstance(value, list):
                value = value[0] if value else None
            await route.fulfill(status=status, headers=headers, content_type="application/json", body=json.dumps(value))
        if request.method == "OPTIONS":
            return await route.fulfill(status=204, headers=headers)
        if "/auth/v1/" in u.path:
            return await respond(session["user"] if name == "user" else {})
        if "/storage/" in u.path:
            if request.method == "POST":
                if "question-images" in u.path:
                    return await respond({"signedURL": "/object/sign/question-images/fixture.png?token=local"})
                pdf_number += 1
                if fail_pdf and pdf_number <= 2:
                    return await respond({"message": "synthetic signing failure"}, 400)
                return await respond({"signedURL": "/object/sign/question-pdfs/source.pdf?token=local"})
            if u.path.endswith("fixture.png"):
                return await route.fulfill(status=200, headers=headers, content_type="image/png", body=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII="))
            return await route.fulfill(status=200, headers=headers, content_type="application/pdf", body=b"%PDF-1.4\n%%EOF")
        if "/rpc/" in u.path:
            if name == "abandon_open_exam":
                return await respond(1)
            if name in ("start_exam", "start_custom_exam"):
                return await respond({"attempt_id": ATTEMPT, "time_limit_seconds": 120, "remaining_seconds": 120, "answers": answers, "flags": [], "questions": questions})
            if name == "save_exam_answer":
                save_number += 1
                if fail_save and save_number == 1:
                    return await respond({"code": "P0001", "message": "synthetic failed save"}, 400)
                if fail_save:
                    await asyncio.sleep(0.6)
                answers[data["p_question_id"]] = data["p_selected"]
                return await respond(None)
            if name == "finish_exam":
                assert not fail_save or Q in answers, "finish RPC raced ahead of retry"
                return await respond(result(answers))
            if name == "score_guest_exam":
                return await respond(result(data["p_answers"]))
            if name in ("check_answer", "answer_feedback"):
                selected = data.get("p_selected", progress.get(data["p_question_id"], {}).get("selected_index", 0))
                progress[data["p_question_id"]] = {"selected_index": selected, "is_correct": selected == 0}
                return await respond({"is_correct": selected == 0, "correct_index": 0, "explanation": "PRIVATE LOCAL EXPLANATION"})
            if name == "get_deep_dive":
                return await respond(result({}))
            if name == "exam_status":
                return await respond({"open": None, "attempts": [{"id": ID(100+i), "status": "submitted", "score": 1, "total": 2, "abandoned": False, "started_at": "2026-01-01T00:00:00Z", "finished_at": "2026-01-01T00:01:00Z"} for i in range(100)], "stats": {"attempt_count": 150, "completed_count": 150, "latest": {"score": 1, "total": 2}, "best": {"score": 1, "total": 2}}})
            return await respond(None)
        if name == "profiles":
            return await respond([{"id": USER, "role": "student"}])
        if name == "question_banks":
            return await respond([{"id": BANK, "lesson_id": LESSON, "title": "Local audit bank", "description": "", "sort_order": 0, "is_published": True, "pdf_path": f"{BANK}/source.pdf" if pdf else None, "question_count": len(questions)}])
        if name == "lessons":
            return await respond([{"id": LESSON, "subject_id": SUBJECT, "title": "Audit lesson", "is_published": True}])
        if name == "subjects":
            return await respond([{"id": SUBJECT, "title": "Audit subject", "is_published": True}])
        if name == "questions":
            params = parse_qs(u.query)
            offset, limit = int(params.get("offset", [0])[0]), int(params.get("limit", [1000])[0])
            return await respond(questions[offset:offset+limit])
        if name == "progress":
            if request.method == "DELETE":
                raise AssertionError("retraining/review must not delete progress")
            return await respond([{"question_id": qid, **answer} for qid, answer in progress.items()])
        if name == "bookmarks":
            if request.method == "POST":
                bookmarks.add(data["question_id"])
            elif request.method == "DELETE":
                bookmarks.clear()
            return await respond([{"question_id": qid} for qid in bookmarks] if request.method == "GET" else None)
        if name == "question_reviews":
            return await respond([])
        if name == "question_details":
            return await respond([])
        if name == "question_media" and media and "kind=eq.question" in u.query:
            return await respond([{"id": ID(90), "question_id": Q, "kind": "question", "path": f"{Q}/{ID(90)}.png", "alt": "Local audit image", "category": "ECG"}])
        if name == "question_reports" and request.method == "POST":
            return await respond({"code": "23505", "message": "open report exists"}, 409)
        return await respond([])

    await context.route("**/*", handler)
    return context, page, calls, errors

async def run(base):
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path="/usr/bin/chromium", headless=True, args=["--no-sandbox"])
        try:
            for signed in (False, True):
                context, page, calls, errors = await fixture(browser, base, signed=signed)
                await page.goto(f"{base}/banks/{BANK}/exam?restart=1")
                await expect(page.get_by_role("timer")).to_have_text(re.compile(r"0[12]:\d{2}"))
                await expect(page.get_by_role("button", name="حفظ السؤال", exact=True)).to_be_visible()
                await page.get_by_role("button", name="حفظ السؤال", exact=True).click()
                await expect(page.get_by_role("button", name="محفوظ", exact=True)).to_be_visible()
                assert not await page.get_by_text("PRIVATE LOCAL EXPLANATION", exact=True).count()
                assert not await page.get_by_role("link", name="شرح بالـ AI").count()
                if signed:
                    assert not any(call[1] == "start_custom_exam" for call in calls)
                else:
                    await page.get_by_role("button", name="Choice B").click()
                    await page.get_by_role("button", name="تسليم الامتحان", exact=True).click()
                    await page.get_by_role("button", name="تسليم", exact=True).click()
                    await expect(page.get_by_text("نتيجة الامتحان", exact=True)).to_be_visible()
                    saved = await page.evaluate("JSON.parse(localStorage.getItem('med26-guest-progress'))")
                    assert saved["answers"][Q]["correct"] is False and Q in saved["bookmarks"]
                assert not errors, errors
                print(f"PASS local {'registered' if signed else 'guest'} restart, hidden feedback and exam bookmarks", flush=True)
                await context.close()

            context, page, calls, errors = await fixture(browser, base, signed=True, initial_progress=True)
            await page.goto(f"{base}/banks/{BANK}/review?restart=1")
            await expect(page.get_by_role("progressbar")).to_have_attribute("aria-valuenow", "0")
            await page.get_by_role("button", name="Choice A").click()
            await expect(page.get_by_role("progressbar")).to_have_attribute("aria-valuenow", "1")
            await page.get_by_role("button", name="إنهاء", exact=True).click()
            await page.get_by_role("button", name="إعادة المراجعة", exact=True).click()
            await expect(page.get_by_role("progressbar")).to_have_attribute("aria-valuenow", "0")
            assert not any(call[0] == "DELETE" and call[1] == "progress" for call in calls)
            assert not errors, errors
            print("PASS local review restart preserves progress and resets session counters", flush=True)
            await context.close()

            context, page, calls, errors = await fixture(browser, base, signed=True, initial_progress=True)
            other = ID(31)
            async def other_bank_questions(route):
                if f"bank_id=eq.{other}" in route.request.url:
                    return await route.fulfill(status=200, headers={"access-control-allow-origin": "*"}, content_type="application/json", body="[]")
                await route.fallback()
            await context.route("**/rest/v1/questions?**", other_bank_questions)
            await page.goto(f"{base}/banks/{BANK}/review")
            await expect(page.get_by_text("Local audit question one", exact=True)).to_be_visible()
            await page.evaluate("bank => { history.pushState({}, '', '/banks/' + bank + '/review'); window.dispatchEvent(new PopStateEvent('popstate')); }", other)
            await expect(page.get_by_text("لا توجد أخطاء للمراجعة", exact=True)).to_be_visible()
            assert not await page.get_by_text("Local audit question one", exact=True).count()
            assert not errors, errors
            print("PASS local review bank change discards previous bank snapshot", flush=True)
            await context.close()

            context, page, calls, errors = await fixture(browser, base, signed=True, fail_save=True)
            await page.goto(f"{base}/banks/{BANK}/exam")
            await page.get_by_role("button", name="Choice A").click()
            await page.get_by_role("button", name="إعادة حفظ الإجابات", exact=True).click()
            await page.get_by_role("button", name="تسليم الامتحان", exact=True).click()
            await page.get_by_role("button", name="تسليم", exact=True).click()
            await expect(page.get_by_text("نتيجة الامتحان", exact=True)).to_be_visible()
            assert sum(call[1] == "finish_exam" for call in calls) == 1
            assert not errors, errors
            print("PASS local failed answer retry completes before submission", flush=True)
            await context.close()

            context, page, calls, errors = await fixture(browser, base, signed=True)
            await page.goto(f"{base}/banks/{BANK}/deep-dive")
            await expect(page.get_by_role("button", name="الإبلاغ عن خطأ", exact=True)).to_have_count(2)
            await page.get_by_role("button", name="الإبلاغ عن خطأ", exact=True).first.click()
            await page.get_by_role("textbox").fill("     ")
            await page.get_by_role("button", name="إرسال البلاغ", exact=True).click()
            await expect(page.get_by_role("dialog").get_by_text("اكتب وصفاً للخطأ", exact=False)).to_be_visible()
            assert not any(call[0] == "POST" and call[1] == "question_reports" for call in calls)
            await page.get_by_role("textbox").fill("  Genuine error report  ")
            await page.get_by_role("button", name="إرسال البلاغ", exact=True).click()
            await expect(page.get_by_text("لديك بلاغ مفتوح", exact=False).last).to_be_visible()
            assert next(call[2]["message"] for call in calls if call[1] == "question_reports") == "Genuine error report"
            assert not errors, errors
            print("PASS local deep-dive has one tool set per question and validates reports", flush=True)
            await context.close()

            context, page, calls, errors = await fixture(browser, base, signed=True, count=1001)
            await page.goto(f"{base}/banks/{BANK}")
            await expect(page.get_by_text("1001", exact=True).first).to_be_visible()
            assert len([call for call in calls if call[1] == "questions" and call[0] == "GET"]) >= 3
            await expect(page.get_by_text("المحاولة 150", exact=False).first).to_be_visible()
            await expect(page.get_by_text("يُعرض آخر 10 محاولات من أصل 150.", exact=True)).to_be_visible()
            assert not errors, errors
            print("PASS local pagination loads 1001 questions and history uses true total", flush=True)
            await context.close()

            context, page, calls, errors = await fixture(browser, base, media=True)
            await page.goto(f"{base}/banks/{BANK}/study")
            image = page.get_by_role("img", name="Local audit image", exact=True)
            await expect(image).to_be_visible()
            await image.evaluate("image => { image.src = 'http://127.0.0.1:54329/deliberately-invalid-image'; }")
            await page.get_by_role("button", name="تحميل الصورة مجدداً", exact=True).click()
            await expect(image).to_be_visible()
            await page.get_by_role("button", name="تكبير الصورة: Local audit image", exact=True).click()
            await expect(page.get_by_role("dialog", name="Local audit image", exact=True)).to_be_visible()
            await page.get_by_role("button", name="تكبير +", exact=True).click()
            await page.get_by_role("button", name="إعادة الضبط", exact=True).click()
            assert not errors, errors
            print("PASS local image loads, retries identical signed URL and zooms", flush=True)
            await context.close()

            context, page, calls, errors = await fixture(browser, base, pdf=True, fail_pdf=True)
            await page.goto(f"{base}/banks/{BANK}")
            await page.get_by_role("button", name="إعادة تحميل الملف", exact=True).click()
            await expect(page.locator("iframe")).to_have_count(1)
            await page.get_by_role("button", name="تحديث الرابط", exact=True).click()
            await expect(page.locator("iframe")).to_have_count(1)
            async with page.expect_popup() as popup:
                await page.get_by_role("button", name="تنزيل", exact=True).click()
            await popup.value
            await expect(page.get_by_role("link", name="رابط التنزيل المباشر", exact=True)).to_be_visible()
            assert not errors, errors
            print("PASS local PDF signing failure recovers and download opens during click", flush=True)
            await context.close()
        except Exception:
            print("Local test diagnostics:", page.url, errors, calls[-15:], flush=True)
            print((await page.locator("body").inner_text())[:6000], flush=True)
            raise
        finally:
            await browser.close()

if __name__ == "__main__":
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    env = {**os.environ, "VITE_SUPABASE_URL": BACKEND, "VITE_SUPABASE_PUBLISHABLE_KEY": "test-only-public-key", "VITE_BASE": "/", "VITE_DEPLOY_CONTEXT": "local", "CONTEXT": "local"}
    with tempfile.TemporaryFile() as log, tempfile.TemporaryDirectory(prefix="med26-quiz-tests-") as temp:
        config = Path(temp) / "vite.config.mjs"
        config.write_text("import react from " + json.dumps(str(ROOT / "node_modules/@vitejs/plugin-react/dist/index.mjs")) + ";\nexport default {root:" + json.dumps(str(ROOT)) + ",base:'/',plugins:[react()],server:{hmr:false}};\n")
        process = subprocess.Popen([str(ROOT / "node_modules/.bin/vite"), "--config", str(config), "--host", "127.0.0.1", "--port", str(port), "--strictPort", "--mode", "audit-quiz"], cwd=ROOT, env=env, stdout=log, stderr=log)
        try:
            for _ in range(100):
                if process.poll() is not None:
                    log.seek(0)
                    raise RuntimeError(log.read().decode())
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                        break
                except OSError:
                    time.sleep(0.1)
            asyncio.run(run(base))
        finally:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
