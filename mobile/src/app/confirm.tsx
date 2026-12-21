import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { Button, C, Card, ErrorText, Field, fmtInr, Screen, shortAddr } from '../components/ui';
import { api, PreparedPayment, Tx } from '../lib/api';
import { useAuth } from '../lib/auth';
import { requestWalletApproval, WALLET_APPS } from '../lib/walletConnect';

export default function Confirm() {
  const { profile } = useAuth();
  const p = useLocalSearchParams<{ to: string; asset: string; amount: string; note?: string; network?: string; walletSlot?: string }>();
  const [prep, setPrep] = useState<PreparedPayment | null>(null);
  const [instantAllowance, setInstantAllowance] = useState<number>(0);
  const [instantConfigured, setInstantConfigured] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [openedDeepLink, setOpenedDeepLink] = useState(false);
  const [manualTxHash, setManualTxHash] = useState('');
  const [error, setError] = useState<string | null>(null);
  const idem = useRef(Crypto.randomUUID()).current;
  const walletSlotNum = p.walletSlot ? Number(p.walletSlot) : undefined;

  const body = {
    to: p.to,
    asset: p.asset,
    amount: p.amount,
    note: p.note || undefined,
    network: p.network || undefined,
    walletSlot: walletSlotNum,
  };

  useEffect(() => {
    api.post<PreparedPayment>('/v1/pay/prepare', body).then(setPrep).catch((e) => setError(e.message));
    if (p.asset === 'USDT' && (!p.network || p.network === 'BSC')) {
      api
        .get<{ configured: boolean; allowanceUsdt: string }>(
          `/v1/pay/instant-usdt/status${walletSlotNum ? `?walletSlot=${walletSlotNum}` : ''}`,
        )
        .then((s) => {
          setInstantConfigured(Boolean(s.configured));
          setInstantAllowance(Number(s.allowanceUsdt ?? 0));
        })
        .catch(() => undefined);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const payInstantlyNoPopup = async () => {
    if (!prep) return;
    if (profile?.hasPin && pin.trim().length !== 6) {
      setError('Enter your 6-digit PIN to confirm instant transfer.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const tx = await api.post<Tx>('/v1/pay/instant-usdt/send', {
        to: p.to,
        amount: prep.quote.amount,
        note: p.note || undefined,
        pin: pin.trim() || undefined,
        walletSlot: walletSlotNum,
        idempotencyKey: idem,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      if (router.canDismiss()) router.dismissAll();
      router.replace({ pathname: '/result', params: { id: tx.id } });
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const recordAndFinish = async (txHash?: string) => {
    if (!prep) return;
    setBusy(true);
    setError(null);
    try {
      const tx = await api.post<Tx>('/v1/pay/record', {
        to: p.to,
        asset: prep.quote.asset,
        network: prep.quote.network,
        amount: prep.quote.amount,
        note: p.note || undefined,
        txHash: txHash?.trim() || undefined,
        fromAddress: prep.senderWallet?.address,
        toAddress: prep.quote.recipient.address,
        walletSlot: walletSlotNum,
        idempotencyKey: idem,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      if (router.canDismiss()) router.dismissAll();
      router.replace({ pathname: '/result', params: { id: tx.id } });
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const approveInWallet = async () => {
    if (!prep) return;
    setBusy(true);
    setError(null);
    try {
      const res = await requestWalletApproval(prep.walletRequest, prep.senderWallet?.walletProvider);
      if (res.mode === 'walletconnect' && res.txHash) {
        await recordAndFinish(res.txHash);
        return;
      }
      // Deep-link mode (e.g. BTC BIP-21 or Trust/MetaMask universal link): let user confirm after approving in wallet
      setOpenedDeepLink(true);
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setError(e?.message || 'Wallet approval was cancelled or rejected');
    } finally {
      setBusy(false);
    }
  };

  if (!prep) {
    return (
      <Screen>
        {error ? (
          <>
            <ErrorText>{error}</ErrorText>
            <Button title="Link Wallet" onPress={() => router.push('/wallets')} />
          </>
        ) : (
          <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
        )}
      </Screen>
    );
  }

  const { quote, senderWallet } = prep;
  const r = quote.recipient;
  const walletLabel =
    WALLET_APPS.find((w) => w.id === senderWallet?.walletProvider)?.name ?? senderWallet?.walletProvider ?? 'Connected Wallet';
  const canInstantUsdt =
    instantConfigured &&
    quote.asset === 'USDT' &&
    quote.network === 'BSC' &&
    instantAllowance >= Number(quote.amount);

  return (
    <Screen>
      <Card>
        <Text style={{ color: C.muted }}>Paying directly to</Text>
        <Text style={{ fontSize: 18, fontWeight: '800', color: C.text, marginTop: 2 }}>
          {r.kind === 'user' ? `${r.name ?? 'CryptoPay user'} (${r.payId})` : shortAddr(r.address)}
        </Text>
        <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{shortAddr(r.address)}</Text>

        <Text style={{ fontSize: 32, fontWeight: '900', color: C.text, marginTop: 14 }}>
          {quote.amount} {quote.asset}
        </Text>
        <Text style={{ color: C.muted, marginTop: 2 }}>≈ {fmtInr(quote.inrValue)}</Text>

        <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 }}>
          <Row k="Network" v={quote.network} />
          <Row k="Paying from" v={senderWallet ? `${walletLabel} (${shortAddr(senderWallet.address)})` : 'Your wallet app'} />
          <Row k="Platform fee" v="Free (you pay only network gas)" />
          {p.note ? <Row k="Note" v={p.note} /> : null}
        </View>
      </Card>

      <Card style={{ backgroundColor: 'rgba(34, 197, 94, 0.14)', borderColor: 'rgba(34, 197, 94, 0.35)' }}>
        <Text style={{ color: '#4ADE80', fontWeight: '800', fontSize: 13 }}>🔒 Self-Custody Protected</Text>
        <Text style={{ color: '#E2DCF5', fontSize: 12, marginTop: 4 }}>
          Tapping Pay opens {walletLabel} immediately for your approval. Funds go directly wallet-to-wallet — CryptoPe never touches your private keys.
        </Text>
      </Card>

      <ErrorText>{error}</ErrorText>

      {canInstantUsdt ? (
        <Card style={{ borderColor: 'rgba(34, 197, 94, 0.45)', backgroundColor: 'rgba(10, 28, 22, 0.9)' }}>
          <Text style={{ color: C.success, fontWeight: '900', fontSize: 14, marginBottom: 4 }}>
            ⚡ 1-Tap Instant Pay Ready (No Wallet Popup)
          </Text>
          <Text style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
            Pre-approved limit: ${instantAllowance.toFixed(2)} USDT · Transfers directly on BSC without leaving CryptoPe.
          </Text>
          {profile?.hasPin ? (
            <Field
              label="Enter 6-digit PIN"
              value={pin}
              onChangeText={(t) => setPin(t.replace(/\D/g, ''))}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              placeholder="••••••"
            />
          ) : null}
          <Button
            title={busy ? 'Sending USDT on BSC…' : `⚡ Pay ${quote.amount} USDT Instantly`}
            onPress={payInstantlyNoPopup}
            loading={busy}
          />
        </Card>
      ) : null}

      <Button
        title={busy ? `Waiting for ${walletLabel}…` : canInstantUsdt ? `Or Approve Manually in ${walletLabel}` : `Approve in ${walletLabel}`}
        variant={canInstantUsdt ? 'secondary' : 'primary'}
        onPress={approveInWallet}
        loading={busy}
      />

      {openedDeepLink ? (
        <Card style={{ marginTop: 16 }}>
          <Text style={{ fontWeight: '800', color: C.text, marginBottom: 6 }}>Approved in {walletLabel}?</Text>
          <Text style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
            Optionally paste the transaction hash from your wallet to track live confirmation status in History.
          </Text>
          <Field
            label="Transaction hash (optional)"
            value={manualTxHash}
            onChangeText={setManualTxHash}
            placeholder="0x... or tx signature"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button title="Record Payment in History" variant="secondary" onPress={() => recordAndFinish(manualTxHash)} loading={busy} />
        </Card>
      ) : null}
    </Screen>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 }}>
      <Text style={{ color: C.muted }}>{k}</Text>
      <Text style={{ color: C.text, fontWeight: bold ? '800' : '600', flexShrink: 1, textAlign: 'right', marginLeft: 12 }}>{v}</Text>
    </View>
  );
}
