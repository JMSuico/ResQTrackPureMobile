// [Layer: App/Civilian]
// Civilian bottom tab shell with role guard and persistent 1-BPM Distress Beacon banner.

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, Tabs, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, FileClock, Home, Map, Radio, User } from 'lucide-react-native';
import { DraggableBottomDock } from '@/Shared/DraggableBottomDock';
import { useDistressBeacon } from '@/Hooks/useDistressBeacon';
import { useSession } from '@/Hooks/useSession';
import { COLORS, RADII, SPACING } from '@/LayoutStyles/tokens';

const TERMINAL_STATUSES = new Set(['Resolved', 'Closed', 'Rejected']);

const CivilianLayout: React.FC = () => {
  const router = useRouter();
  const { session, bootstrap, isLoading } = useSession();
  const [beaconMuted, setBeaconMuted] = useState<boolean>(false);

  const activeIncidentId = useMemo(() => {
    const active = (bootstrap?.activeReports ?? []).find(
      (report) => !TERMINAL_STATUSES.has(report.status)
    );
    return active?.id ?? null;
  }, [bootstrap?.activeReports]);

  const { isActive, beaconCount, stopBeacon } = useDistressBeacon({
    activeIncidentId,
    enabled: Boolean(activeIncidentId) && !beaconMuted,
  });

  if (!isLoading && session?.role !== 'Civilian') {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {isActive ? (
        <View style={styles.beaconBanner}>
          <Pressable
            onPress={() => router.push('/(civilian)/live-map')}
            style={styles.beaconInfo}
          >
            <Radio size={15} color={COLORS.error} />
            <Text style={styles.beaconText} numberOfLines={1}>
              1-BPM DISTRESS BEACON ACTIVE ({beaconCount} PINGS)
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setBeaconMuted(true);
              void stopBeacon();
            }}
            style={styles.stopBtn}
          >
            <Text style={styles.stopBtnText}>STOP</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.tabsContainer}>
        <Tabs
          tabBar={(props) => (
            <DraggableBottomDock {...props} accentColor={COLORS.ivoryCard} />
          )}
          screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: COLORS.background },
            tabBarActiveTintColor: COLORS.ivoryCard,
            tabBarInactiveTintColor: COLORS.textMutedOnDark,
          }}
        >
          <Tabs.Screen
            name="home"
            options={{
              title: 'Dashboard',
              tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
            }}
          />
          <Tabs.Screen
            name="live-map"
            options={{
              title: 'Live Map',
              tabBarIcon: ({ color, size }) => <Map size={size} color={color} />,
            }}
          />
          <Tabs.Screen
            name="report"
            options={{
              title: 'Reports Incident',
              tabBarIcon: ({ color, size }) => <Camera size={size} color={color} />,
            }}
          />
          <Tabs.Screen
            name="my-reports"
            options={{
              title: 'My Reports',
              tabBarIcon: ({ color, size }) => <FileClock size={size} color={color} />,
            }}
          />
          <Tabs.Screen
            name="profile"
            options={{
              title: 'Profile',
              tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
            }}
          />
        </Tabs>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.surfaceLowest,
  },
  beaconBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.errorContainer,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.error,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
  },
  beaconInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 32,
  },
  beaconText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textOnDark,
    letterSpacing: 0.3,
  },
  stopBtn: {
    minWidth: 52,
    minHeight: 32,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  stopBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.error,
  },
  tabsContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
});

export default CivilianLayout;
