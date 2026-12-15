// Account -- real profile view/edit + Clinician Access, against the
// live backend. Scoped down from the web app's larger
// AccountManagement.tsx for v1: profile fields + clinician links are
// the two most broadly useful pieces; emergency contacts, device/
// Bluetooth pairing (not meaningful on mobile the same way), and 2FA
// setup are real follow-ups, not core to a first pass.

import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, TextInput, ActivityIndicator, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiGet, apiPost } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Colors, Spacing } from '../constants/theme';

interface ActiveUser {
  firstName?: string;
  lastName?: string;
  email?: string;
  dateOfBirth?: string;
  phone?: string;
  address?: string;
}
interface ClinicianLink {
  invite_code: string;
  practice_name: string;
  clinician_label?: string;
  status: 'pending' | 'accepted' | 'declined' | 'revoked';
}
interface Envelope<T> { success: boolean; data: T }

export default function AccountScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const { signOut } = useAuth();

  const [user, setUser] = useState<ActiveUser | null>(null);
  const [links, setLinks] = useState<ClinicianLink[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', address: '' });
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(() => {
    return Promise.allSettled([
      apiGet<ActiveUser>('/api/user/active'),
      apiGet<Envelope<ClinicianLink[]>>('/api/clinician-link/mine'),
    ]).then(([userRes, linksRes]) => {
      if (userRes.status === 'fulfilled') {
        setUser(userRes.value);
        setForm({
          firstName: userRes.value.firstName || '',
          lastName: userRes.value.lastName || '',
          phone: userRes.value.phone || '',
          address: userRes.value.address || '',
        });
      }
      if (linksRes.status === 'fulfilled') setLinks(linksRes.value?.data ?? []);
    });
  }, []);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

  const saveProfile = async () => {
    if (!user) return;
    setIsSaving(true);
    try {
      await apiPost('/api/user/profile', {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: user.email,
        dateOfBirth: user.dateOfBirth,
        phone: form.phone.trim(),
        address: form.address.trim(),
      });
      setIsEditing(false);
      load();
    } catch {
      // Fail soft -- stays in edit mode so nothing's lost.
    } finally {
      setIsSaving(false);
    }
  };

  const respondToInvite = async (code: string, accept: boolean) => {
    setLinks((prev) => prev.map((l) => (l.invite_code === code ? { ...l, status: accept ? 'accepted' : 'declined' } : l)));
    try {
      await apiPost(`/api/clinician-link/${code}/respond`, { accept });
    } catch {
      load();
    }
  };

  const revokeLink = async (code: string) => {
    setLinks((prev) => prev.map((l) => (l.invite_code === code ? { ...l, status: 'revoked' } : l)));
    try {
      await apiPost(`/api/clinician-link/${code}/revoke`, {});
    } catch {
      load();
    }
  };

  if (isLoading || !user) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const visibleLinks = links.filter((l) => l.status !== 'declined' && l.status !== 'revoked');

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Profile</Text>
            <Pressable onPress={() => (isEditing ? saveProfile() : setIsEditing(true))}>
              <Text style={{ color: colors.accent, fontSize: 13.5, fontWeight: '700' }}>
                {isEditing ? (isSaving ? 'Saving...' : 'Save') : 'Edit'}
              </Text>
            </Pressable>
          </View>

          {isEditing ? (
            <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
              <View style={styles.formRow}>
                <TextInput
                  style={[styles.input, styles.inputHalf, { backgroundColor: colors.background, color: colors.text }]}
                  placeholder="First name"
                  placeholderTextColor={colors.textSecondary}
                  value={form.firstName}
                  onChangeText={(v) => setForm((f) => ({ ...f, firstName: v }))}
                />
                <TextInput
                  style={[styles.input, styles.inputHalf, { backgroundColor: colors.background, color: colors.text }]}
                  placeholder="Last name"
                  placeholderTextColor={colors.textSecondary}
                  value={form.lastName}
                  onChangeText={(v) => setForm((f) => ({ ...f, lastName: v }))}
                />
              </View>
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, color: colors.text }]}
                placeholder="Phone"
                placeholderTextColor={colors.textSecondary}
                keyboardType="phone-pad"
                value={form.phone}
                onChangeText={(v) => setForm((f) => ({ ...f, phone: v }))}
              />
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, color: colors.text }]}
                placeholder="Address"
                placeholderTextColor={colors.textSecondary}
                value={form.address}
                onChangeText={(v) => setForm((f) => ({ ...f, address: v }))}
              />
            </View>
          ) : (
            <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
              <InfoRow label="Name" value={`${user.firstName || ''} ${user.lastName || ''}`.trim() || '-'} colors={colors} />
              <InfoRow label="Email" value={user.email || '-'} colors={colors} />
              <InfoRow label="Date of Birth" value={user.dateOfBirth || '-'} colors={colors} />
              <InfoRow label="Phone" value={user.phone || '-'} colors={colors} />
              <InfoRow label="Address" value={user.address || '-'} colors={colors} />
            </View>
          )}

          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: Spacing.three }]}>Clinician Access</Text>
          {visibleLinks.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No clinician connections yet.</Text>
          ) : (
            visibleLinks.map((link) => (
              <View key={link.invite_code} style={[styles.linkRow, { backgroundColor: colors.backgroundElement }]}>
                <View style={styles.linkInfo}>
                  <Text style={[styles.linkPractice, { color: colors.text }]}>{link.practice_name}</Text>
                  <Text style={[styles.linkStatus, { color: colors.textSecondary }]}>
                    {link.clinician_label ? `${link.clinician_label} · ` : ''}
                    {link.status}
                  </Text>
                </View>
                {link.status === 'pending' ? (
                  <View style={styles.linkActions}>
                    <Pressable style={[styles.linkButton, { backgroundColor: colors.accent }]} onPress={() => respondToInvite(link.invite_code, true)}>
                      <Text style={styles.linkButtonText}>Accept</Text>
                    </Pressable>
                    <Pressable style={styles.linkButtonGhost} onPress={() => respondToInvite(link.invite_code, false)}>
                      <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>Decline</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable onPress={() => revokeLink(link.invite_code)}>
                    <Text style={{ color: '#ef5a5a', fontSize: 12.5, fontWeight: '600' }}>Disconnect</Text>
                  </Pressable>
                )}
              </View>
            ))
          )}

          <Pressable style={styles.signOut} onPress={signOut}>
            <Text style={[styles.signOutText, { color: colors.textSecondary }]}>Sign out</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function InfoRow({ label, value, colors }: { label: string; value: string; colors: typeof Colors.dark | typeof Colors.light }) {
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  card: { borderRadius: 12, padding: Spacing.three, gap: Spacing.two },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 13.5, fontWeight: '600' },
  formRow: { flexDirection: 'row', gap: Spacing.two },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: 11, fontSize: 14.5 },
  inputHalf: { flex: 1 },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  linkInfo: { flex: 1 },
  linkPractice: { fontSize: 14, fontWeight: '700' },
  linkStatus: { fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
  linkActions: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  linkButton: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  linkButtonText: { color: '#06161d', fontSize: 12.5, fontWeight: '700' },
  linkButtonGhost: { paddingHorizontal: 4 },
  signOut: { marginTop: Spacing.four, alignItems: 'center', padding: Spacing.two },
  signOutText: { fontSize: 14, textDecorationLine: 'underline' },
});
