// [Layer: App/Root]
// Root provider stack: SafeArea -> Toast -> Session -> Expo Router Stack.
// Registers background 1-BPM beacon task on startup.

import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '@/Libs/Services/backgroundBeaconTask';
import { SessionProvider } from '@/Hooks/useSession';
import { ToastProvider } from '@/Hooks/useToasts';
import { COLORS } from '@/LayoutStyles/tokens';

const RootLayout: React.FC = () => (
  <SafeAreaProvider style={{ flex: 1, backgroundColor: COLORS.background }}>
    <StatusBar style="light" />
    <ToastProvider>
      <SessionProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: COLORS.background },
          }}
        />
      </SessionProvider>
    </ToastProvider>
  </SafeAreaProvider>
);

export default RootLayout;
