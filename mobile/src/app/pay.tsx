import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AssetIcon, BottomNav, Button, C, Card, Chip, ErrorText, Field, Screen, shortAddr } from '../components/ui';
import { api, Asset, Balances, Network } from '../lib/api';

type Resolved =
  | { kind: 'user'; payId: string | null; name: string | null; networks: Network[]; addresses: Partial<Record<Network, string>> }
  | { kind: 'external'; address: string; networks: Network[] };

const ASSET_NETWORKS: Record<Asset, Network[]> = { BTC: ['BTC'], BNB: ['BSC'], SOL: ['SOL'], USDT: ['BSC', 'TRON'] };
const NETWORK_LABEL: Record<Network, string> = { BTC: 'Bitcoin', BSC: 'BNB Smart Chain (BEP-20)', SOL: 'Solana', TRON: 'TRON (TRC-20)' };

export default function Pay() {
  const params = useLocalSearchParams<{ to?: string; amount?: string; asset?: string; network?: string; note?: string }>();
  const [to, setTo] = useState(params.to ?? '');
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [resolving, setResolving] = useState(false);
  const [asset, setAsset] = useState<Asset>((params.asset as Asset) ?? 'USDT');
  const [network, setNetwork] = useState<Network | undefined>(params.network as Network | undefined);
  const [amount, setAmount] = useState(params.amount ?? '');
  const [note, setNote] = useState(params.note ?? '');
  const [bal, setBal] = useState<Balances | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Balances>('/v1/wallet/balances').then(setBal).catch(() => undefined);
  }, []);

  // Resolve the recipient as the user types (debounced)
  useEffect(() => {
    setResolved(null);
    setError(null);
    if (to.trim().length < 3) return;
    const t = setTimeout(async () => {
      setResolving(true);
      try {
        setResolved(await api.post<Resolved>('/v1/resolve', { to: to.trim() }));
      } catch (e: any) {
        setError(e.message);
      } finally {
        setResolving(false);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [to]);

  // Only offer assets/networks that the recipient's linked wallet (or external address) can receive
  const recipientNetworks = resolved?.networks ?? [];
  const availableAssets = useMemo<Asset[]>(() => {
    const all: Asset[] = ['USDT', 'BNB', 'SOL', 'BTC'];
    if (!resolved || recipientNetworks.length === 0) return all;
    return all.filter((a) => ASSET_NETWORKS[a].some((n) => recipientNetworks.includes(n)));
  }, [resolved, recipientNetworks]);

  useEffect(() => {
    if (availableAssets.length && !availableAssets.includes(asset)) setAsset(availableAssets[0]);
  }, [availableAssets, asset]);

  const networkOptions = useMemo<Network[]>(() => {
    const base = ASSET_NETWORKS[asset];
    if (!resolved || recipientNetworks.length === 0) return base;
    return base.filter((n) => recipientNetworks.includes(n));
  }, [asset, resolved, recipientNetworks]);

  useEffect(() => {
    if (networkOptions.length && (!network || !networkOptions.includes(network))) {
      setNetwork(networkOptions[0]);
    }
  }, [networkOptions, network]);

  const available = bal?.assets.find((a) => a.asset === asset)?.available ?? '0';
  const recipientMissingWallet = resolved?.kind === 'user' && resolved.networks.length === 0;

  const next = async () => {
    setError(null);
    setBusy(true);
    try {
      const body = { to: to.trim(), asset, amount, note: note || undefined, network };
      await api.post('/v1/pay/prepare', body); // validates recipient + linked wallet + builds unsigned tx
      router.push({ pathname: '/confirm', params: { to: body.to, asset, amount, note: note || '', network: network ?? '' } });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen>
      <Field
        label="Pay to"
        value={to}
        onChangeText={setTo}
        placeholder="Pay ID, phone number or wallet address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {resolving ? <Text style={{ color: C.muted, marginTop: -6, marginBottom: 12 }}>Checking…</Text> : null}

      {resolved?.kind === 'user' ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontWeight: '800', color: C.primary, fontSize: 18 }}>{(resolved.name ?? '?').charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={{ fontWeight: '800', fontSize: 16, color: C.text }}>{resolved.name ?? 'CryptoPay user'} ✓</Text>
            <Text style={{ color: C.muted }}>{resolved.payId}</Text>
            <Text style={{ color: recipientMissingWallet ? C.danger : C.success, fontSize: 12, marginTop: 2, fontWeight: '600' }}>
              {recipientMissingWallet ? 'Has not linked a wallet yet' : `Wallet linked: ${resolved.networks.join(' · ')}`}
            </Text>
          </View>
        </Card>
      ) : null}

      {resolved?.kind === 'external' ? (
        <Card style={{ backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }}>
          <Text style={{ fontWeight: '700', color: C.text }}>External wallet</Text>
          <Text style={{ color: C.muted, marginTop: 2 }}>{shortAddr(resolved.address)}</Text>
          <Text style={{ color: C.warning, marginTop: 6, fontSize: 12 }}>
            Direct on-chain transfer via your connected wallet. Double-check the address.
          </Text>
        </Card>
      ) : null}

      <Text style={{ fontWeight: '600', color: C.muted, marginBottom: 8, fontSize: 13 }}>Asset</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
        {availableAssets.map((a) => (
          <Chip key={a} label={a} active={asset === a} onPress={() => setAsset(a)} />
        ))}
      </View>

      {networkOptions.length > 0 ? (
        <>
          <Text style={{ fontWeight: '600', color: C.muted, marginBottom: 8, fontSize: 13 }}>Network</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
            {networkOptions.map((n) => (
              <Chip key={n} label={NETWORK_LABEL[n]} active={network === n} onPress={() => setNetwork(n)} />
            ))}
          </View>
        </>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginTop: 4 }}>
        <AssetIcon asset={asset} size={26} />
        <Text style={{ marginLeft: 8, color: C.muted }}>
          Wallet balance: <Text style={{ fontWeight: '700', color: C.text }}>{available} {asset}</Text>
        </Text>
      </View>
      <Field
        label="Amount"
        value={amount}
        onChangeText={(t) => setAmount(t.replace(',', '.').replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
        placeholder="0.00"
        style={{ fontSize: 24, fontWeight: '800', height: 60 }}
      />
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={100} placeholder="What's this for?" />
      <ErrorText>{error}</ErrorText>
      <Button
        title="Review & Approve in Wallet"
        onPress={next}
        loading={busy}
        disabled={!resolved || recipientMissingWallet || !amount || Number(amount) <= 0}
      />
      </Screen>
      <BottomNav active="contacts" />
    </View>
  );
}
