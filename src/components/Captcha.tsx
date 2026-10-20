import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Modal, StyleSheet } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { CAPTCHA_CLOSED, CAPTCHA_HOST, CAPTCHA_SITE_KEY, HCAPTCHA_SCRIPT, type CaptchaHandle } from '../lib/captcha';

/** A page that runs one invisible hCaptcha check and posts the result back to the app. */
function checkPage(siteKey: string): string {
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<script>
function send(m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
function ready() {
  var id = hcaptcha.render('check', {
    sitekey: ${JSON.stringify(siteKey)},
    size: 'invisible',
    callback: function (token) { send({ token: token }); },
    'close-callback': function () { send({ closed: true }); },
    'error-callback': function () { send({ failed: true }); },
    'chalexpired-callback': function () { send({ closed: true }); }
  });
  hcaptcha.execute(id);
}
</script>
<script src="${HCAPTCHA_SCRIPT}&onload=ready" async defer></script>
</head><body style="background: transparent"><div id="check"></div></body></html>`;
}

type Pending = { resolve: (token: string) => void; reject: (error: Error) => void };

/** hCaptcha in a see-through window over the screen, open only while a check runs. */
export const Captcha = forwardRef<CaptchaHandle>(function Captcha(_props, ref) {
  const [open, setOpen] = useState(false);
  const pending = useRef<Pending | null>(null);

  useImperativeHandle(ref, () => ({
    getToken() {
      if (!CAPTCHA_SITE_KEY) return Promise.resolve(undefined);
      pending.current?.reject(new Error(CAPTCHA_CLOSED));
      return new Promise<string>((resolve, reject) => {
        pending.current = { resolve, reject };
        setOpen(true);
      });
    },
  }));

  function finish(result: { token?: string; error?: string }) {
    const waiting = pending.current;
    pending.current = null;
    setOpen(false);
    if (result.token) waiting?.resolve(result.token);
    else waiting?.reject(new Error(result.error ?? CAPTCHA_CLOSED));
  }

  function onMessage(event: WebViewMessageEvent) {
    try {
      const message = JSON.parse(event.nativeEvent.data) as { token?: unknown; failed?: boolean };
      if (typeof message.token === 'string') return finish({ token: message.token });
      finish({ error: message.failed ? 'The human check didn’t work. Try again.' : undefined });
    } catch {
      finish({});
    }
  }

  if (!CAPTCHA_SITE_KEY) return null;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => finish({})}>
      {open && (
        <WebView
          style={styles.web}
          originWhitelist={['*']}
          source={{ html: checkPage(CAPTCHA_SITE_KEY), baseUrl: CAPTCHA_HOST }}
          onMessage={onMessage}
          onError={() => finish({ error: 'The human check didn’t load. Check your connection and try again.' })}
        />
      )}
    </Modal>
  );
});

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: 'transparent' },
});
