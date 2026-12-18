import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { C, Card, CpLogo, fmtInr, shortAddr } from '../components/ui';
import { api, Tx } from '../lib/api';
import { countryFlag } from '../lib/countries';
import { txTitle } from '../lib/format';

function statusMeta(status: Tx['status']) {
  switch (status) {
    case 'COMPLETED':
      return {
        bg: C.success,
        title: 'Transaction Successful',
        subtitle: 'Confirmed on blockchain',
        stepIndex: 3,
      };
    case 'TRANSFERRED':
      return {
        bg: C.info,
        title: 'Transaction Transferred',
        subtitle: 'Sent to network, awaiting final confirmation',
        stepIndex: 2,
      };
    case 'FAILED':
      return {
        bg: C.danger,
        title: 'Transaction Failed',
        subtitle: 'Transfer was reverted or rejected',
        stepIndex: 1,
      };
    default:
      return {
        bg: C.warning,
        title: 'Transaction Processing',
        subtitle: 'Waiting for blockchain confirmation…',
        stepIndex: 2,
      };
  }
}

export default function Result() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tx, setTx] = useState<Tx | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const t = await api.get<Tx>(`/v1/transactions/${id}`);
        if (!active) return;
        setTx(t);
        if (t.status === 'PENDING' || t.status === 'PROCESSING' || t.status === 'TRANSFERRED') {
          setTimeout(poll, 4000);
        }
      } catch {
        /* ignore */
      }
    };
    poll();
    return () => {
      active = false;
    };
  }, [id]);

  if (!tx) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: C.bg }}>
        <ActivityIndicator color={C.primary} size="large" />
      </View>
    );
  }

  const meta = statusMeta(tx.status);
  const dt = new Date(tx.createdAt);
  const timeStr = dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  const dateStr = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const fullDateTime = `${dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}, ${dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}`;

  const copy = async (key: string, val: string) => {
    await Clipboard.setStringAsync(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const shareReceipt = () => {
    const lines = [
      `CryptoPay Receipt — ${meta.title}`,
      `Amount: ${tx.amount} ${tx.asset}${tx.inrValue !== null ? ` (${fmtInr(tx.inrValue)})` : ''}`,
      `Currency / Network: ${tx.asset} (${tx.network ?? 'CryptoPay'})`,
      `CryptoPay Transaction ID: ${tx.cpayTxId}`,
      `Date & Time: ${fullDateTime}`,
      `From CryptoPay ID: ${tx.from?.payId ?? 'External Wallet'}`,
      `To CryptoPay ID: ${tx.to?.payId ?? 'External Wallet'}`,
      tx.from?.address ? `From Wallet: ${tx.from.address}` : null,
      tx.to?.address ? `To Wallet: ${tx.to.address}` : null,
      `Network Fee: ${tx.fee === '0' ? 'Paid in wallet gas (0 platform fee)' : `${tx.fee} ${tx.asset}`}`,
      tx.txHash ? `Transaction Hash: ${tx.txHash}` : null,
      tx.explorerUrl ? `Explorer: ${tx.explorerUrl}` : null,
      tx.note ? `Note: ${tx.note}` : null,
    ].filter(Boolean);
    Share.share({ message: lines.join('\n') });
  };

  const counterpartyName = txTitle(tx);
  const sendAgainTarget = tx.to?.payId ?? tx.to?.address ?? '';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* PhonePe Color-Coded Status Header Banner */}
      <SafeAreaView edges={['top']} style={{ backgroundColor: meta.bg }}>
        <View style={s.banner}>
          <Pressable onPress={() => router.replace('/home')} hitSlop={12} style={{ marginRight: 14 }}>
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>←</Text>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '900' }}>{meta.title}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.88)', fontSize: 12, marginTop: 2 }}>
              {timeStr} on {dateStr}
            </Text>
          </View>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {/* Status Progress Bar */}
        <Card style={{ paddingVertical: 14 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: meta.bg, marginBottom: 10 }}>{meta.subtitle}</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {['Initiated', 'Approved', 'Transferred', tx.status === 'FAILED' ? 'Failed' : 'Successful'].map((step, i) => {
              const done = i <= meta.stepIndex;
              const col = tx.status === 'FAILED' && i === 3 ? C.danger : done ? meta.bg : C.border;
              return (
                <View key={step} style={{ alignItems: 'center', flex: 1 }}>
                  <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: col, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>{done ? '✓' : i + 1}</Text>
                  </View>
                  <Text style={{ fontSize: 10, color: done ? C.text : C.muted, fontWeight: done ? '700' : '500', marginTop: 4 }}>{step}</Text>
                </View>
              );
            })}
          </View>
          {tx.error ? <Text style={{ color: C.danger, fontSize: 12, marginTop: 10 }}>{tx.error}</Text> : null}
        </Card>

        {/* Paid to / Received from Card (PhonePe Layout) */}
        <Card>
          <Text style={{ fontSize: 12, fontWeight: '700', color: C.muted, marginBottom: 10 }}>
            {tx.direction === 'IN' ? 'Received from' : 'Paid to'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={s.avatar}>
              <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900' }}>{counterpartyName.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: C.text }}>{counterpartyName}</Text>
              <Text style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                {tx.direction === 'IN' ? tx.from?.payId ?? shortAddr(tx.from?.address) : tx.to?.payId ?? shortAddr(tx.to?.address)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 19, fontWeight: '900', color: tx.direction === 'IN' ? C.success : C.text }}>
                {tx.amount} {tx.asset}
              </Text>
              {tx.inrValue !== null ? <Text style={{ fontSize: 12, color: C.muted }}>{fmtInr(tx.inrValue)}</Text> : null}
            </View>
          </View>

          <View style={s.divider} />

          {/* Complete Transfer Details */}
          <Text style={{ fontSize: 15, fontWeight: '800', color: C.text, marginBottom: 12 }}>Transfer Details</Text>

          <DetailRow
            label="CryptoPay Transaction ID"
            value={tx.cpayTxId}
            copied={copiedKey === 'cpayId'}
            onCopy={() => copy('cpayId', tx.cpayTxId)}
          />
          <DetailRow label="Currency Transferred" value={`${tx.amount} ${tx.asset} (${tx.network ?? 'CryptoPay'})`} />
          <DetailRow
            label="Network Fee"
            value={tx.fee === '0' ? 'Paid in wallet gas (0% platform fee)' : `${tx.fee} ${tx.asset}`}
          />
          <DetailRow label="Date & Time" value={fullDateTime} />
          <DetailRow label="From CryptoPe ID" value={`${countryFlag(tx.from?.countryCode)} ${tx.from?.payId ?? 'External Wallet'}`} />
          <DetailRow label="To CryptoPe ID" value={`${countryFlag(tx.to?.countryCode)} ${tx.to?.payId ?? 'External Wallet'}`} />
          {tx.from?.address ? (
            <DetailRow
              label="From Wallet Address"
              value={shortAddr(tx.from.address)}
              copied={copiedKey === 'fromAddr'}
              onCopy={() => copy('fromAddr', tx.from.address!)}
            />
          ) : null}
          {tx.to?.address ? (
            <DetailRow
              label="To Wallet Address"
              value={shortAddr(tx.to.address)}
              copied={copiedKey === 'toAddr'}
              onCopy={() => copy('toAddr', tx.to.address!)}
            />
          ) : null}
          {tx.txHash ? (
            <DetailRow
              label="Transaction Hash (On-Chain)"
              value={shortAddr(tx.txHash)}
              copied={copiedKey === 'hash'}
              onCopy={() => copy('hash', tx.txHash!)}
            />
          ) : null}
          {tx.note ? <DetailRow label="Note" value={tx.note} /> : null}

          <View style={s.divider} />

          {/* PhonePe 4 Action Circles */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: 4 }}>
            <ReceiptAction
              icon="↗"
              label={'Send\nAgain'}
              onPress={() =>
                router.push({ pathname: '/pay', params: { to: sendAgainTarget, asset: tx.asset, network: tx.network ?? '' } })
              }
            />
            <ReceiptAction icon="🕒" label={'View\nHistory'} onPress={() => router.replace('/history')} />
            <ReceiptAction
              icon="🌐"
              label={'View\nExplorer'}
              onPress={() => (tx.explorerUrl ? Linking.openURL(tx.explorerUrl) : undefined)}
              disabled={!tx.explorerUrl}
            />
            <ReceiptAction icon="🔗" label={'Share\nReceipt'} onPress={shareReceipt} />
          </View>
        </Card>

        {/* Powered by CryptoPay Footer with CP Logo */}
        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <Text style={{ fontSize: 11, color: C.muted, marginBottom: 6 }}>Powered by</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <CpLogo size={26} />
            <Text style={{ fontSize: 15, fontWeight: '900', color: C.primary }}>CryptoPe</Text>
            <Text style={{ fontSize: 11, color: C.muted }}>· Non-Custodial</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function DetailRow({
  label,
  value,
  onCopy,
  copied,
}: {
  label: string;
  value: string;
  onCopy?: () => void;
  copied?: boolean;
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ fontSize: 11, color: C.muted, fontWeight: '600' }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
        <Text selectable style={{ fontSize: 14, fontWeight: '700', color: C.text, flex: 1 }}>
          {value}
        </Text>
        {onCopy ? (
          <Pressable onPress={onCopy} hitSlop={8} style={{ paddingLeft: 10 }}>
            <Text style={{ color: C.primary, fontWeight: '800', fontSize: 13 }}>{copied ? 'Copied ✓' : '📋 Copy'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function ReceiptAction({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={{ alignItems: 'center', opacity: disabled ? 0.35 : 1, width: 72 }}>
      <View style={s.actionCircle}>
        <Text style={{ fontSize: 18, color: C.primary, fontWeight: '800' }}>{icon}</Text>
      </View>
      <Text style={{ fontSize: 11, color: C.text, fontWeight: '600', textAlign: 'center', marginTop: 6 }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: { height: 1, backgroundColor: C.border, marginVertical: 14 },
  actionCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: C.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
