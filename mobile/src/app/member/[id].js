import { useLocalSearchParams } from 'expo-router';

import Dashboard from '../../dashboard';
import { useSession } from '../../session';
import { Waiting } from '../../ui';

export default function Member() {
  const { id } = useLocalSearchParams();
  const { s } = useSession();
  const m = s?.members.find(x => x.id === Number(id));
  return m ? <Dashboard m={m} /> : <Waiting />;
}
