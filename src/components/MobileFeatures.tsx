import { useEffect, useState } from "react";

export default function MobileFeatures() {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if ("Notification" in window) setPermission(Notification.permission);
    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const enableNotifications = async () => {
    if (!("Notification" in window)) return;
    const next = await Notification.requestPermission();
    setPermission(next);
    if (next === "granted") {
      new Notification("تم تفعيل تنبيهات MED26", {
        body: "ستظهر لك التنبيهات المهمة من الموقع على جهازك.",
        icon: `${import.meta.env.BASE_URL}brand/med26-purple.png`,
      });
    }
  };

  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  if (permission === "granted" && !installEvent && !installed) return null;
  return (
    <section className="glass-panel mb-6 rounded-3xl p-5">
      <h2 className="text-lg font-semibold">MED26 على جوالك</h2>
      <p className="mt-2 text-sm leading-7 text-muted">
        ثبّت الموقع كتطبيق وفعّل التنبيهات لتصلك تذكيرات المراجعة والإعلانات عندما يسمح جهازك بذلك.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {permission !== "granted" && permission !== "unsupported" && (
          <button type="button" onClick={enableNotifications} className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg">
            تفعيل تنبيهات الجوال
          </button>
        )}
        {permission === "unsupported" && <span className="text-sm text-muted">التنبيهات غير مدعومة في هذا المتصفح.</span>}
        {permission === "denied" && <span className="text-sm text-muted">التنبيهات موقوفة من إعدادات المتصفح.</span>}
        {installEvent && <button type="button" onClick={install} className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold hover:border-accent hover:text-accent">تثبيت التطبيق</button>}
      </div>
    </section>
  );
}

declare global {
  interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
  }
}
