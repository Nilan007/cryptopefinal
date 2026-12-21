import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, Field } from './ui';
import { SUPPORTED_LANGUAGES } from '../lib/translations';
import { useT } from '../lib/i18n';

export function LanguagePicker({
  value,
  onSelect,
}: {
  value: string;
  onSelect: (code: string) => void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const current = SUPPORTED_LANGUAGES.find((l) => l.code === value) ?? SUPPORTED_LANGUAGES[0];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) => l.native.toLowerCase().includes(q) || l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={s.trigger}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <Ionicons name="globe-outline" size={20} color={C.primary} style={{ marginRight: 10 }} />
          <View>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 15 }}>{current.native}</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>
              {current.name}
              {current.rtl ? ' · RTL' : ''}
            </Text>
          </View>
        </View>
        <Ionicons name="chevron-down" size={18} color={C.muted} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={s.backdrop}>
          <View style={s.sheet}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Text style={{ color: C.text, fontSize: 17, fontWeight: '800' }}>{t('appLanguage')}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={C.muted} />
              </Pressable>
            </View>
            <Field value={query} onChangeText={setQuery} placeholder={t('searchLanguage')} autoCapitalize="none" />
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.code}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 380 }}
              renderItem={({ item }) => {
                const active = item.code === value;
                return (
                  <Pressable
                    onPress={() => {
                      onSelect(item.code);
                      setOpen(false);
                      setQuery('');
                    }}
                    style={[s.row, active && { backgroundColor: C.primaryLight, borderColor: C.primary }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.text, fontWeight: '800', fontSize: 15 }}>{item.native}</Text>
                      <Text style={{ color: C.muted, fontSize: 12 }}>{item.name}</Text>
                    </View>
                    {active ? <Ionicons name="checkmark-circle" size={20} color={C.primary} /> : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.navyCard,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 5, 11, 0.84)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: C.card,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 20,
    borderTopWidth: 1,
    borderColor: C.border,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent',
    marginBottom: 4,
  },
});
