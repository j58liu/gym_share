import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '../session';
import { Button, CHALK, LinkText, Problem, RUBBER } from '../ui';

// Live camera only: there is no way to pick an old photo from the gallery.
export default function Camera() {
  const { send } = useSession();
  const insets = useSafeAreaInsets();
  const [permission, ask] = useCameraPermissions();
  const camera = useRef(null);
  const [facing, setFacing] = useState('back');
  const [ready, setReady] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function snap() {
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setPhoto(await camera.current.takePictureAsync({ quality: 0.8 }));
    } catch { setError('The camera did not take that one. Try again.'); }
    setBusy(false);
  }
  async function use() {
    setBusy(true);
    setError('');
    try {
      const longSide = photo.width > photo.height ? { width: 1280 } : { height: 1280 };
      const small = await ImageManipulator.manipulate(photo.uri).resize(longSide).renderAsync();
      const { uri } = await small.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
      await send('checkin', { method: 'POST', body: new File(uri) });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.back();
    } catch (e) { setError(e.message); setBusy(false); }
  }

  const close = <LinkText title="Close" color={CHALK} onPress={() => router.back()} />;
  if (!permission) return <View style={styles.page} />;
  if (!permission.granted) return (
    <View style={[styles.page, { justifyContent: 'center', padding: 28, gap: 20 }]}>
      <Text style={{ color: CHALK, fontSize: 18, textAlign: 'center' }}>Gym Pot needs the camera so you can prove you went.</Text>
      <Button title={permission.canAskAgain ? 'Allow camera' : 'Open settings'} onPress={permission.canAskAgain ? ask : Linking.openSettings} />
      <View style={{ alignItems: 'center' }}>{close}</View>
    </View>
  );
  return (
    <View style={[styles.page, { paddingTop: insets.top, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.bar}>
        {photo ? <View /> : close}
        {photo ? null : <LinkText title="Flip camera" color={CHALK} onPress={() => { setReady(false); setFacing(facing === 'back' ? 'front' : 'back'); }} />}
      </View>
      <View style={styles.frame}>
        {photo ? <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} accessibilityLabel="The photo you just took" />
          : <CameraView ref={camera} style={StyleSheet.absoluteFill} facing={facing} onCameraReady={() => setReady(true)}
              onMountError={() => setError('The camera could not start.')} />}
      </View>
      <View style={styles.controls}>
        <Problem text={error} />
        {photo ? (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Button title="Retake" quiet style={{ flex: 1 }} onPress={() => { if (!busy) { setPhoto(null); setReady(false); setError(''); } }} />
            <Button title="Use photo" busy={busy} style={{ flex: 1 }} onPress={use} />
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Take photo" disabled={!ready || busy} onPress={snap}
            style={({ pressed }) => [styles.shutter, { opacity: ready ? 1 : 0.4, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
            <View style={styles.shutterInside} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: RUBBER },
  bar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, minHeight: 48, alignItems: 'center' },
  frame: { flex: 1, borderRadius: 20, overflow: 'hidden', backgroundColor: '#000' },
  controls: { minHeight: 128, justifyContent: 'center', paddingHorizontal: 20, paddingTop: 12 },
  shutter: { width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: CHALK, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  shutterInside: { width: 62, height: 62, borderRadius: 31, backgroundColor: CHALK },
});
