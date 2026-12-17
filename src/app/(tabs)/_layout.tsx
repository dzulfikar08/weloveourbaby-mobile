import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const TABS: { name: string; key: 'today' | 'meds' | 'chat' | 'settings'; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', key: 'today', icon: 'today-outline', iconActive: 'today' },
  { name: 'meds', key: 'meds', icon: 'medkit-outline', iconActive: 'medkit' },
  { name: 'chat', key: 'chat', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
  { name: 'settings', key: 'settings', icon: 'settings-outline', iconActive: 'settings' },
];

export default function TabsLayout() {
  const { t } = useTranslation('common');
  const { colors, fonts } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.hairline },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 12 },
      }}>
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: t(`nav.${tab.key}`),
            tabBarIcon: ({ color, focused, size }) => <Ionicons name={focused ? tab.iconActive : tab.icon} size={size} color={color} />,
          }}
        />
      ))}
    </Tabs>
  );
}
