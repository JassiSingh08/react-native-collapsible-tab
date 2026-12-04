import { Platform } from 'react-native';
import reanimatedPackage from 'react-native-reanimated/package.json';

// Reanimated 3 rebuilds worklet handlers every render without explicit
// dependencies; Reanimated 4 ignores them on native and warns when given.
const USE_DEPENDENCIES =
  Platform.OS === 'web' || reanimatedPackage.version.startsWith('3.');

export function reanimatedDeps<T extends unknown[]>(deps?: T): T | undefined {
  return USE_DEPENDENCIES ? deps : undefined;
}
