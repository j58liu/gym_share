import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { addDays, Button, date, Field, Problem, styles, useColors, Words } from './ui';

// Pickers work in local time; noon keeps a day from slipping across midnight.
const toDate = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const toDay = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');

function DayField({ label, day, min, onChange }) {
  const c = useColors();
  const picked = (_, d) => d && onChange(toDay(d));
  return (
    <View style={{ marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Words bold size={16}>{label}</Words>
      {Platform.OS === 'ios'
        ? <DateTimePicker mode="date" display="compact" value={toDate(day)} minimumDate={min && toDate(min)} onValueChange={picked} accessibilityLabel={label} />
        : <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${day}`}
            onPress={() => DateTimePickerAndroid.open({ mode: 'date', value: toDate(day), minimumDate: min && toDate(min), onValueChange: picked })}
            style={[styles.input, { justifyContent: 'center', backgroundColor: c.panel, borderColor: c.line }]}>
            <Words size={17}>{date(day, { month: 'short', day: 'numeric', year: 'numeric' })}</Words>
          </Pressable>}
    </View>
  );
}

// Name, dates and price, for a new group and for changing one.
export default function GroupForm({ from, label, save }) {
  const [name, setName] = useState(from.name);
  const [start, setStart] = useState(from.start);
  const [end, setEnd] = useState(from.end);
  const [penalty, setPenalty] = useState(String(from.penalty));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Works out what the choices mean, so nobody has to.
  const monday = addDays(start, (8 - new Date(start).getUTCDay()) % 7);
  const weeks = Math.max(0, Math.floor((Date.parse(end) - Date.parse(monday) + 864e5) / (7 * 864e5)));

  async function submit() {
    setBusy(true);
    setError('');
    try { await save({ name, start, end, penalty: Number(penalty) }); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  return (
    <View>
      <Field label="Group name" placeholder="Sunday lifters" maxLength={30} value={name} onChangeText={setName} />
      <DayField label="Start date" day={start} onChange={setStart} />
      <DayField label="End date" day={end} min={addDays(start, 1)} onChange={setEnd} />
      <Field label="Dollars per missed session" keyboardType="number-pad" maxLength={4} value={penalty} onChangeText={setPenalty} />
      <Words soft size={15} style={{ marginBottom: 16 }}>{weeks} full {weeks === 1 ? 'week' : 'weeks'}, 3 gym days each. Missing every session would cost ${weeks * 3 * Number(penalty)}.</Words>
      <Problem text={error} />
      <Button title={label} busy={busy} onPress={submit} />
    </View>
  );
}
