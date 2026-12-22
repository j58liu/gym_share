import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, Easing, FlatList, Image, Platform, Pressable,
  RefreshControl, StyleSheet, Text, TextInput, useColorScheme, useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from './session';

export const RUBBER = '#17191c', CHALK = '#f4f5f2', YELLOW = '#ffc21a';
const STEEL = '#b9bec2';
const light = { bg: '#eceeed', panel: '#fff', ink: '#17191c', soft: '#5a6166', line: '#d3d8d7', danger: '#b3202c' };
const dark = { bg: '#0f1113', panel: '#1b1e21', ink: '#f0f2f1', soft: '#a2aaaf', line: '#33383c', danger: '#ff8d86' };
export const useColors = () => (useColorScheme() === 'dark' ? dark : light);

export const WIDE = { fontFamily: 'ArchivoWide', letterSpacing: -0.5 };

export const date = (day, options) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
export const long = day => date(day, { month: 'short', day: 'numeric', year: 'numeric' });
export const terms = r => `${long(r.start)} to ${long(r.end)}. ${r.goal} gym days a week, $${r.penalty} for each one missed.`;
export const people = n => `${n} ${n === 1 ? 'person' : 'people'}`;
export const addDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

// ---- Small parts ----
export function Words({ wide, soft, size = 16, bold, style, ...props }) {
  const c = useColors();
  return <Text {...props} style={[{ color: soft ? c.soft : c.ink, fontSize: size }, bold && { fontWeight: '700' }, wide && WIDE, style]} />;
}

export function Button({ title, color = YELLOW, on = RUBBER, quiet, busy, onPress, style }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ busy: !!busy, disabled: !!busy }} disabled={busy} onPress={onPress}
      android_ripple={{ color: '#00000030' }}
      style={({ pressed }) => [styles.button, quiet ? styles.quiet : { backgroundColor: color }, pressed && Platform.OS === 'ios' && { opacity: 0.75 }, style]}>
      {busy ? <ActivityIndicator color={quiet ? CHALK : on} />
        : <Text style={{ color: quiet ? CHALK : on, fontSize: 17, fontWeight: '700' }}>{title}</Text>}
    </Pressable>
  );
}

// The plain button on a light page; red when it takes something away.
export function LineButton({ title, danger, onPress, busy }) {
  const c = useColors(), ink = danger ? c.danger : c.ink;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ busy: !!busy, disabled: !!busy }} disabled={busy} onPress={onPress}
      style={({ pressed }) => [styles.button, { borderWidth: 2, borderColor: danger ? ink : c.soft, marginTop: 14, opacity: pressed || busy ? 0.6 : 1 }]}>
      <Text style={{ color: ink, fontSize: 17, fontWeight: '700' }}>{title}</Text>
    </Pressable>
  );
}

// The name and lede at the top of a page.
export function Intro({ title, text }) {
  return (
    <View>
      <Text accessibilityRole="header" numberOfLines={3} style={[WIDE, { color: CHALK, fontSize: 38 }]}>{title}</Text>
      <Text style={{ color: '#ced3d5', fontSize: 17, marginTop: 6 }}>{text}</Text>
    </View>
  );
}

export function LinkText({ title, onPress, color, style }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={({ pressed }) => [{ paddingVertical: 12, opacity: pressed ? 0.5 : 1 }, style]}>
      <Text style={{ color: color || c.ink, fontSize: 16, fontWeight: '600' }}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }) {
  const c = useColors();
  return (
    <View style={{ marginBottom: 16 }}>
      <Words bold size={15} style={{ marginBottom: 6 }}>{label}</Words>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.soft} {...props}
        style={[styles.input, { color: c.ink, backgroundColor: c.panel, borderColor: c.line }]} />
    </View>
  );
}

export function Problem({ text }) {
  return text ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.problem}>{text}</Text> : null;
}

