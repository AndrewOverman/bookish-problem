import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { resendConfirmation } from '../lib/emailConfirmation';
import { Button } from './Button';
import { colors, ui } from './theme';

const COOLDOWN_SECONDS = 60;

export function ResendConfirmation({ email }: { email: string }) {
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function resend() {
    if (!email.trim()) return setStatus({ text: 'Enter your email first.', error: true });
    setSending(true);
    setStatus(null);
    const error = await resendConfirmation(email);
    setSending(false);
    if (error) return setStatus({ text: error, error: true });
    setStatus({ text: `Sent a new confirmation email to ${email.trim()}.`, error: false });
    setCooldown(COOLDOWN_SECONDS);
  }

  return (
    <View style={{ gap: 8 }}>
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
