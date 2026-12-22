import { router } from 'expo-router';
import { ScrollView } from 'react-native';

import GroupForm from '../groupform';
import { useSession } from '../session';
import { addDays, useColors, Words } from '../ui';

export default function New() {
  const { s, post } = useSession();
  const c = useColors();
  if (!s) return null;
  const start = addDays(s.today, (8 - new Date(s.today).getUTCDay()) % 7); // the next Monday
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Words soft style={{ marginBottom: 20 }}>You can change all of this later.</Words>
      <GroupForm from={{ name: '', start, end: addDays(start, 13 * 7 - 1), penalty: 5 }} label="Create group" save={async values => {
        const { opened } = await post('groups/create', values);
        router.back();
        router.push(`/group/${opened}`);
      }} />
    </ScrollView>
  );
}
