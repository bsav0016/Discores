import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, PermissionsAndroid, Platform, Pressable, SafeAreaView, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { parsePinMessage, pinPickerUrl, type CoursePosition } from '@/domain/coursePosition';
import { Button, colors, s } from '@/lib/ui';

/**
 * Full-screen map for placing a course (the site's courses/pin.html in a webview): search for it, tap the map, use the phone's
 * location, then drag the pin onto the first hole. Calls onPick with the chosen spot, or onClose without one. The phone's
 * location is read in the page, only after the player taps "Use my location", and is not sent anywhere by the app; the page
 * asks the app first because on Android the permission belongs to the app.
 */
export function PinPicker({ visible, name, area, position, onPick, onClose }: {
  visible: boolean;
  name: string;
  area: string;
  position: CoursePosition | null;
  onPick: (p: CoursePosition) => void;
  onClose: () => void;
}) {
  const web = useRef<WebView<unknown>>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  async function onMessage(e: WebViewMessageEvent) {
    const m = parsePinMessage(e.nativeEvent.data);
    if (!m) return;
    if (m.kind === 'pick') {
      onPick(m.position);
      return;
    }
    // The page wants the phone's location. iOS asks by itself; Android needs the app to hold the permission first.
    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
      } catch {
        // the page then reports that the location was not shared
      }
    }
    web.current?.injectJavaScript('window.__gpsGo && window.__gpsGo(); true;');
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[s.screen, { flex: 1 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 }}>
          <Text style={s.h2}>Place the course</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the map" hitSlop={12}>
            <Ionicons name="close" size={26} color={colors.ink} />
          </Pressable>
        </View>
        {failed ? (
          <View style={{ padding: 16, gap: 12 }}>
            <Text style={s.body}>The map could not be loaded. Check your connection and try again. You can also save the course without a position.</Text>
            <Button title="Try again" variant="soft" onPress={() => { setFailed(false); setLoading(true); setAttempt((n) => n + 1); }} />
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            {/* The library types the class's extra-props parameter as `undefined`, which makes every prop `never`; `unknown` fixes it. */}
            <WebView<unknown>
              key={attempt}
              ref={web}
              source={{ uri: pinPickerUrl({ name, area, position }) }}
              onMessage={onMessage}
              onLoadEnd={() => setLoading(false)}
              onShouldStartLoadWithRequest={(r) => {
                if (r.url.startsWith(pinPickerUrl({ name: '', area: '' }))) return true;
                if (/^https:\/\//.test(r.url) && r.navigationType === 'click') void Linking.openURL(r.url);
                return false;
              }}
              onError={() => setFailed(true)}
              onHttpError={() => setFailed(true)}
              geolocationEnabled
              originWhitelist={['https://*']}
              setSupportMultipleWindows={false}
              javaScriptEnabled
              domStorageEnabled={false}
              style={{ flex: 1, backgroundColor: colors.bg }}
            />
            {loading && (
              <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
                <ActivityIndicator color={colors.brand} />
              </View>
            )}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}
