import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppAlertHost } from '@/components/AppAlert';
import { DATABASE_NAME, migrate } from '@/db/database';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { UpdateBanner } from '@/features/updates';
import { MedsProvider } from '@/features/meds/MedsProvider';
import { initLocale, refreshAutoLocale } from '@/i18n/native';
import { themeFontMap } from '@/theme/fonts';
import { NavigationTheme } from '@/theme/NavigationTheme';
import { ThemeProvider, useTheme } from '@/theme';

// The stored language (or the phone's) applies before the first screen is drawn.
initLocale();
void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <NavigationTheme>
          <Root />
        </NavigationTheme>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Root() {
  const { theme } = useTheme();
  const [fontsLoaded, fontError] = useFonts(themeFontMap(theme));

  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refreshAutoLocale();
    });
    return () => sub.remove();
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrate}>
      <AuthProvider>
        <Signed />
      </AuthProvider>
    </SQLiteProvider>
  );
}

/** Sign-in comes first; the medicines and their reminders only exist for a signed-in family. */
function Signed() {
  const { scheme, colors, fonts } = useTheme();
  const { t } = useTranslation('common');
  const { pending, account } = useAuth();
  if (pending) return null;
  const signedIn = account !== null;

  return (
    <MedsProvider>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerTintColor: colors.foreground,
          headerTitleStyle: { fontFamily: fonts.bold },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="med/[id]" options={{ title: t('titles.med') }} />
          <Stack.Screen name="scan" options={{ title: t('titles.scan') }} />
          <Stack.Screen name="settings/ai" options={{ title: t('titles.ai') }} />
          <Stack.Screen name="settings/people" options={{ title: t('titles.people') }} />
          <Stack.Screen name="settings/family" options={{ title: t('titles.family') }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      <UpdateBanner />
      <AppAlertHost />
    </MedsProvider>
  );
}
