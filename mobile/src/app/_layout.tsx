import { Platform, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../lib/auth';
import { I18nProvider } from '../lib/i18n';
import { ThemeProvider, useTheme } from '../lib/theme';
import { C } from '../components/ui';
import { UpdateModal } from '../components/UpdateModal';

function AppShell() {
  const { isLight, colors } = useTheme();
  return (
    <>
      <StatusBar style="light" />
      <UpdateModal />
      <View
        style={
          Platform.OS === 'web'
            ? {
                flex: 1,
                backgroundColor: isLight ? '#E2E8F0' : '#030208',
                alignItems: 'center',
                justifyContent: 'center',
              }
            : { flex: 1 }
        }
      >
        <View
          style={
            Platform.OS === 'web'
              ? {
                  flex: 1,
                  width: '100%',
                  maxWidth: 460,
                  backgroundColor: colors.bg,
                  borderLeftWidth: 1,
                  borderRightWidth: 1,
                  borderColor: colors.border,
                  overflow: 'hidden',
                }
              : { flex: 1 }
          }
        >
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.navy },
              headerTintColor: '#fff',
              headerTitleStyle: { fontWeight: '800' },
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="login" options={{ headerShown: false }} />
            <Stack.Screen name="mpin-lock" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            <Stack.Screen name="setup" options={{ title: 'Set up your account', headerBackVisible: false }} />
            <Stack.Screen name="home" options={{ headerShown: false }} />
            <Stack.Screen name="contacts" options={{ headerShown: false }} />
            <Stack.Screen name="chat" options={{ headerShown: false }} />
            <Stack.Screen name="swap" options={{ headerShown: false }} />
            <Stack.Screen name="earn" options={{ headerShown: false }} />
            <Stack.Screen name="investment" options={{ headerShown: false }} />
            <Stack.Screen name="gold" options={{ headerShown: false }} />
            <Stack.Screen name="gold-wallet" options={{ headerShown: false }} />
            <Stack.Screen name="news" options={{ headerShown: false }} />
            <Stack.Screen name="bank-accounts" options={{ headerShown: false }} />
            <Stack.Screen name="admin" options={{ headerShown: false }} />
            <Stack.Screen name="admin-gold" options={{ headerShown: false }} />
            <Stack.Screen name="wallets" options={{ title: 'Connect Wallets' }} />
            <Stack.Screen name="scan" options={{ title: 'Scan & Pay' }} />
            <Stack.Screen name="pay" options={{ title: 'Wallet Transfer' }} />
            <Stack.Screen name="confirm" options={{ title: 'Approve Payment' }} />
            <Stack.Screen name="result" options={{ headerShown: false }} />
            <Stack.Screen name="receive" options={{ title: 'Receive · My QR' }} />
            <Stack.Screen name="history" options={{ headerShown: false }} />
            <Stack.Screen name="settings" options={{ title: 'Profile & Settings' }} />
          </Stack>
        </View>
      </View>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <AppShell />
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
