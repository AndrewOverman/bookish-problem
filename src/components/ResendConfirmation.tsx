import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import type { CaptchaHandle } from '../lib/captcha';
import { resendConfirmation } from '../lib/emailConfirmation';
import { Button } from './Button';
import { Captcha } from './Captcha';
import { colors, ui } from './theme';

const COOLDOWN_SECONDS = 60;

export function ResendConfirmation({ email }: { email: string }) {
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const captcha = useRef<CaptchaHandle>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function resend() {
    if (!email.trim()) return setStatus({ text: 'Enter your email first.', error: true });
    setSending(true);
    setStatus(null);
    let error: string | null;
    try {
      error = await resendConfirmation(email, await captcha.current?.getToken());
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    setSending(false);
    if (error) return setStatus({ text: error, error: true });
    setStatus({ text: `Sent a new confirmation email to ${email.trim()}.`, error: false });
    setCooldown(COOLDOWN_SECONDS);
  }

  return (
    <View style={{ gap: 8 }}>
      <Captcha ref={captcha} />
      <Button
        variant="secondary"
        title={cooldown > 0 ? `Resend email in ${cooldown}s` : 'Resend confirmation email'}
        onPress={resend}
        loading={sending}
        disabled={cooldown > 0}
      />
      {status && <Text style={[ui.subtitle, status.error && { color: colors.danger }]}>{status.text}</Text>}
    </View>
  );
}
