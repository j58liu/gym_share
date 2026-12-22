import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { useSession } from './session';
import { addDays, Barbell, Button, CHALK, date, Page, Plate, RUBBER, useColors, WIDE, Words } from './ui';

// The same dashboard for everyone; only your own has the camera button.
export default function Dashboard({ g, m, tab }) {
  const { s, error } = useSession();
  const c = useColors();
  const { rules } = g, { today } = s, mine = m.id === s.me;
  const wentToday = m.visits[0]?.day === today;

  return (
    <Page tab={tab} photos={m.visits.map(v => ({ ...v, m }))} top={
      <View style={{ gap: 22 }}>
        {tab && s.groups.length > 1 && <Chips g={g} />}
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <Plate color={m.color[0]} size={36} />
            <Text numberOfLines={1} style={{ color: CHALK, fontSize: 18, fontWeight: '600', flexShrink: 1 }}>{m.name}{mine ? ' (you)' : ''}</Text>
          </View>
          <Text accessibilityRole="header" adjustsFontSizeToFit numberOfLines={1} style={[WIDE, { color: CHALK, fontSize: 46 }]}>{m.status.title}</Text>
          <Text style={{ color: '#ced3d5', fontSize: 17, marginTop: 6 }}>{m.status.text}</Text>
          {error ? <Text style={{ color: '#ff9a92', fontSize: 15, marginTop: 10 }}>{error}</Text> : null}
        </View>
        <Barbell color={m.color[0]} count={m.thisWeek} goal={rules.goal} />
        {mine && s.groups.some(o => today <= o.rules.end) && <View>
          <Button title={wentToday ? "Retake today's photo" : "Take today's gym photo"} quiet={wentToday}
          color={m.color[0]} on={m.color[1]} onPress={() => router.push('/camera')} />
          {s.groups.length > 1 && <Text style={{ color: '#ced3d5', fontSize: 16, marginTop: 10 }}>One photo counts in all your groups.</Text>}
        </View>}
      </View>
    }>
      <View style={{ flexDirection: 'row', marginBottom: 32 }}>
        {[['Gym days', m.days], ['Rank', `${m.rank}/${g.members.length}`], ['In the pot', `$${m.owed}`]].map(([label, value], i) =>
          <View key={label} accessible style={[{ flex: 1 }, i > 0 && { paddingLeft: 16, borderLeftWidth: 1, borderColor: c.line }]}>
            <Words soft size={14}>{label}</Words>
            <Words wide size={28} adjustsFontSizeToFit numberOfLines={1}>{value}</Words>
          </View>)}
      </View>
      <Words wide size={20} accessibilityRole="header" style={{ marginBottom: 12 }}>The term</Words>
      <Term g={g} m={m} />
    </Page>
  );
}

// Which group the You tab shows.
function Chips({ g }) {
  const { s, show } = useSession();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
      {s.groups.map(o => {
        const on = o.id === g.id;
        return (
          <Pressable key={o.id} accessibilityRole="button" aria-selected={on} onPress={() => show(o.id)}
            style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', backgroundColor: on ? CHALK : '#ffffff1c' }}>
            <Text style={{ color: on ? RUBBER : CHALK, fontSize: 16, fontWeight: '600' }}>{o.name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Term({ g: { rules }, m }) {
  const { s: { today } } = useSession();
  const c = useColors();
  const visited = new Set(m.visits.map(v => v.day));
  const row = { flexDirection: 'row', alignItems: 'center' };
  const days = [0, 1, 2, 3, 4, 5, 6];
  return (
    <View>
      <View style={[row, { marginBottom: 4 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Words soft size={13} style={{ width: 62, paddingLeft: 8 }}>Week</Words>
        {days.map(d => <Words key={d} soft size={13} style={{ flex: 1, textAlign: 'center' }}>{'MTWTFSS'[d]}</Words>)}
        <Words soft size={13} style={{ width: 48, textAlign: 'right', paddingRight: 8 }}>Pot</Words>
      </View>
      {m.weeks.map(w => {
        const now = w.when === 'now', pot = w.when !== 'past' ? '' : w.free ? 'Free' : `$${w.owes}`;
        const start = date(w.monday, { month: 'short', day: 'numeric' });
        return (
          <View key={w.monday} accessible accessibilityLabel={`Week of ${start}: ${w.count} gym days${pot ? `, ${pot}` : ''}`}
            style={[row, { height: 38, borderRadius: 10 }, now && { backgroundColor: c.panel }]}>
            <Words size={13} soft={!now} bold={now} maxFontSizeMultiplier={1.2} style={{ width: 62, paddingLeft: 8 }}>{start}</Words>
            {days.map(d => {
              const day = addDays(w.monday, d), inTerm = day >= rules.start && day <= rules.end;
              return (
                <View key={d} style={{ flex: 1, alignItems: 'center' }}>
                  {!inTerm ? null : visited.has(day) ? <Plate color={m.color[0]} size={24} />
                    : day === today ? <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.ink }} />
                      : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.line }} />}
                </View>
              );
            })}
            <Words size={14} bold={w.owes > 0} maxFontSizeMultiplier={1.2} style={{ width: 48, textAlign: 'right', paddingRight: 8 }}>{pot}</Words>
          </View>
        );
      })}
    </View>
  );
}
