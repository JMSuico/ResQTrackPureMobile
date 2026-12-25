// [Layer: App/Responder]
// _layout.tsx -- Cherry & Warm Ivory Responder Dock (8 modules) with agency accent, FIRE routeOrder, and strict auth/role guard.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, Tabs, router } from 'expo-router';
import {
  ClipboardList,
  Navigation,
  NotebookText,
  Send,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react-native';
import { DraggableBottomDock } from '@/Shared/DraggableBottomDock';
import { useSession } from '@/Hooks/useSession';
import { resolveAgency } from '@/Libs/Domain/uiSecurityHelpers';
import { COLORS } from '@/LayoutStyles/tokens';

type AgencyCode = 'RHU' | 'FIRE' | 'PNP';

const FIRE_ROUTE_ORDER: readonly string[] = [
  'incidents',
  'navigation-gis',
  'dispatches',
  'duty-roster',
  'request-deploy',
  'my-reports',
  'profile',
];

const STANDARD_ROUTE_ORDER: readonly string[] = [
  'incidents',
  'navigation-gis',
  'dispatches',
  'request-deploy',
  'duty-roster',
  'my-reports',
  'profile',
];

const HIDDEN_ROUTES: readonly string[] = ['messages'];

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
            hiddenRoutes={HIDDEN_ROUTES}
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
          title: 'Map Radar',
          tabBarIcon: ({ color, size }) => (
            <Navigation color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="dispatches"
        options={{
          title: 'Dispatches',
          tabBarIcon: ({ color, size }) => (
            <ClipboardList color={color} size={size} />
          ),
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
            <NotebookText color={color} size={size} />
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
      <Tabs.Screen
        name="messages"
        options={{
          href: null,
          tabBarItemStyle: { display: 'none' },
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
