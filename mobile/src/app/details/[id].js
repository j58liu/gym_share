import { router } from 'expo-router';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';

import { confirm, shareInvite, useGroup } from '../../group';
import GroupForm from '../../groupform';
import { useSession } from '../../session';
import { Intro, LineButton, people, Rubber, terms, useColors, Words } from '../../ui';

function Part({ title, first, children }) {
  const c = useColors();
  return (
    <View style={!first && { borderTopWidth: 1, borderColor: c.line, marginTop: 28, paddingTop: 28 }}>
      <Words wide size={20} accessibilityRole="header" style={{ marginBottom: 14 }}>{title}</Words>
      {children}
    </View>
  );
}

export default function Details() {
  const { server, post } = useSession(), { s, g, missing } = useGroup();
  const c = useColors();
  if (!g) return missing;
  const boss = g.members.find(m => m.id === g.organizer), mine = s.me === g.organizer, n = g.members.length;
  const away = path => async () => { await post(path, { id: g.id }); router.dismissTo('/groups'); };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 48 }}>
        <Rubber style={{ paddingTop: 12, paddingHorizontal: 20, paddingBottom: 28 }}>
          <Intro title={g.name} text={`${mine ? 'You run' : boss.name + ' runs'} this group. ${people(n)}.`} />
        </Rubber>
        <View style={{ padding: 20, paddingTop: 28 }}>
          <Part first title="The bet">
            {mine ? <>
              <GroupForm from={{ name: g.name, ...g.rules }} label="Save changes" save={async values => { await post('groups/save', { id: g.id, ...values }); router.back(); }} />
              <Words soft size={15} style={{ marginTop: 10 }}>Changes apply to the whole term, including weeks that are already over.</Words>
            </> : <>
              <Words>{terms(g.rules)}</Words>
              <Words soft size={15} style={{ marginTop: 10 }}>{boss.name} can change the name, dates and price.</Words>
            </>}
          </Part>
          <Part title="Invite friends">
            <Words>Anyone with the invite link can join.</Words>
            <LineButton title="Send invite link" onPress={() => shareInvite(server, g)} />
          </Part>
          {mine ? <Part title="Delete group">
            <Words>You can restore a deleted group for 7 days.</Words>
            <LineButton danger title="Delete group" onPress={() => confirm(`Delete ${g.name}?`,
              `The pot, ranking and photos go away${n > 1 ? ` for all ${n} people` : ''}. You can restore the group for 7 days.`, 'Delete group', 'Keep group', away('groups/delete'))} />
          </Part> : <Part title="Leave group">
            <Words>{g.canLeave ? 'You can leave until your first week that counts begins.' : `The bet has started for you, so you cannot leave now. ${boss.name} can delete the group.`}</Words>
            {g.canLeave && <LineButton danger title="Leave group" onPress={() => confirm(`Leave ${g.name}?`, 'You need the invite link to come back.', 'Leave group', 'Stay', away('groups/leave'))} />}
          </Part>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
