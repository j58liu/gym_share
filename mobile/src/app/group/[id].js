import { router, Stack } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { shareInvite, useGroup } from '../../group';
import { useSession } from '../../session';
import { Button, CHALK, LinkText, Page, Plate, terms, useColors, WIDE, Words } from '../../ui';

export default function Group() {
  const { server } = useSession(), { s, g, missing } = useGroup();
  const c = useColors();
  if (!g) return missing;
  const { pot, members, rules } = g;
  const payers = [...members].sort((a, b) => b.owed - a.owed);
  const photos = members.flatMap(m => m.visits.map(v => ({ ...v, m }))).sort((a, b) => b.at - a.at).slice(0, 60);

  return (
    <Page heading="Latest photos" photos={photos} top={
      <View>
        <Stack.Screen options={{ headerRight: () => (
          <View style={{ flexDirection: 'row', gap: 20, paddingHorizontal: 6 }}>
            <LinkText title="Invite" color={CHALK} onPress={() => shareInvite(server, g)} />
            <LinkText title="Details" color={CHALK} onPress={() => router.push(`/details/${g.id}`)} />
          </View>) }} />
        <Text style={{ color: CHALK, fontSize: 18, fontWeight: '600' }}>{g.name}</Text>
        <Text accessibilityRole="header" adjustsFontSizeToFit numberOfLines={1} style={[WIDE, { color: CHALK, fontSize: 92, letterSpacing: -3 }]}>${pot}</Text>
        <Text style={{ color: '#ced3d5', fontSize: 17 }}>{pot ? 'in the pot so far' : 'in the pot. Nobody has missed a session yet.'}</Text>
        {pot > 0 && <View style={{ flexDirection: 'row', gap: 3, height: 26, marginTop: 20 }}>
          {payers.filter(m => m.owed).map(m => <View key={m.id} style={{ flex: m.owed, minWidth: 6, borderRadius: 5, backgroundColor: m.color[0] }} />)}
        </View>}
        <View style={{ marginTop: 18, gap: 10 }}>
          {payers.map(m => (
            <View key={m.id} accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Plate color={m.color[0]} size={22} />
              <Text numberOfLines={1} style={{ color: CHALK, fontSize: 16, flex: 1 }}>{m.name}</Text>
              <Text style={{ color: CHALK, fontSize: 16, fontWeight: '700' }}>${m.owed}</Text>
            </View>))}
        </View>
      </View>
    }>
      {members.length === 1 && <View style={{ backgroundColor: c.panel, borderRadius: 14, padding: 16, marginBottom: 28 }}>
        <Words bold>It is just you so far.</Words>
        <Words style={{ marginTop: 6, marginBottom: 16 }}>Send your friends the invite link to get them in.</Words>
        <Button title="Invite friends" onPress={() => shareInvite(server, g)} />
      </View>}
      <Words wide size={20} accessibilityRole="header" style={{ marginBottom: 12 }}>Most gym days</Words>
      {members.map(m => (
        <Pressable key={m.id} accessibilityRole="button" android_ripple={{ color: c.line }}
          onPress={() => router.push(`/member/${m.id}?group=${g.id}`)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderTopWidth: 1, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}>
          <Words wide size={17} style={{ width: 24 }}>{m.rank}</Words>
          <Plate color={m.color[0]} size={44} />
          <View style={{ flex: 1 }}>
            <Words bold numberOfLines={1}>{m.name}{m.id === s.me ? ' (you)' : ''}</Words>
            <Words soft size={14}>{m.status.title}</Words>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Words wide size={23}>{m.days}</Words>
            <Words soft size={14}>{m.days === 1 ? 'day' : 'days'}</Words>
          </View>
        </Pressable>))}

      <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 28 }}>
        <Words wide size={20} accessibilityRole="header" style={{ marginBottom: 10 }}>The bet</Words>
        <Words>{terms(rules)}</Words>
      </View>
    </Page>
  );
}
