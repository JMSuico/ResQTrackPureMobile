// [Layer: App/Auth]
// Auth route group layout with automatic redirect when an active non-admin session exists.

import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useSession } from '@/Hooks/useSession';
import { COLORS } from '@/LayoutStyles/tokens';

const AuthLayout: React.FC = () => {
  const { session, isLoading } = useSession();

  if (!isLoading && session?.role === 'Civilian') {
    return <Redirect href="/(civilian)/home" />;
  }

  if (!isLoading && session?.role === 'Responder') {
    return <Redirect href="/(responder)/incidents" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: COLORS.background },
      }}
    />
  );
};

export default AuthLayout;
