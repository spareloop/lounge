// The Lounge Android TV app shows Stash in a web view and adds this object.
// Absent in an ordinary browser.
interface TvAppBridge {
  ready(): void;              // something worth looking at is on screen
  awake(on: boolean): void;   // keep the screen on
  exit(): void;               // close the app
  connection(): void;         // the app's own server and sign-in screen
  expired(): void;            // sign in again, then send 'lounge-signed-in'
}
export const tvApp: TvAppBridge | undefined = (window as any).LoungeTV;

// Resolves once the app has signed in again (or given up and shown its own screen).
let signIn: Promise<boolean> | null = null;
export function signInAgain(): Promise<boolean> {
  if (!tvApp) return Promise.resolve(false);
  signIn ||= new Promise<boolean>(resolve => {
    const done = (ok: boolean) => {
      clearTimeout(t);
      window.removeEventListener('lounge-signed-in', yes);
      signIn = null;
      resolve(ok);
    };
    const yes = () => done(true);
    const t = setTimeout(() => done(false), 20000);
    window.addEventListener('lounge-signed-in', yes);
    tvApp.expired();
  });
  return signIn;
}

// Keeps the screen on until the returned function is called.
export function keepAwake(): () => void {
  if (tvApp) {
    tvApp.awake(true);
    return () => tvApp.awake(false);
  }
  let lock: any = null, done = false;
  const ask = () => {
    if (document.hidden) return;
    (navigator as any).wakeLock?.request('screen').then((l: any) => { if (done) l.release().catch(() => {}); else lock = l; }).catch(() => {});
  };
  ask();
  document.addEventListener('visibilitychange', ask);
  return () => {
    done = true;
    document.removeEventListener('visibilitychange', ask);
    lock?.release?.().catch(() => {});
  };
}
