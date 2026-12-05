import { requireOptionalNativeModule } from 'expo-modules-core';

/** The native side. Null on Android, in Expo Go and in builds made before the watch link, so every caller must cope with null. */
export default requireOptionalNativeModule<{
  start(urlScheme: string): void;
  chooseWatch(): void;
  handleUrl(url: string): boolean;
  send(message: Record<string, unknown>): Promise<'sent' | 'failed' | 'no-watch'>;
  addListener(event: string, listener: (e: any) => void): { remove(): void };
}>('GarminCiq');