export function Plate({ color, size }) {
  // Even sizes keep every ring centred on whole pixels.
  const [ring, hub, hole] = [0.72, 0.36, 0.15].map(part => 2 * Math.round(size * part / 2));
  const circle = d => ({ width: d, height: d, borderRadius: d / 2, alignItems: 'center', justifyContent: 'center' });
  return (
    <View style={[circle(size), { backgroundColor: color }]}>
      <View style={[circle(ring), { borderWidth: Math.max(1, Math.round(size * 0.04)), borderColor: '#00000038' }]}>
        <View style={[circle(hub), { backgroundColor: STEEL }]}><View style={[circle(hole), { backgroundColor: RUBBER }]} /></View>
      </View>
    </View>
  );
}

// The speckled gym floor behind the top of every screen.
export function Rubber({ style, children }) {
  const { width } = useWindowDimensions(), tile = 260;
  const [height, setHeight] = useState(0);
  const across = Math.ceil(width / tile), count = across * Math.ceil(height / tile);
  return (
    <View onLayout={e => setHeight(e.nativeEvent.layout.height)} style={[{ backgroundColor: RUBBER, overflow: 'hidden' }, style]}>
      {Array.from({ length: count }, (_, i) => <Image key={i} accessible={false} source={require('../assets/rubber.png')}
        style={{ position: 'absolute', width: tile, height: tile, left: (i % across) * tile, top: Math.floor(i / across) * tile }} />)}
      {children}
    </View>
  );
}

// ---- The barbell: one pair of plates per gym day this week. Days past the goal go on smaller. ----
function LoadedPlate({ side, slide, style }) {
  const x = useRef(new Animated.Value(slide ? 1 : 0)).current;
  useEffect(() => {
    if (!slide) return;
    AccessibilityInfo.isReduceMotionEnabled().then(still => {
      if (still) x.setValue(0);
      // The wait lets the camera screen close first.
      else Animated.timing(x, { toValue: 0, delay: 450, duration: 550, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    });
  }, [slide, x]);
  return <Animated.View style={[style, {
    opacity: x.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] }),
    transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, side * 80] }) }],
  }]} />;
}

