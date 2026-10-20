import { forwardRef, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';

import { CAPTCHA_CLOSED, CAPTCHA_SITE_KEY, HCAPTCHA_SCRIPT, type CaptchaHandle } from '../lib/captcha';

type HCaptcha = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  execute(id: string, options: { async: true }): Promise<{ response: string }>;
};

let loading: Promise<HCaptcha> | null = null;

/** Loads hCaptcha's script once, on the first check rather than with the page. */
function loadHCaptcha(): Promise<HCaptcha> {
  const w = window as unknown as { hcaptcha?: HCaptcha };
  if (w.hcaptcha) return Promise.resolve(w.hcaptcha);
  loading ??= new Promise<HCaptcha>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = HCAPTCHA_SCRIPT;
    script.async = true;
    script.onload = () => (w.hcaptcha ? resolve(w.hcaptcha) : reject(new Error('The human check didn’t load.')));
    script.onerror = () => {
      loading = null;
      reject(new Error('The human check didn’t load. Check your connection and try again.'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** An invisible hCaptcha; nothing shows unless hCaptcha wants a puzzle solved. */
export const Captcha = forwardRef<CaptchaHandle>(function Captcha(_props, ref) {
  const box = useRef<View>(null);
  const widget = useRef<string | null>(null);

  useImperativeHandle(ref, () => ({
    async getToken() {
      if (!CAPTCHA_SITE_KEY) return undefined;
      const hcaptcha = await loadHCaptcha();
      if (widget.current === null) {
        widget.current = hcaptcha.render(box.current as unknown as HTMLElement, { sitekey: CAPTCHA_SITE_KEY, size: 'invisible' });
      } else {
        // Tokens work once, so every check starts fresh.
        hcaptcha.reset(widget.current);
      }
      try {
        return (await hcaptcha.execute(widget.current, { async: true })).response;
      } catch {
        throw new Error(CAPTCHA_CLOSED);
      }
    },
  }));

  return CAPTCHA_SITE_KEY ? <View ref={box} /> : null;
});
