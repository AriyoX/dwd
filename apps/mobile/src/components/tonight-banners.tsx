import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useReducedMotion } from 'react-native-reanimated';
import { HOUSE_BANNERS, loadBannerAds, type BannerAd } from '@/lib/banner-ads';
import { siteUrl } from '@/lib/site';
import { useTheme } from '@/providers/theme-provider';
import { Action } from './primary-button';
import { Notice } from './screen';

const GAP = 12;
const CARD_HEIGHT = 184;
// One advertiser line, three headline lines, and one action line.
const TEXT_HEIGHT = 16 + 27 * 3 + 18;
const palette = {
  plum: { background: '#482039', accent: '#E9B8CD', text: '#FFF5FA' },
  blue: { background: '#252F4C', accent: '#BCCDF7', text: '#F5F7FF' },
  amber: { background: '#493522', accent: '#F2CC94', text: '#FFF8ED' },
  forest: { background: '#081607', accent: '#BDAA68', text: '#F5EFD7' },
};

export function TonightBanners({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [ads, setAds] = useState(HOUSE_BANNERS);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(0);
  const [touching, setTouching] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [issue, setIssue] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const cardWidth = Math.max(1, width - 28);
  // Every card reserves the same space, including when accessibility text grows.
  const cardHeight = Math.ceil(
    (compact ? 120 : CARD_HEIGHT) +
      (compact ? 90 : TEXT_HEIGHT + 50) * (Math.max(1, fontScale) - 1),
  );
  const interval = cardWidth + GAP;

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active'),
    );
    return () => listener.remove();
  }, []);

  useEffect(() => {
    const expiry = Math.min(
      ...ads.flatMap((ad) => (ad.expiresAt ? [Date.parse(ad.expiresAt)] : [])),
    );
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(
      () => {
        setAds((current) =>
          current.filter((ad) => !ad.expiresAt || Date.parse(ad.expiresAt) > Date.now()),
        );
        setActive(0);
        scroll.current?.scrollTo({ x: 0, animated: false });
      },
      Math.min(Math.max(0, expiry - Date.now()), 2_147_483_647),
    );
    return () => clearTimeout(timer);
  }, [ads]);

  useFocusEffect(
    useCallback(() => {
      if (compact || ads.length < 2 || !width || touching || !foreground || reducedMotion) return;
      const timer = setTimeout(() => {
        const next = (active + 1) % ads.length;
        // Native ScrollView owns the animation; JS only schedules each new card.
        scroll.current?.scrollTo({ x: next * interval, animated: next !== 0 });
        setActive(next);
      }, 5000);
      return () => clearTimeout(timer);
    }, [compact, active, ads, width, interval, touching, foreground, reducedMotion]),
  );

  useFocusEffect(
    useCallback(() => {
      let feedUrl: string;
      try {
        feedUrl = process.env.EXPO_PUBLIC_DWD_ADS_URL ?? `${siteUrl()}/tonight-ads.json`;
      } catch {
        return;
      }
      if (!feedUrl) return;
      const controller = new AbortController();
      const replaceAds = (next: BannerAd[]) => {
        setAds(next);
        setActive(0);
        setIssue(null);
        scroll.current?.scrollTo({ x: 0, animated: false });
      };
      const timeout = setTimeout(() => {
        replaceAds(HOUSE_BANNERS);
        controller.abort();
      }, 6000);
      void loadBannerAds(feedUrl, controller.signal)
        .then((next) => {
          if (controller.signal.aborted) return;
          replaceAds(next ?? HOUSE_BANNERS);
        })
        .catch(() => {
          // Ad delivery must never interrupt starting or joining a night.
          if (!controller.signal.aborted) replaceAds(HOUSE_BANNERS);
        })
        .finally(() => clearTimeout(timeout));
      return () => {
        controller.abort();
        clearTimeout(timeout);
      };
    }, []),
  );

  if (!ads.length) return null;
  return (
    <View
      style={{ gap: compact ? 0 : 10 }}
      onTouchStart={() => setTouching(true)}
      onTouchEnd={() => setTouching(false)}
      onTouchCancel={() => setTouching(false)}
      onLayout={({ nativeEvent }) => {
        if (nativeEvent.layout.width === width) return;
        setWidth(nativeEvent.layout.width);
        setActive(0);
        scroll.current?.scrollTo({ x: 0, animated: false });
      }}
    >
      {!compact ? (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text
            accessibilityRole="header"
            style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}
          >
            Featured
          </Text>
        </View>
      ) : null}
      {width > 0 ? (
        <ScrollView
          ref={scroll}
          horizontal
          nestedScrollEnabled
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, height: cardHeight }}
          snapToInterval={interval}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          contentContainerStyle={{ gap: GAP, paddingRight: 28 }}
          onScrollEndDrag={({ nativeEvent }) =>
            setActive(
              Math.min(
                ads.length - 1,
                Math.max(0, Math.round(nativeEvent.contentOffset.x / interval)),
              ),
            )
          }
          onMomentumScrollEnd={({ nativeEvent }) =>
            setActive(
              Math.min(
                ads.length - 1,
                Math.max(0, Math.round(nativeEvent.contentOffset.x / interval)),
              ),
            )
          }
        >
          {ads.map((ad, index) => (
            <BannerCard
              key={`${ad.id}:${ad.imageUrl ?? ''}`}
              ad={ad}
              width={cardWidth}
              height={cardHeight}
              compact={compact}
              position={`${index + 1} of ${ads.length}`}
              onPress={() => {
                setIssue(null);
                if (ad.route) router.push(ad.route);
                else if (ad.url)
                  void Linking.openURL(ad.url).catch(() =>
                    setIssue('Could not open this link. Try again.'),
                  );
              }}
            />
          ))}
        </ScrollView>
      ) : null}
      {!compact && ads.length > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
          {ads.map((ad, index) => (
            <Pressable
              key={ad.id}
              accessibilityRole="button"
              accessibilityLabel={`Show banner ${index + 1} of ${ads.length}`}
              accessibilityState={{ selected: active === index }}
              onPress={() => {
                scroll.current?.scrollTo({ x: index * interval, animated: !reducedMotion });
                setActive(index);
              }}
              style={{
                minWidth: 44,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  height: 6,
                  width: active === index ? 18 : 6,
                  borderRadius: 3,
                  backgroundColor: active === index ? colors.primary : colors.border,
                }}
              />
            </Pressable>
          ))}
        </View>
      ) : null}
      {issue ? <Notice error message={issue} /> : null}
    </View>
  );
}

