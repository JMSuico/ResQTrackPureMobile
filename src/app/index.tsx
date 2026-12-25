// [Layer: App/Gate]
// Root auth gate redirecting strictly by session.role (Civilian | Responder | Login).

import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';
import { useSession } from '@/Hooks/useSession';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, SPACING } from '@/LayoutStyles/tokens';

const IndexGateScreen: React.FC = () => {
  const layout = useResponsiveLayout();
  const { session, isLoading } = useSession();

  if (isLoading) {
    return (
      <View style={styles.root}>
        <View style={[styles.container, buildFluidContainerStyle(layout)]}>
          <ShieldAlert size={layout.isCompactPhone ? 34 : 40} color={COLORS.primary} />
          <Text style={[styles.brand, { fontSize: layout.fluidHeader }]}>ResQTrack Mobile</Text>
          <ActivityIndicator size="large" color={COLORS.primary} style={styles.spinner} />
          <Text style={[styles.caption, { fontSize: layout.fluidSm }]}>
            Verifying tactical session
          </Text>
        </View>
      </View>
    );
  }

  if (session?.role === 'Civilian') {
    return <Redirect href="/(civilian)/home" />;
  }

  if (session?.role === 'Responder') {
    return <Redirect href="/(responder)/incidents" />;
  }

  return <Redirect href="/(auth)/login" />;
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textOnDark,
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  spinner: {
    marginTop: SPACING.sm,
  },
  caption: {
    fontSize: 13,
    color: COLORS.textMutedOnDark,
    textAlign: 'center',
  },
});

export default IndexGateScreen;
