import { useState } from 'react';

import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.signIn;

// Two steps: ask for an email, then for the 6-digit code Supabase Auth emailed to it.
// On success the session changes and the root layout shows the signed-in screens.
export default function SignInScreen() {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode() {
    const address = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError(t.invalidEmail);
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (error) return setError(t.sendFailed);
    setCode('');
    setSentTo(address);
  }

  async function verifyCode() {
    if (!sentTo) return;
    const token = code.trim();
    if (!/^\d{6}$/.test(token)) return setError(t.invalidCode);
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: sentTo, token, type: 'email' });
    setBusy(false);
    if (error) setError(t.wrongCode);
  }

  function useDifferentEmail() {
    setSentTo(null);
    setError(null);
  }

  return (
    <Screen>
      <Title>{strings.appName}</Title>
      {sentTo === null ? (
        <>
          <Body>{t.emailIntro}</Body>
          <Field
            label={t.emailLabel}
            placeholder={t.emailPlaceholder}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="send"
            onSubmitEditing={sendCode}
          />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title={t.sendCode} busy={busy} onPress={sendCode} />
        </>
      ) : (
        <>
          <Body>{t.codeIntro(sentTo)}</Body>
          <Field
            label={t.codeLabel}
            placeholder={t.codePlaceholder}
            value={code}
            onChangeText={setCode}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            keyboardType="number-pad"
            maxLength={6}
            returnKeyType="done"
            onSubmitEditing={verifyCode}
          />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title={t.verifyCode} busy={busy} onPress={verifyCode} />
          <Button title={t.useDifferentEmail} variant="secondary" onPress={useDifferentEmail} />
        </>
      )}
    </Screen>
  );
}