function BannerCard({
  ad,
  width,
  height,
  position,
  onPress,
  compact,
}: {
  ad: BannerAd;
  width: number;
  height: number;
  position: string;
  onPress: () => void;
  compact: boolean;
}) {
  const tone = palette[ad.tone];
  const [imageFailed, setImageFailed] = useState(false);
  const hasImage = Boolean(ad.imageUrl) && !imageFailed;
  return (
    <Action
      label={`${ad.sponsored ? `Sponsored by ${ad.advertiser}` : ad.url ? `Promotion · ${ad.advertiser}` : ad.advertiser}. ${ad.title}. ${ad.description ?? ''} ${ad.supportingText ?? ''} ${ad.cta}. Banner ${position}`}
      onPress={onPress}
      containerStyle={{ width, height }}
      style={{
        height,
        padding: compact ? 12 : 18,
        paddingRight: compact ? 52 : 18,
        borderRadius: 20,
        backgroundColor: compact ? `${tone.background}C7` : tone.background,
        overflow: 'hidden',
        gap: compact ? 4 : ad.description ? 5 : 12,
      }}
    >
      {hasImage ? (
        <>
          <Image
            key={ad.imageUrl}
            source={{ uri: ad.imageUrl }}
            resizeMode="cover"
            accessible={false}
            onError={() => setImageFailed(true)}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              right: 0,
              opacity: compact ? 0.75 : 1,
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              right: 0,
              backgroundColor:
                ad.tone === 'forest' ? 'rgba(3, 16, 7, 0.65)' : 'rgba(0, 0, 0, 0.68)',
            }}
          />
        </>
      ) : (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            right: -20,
            bottom: -32,
            width: 156,
            height: 156,
            borderRadius: 78,
            borderWidth: 24,
            borderColor: `${tone.accent}18`,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons
            name={ad.sponsored ? 'megaphone-outline' : 'moon-outline'}
            color={`${tone.accent}55`}
            size={54}
            accessible={false}
          />
        </View>
      )}
      <Text
        numberOfLines={1}
        ellipsizeMode="tail"
        style={{ color: tone.text, fontSize: 11, lineHeight: 16, fontWeight: '600' }}
      >
        {ad.sponsored
          ? `Sponsored · ${ad.advertiser}`
          : ad.url
            ? `Promotion · ${ad.advertiser}`
            : ad.advertiser}
      </Text>
      <Text
        numberOfLines={compact || ad.description ? 2 : 3}
        ellipsizeMode="tail"
        style={{
          color: tone.text,
          fontSize: compact ? 16 : 22,
          lineHeight: compact ? 20 : 27,
          letterSpacing: -0.5,
          fontWeight: '700',
          maxWidth: '90%',
          flexShrink: 1,
        }}
      >
        {ad.title}
      </Text>
      {!compact && ad.description ? (
        <Text
          numberOfLines={2}
          style={{ color: tone.text, fontSize: 12, lineHeight: 16, maxWidth: '90%' }}
        >
          {ad.description}
        </Text>
      ) : null}
      {ad.supportingText ? (
        <Text
          numberOfLines={1}
          style={{ color: tone.accent, fontSize: compact ? 10 : 11, lineHeight: 15 }}
        >
          {ad.supportingText}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 'auto' }}>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={{
            color: hasImage ? tone.text : tone.accent,
            fontSize: 13,
            lineHeight: 18,
            fontWeight: '600',
            flexShrink: 1,
          }}
        >
          {ad.cta}
        </Text>
        <Ionicons
          name="arrow-forward"
          size={16}
          color={hasImage ? tone.text : tone.accent}
          accessible={false}
        />
      </View>
    </Action>
  );
}
