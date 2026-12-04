import { useEffect, useState } from "react";

let pendingInstall: BeforeInstallPromptEvent | null = null;
let appInstalled = false;
let listening = false;

/** Capture the one-shot prompt before the dashboard mounts. */
export function captureInstallEvents() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pendingInstall = event as BeforeInstallPromptEvent;
  });
  window.addEventListener("appinstalled", () => {
    pendingInstall = null;
    appInstalled = true;
  });
}

export default function MobileFeatures() {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    captureInstallEvents();
    if (window.isSecureContext && "Notification" in window && "serviceWorker" in navigator) {
      setPermission(Notification.permission);
    }
    setInstallEvent(pendingInstall);
    setInstalled(appInstalled || window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    const onInstall = () => setInstallEvent(pendingInstall);
    const onInstalled = () => { setInstalled(true); setInstallEvent(null); };
    window.addEventListener("beforeinstallprompt", onInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const enableNotifications = async () => {
    if (permission !== "default" || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await Notification.requestPermission();
      setPermission(next);
      if (next === "granted") {
        const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
        if (!registration?.active) throw new Error("worker_not_ready");
        // Mobile browsers require ServiceWorkerRegistration.showNotification.
        await registration.showNotification("تم تفعيل إذن تنبيهات MED26", {
          body: "هذا تنبيه تجريبي فقط؛ لا توجد تذكيرات مجدولة حالياً.",
          icon: `${import.meta.env.BASE_URL}brand/icon-192.png`,
        });
      }
    } catch {
      setError("تعذّر عرض التنبيه التجريبي. أعد تحميل الصفحة وتحقق من دعم المتصفح وإعدادات التنبيهات.");
    } finally { setBusy(false); }
  };

  const install = async () => {
    if (!installEvent || busy) return;
    const prompt = installEvent;
    // The event is single-use, even if the user dismisses or the browser rejects it.
    pendingInstall = null;
    setInstallEvent(null);
    setBusy(true);
    setError("");
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
    } catch {
      setError("تعذّر التثبيت من هذا المتصفح. جرّب خيار إضافة إلى الشاشة الرئيسية من قائمته.");
    } finally { setBusy(false); }
  };

  return (
    <section className="glass-panel mb-6 rounded-3xl p-5">
      <h2 className="text-lg font-semibold">MED26 على جوالك</h2>
      <p className="mt-2 text-sm leading-7 text-muted">يمكنك تثبيت الموقع عندما يدعم جهازك ذلك. إذن التنبيهات يسمح بتنبيه تجريبي فقط؛ لا توجد حالياً تذكيرات أو إعلانات تُرسل عندما يكون الموقع مغلقاً.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {permission === "default" && <button type="button" disabled={busy} onClick={() => { void enableNotifications(); }} className="min-h-11 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg disabled:opacity-50">تفعيل إذن التنبيهات</button>}
        {permission === "unsupported" && <span className="text-sm text-muted">التنبيهات غير مدعومة في هذا المتصفح أو السياق.</span>}
        {permission === "denied" && <span className="text-sm text-muted">التنبيهات موقوفة؛ غيّر الإذن من إعدادات المتصفح.</span>}
        {permission === "granted" && <span className="text-sm text-muted">إذن التنبيهات مفعّل.</span>}
        {installed ? <span className="text-sm text-muted">التطبيق مثبّت على جهازك.</span> : installEvent ? <button type="button" disabled={busy} onClick={() => { void install(); }} className="min-h-11 rounded-full border border-border px-5 py-2.5 text-sm font-semibold hover:border-accent hover:text-accent disabled:opacity-50">تثبيت التطبيق</button> : <span className="text-sm text-muted">إن لم يظهر زر التثبيت، استخدم «إضافة إلى الشاشة الرئيسية» من قائمة المتصفح إن توفر.</span>}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-muted">{error}</p>}
    </section>
  );
}

declare global {
  interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
  }
}
