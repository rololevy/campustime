/** Ayudas para las notificaciones push en el navegador (sin dependencias del servidor). */

/** Marca local: la persona desactivó las notificaciones en este dispositivo (no se reactivan solas). */
export const PUSH_OFF_KEY = "campustime:push-off";

/** Clave VAPID pública (base64url) → bytes, como la pide pushManager.subscribe. */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const view = new Uint8Array(a);
  return view.every((byte, i) => byte === b[i]);
}

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** iPhone y iPad: las notificaciones solo andan con la app instalada en la pantalla de inicio. */
export function needsInstallForPush(): boolean {
  if (typeof window === "undefined") return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true);
  return ios && !standalone;
}

export function readPushOff(): boolean {
  try {
    return localStorage.getItem(PUSH_OFF_KEY) === "1";
  } catch {
    return false;
  }
}

export function writePushOff(off: boolean): void {
  try {
    if (off) localStorage.setItem(PUSH_OFF_KEY, "1");
    else localStorage.removeItem(PUSH_OFF_KEY);
  } catch {
    // Sin almacenamiento local: no pasa nada grave.
  }
}

/**
 * La suscripción de este dispositivo con la clave vigente. Si existía una con
 * otra clave (se rotaron las claves VAPID), se reemplaza.
 */
export async function ensurePushSubscription(registration: ServiceWorkerRegistration, publicKey: string): Promise<PushSubscription> {
  const key = urlBase64ToUint8Array(publicKey);
  const current = await registration.pushManager.getSubscription();
  if (current && sameKey(current.options.applicationServerKey, key)) return current;
  if (current) await current.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}
