import { router } from 'expo-router';
import { Alert, Pressable, View } from 'react-native';

import { attempt, Lines, Starters } from '../../group';
import { useSession } from '../../session';
import { date, Intro, LinkText, Page, people, Plate, useColors, Waiting, Words } from '../../ui';

export default function Groups() {
  const { s, post, leave } = useSession();
  const c = useColors();
  if (!s) return <Waiting />;
  return (
    <Page tab top={<Intro title="Groups" text={s.groups.length ? 'Each one has its own friends, dates, price and pot.' : 'You are not in one yet.'} />}>
      {s.groups.map(g => {
        const me = g.members.find(m => m.id === s.me), running = s.today >= g.rules.start && s.today <= g.rules.end;
        return (
          <Pressable key={g.id} accessibilityRole="button" android_ripple={{ color: c.line }} onPress={() => router.push(`/group/${g.id}`)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginBottom: 12, borderRadius: 14, overflow: 'hidden', backgroundColor: c.panel, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ flex: 1 }}>
              <Words wide size={18}>{g.name}</Words>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, marginBottom: 6 }}>
                {g.members.slice(0, 5).map(m => <View key={m.id} style={{ marginRight: -7, borderRadius: 14, borderWidth: 2, borderColor: c.panel }}><Plate color={m.color[0]} size={24} /></View>)}
                <Words soft size={14} style={{ marginLeft: 14 }}>{people(g.members.length)}</Words>
              </View>
              <Words soft size={14}>{running ? 'You: ' : ''}{me.status.title}</Words>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Words wide size={24}>${g.pot}</Words>
              <Words soft size={14}>in the pot</Words>
            </View>
            <Words soft size={24} accessibilityElementsHidden importantForAccessibility="no">›</Words>
          </Pressable>
        );
      })}
      <Starters />

      {s.deleted.length > 0 && <Words wide size={20} accessibilityRole="header" style={{ marginTop: 36, marginBottom: 8 }}>Recently deleted</Words>}
      {s.deleted.map(d => (
        <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderColor: c.line, paddingVertical: 8 }}>
          <View style={{ flex: 1 }}>
            <Words bold>{d.name}</Words>
            <Words soft size={14}>Gone for good on {date(d.until, { month: 'short', day: 'numeric' })}</Words>
          </View>
          <LinkText title="Restore" onPress={() => attempt(() => post('groups/restore', { id: d.id }))} />
        </View>))}

      <Words wide size={20} accessibilityRole="header" style={{ marginTop: 36, marginBottom: 4 }}>How it works</Words>
      <Lines lines={[
        'Go to the gym 3 days a week, Monday to Sunday. One photo a day is the proof.',
        'Every session you miss puts money in the pot once the week is over.',
        'If you join in the middle of a week, that week is free.',
        'One photo counts in every group you are in.',
        'Whoever creates a group sets its dates and price, and is the only one who can delete it.',
      ]} />
      <LinkText title="Log out" style={{ alignSelf: 'flex-start', marginTop: 20 }} onPress={() =>
        Alert.alert('Log out?', 'Your gym days stay on the server.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', style: 'destructive', onPress: leave }])} />
    </Page>
  );
}
