import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { parseInvite } from '../invite';
import { useSession } from '../session';
import { Button, Field, LineButton, people, Problem, terms, useColors, Words } from '../ui';

export default function Join() {
  const { server, post, lookUp } = useSession();
  const c = useColors();
  const [link, setLink] = useState('');
  const [found, setFound] = useState(null); // the group the link leads to
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const open = id => { router.back(); router.push(`/group/${id}`); };
  const run = work => async () => {
    setBusy(true);
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const find = run(async () => {
    const invite = parseInvite(link);
    if (!invite?.code) throw new Error('Paste the whole invite link a friend sent you.');
    if (invite.server !== server) throw new Error('That link is for a different Gym Pot site.');
    const group = await lookUp(invite.code);
    if (group.member) open(group.id); else setFound({ ...group, code: invite.code });
  });
  const join = run(async () => { open((await post('groups/join', { code: found.code })).opened); });

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {found ? <>
        <View style={{ backgroundColor: c.panel, borderRadius: 14, padding: 16, marginBottom: 20 }}>
          <Words bold size={18}>{found.name}</Words>
          <Words style={{ marginTop: 6 }}>{found.organizer} runs it. {people(found.people)} so far.</Words>
          <Words style={{ marginTop: 6 }}>{terms(found.rules)}</Words>
        </View>
        <Problem text={error} />
        <Button title={`Join ${found.name}`} busy={busy} onPress={join} />
        <LineButton title="Not now" onPress={() => router.back()} />
      </> : <>
        <Field label="Invite link" value={link} onChangeText={setLink} placeholder="https://…" keyboardType="url" autoCapitalize="none" autoCorrect={false} onSubmitEditing={find} />
        <Problem text={error} />
        <Button title="Find group" busy={busy} onPress={find} />
      </>}
    </ScrollView>
  );
}
