import { Redirect } from 'expo-router';
import { ActivityIndicator, Text, View } from 'react-native';
import { useAuth } from '../lib/auth';
import { C } from '../components/ui';

export default function Index() {
  const { loading, loggedIn, profile } = useAuth();
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontSize: 32, fontWeight: '900', marginBottom: 16 }}>CryptoPay</Text>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }
  if (!loggedIn) return <Redirect href="/login" />;
  if (!profile?.payId || !profile.hasPin || !profile.name) return <Redirect href="/setup" />;
  return <Redirect href="/home" />;
}
