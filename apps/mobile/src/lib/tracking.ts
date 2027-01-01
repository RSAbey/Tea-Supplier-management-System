import type { GeoPoint, Position } from '@tea/shared';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { useEffect, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { positions, queue } from './api.ts';
import { brand } from './brand.ts';
import { i18n } from './i18n.ts';
import { getSession } from './session.ts';
import { pointStore } from './store';

const TASK = 'trip-position';
const EVERY_MS = 15_000;

const toPosition = ({ coords, timestamp }: Location.LocationObject): Position => ({
  lat: coords.latitude,
  lng: coords.longitude,
  recordedAt: new Date(timestamp).toISOString(),
});

/** Also runs while the phone is locked, so it sends saved weights too. */
async function receive(locations: Location.LocationObject[]): Promise<void> {
  const session = getSession();
  const going = session !== null && (await positions.add(locations.map(toPosition), session));
  if (!going) return stopTracking();
  await queue.flush(session);
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
    if (!error && data.locations?.length) await receive(data.locations);
  });
}

let browserWatch: Location.LocationSubscription | null = null;

/** Returns false when the person has not allowed it, or location is turned off. */
async function startTracking(): Promise<boolean> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted || !(await Location.hasServicesEnabledAsync())) return false;
    if (Platform.OS === 'web') {
      browserWatch ??= await Location.watchPositionAsync({ timeInterval: EVERY_MS }, (location) => void receive([location]));
      return true;
    }
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) return true;
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      // The trip works without this permission, but then its notice is hidden.
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS!);
    }
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: EVERY_MS,
      distanceInterval: 0,
      activityType: Location.ActivityType.AutomotiveNavigation,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: i18n.t('tripNotification'),
        notificationBody: i18n.t('trackingOn'),
        notificationColor: brand.colors.primary,
        killServiceOnDestroy: false,
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function stopTracking(): Promise<void> {
  browserWatch?.remove();
  browserWatch = null;
  if (Platform.OS !== 'web' && (await TaskManager.isTaskRegisteredAsync(TASK))) await Location.stopLocationUpdatesAsync(TASK);
  pointStore.clear();
}

/** Measures while a trip is running. Undefined means that we do not know yet, so nothing changes. */
export function useTracking(active: boolean | undefined): { failed: boolean } {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (active === undefined) return;
    if (!active) {
      void stopTracking();
      return;
    }
    let mounted = true;
    const check = () => void startTracking().then((ok) => mounted && setFailed(!ok));
    check();
    // The person may come back from the settings, where they have just turned location on.
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [active]);
  return { failed: active === true && failed };
}

export async function whereAmI(): Promise<GeoPoint> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error('Location is not allowed');
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Took too long')), 20_000));
  const { coords } = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), timeout]);
  return { lat: coords.latitude, lng: coords.longitude };
}
