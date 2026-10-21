// Adds the build-time pieces to app.json that must not be committed.
// - GOOGLE_SERVICES_JSON: the Firebase google-services.json, stored as an EAS file environment
//   variable (secret). Android push (FCM) needs it in the build.
// - EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: the Supabase project the
//   build talks to, from the EAS environment named by the build profile (see eas.json).
// See README.md, "Install on Android".
import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const env = process.env;

  // EAS_BUILD is set only on the EAS build server, so local `expo start` is unaffected.
  if (env.EAS_BUILD) {
    if (!env.EXPO_PUBLIC_SUPABASE_URL || !env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
      throw new Error(
        'EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY are not set in the EAS environment of this build profile. Run scripts/install-android.sh.',
      );
    }
    if (env.EAS_BUILD_PROFILE === 'preview' && !env.EXPO_PUBLIC_SUPABASE_URL.startsWith('https://')) {
      throw new Error('The preview build must point at the hosted Supabase project (https://<project-ref>.supabase.co).');
    }
    if (env.EAS_BUILD_PLATFORM === 'android' && !env.GOOGLE_SERVICES_JSON) {
      throw new Error('GOOGLE_SERVICES_JSON is not set in EAS, so push would not work. Run scripts/install-android.sh.');
    }
  }

  return {
    ...config,
    name: config.name ?? 'Zalivalko',
    slug: config.slug ?? 'zalivalko',
    android: {
      ...config.android,
      ...(env.GOOGLE_SERVICES_JSON ? { googleServicesFile: env.GOOGLE_SERVICES_JSON } : {}),
    },
  };
};
