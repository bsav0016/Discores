import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { s } from '@/lib/ui';

// Where Garmin Connect lands (discores://device-select-resp?...) after the player picks a watch. The link's contents are read by the
// Garmin link itself (src/native/garminLink.ts, from the same URL event); this route only keeps the router from showing
// "Unmatched Route", and returns to the round the player came from.
export default function DeviceSelectResp() {
  const router = useRouter();
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  return <View style={s.screen} />;
}
