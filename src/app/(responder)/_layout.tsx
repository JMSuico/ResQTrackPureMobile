// [Layer: App/Responder]
// _layout.tsx -- Cherry & Warm Ivory Responder Dock (8 modules) with agency accent, FIRE routeOrder, and strict auth/role guard.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, Tabs, router } from 'expo-router';
import {
  FileText,
  HeartPulse,
  Navigation,
  Radio,
  Send,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react-native';
import { DraggableBottomDock } from '@/components/ui/DraggableBottomDock';
import { useSession } from '@/hooks/useSession';
import { resolveAgency } from '@/shared-domain/uiSecurityHelpers';
import { COLORS } from '@/theme/tokens';

type AgencyCode = 'RHU' | 'FIRE' | 'PNP';

const FIRE_ROUTE_ORDER: readonly string[] = [
  'incidents',
  'navigation-gis',
  'triage',
  'comms',
  'duty-roster',
  'request-deploy',
  'my-reports',
  'profile',
];

const STANDARD_ROUTE_ORDER: readonly string[] = [
  'incidents',
  'navigation-gis',
  'triage',
  'comms',
  'request-deploy',
  'duty-roster',
  'my-reports',
  'profile',
];

const resolveAgencyAccent = (agency: AgencyCode): string => {
  if (agency === 'FIRE') return COLORS.agencyFireLight;
  if (agency === 'PNP') return COLORS.agencyPnpLight;
  return COLORS.agencyRhuLight;
};

export const ResponderTabsLayout = (): React.ReactElement => {
  const { session, isLoading } = useSession();

  useEffect(() => {
    if (isLoading) return;
    if (!session) {
      router.replace('/(auth)/login');
      return;
    }
    const roleLower = (session.role || '').toLowerCase();
    if (roleLower.includes('admin')) {
      router.replace('/(auth)/login');
    } else if (roleLower === 'civilian') {
      router.replace('/(civilian)/home');
    } else if (roleLower !== 'responder') {
      router.replace('/(auth)/login');
    }
  }, [session, isLoading]);

  if (!isLoading && !session) {
    return <Redirect href="/(auth)/login" />;
  }

  if (!isLoading && session) {
    const roleLower = (session.role || '').toLowerCase();
    if (roleLower.includes('admin')) {
      return <Redirect href="/(auth)/login" />;
    }
    if (roleLower === 'civilian') {
      return <Redirect href="/(civilian)/home" />;
    }
    if (roleLower !== 'responder') {
      return <Redirect href="/(auth)/login" />;
    }
  }

  const agency = resolveAgency(session?.unit);
  const accentColor = resolveAgencyAccent(agency);
  const routeOrder =
    agency === 'FIRE' ? FIRE_ROUTE_ORDER : STANDARD_ROUTE_ORDER;
  const reportsTitle = agency === 'RHU' ? 'Incident Logs' : 'Reports';

  return (
    <View style={styles.tabsContainer}>
      <Tabs
        tabBar={(props) => (
          <DraggableBottomDock
            {...props}
            accentColor={accentColor}
            routeOrder={routeOrder}
          />
        )}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: COLORS.background },
          tabBarActiveTintColor: accentColor,
          tabBarInactiveTintColor: COLORS.textMutedOnDark,
        }}
      >
      <Tabs.Screen
        name="incidents"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color, size }) => (
            <ShieldAlert color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="navigation-gis"
        options={{
          title: 'Nav / GIS',
          tabBarIcon: ({ color, size }) => (
            <Navigation color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="triage"
        options={{
          title: 'Triage',
          tabBarIcon: ({ color, size }) => (
            <HeartPulse color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="comms"
        options={{
          title: 'Comms',
          tabBarIcon: ({ color, size }) => <Radio color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="request-deploy"
        options={{
          title: 'Request & Deploy',
          tabBarIcon: ({ color, size }) => <Send color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="duty-roster"
        options={{
          title: 'Responders',
          tabBarIcon: ({ color, size }) => <Users color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="my-reports"
        options={{
          title: reportsTitle,
          tabBarIcon: ({ color, size }) => (
            <FileText color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => <User color={color} size={size} />,
        }}
      />
      </Tabs>
    </View>
  );
};

const styles = StyleSheet.create({
  tabsContainer: {
    flex: 1,
    backgroundColor: COLORS.surfaceLowest,
  },
});

export default ResponderTabsLayout;
