import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';

import { FloatingTabBar } from '@/components/FloatingTabBar';
import { TabBarInsetProvider, useReportTabBarInset } from '@/components/tabBarInset';
import { TAB_LABEL_LINE, TAB_LABEL_MAX_SCALE, TAB_LABEL_MIN_SHRINK, TAB_LABEL_SIZE } from '@/components/tabBarMetrics';
import { TabIcon } from '@/components/TabIcon';
import type { IconName } from '@/components/IconChip';
import { useTheme } from '@/theme';

type TabKey = 'today' | 'meds' | 'chat' | 'settings';

const TABS: { name: string; key: TabKey; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', key: 'today', icon: 'today-outline', iconActive: 'today' },
  { name: 'meds', key: 'meds', icon: 'medkit-outline', iconActive: 'medkit' },
  { name: 'chat', key: 'chat', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
  { name: 'settings', key: 'settings', icon: 'settings-outline', iconActive: 'settings' },
];

/** A tab's label. It reads the language itself: the navigator keeps the options it first got, so a label built from `t` in them would stay in the old language after a switch in Settings. */
function TabLabel({ name, color }: { name: TabKey; color: ColorValue }) {
  const { t } = useTranslation('common');
  const { fonts } = useTheme();
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={TAB_LABEL_MIN_SHRINK}
      maxFontSizeMultiplier={TAB_LABEL_MAX_SCALE}
      style={{ color, fontFamily: fonts.medium, fontSize: TAB_LABEL_SIZE, lineHeight: TAB_LABEL_LINE }}>
      {t(`nav.${name}`)}
    </Text>
  );
}

/**
 * The floating tab bar over the screens (absolute, no solid strip): content scrolls underneath. The height it really covers is
 * measured and published (`tabBarInset`), and every scrolling screen pads the end of its content by it. 0 where nothing is drawn
 * (a route with `tabBarStyle: { display: 'none' }`, or on Android while the keyboard is open).
 */
function TabBarWithInset(props: BottomTabBarProps) {
  const focused = props.state.routes[props.state.index];
  const hidden = StyleSheet.flatten(props.descriptors[focused.key].options.tabBarStyle as StyleProp<ViewStyle>)?.display === 'none';
  const report = useReportTabBarInset();
  useEffect(() => () => report(0), [report]);
  useEffect(() => {
    if (hidden) report(0);
  }, [hidden, report]);
  if (hidden) return null;
  return (
    <View pointerEvents="box-none" style={styles.floating} onLayout={(event) => report(Math.ceil(event.nativeEvent.layout.height))}>
      <FloatingTabBar {...props} />
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  return (
    <TabBarInsetProvider>
      <Tabs
        tabBar={(props) => <TabBarWithInset {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.background },
        }}>
        {TABS.map((tab) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: t(`nav.${tab.key}`),
              tabBarLabel: ({ color }) => <TabLabel name={tab.key} color={color} />,
              tabBarIcon: ({ focused, color, size }) => <TabIcon on={tab.iconActive} off={tab.icon} focused={focused} size={size} color={color} />,
            }}
          />
        ))}
      </Tabs>
    </TabBarInsetProvider>
  );
}

const styles = StyleSheet.create({
  floating: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
