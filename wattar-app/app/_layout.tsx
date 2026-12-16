/**
 * Wattar App — التخطيط الرئيسي (Root Layout)
 */
import { Href, Stack, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Animated, AppState, Easing, PermissionsAndroid, Platform, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  Cairo_400Regular,
  Cairo_500Medium,
  Cairo_600SemiBold,
  Cairo_700Bold,
  Cairo_900Black,
} from '@expo-google-fonts/cairo';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { syncSocialPushRegistration, watchPushTokenRotation } from '@/lib/notifications';
import { repeatAnimation } from '@/lib/repeatingAnimation';
import { supabase } from '@/lib/supabase';
import { colors, fonts } from '@/lib/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {
  // Splash already hidden or unavailable in this runtime.
});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const STARTUP_PERMISSIONS_KEY = 'wattar-startup-permissions-requested';

export default function RootLayout() {
  const router = useRouter();
  const { init, initialized, session } = useAuthStore();
  const { hydrate, hydrated, reduceMotion } = usePreferencesStore();
  const pulse = useRef(new Animated.Value(0)).current;
  const [fontsLoaded, fontError] = useFonts({
    Cairo_400Regular,
    Cairo_500Medium,
    Cairo_600SemiBold,
    Cairo_700Bold,
    Cairo_900Black,
  });

  const appReady = initialized && hydrated && (fontsLoaded || Boolean(fontError));

  useEffect(() => {
    init();
    hydrate();
  }, [init, hydrate]);

  useEffect(() => {
    if (!appReady) return;
    void SplashScreen.hideAsync().catch(() => {
      // Ignore: the splash may already be hidden by the native layer.
    });
  }, [appReady]);

  useEffect(() => {
    if (!initialized || !hydrated || !session || Platform.OS !== 'android') return;

    let active = true;
    const requestMicrophonePermission = async () => {
      try {
        const alreadyRequested = await AsyncStorage.getItem(STARTUP_PERMISSIONS_KEY);
        if (alreadyRequested === '1') return;

        const audioPermission = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'إذن الميكروفون',
            message: 'يحتاج Wattar إلى إذن الميكروفون عند المشاركة في الغرف الصوتية.',
            buttonPositive: 'السماح',
            buttonNegative: 'لاحقًا',
          },
        );
        if (audioPermission !== PermissionsAndroid.RESULTS.GRANTED) {
          console.info('[Wattar] Microphone permission was not granted during bootstrap');
        }
        if (active) await AsyncStorage.setItem(STARTUP_PERMISSIONS_KEY, '1');
      } catch (error: unknown) {
        console.warn('[Wattar] Microphone permission request failed:', error);
      }
    };

    void requestMicrophonePermission();

    return () => {
      active = false;
    };
  }, [hydrated, initialized, session]);

  useEffect(() => {
    if (!initialized || !session) return;
    let lastHandledNotificationId: string | null = null;
    const openNotificationRoute = (route: unknown) => {
      if (typeof route !== 'string') return;
      // كل مسارات الإشعارات الداخلية فقط (المصدر: زناد الإشعارات في القاعدة).
      const allowed = /^\/(?:\(tabs\)\/[a-z0-9-]+|messages\/[0-9a-f-]{36}|room\/[0-9a-f-]{36}|match\/[0-9a-f-]{36}|host-application|membership|privacy-settings|notification-settings|support)$/i;
      const clean = route.split('?')[0];
      if (!allowed.test(clean)) return;
      router.push(clean as Href);
    };
    const handleNotificationResponse = (response: Notifications.NotificationResponse) => {
      const identifier = response.notification.request.identifier;
      if (identifier === lastHandledNotificationId) return;
      lastHandledNotificationId = identifier;
      openNotificationRoute(response.notification.request.content.data?.route);
    };

    const responseSubscription = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) handleNotificationResponse(response);
    }).catch((error: unknown) => {
      console.warn('[Wattar] Failed to read last notification response:', error);
    });

    return () => responseSubscription.remove();
  }, [initialized, router, session?.user.id]);

  // F2: تسجيل رمز الدفع تلقائياً بعد الدخول (بدل الاعتماد على مفتاح الإعدادات).
  useEffect(() => {
    if (!initialized || !session) return;
    let active = true;
    void syncSocialPushRegistration({ requestPermission: true }).then((status) => {
      if (active && status === 'failed') {
        console.warn('[Wattar] Push registration did not complete; user can retry from settings.');
      }
    });
    const stopWatching = watchPushTokenRotation();
    return () => {
      active = false;
      stopWatching();
    };
  }, [initialized, session?.user.id]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    const updatePresence = () => {
      if (AppState.currentState !== 'active') return;
      supabase.rpc('set_my_presence').then(({ error }) => {
        if (error && active) console.warn('[Wattar] Presence update failed:', error.message);
      });
    };
    updatePresence();
    const interval = setInterval(updatePresence, 60_000);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') updatePresence();
    });
    return () => {
      active = false;
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [session?.user.id]);

  useEffect(() => {
    if (!initialized || !session) return;
    let active = true;
    const requestHostIntroductions = () => {
      if (!active || AppState.currentState !== 'active') return;
      void supabase.rpc('send_host_intro_batch', { p_limit: 1 }).then(
        ({ error }) => {
          if (error && active) console.warn('[Wattar] Scheduled host introductions failed:', error.message);
        },
        (error: unknown) => {
          if (active) console.warn('[Wattar] Scheduled host introductions failed:', error);
        },
      );
    };
    requestHostIntroductions();
    const interval = setInterval(requestHostIntroductions, 6 * 60 * 60 * 1000);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') requestHostIntroductions();
    });
    return () => {
      active = false;
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [initialized, session?.user.id]);

  useEffect(() => {
    if (appReady || reduceMotion) return;
    const animation = repeatAnimation(() =>
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    return () => animation.stop();
  }, [appReady, pulse, reduceMotion]);

  if (!appReady) {
    return (
      <View style={styles.loading}>
        <StatusBar style="light" />
        <Animated.Image
          source={require('../assets/wattar-icon.png')}
          resizeMode="contain"
          style={[
            styles.brandImage,
            {
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.06] }) }],
            },
          ]}
        />
        <Text style={styles.brandName}>وتر | Wattar</Text>
        <Text style={styles.loadingText}>صوتك يلاقي مجتمعه</Text>
        <Text style={styles.loadingHint}>نجهّز مساحتك الصوتية...</Text>
        <View style={styles.loadingTrack}>
          <Animated.View
            style={[
              styles.loadingBar,
              { transform: [{ translateX: pulse.interpolate({ inputRange: [0, 1], outputRange: [-42, 42] }) }] },
            ]}
          />
        </View>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="room" />
      <Stack.Screen name="random-voice" />
      <Stack.Screen name="soulmate" />
        <Stack.Screen name="game" />
        <Stack.Screen name="match/[id]" />
        <Stack.Screen name="host-application" />
        <Stack.Screen name="recover-password" />
        <Stack.Screen name="sessions" />
        <Stack.Screen name="privacy-settings" />
      </Stack>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: colors.roomBackground,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  brandImage: { width: 260, height: 260, borderRadius: 28 },
  brandName: { color: colors.text, fontSize: 21, fontFamily: fonts.black, marginTop: 5 },
  loadingText: { color: colors.gold, fontSize: 13, fontFamily: fonts.semibold, marginTop: 7 },
  loadingHint: { color: colors.textMuted, fontSize: 11, marginTop: 5 },
  loadingTrack: { width: 92, height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.roomElevated, marginTop: 24 },
  loadingBar: { width: 46, height: 3, borderRadius: 2, backgroundColor: colors.roomTeal },
});
