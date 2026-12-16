/**
 * Wattar App — صفحة التبويبات الرئيسية (Layout)
 */
import { Redirect, Tabs } from 'expo-router';
import { Icon3D } from '@/components/ui';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  StyleSheet,
  View,
} from 'react-native';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/store/auth';
import { repeatAnimation } from '@/lib/repeatingAnimation';
import { colors, fonts, shadow } from '@/lib/theme';

const ACTIVE_TINT = colors.text;
const INACTIVE_TINT = colors.textSecondary;

/* احترام إعداد تقليل الحركة في النظام */
function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => { if (alive) setReduce(value); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { alive = false; sub?.remove(); };
  }, []);
  return reduce;
}

/* أنيميشن موحّد لكل أيقونات التبويب: ارتداد زنبركي + ارتفاع + بهتان */
function AnimatedTabIcon({
  focused,
  reduce,
  children,
}: {
  focused: boolean;
  reduce: boolean;
  children: ReactNode;
}) {
  const scale = useRef(new Animated.Value(focused ? 1.06 : 0.92)).current;
  const lift = useRef(new Animated.Value(focused ? -5 : 0)).current;
  const opacity = useRef(new Animated.Value(focused ? 1 : 0.78)).current;

  useEffect(() => {
    const values = { s: focused ? 1.06 : 0.92, y: focused ? -5 : 0, o: focused ? 1 : 0.78 };
    if (reduce) {
      scale.setValue(values.s);
      lift.setValue(values.y);
      opacity.setValue(values.o);
      return;
    }
    Animated.parallel([
      Animated.spring(scale, { toValue: values.s, speed: 19, bounciness: 9, useNativeDriver: true }),
      Animated.spring(lift, { toValue: values.y, speed: 19, bounciness: 6, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: values.o, duration: 170, useNativeDriver: true }),
    ]).start();
  }, [focused, reduce, scale, lift, opacity]);

  return (
    <Animated.View style={{ transform: [{ scale }, { translateY: lift }], opacity }}>
      {children}
    </Animated.View>
  );
}

export default function TabsLayout() {
  const { session, profile } = useAuthStore();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  /* PREVIEW-ONLY: تجاوز حاجز الجلسة أثناء المعاينة المحلية. */
  const preview = (globalThis as unknown as { __WATTAR_PREVIEW__?: boolean }).__WATTAR_PREVIEW__ === true;

  if (!session && !preview) {
    return <Redirect href="/(auth)/login" />;
  }

  if (!profile && !preview) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!preview && (!profile?.onboarding_completed_at || !profile.gender)) {
    return <Redirect href="/(auth)/complete-profile" />;
  }

  if (!preview && !profile?.adult_confirmed_at) {
    return <Redirect href="/(auth)/age-confirmation" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          position: 'absolute',
          left: 10,
          right: 10,
          bottom: Math.max(insets.bottom, 8),
          height: 66,
          paddingTop: 7,
          paddingBottom: 7,
          backgroundColor: colors.bar,
          borderTopWidth: 0,
          borderRadius: 24,
          ...shadow.raised,
          borderWidth: 1,
          borderColor: colors.borderStrong,
        },
        tabBarShowLabel: true,
        tabBarActiveTintColor: ACTIVE_TINT,
        tabBarInactiveTintColor: INACTIVE_TINT,
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 9.5, marginTop: 1 },
      }}
    >
      <Tabs.Screen
        name="profile"
        options={{
          title: 'حسابي',
          tabBarIcon: ({ focused }) => <AnimatedTabIcon focused={focused} reduce={reduce}><Icon3D name="user" size={26} /></AnimatedTabIcon>,
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: 'المحفظة',
          tabBarIcon: ({ focused }) => <AnimatedTabIcon focused={focused} reduce={reduce}><Icon3D name="wallet" size={26} /></AnimatedTabIcon>,
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: 'الرئيسية',
          tabBarIcon: ({ focused }) => <HomeTabIcon focused={focused} reduce={reduce} />,
        }}
      />
      <Tabs.Screen
        name="friends"
        options={{
          title: 'المجتمع',
          tabBarIcon: ({ focused }) => <AnimatedTabIcon focused={focused} reduce={reduce}><Icon3D name="users" size={28} style={focused ? undefined : { opacity: 0.85 }} /></AnimatedTabIcon>,
        }}
      />
      <Tabs.Screen
        name="games"
        options={{
          title: 'الألعاب',
          tabBarIcon: ({ focused }) => <AnimatedTabIcon focused={focused} reduce={reduce}><Icon3D name="gamepad" size={28} style={focused ? undefined : { opacity: 0.85 }} /></AnimatedTabIcon>,
        }}
      />
      <Tabs.Screen name="settings" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
    </Tabs>
  );
}

function HomeTabIcon({ focused, reduce }: { focused: boolean; reduce: boolean }) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce || !focused) {
      pulse.setValue(0);
      return;
    }
    const loop = repeatAnimation(() =>
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1050, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1050, useNativeDriver: true }),
      ]),
    );
    return () => loop.stop();
  }, [focused, reduce, pulse]);

  return (
    <AnimatedTabIcon focused={focused} reduce={reduce}>
      <View style={styles.homeTabWrap}>
        {focused ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.homeHalo,
              {
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
                transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.35] }) }],
              },
            ]}
          />
        ) : null}
        <View style={[styles.homeTabIconOuter, focused && styles.homeTabIconActive]}>
          {focused ? (
            <LinearGradient
              colors={['#D894FF', '#A947F5', '#6E1FC4']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[StyleSheet.absoluteFill, { borderRadius: 23 }]}
            />
          ) : null}
          <View style={styles.homeTabIconInner}>
            <Icon3D name="home" size={focused ? 27 : 24} />
          </View>
        </View>
      </View>
    </AnimatedTabIcon>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeTabWrap: { alignItems: 'center', justifyContent: 'center' },
  homeHalo: {
    position: 'absolute',
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    borderColor: colors.gold,
    backgroundColor: 'rgba(200,107,255,0.16)',
  },
  homeTabIconOuter: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -26,
    borderWidth: 2,
    borderColor: colors.goldEdge,
    backgroundColor: colors.bar,
    overflow: 'hidden',
    ...shadow.primary,
  },
  homeTabIconActive: { borderColor: colors.gold },
  homeTabIconInner: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(14,6,28,0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
});
