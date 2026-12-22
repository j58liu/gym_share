import { NativeTabs } from 'expo-router/native-tabs';

import { RUBBER, useColors, YELLOW } from '../../ui';

export default function Tabs() {
  const c = useColors();
  return (
    <NativeTabs tintColor={c.ink} backgroundColor={c.panel} indicatorColor={YELLOW} disableTransparentOnScrollEdge
      labelStyle={{ default: { color: c.soft }, selected: { color: c.ink } }}
      iconColor={{ default: c.soft, selected: process.env.EXPO_OS === 'android' ? RUBBER : c.ink }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="dumbbell.fill" md="fitness_center" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="groups">
        <NativeTabs.Trigger.Label>Groups</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.3.fill" md="groups" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
