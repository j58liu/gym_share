import { useFonts } from 'expo-font';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { SessionProvider, useSession } from '../session';
import { CHALK, LinkText, RUBBER } from '../ui';

SplashScreen.preventAutoHideAsync();

export default function Layout() {
  return <SessionProvider><Screens /></SessionProvider>;
}

function Screens() {
  const { login } = useSession();
  const [fonts, fontError] = useFonts({ ArchivoWide: require('../../assets/fonts/ArchivoWide.ttf') });
  const ready = login !== undefined && (fonts || fontError);
  useEffect(() => { if (ready) SplashScreen.hideAsync(); }, [ready]);
  if (!ready) return null;
  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{
        headerShown: false, headerStyle: { backgroundColor: RUBBER }, headerTintColor: CHALK, headerShadowVisible: false,
      }}>
        <Stack.Protected guard={!!login}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="member/[id]" options={{ headerShown: true, title: '', headerBackTitle: 'Group' }} />
          <Stack.Screen name="camera" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="bet" options={{
            presentation: 'modal', headerShown: true, title: 'The bet',
            headerLeft: () => <LinkText title="Cancel" color={CHALK} onPress={() => router.back()} style={{ paddingRight: 16 }} />,
          }} />
        </Stack.Protected>
        <Stack.Protected guard={!login}>
          <Stack.Screen name="login" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
