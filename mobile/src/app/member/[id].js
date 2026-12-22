import { useLocalSearchParams } from 'expo-router';

import Dashboard from '../../dashboard';
import { useGroup } from '../../group';

export default function Member() {
  const { id } = useLocalSearchParams(), { g, missing } = useGroup('group');
  const m = g?.members.find(m => m.id === Number(id));
  return m ? <Dashboard g={g} m={m} /> : missing;
}
