import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { useSession } from '../session';
import { Button, date, Field, Problem, styles, useColors, Words } from '../ui';

// Pickers work in local time; noon keeps a day from slipping across midnight.
const toDate = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const toDay = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');

function DayField({ label, day, onChange }) {
  const c = useColors();
  const picked = (_, d) => d && onChange(toDay(d));
  return (
    <View style={{ marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Words bold size={16}>{label}</Words>
      {Platform.OS === 'ios'
        ? <DateTimePicker mode="date" display="compact" value={toDate(day)} onValueChange={picked} accessibilityLabel={label} />
        : <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${day}`}
            onPress={() => DateTimePickerAndroid.open({ mode: 'date', value: toDate(day), onValueChange: picked })}
            style={[styles.input, { justifyContent: 'center', backgroundColor: c.panel, borderColor: c.line }]}>
            <Words size={17}>{date(day, { month: 'short', day: 'numeric', year: 'numeric' })}</Words>
          </Pressable>}
    </View>
  );
}

export default function Bet() {
  const { s, send } = useSession();
  const c = useColors();
  const [start, setStart] = useState(s?.rules.start);
  const [end, setEnd] = useState(s?.rules.end);
  const [penalty, setPenalty] = useState(String(s?.rules.penalty));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!s) return null;

  async function save() {
    setBusy(true);
    setError('');
    try {
      await send('rules', { method: 'POST', body: JSON.stringify({ start, end, penalty: Number(penalty) }) });
      router.back();
    } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Problem text={error} />
      <DayField label="Start date" day={start} onChange={setStart} />
      <DayField label="End date" day={end} onChange={setEnd} />
      <Field label="Dollars per missed session" keyboardType="number-pad" maxLength={4} value={penalty} onChangeText={setPenalty} />
      <Words soft size={15} style={{ marginBottom: 20 }}>Changes apply to the whole term, including weeks that are already over. A week the term only partly covers is free.</Words>
      <Button title="Save changes" busy={busy} onPress={save} />
    </ScrollView>
  );
}
