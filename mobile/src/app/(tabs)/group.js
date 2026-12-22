import { router } from 'expo-router';
import { Alert, Pressable, Share, Text, View } from 'react-native';

import { useSession } from '../../session';
import { Button, CHALK, date, LinkText, Page, Plate, useColors, Waiting, WIDE, Words } from '../../ui';

export default function Group() {
  const { s, server, leave } = useSession();
  const c = useColors();
  if (!s) return <Waiting />;
  const { pot, members, rules } = s;
  const payers = [...members].sort((a, b) => b.owed - a.owed);
  const photos = members.flatMap(m => m.visits.map(v => ({ ...v, m }))).sort((a, b) => b.at - a.at).slice(0, 60);
  const long = d => date(d, { month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <Page tab named photos={photos} top={
      <View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[WIDE, { color: CHALK, fontSize: 17 }]}>Gym Pot</Text>
          <LinkText title="Invite" color={CHALK} onPress={() => Share.share({ message: `${server}/?code=${s.invite}` })} />
        </View>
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
      <Words wide size={20} accessibilityRole="header" style={{ marginBottom: 12 }}>Most gym days</Words>
      {members.map(m => (
        <Pressable key={m.id} accessibilityRole="button" android_ripple={{ color: c.line }}
          onPress={() => (m.id === s.me ? router.navigate('/') : router.push(`/member/${m.id}`))}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderTopWidth: 1, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}>
          <Words wide size={17} style={{ width: 24 }}>{m.rank}</Words>
          <Plate color={m.color[0]} size={44} />
          <View style={{ flex: 1 }}>
            <Words bold numberOfLines={1}>{m.name}{m.id === s.me ? ' (you)' : ''}</Words>
            <Words soft size={14}>{m.status.title}</Words>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Words wide size={23}>{m.visits.length}</Words>
            <Words soft size={14}>{m.visits.length === 1 ? 'day' : 'days'}</Words>
          </View>
        </Pressable>))}

      <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 28 }}>
        <Words wide size={20} accessibilityRole="header" style={{ marginBottom: 10 }}>The bet</Words>
        <Words>{long(rules.start)} to {long(rules.end)}. {rules.goal} gym days a week, ${rules.penalty} for each one missed.</Words>
        {s.me === s.organizer
          ? <Button title="Change dates or price" color={c.ink} on={c.bg} onPress={() => router.push('/bet')} style={{ marginTop: 16 }} />
          : <Words soft size={15} style={{ marginTop: 8 }}>{members.find(m => m.id === s.organizer).name} can change the dates and the price.</Words>}
        <LinkText title="Log out" style={{ alignSelf: 'flex-start', marginTop: 8 }} onPress={() =>
          Alert.alert('Log out?', 'Your gym days stay on the server.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', style: 'destructive', onPress: leave }])} />
      </View>
    </Page>
  );
}
