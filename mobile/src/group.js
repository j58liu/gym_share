import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Share, View } from 'react-native';

import { useSession } from './session';
import { Button, LineButton, Page, Intro, Waiting, Words } from './ui';

// The group a screen is about, from its address. `missing` is what to show when it is gone.
export function useGroup(param = 'id') {
  const { s } = useSession(), id = Number(useLocalSearchParams()[param]);
  const g = s?.groups.find(g => g.id === id);
  return { s, g, missing: s ? <Page top={<Intro title="Gone" text="That group is no longer here." />}><Starters /></Page> : <Waiting /> };
}

export const shareInvite = (server, g) => Share.share({ message: `Join ${g.name} on Gym Pot: ${server}/?code=${g.invite}` });

// Asks first, then does it; says what went wrong if it did not work.
export const confirm = (title, text, yes, no, work) => Alert.alert(title, text, [
  { text: no, style: 'cancel' },
  { text: yes, style: 'destructive', onPress: () => attempt(work) },
]);
export const attempt = work => work().catch(e => Alert.alert('That did not work', e.message));

export function Starters() {
  return (
    <View>
      <Button title="Create a group" onPress={() => router.push('/new')} />
      <LineButton title="Join with a link" onPress={() => router.push('/join')} />
    </View>
  );
}

export function Lines({ lines }) {
  return lines.map(line => <View key={line} style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}><Words soft>•</Words><Words style={{ flex: 1 }}>{line}</Words></View>);
}
