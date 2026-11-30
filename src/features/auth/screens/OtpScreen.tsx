import { AppText as Text } from '@/components/foundation/AppText';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Header, Input, Screen, ui } from '@/components';
import { colors } from '@/theme';
import type { OtpChallenge } from '@/services/api/auth/auth.models';
import { useAuthStore } from '@/store/auth.store';
export default function OTP() {
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState<OtpChallenge['channel']>();
  const [otp, setOtp] = useState('');
  const [challengeId, setChallengeId] = useState<string>();
  const [requestError, setRequestError] = useState<string>();
  const requestOtp = useAuthStore(s => s.requestOtp);
  const verifyOtp = useAuthStore(s => s.verifyOtp);
  const authError = useAuthStore(s => s.error);
  const authStatus = useAuthStore(s => s.status);

  const sendCode = async () => {
    setRequestError(undefined);
    try {
      const challenge = await requestOtp(phone);
      setChallengeId(challenge.challengeId);
      setSent(challenge.channel);
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : 'Unable to send code',
      );
    }
  };

  const verify = async () => {
    try {
      if (!challengeId) throw new Error('OTP challenge is missing');
      await verifyOtp(phone, challengeId, otp);
    } catch {
      // The store owns the user-facing authentication error.
    }
  };
  return (
    <Screen>
      <Header
        title="OTP sign in"
        subtitle={
          sent === 'email'
            ? 'SMS was unavailable, so we emailed your code to the address on your account'
            : sent
              ? `Code sent to ${phone}`
              : 'Use your registered mobile number'
        }
      />
      {!sent ? (
        <>
          <Input
            label="Mobile number"
            icon="call-outline"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
          <Button
            title="Send verification code"
            onPress={() => void sendCode()}
          />
          {requestError ? (
            <Text style={styles.error}>{requestError}</Text>
          ) : null}
        </>
      ) : (
        <>
          <Text style={ui.label}>6-digit code</Text>
          <View style={styles.code}>
            <Input
              value={otp}
              onChangeText={setOtp}
              keyboardType="number-pad"
              maxLength={6}
              placeholder="000000"
            />
          </View>
          {authError ? <Text style={styles.error}>{authError}</Text> : null}
          <Button
            title="Verify & continue"
            disabled={otp.length !== 6}
            loading={authStatus === 'authenticating'}
            onPress={() => void verify()}
          />
          <Button
            title="Resend code"
            variant="ghost"
            onPress={() => {
              setOtp('');
              void sendCode();
            }}
          />
        </>
      )}
    </Screen>
  );
}
const styles = StyleSheet.create({
  code: { marginTop: 8 },
  error: { color: colors.danger, fontSize: 13, marginVertical: 8 },
});
