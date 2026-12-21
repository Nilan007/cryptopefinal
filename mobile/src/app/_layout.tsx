import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../lib/auth';
import { I18nProvider } from '../lib/i18n';
import { C } from '../components/ui';
import { UpdateModal } from '../components/UpdateModal';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <AuthProvider>
          <StatusBar style="light" />
          <UpdateModal />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: C.navy },
              headerTintColor: '#fff',
              headerTitleStyle: { fontWeight: '800' },
              contentStyle: { backgroundColor: C.bg },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="login" options={{ headerShown: false }} />
            <Stack.Screen name="setup" options={{ title: 'Set up your account', headerBackVisible: false }} />
            <Stack.Screen name="home" options={{ headerShown: false }} />
            <Stack.Screen name="contacts" options={{ headerShown: false }} />
            <Stack.Screen name="chat" options={{ headerShown: false }} />
            <Stack.Screen name="swap" options={{ headerShown: false }} />
            <Stack.Screen name="earn" options={{ headerShown: false }} />
            <Stack.Screen name="news" options={{ headerShown: false }} />
            <Stack.Screen name="bank-accounts" options={{ headerShown: false }} />
            <Stack.Screen name="admin" options={{ headerShown: false }} />
            <Stack.Screen name="wallets" options={{ title: 'Connect Wallets' }} />
            <Stack.Screen name="scan" options={{ title: 'Scan & Pay' }} />
            <Stack.Screen name="pay" options={{ title: 'Wallet Transfer' }} />
            <Stack.Screen name="confirm" options={{ title: 'Approve Payment' }} />
            <Stack.Screen name="result" options={{ headerShown: false }} />
            <Stack.Screen name="receive" options={{ title: 'Receive · My QR' }} />
            <Stack.Screen name="history" options={{ headerShown: false }} />
            <Stack.Screen name="settings" options={{ title: 'Profile & Settings' }} />
          </Stack>
        </AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
