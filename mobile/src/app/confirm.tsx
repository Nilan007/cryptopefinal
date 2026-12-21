import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { Button, C, Card, ErrorText, Field, fmtInr, Screen, shortAddr } from '../components/ui';
import { api, PreparedPayment, Tx } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getActiveSession, requestWalletApproval, WALLET_APPS } from '../lib/walletConnect';

export default function Confirm() {
  const { profile } = useAuth();
  const p = useLocalSearchParams<{ to: string; asset: string; amount: string; note?: string; network?: string; walletSlot?: string }>();
  const [prep, setPrep] = useState<PreparedPayment | null>(null);
  const [instantAllowance, setInstantAllowance] = useState<number>(0);
  const [instantConfigured, setInstantConfigured] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [waitingWallet, setWaitingWallet] = useState(false);
  const [openedDeepLink, setOpenedDeepLink] = useState(false);
  const [manualTxHash, setManualTxHash] = useState('');
  const [error, setError] = useState<string | null>(null);
  const idem = useRef(Crypto.randomUUID()).current;
  const finishedRef = useRef(false);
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
    // Pre-warm WalletConnect relay immediately on screen open so tapping Approve opens wallet in <200ms
    getActiveSession().catch(() => undefined);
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
      setError('Enter your 6-digit PIN to confirm payment.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // If $1,000 allowance isn't set yet or ran out, seamlessly request a fresh $1,000 approval once, then execute immediately
      const needed = Number(prep.quote.amount);
      if (instantAllowance < needed) {
        const cap = Math.max(1000, Math.ceil(needed));
        const appPrep = await api.post<{ walletRequest: any; senderWallet: { walletProvider: string } }>(
          '/v1/pay/instant-usdt/approve-prepare',
          { capUsdt: cap, walletSlot: walletSlotNum },
        );
        await requestWalletApproval(appPrep.walletRequest, appPrep.senderWallet?.walletProvider);
        // Wait briefly for BSC block to include the approval
        await new Promise((r) => setTimeout(r, 3500));
        setInstantAllowance(cap);
      }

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

  // Auto-detect on-chain payment whenever waiting for external wallet (fixes Android background WebSocket drop!)
  useEffect(() => {
    if (!waitingWallet || !prep?.senderWallet?.address || finishedRef.current) return;
    let active = true;
    const checkOnChain = async () => {
      if (!active || finishedRef.current) return;
      try {
        const res = await api.post<{ found: boolean; txHash?: string }>('/v1/pay/detect-onchain', {
          asset: prep.quote.asset,
          network: prep.quote.network,
          fromAddress: prep.senderWallet!.address,
          toAddress: prep.quote.recipient.address,
          amount: prep.quote.amount,
        });
        if (res.found && res.txHash && active && !finishedRef.current) {
          finishedRef.current = true;
          setWaitingWallet(false);
          await recordAndFinish(res.txHash);
        }
      } catch {
        /* ignore transient poll error */
      }
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkOnChain();
    });
    const timer = setInterval(checkOnChain, 1500);
    return () => {
      active = false;
      sub.remove();
      clearInterval(timer);
    };
  }, [waitingWallet, prep]); // eslint-disable-line react-hooks/exhaustive-deps

  const approveInWallet = async () => {
    if (!prep) return;
    setBusy(true);
    setWaitingWallet(true);
    setError(null);
    try {
      const res = await requestWalletApproval(prep.walletRequest, prep.senderWallet?.walletProvider);
      if (finishedRef.current) return;
      if (res.mode === 'walletconnect' && res.txHash) {
        finishedRef.current = true;
        setWaitingWallet(false);
        await recordAndFinish(res.txHash);
        return;
      }
      setWaitingWallet(false);
      setOpenedDeepLink(true);
    } catch (e: any) {
      if (finishedRef.current) return;
      setWaitingWallet(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setError(e?.message || 'Wallet approval was cancelled or rejected');
    } finally {
      if (!finishedRef.current) setBusy(false);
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
  const isBscUsdtInstant =
    instantConfigured &&
    quote.asset === 'USDT' &&
    quote.network === 'BSC';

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

      {isBscUsdtInstant ? (
        <>
          {profile?.hasPin ? (
            <Card>
              <Field
                label="Enter 6-digit PIN"
                value={pin}
                onChangeText={(t) => setPin(t.replace(/\D/g, ''))}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="••••••"
              />
            </Card>
          ) : null}
          <Button
            title={busy ? 'Sending USDT…' : `Pay ${quote.amount} USDT`}
            onPress={payInstantlyNoPopup}
            loading={busy}
          />
        </>
      ) : (
        <Button
          title={busy ? `Waiting for ${walletLabel}…` : `Approve in ${walletLabel}`}
          onPress={approveInWallet}
          loading={busy}
        />
      )}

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