export function Barbell({ color, count, goal }) {
  const { width } = useWindowDimensions();
  const k = Math.min(width - 40, 440) / 360; // drawn on a 360 x 126 grid
  const [before] = useState(count);          // plates added after the first draw slide on
  const box = (x, y, w, h, extra) => ({ position: 'absolute', left: x * k, top: y * k, width: w * k, height: h * k, ...extra });
  const parts = [];
  for (const side of [-1, 1]) {
    const at = (from, w) => (side > 0 ? 180 + from : 180 - from - w);
    parts.push(<View key={`collar${side}`} style={box(at(62, 9), 49, 9, 28, { backgroundColor: STEEL, borderRadius: 3 * k })} />);
    let from = 74;
    for (let i = 0; i < Math.max(goal, count); i++) {
      const extra = i >= goal, w = extra ? 9 : 20, tall = extra ? 62 : 122;
      const place = box(at(from, w), 63 - tall / 2, w, tall, { borderRadius: 5 * k });
      parts.push(i < count
        ? <LoadedPlate key={`${side}on${i}`} side={side} slide={i >= before} style={[place, { backgroundColor: color, borderWidth: 1, borderColor: '#00000040' }]} />
        : <View key={`${side}off${i}`} style={[place, { borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#ffffff80' }]} />);
      from += w + 2;
    }
  }
  return (
    <View accessible accessibilityLabel={`${count} of ${goal} gym days this week`} style={{ width: 360 * k, height: 126 * k, alignSelf: 'center' }}>
      <View style={box(4, 59, 352, 8, { backgroundColor: '#8f969b', borderRadius: 3 * k })} />
      <View style={box(118, 60, 124, 6, { backgroundColor: '#d4d8da', flexDirection: 'row', justifyContent: 'space-evenly' })}>
        {Array.from({ length: 24 }, (_, i) => <View key={i} style={{ width: 1, backgroundColor: '#8f969b' }} />)}
      </View>
      {parts}
    </View>
  );
}

// ---- A page: speckled gym floor on top, content below, photos in a two-column grid. ----
export function Page({ tab, top, children, photos, heading = 'Photos' }) {
  const { login, s, refresh } = useSession();
  const c = useColors(), insets = useSafeAreaInsets(), { width } = useWindowDimensions();
  const [pulling, setPulling] = useState(false);
  const cell = (Math.min(width, 640) - 40 - 12) / 2;
  // iPhone tab screens add the status bar space themselves; Android ones do not.
  const paddingTop = tab && Platform.OS !== 'ios' ? insets.top + 12 : 12;
  return (
    <View collapsable={false} style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList
        data={photos} numColumns={2} keyExtractor={p => String(p.id)}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 20, marginBottom: 18, justifyContent: 'flex-start' }}
        contentContainerStyle={{ paddingBottom: 24 + (tab ? 0 : insets.bottom) }}
        refreshControl={<RefreshControl refreshing={pulling} tintColor={CHALK} colors={[RUBBER]}
          onRefresh={async () => { setPulling(true); await refresh(); setPulling(false); }} />}
        ListHeaderComponent={
          <View>
            <View style={styles.above} />
            <Rubber style={{ paddingTop, paddingHorizontal: 20, paddingBottom: 28 }}>
              {top}
            </Rubber>
            <View style={{ padding: 20, paddingTop: 28 }}>
              {children}
              {photos && <Words wide size={20} accessibilityRole="header" style={{ marginTop: 32 }}>{heading}</Words>}
              {photos && !photos.length && <Words soft style={{ marginTop: 10 }}>No photos yet.</Words>}
            </View>
          </View>}
        renderItem={({ item: { id, at, m } }) => {
          const when = new Date(at).toLocaleString('en-US', { timeZone: s.timezone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
          return (
            <View style={{ width: cell, height: cell * 1.25, borderRadius: 12, overflow: 'hidden', backgroundColor: c.line }}>
              {/* ?at changes when a photo is retaken, so the cached one is not shown. */}
              <Image accessibilityLabel={`${m.name}'s gym photo, ${when}`} resizeMethod="resize"
                source={{ uri: `${login.server}/photo/${id}?at=${at}`, headers: { Authorization: `Bearer ${login.token}` } }}
                style={StyleSheet.absoluteFill} />
              {/* Who took it, on the photo itself */}
              <View style={styles.by}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <Plate color={m.color[0]} size={20} />
                  <Text numberOfLines={1} style={{ color: '#fff', fontSize: 16, fontWeight: '700', flexShrink: 1 }}>{m.name}{m.id === s.me ? ' (you)' : ''}</Text>
                </View>
                <Text numberOfLines={1} style={{ color: '#e4e7e8', fontSize: 12, marginTop: 2 }}>{when}</Text>
              </View>
            </View>
          );
        }} />
      {tab && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: RUBBER }} />}
    </View>
  );
}

// Shown until the first answer from the server.
export function Waiting() {
  const { error, refresh } = useSession();
  return (
    <View style={{ flex: 1, backgroundColor: RUBBER, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 20 }}>
      {error ? <><Text style={{ color: CHALK, fontSize: 17, textAlign: 'center' }}>{error}</Text><Button title="Try again" onPress={refresh} style={{ alignSelf: 'stretch' }} /></>
        : <ActivityIndicator color={CHALK} size="large" />}
    </View>
  );
}

export const styles = StyleSheet.create({
  above: { position: 'absolute', top: -1000, left: 0, right: 0, height: 1000, backgroundColor: RUBBER },
  button: { minHeight: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, overflow: 'hidden' },
  quiet: { borderWidth: 2, borderColor: '#ffffff70' },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 17 },
  by: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 10, backgroundColor: '#000000b0' },
  problem: { backgroundColor: '#b3202c', color: '#fff', fontWeight: '600', fontSize: 15, padding: 12, borderRadius: 10, overflow: 'hidden', marginBottom: 16 },
});
