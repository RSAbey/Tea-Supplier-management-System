import { readFileSync } from 'node:fs';
import type { ExpoConfig } from 'expo/config';

/** Everything that differs between clients comes from the brand folder. */
const folder = `../../brands/${process.env['BRAND'] ?? 'andaradeniya'}`;
const brand = JSON.parse(readFileSync(`${folder}/brand.json`, 'utf8'));

const whyLocation = `${brand.appName} uses your location to show where to collect leaves, and to show suppliers where the collector is during a trip.`;

const config: ExpoConfig = {
  name: brand.appName,
  slug: brand.id,
  scheme: brand.id,
  version: '0.1.0',
  orientation: 'portrait',
  icon: `${folder}/icon.png`,
  ios: { bundleIdentifier: brand.appId },
  android: {
    package: brand.appId,
    adaptiveIcon: { foregroundImage: `${folder}/icon-front.png`, backgroundColor: brand.colors.primary },
    // For the notice that stays visible while a trip is running.
    permissions: ['android.permission.POST_NOTIFICATIONS'],
    // The phone holds names, numbers and unsent weights, which must not end up in a cloud backup.
    allowBackup: false,
    // Libraries ask for these, but the app never opens the person's files.
    blockedPermissions: ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE'],
  },
  web: { bundler: 'metro', output: 'single' },
  plugins: [
    'expo-sqlite',
    'expo-font',
    ['expo-secure-store', { configureAndroidBackup: false, faceIDPermission: false }],
    [
      'expo-location',
      {
        locationWhenInUsePermission: whyLocation,
        isIosBackgroundLocationEnabled: true,
        // The trip runs as a visible service, so the app never needs location "all the time".
        isAndroidForegroundServiceEnabled: true,
        isAndroidBackgroundLocationEnabled: false,
        androidForegroundServiceIcon: `${folder}/icon-small.png`,
      },
    ],
  ],
  extra: { brand },
};
export default config;
