import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { parseInvite } from '../invite';
import { useSession } from '../session';
import { Barbell, Button, CHALK, Field, LinkText, Problem, Rubber, useColors, WIDE, Words, YELLOW } from '../ui';

export default function Login() {
  const { server, enter } = useSession();
  const c = useColors(), insets = useSafeAreaInsets();
  const [joining, setJoining] = useState(!server);
  const [link, setLink] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const needsLink = joining || !server;

  async function submit() {
    const invite = needsLink ? parseInvite(link) : { server, code: '' };
    if (!invite) return setError('Paste the whole invite link a friend sent you.');
    setBusy(true);
    setError('');
    try { await enter(invite.server, joining ? 'join' : 'login', { name, password, code: invite.code }); }
    catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <Rubber style={{ paddingTop: insets.top + 28, paddingHorizontal: 20, paddingBottom: 28 }}>
          <Text accessibilityRole="header" style={[WIDE, { color: CHALK, fontSize: 46 }]}>Gym Pot</Text>
          <Text style={{ color: '#ced3d5', fontSize: 17, marginTop: 6, marginBottom: 24 }}>Three gym days a week. Miss one and you pay into the pot.</Text>
          <Barbell color={YELLOW} count={3} goal={3} />
        </Rubber>
        <View style={{ padding: 20, paddingTop: 28 }}>
          <Words wide size={22} accessibilityRole="header" style={{ marginBottom: 18 }}>{joining ? 'Join your friends' : 'Log in'}</Words>
          <Problem text={error} />
          {needsLink && <Field label="Invite link" value={link} onChangeText={setLink} placeholder="https://…" keyboardType="url" autoCapitalize="none" autoCorrect={false} />}
          <Field label="Name" value={name} onChangeText={setName} maxLength={20} autoCorrect={false} textContentType="username" autoComplete="username" />
          <Field label={joining ? 'Password (at least 8 characters)' : 'Password'} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none"
            textContentType={joining ? 'newPassword' : 'password'} autoComplete={joining ? 'new-password' : 'current-password'} onSubmitEditing={submit} />
          <Button title={joining ? 'Join' : 'Log in'} busy={busy} onPress={submit} />
          <LinkText title={joining ? 'I already have an account' : 'I am new and have an invite link'} style={{ alignSelf: 'center', marginTop: 8 }}
            onPress={() => { setJoining(!joining); setError(''); }} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
