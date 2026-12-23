import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  useWindowDimensions,
  Text,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useCallback, useState, type ReactNode, type Ref } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/providers/theme-provider';
import { radii } from '@/theme/tokens';
import { PrimaryButton } from './primary-button';
import { SheetHeading } from './sheet-heading';
import { DismissibleNotice } from './dismissible-notice';
import { NoticeContext, type FloatingMessage } from './notice-context';
import { PermissionReminder } from './permission-reminder';

export function Screen({
  children,
  contentStyle,
  refreshControl,
  insetTop = true,
  footer,
  scrollRef,
  sheetTitle,
  onScroll,
  hidePermissionReminder = false,
}: {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: ScrollViewProps['refreshControl'];
  insetTop?: boolean;
  footer?: ReactNode;
  scrollRef?: Ref<ScrollView>;
  sheetTitle?: string;
  onScroll?: ScrollViewProps['onScroll'];
  hidePermissionReminder?: boolean;
}) {
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 370 || fontScale > 1.3;
  const gutter = compact ? 16 : 22;
  const [messages, setMessages] = useState<FloatingMessage[]>([]);
  const show = useCallback((message: FloatingMessage) => {
    setMessages((current) =>
      [
        ...current.filter((item) => item.id !== message.id && item.message !== message.message),
        message,
      ].slice(-2),
    );
  }, []);
  return (
    <NoticeContext.Provider value={show}>
      <SafeAreaView
        edges={
          footer
            ? insetTop
              ? ['top', 'bottom', 'left', 'right']
              : ['bottom', 'left', 'right']
            : insetTop
              ? ['top', 'left', 'right']
              : ['bottom', 'left', 'right']
        }
        style={{ flex: 1, backgroundColor: colors.background }}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' && footer ? 'padding' : undefined}
        >
          {sheetTitle ? <SheetHeading title={sheetTitle} /> : null}
          <ScrollView
            ref={scrollRef}
            onScroll={onScroll}
            scrollEventThrottle={16}
            automaticallyAdjustKeyboardInsets={!footer}
            nestedScrollEnabled
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={[
              {
                flexGrow: 1,
                alignSelf: 'center',
                width: '100%',
                maxWidth: 600,
                paddingHorizontal: gutter,
                paddingTop: 16,
                paddingBottom: 40,
                gap: compact ? 18 : 24,
              },
              contentStyle,
            ]}
            refreshControl={refreshControl}
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
          >
            {hidePermissionReminder ? null : <PermissionReminder />}
            <>{children}</>
          </ScrollView>
          {footer ? (
            <View
              pointerEvents="box-none"
              style={{
                alignSelf: 'center',
                width: '100%',
                maxWidth: 600,
                paddingHorizontal: gutter,
                paddingTop: 12,
                paddingBottom: 8,
              }}
            >
              {footer}
            </View>
          ) : null}
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              top: 8,
              width: '100%',
              paddingHorizontal: gutter,
              gap: 8,
              zIndex: 100,
              maxWidth: 568,
              alignSelf: 'center',
            }}
          >
            {messages.map((message) => (
              <DismissibleNotice
                key={`${message.id}:${message.message}`}
                host
                message={message.message}
                error={message.error}
                onDismiss={() =>
                  setMessages((current) => current.filter((item) => item.id !== message.id))
                }
              />
            ))}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </NoticeContext.Provider>
  );
}
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  return (
    <View
      style={[
        {
          padding: width < 370 || fontScale > 1.3 ? 14 : 20,
          borderRadius: radii.card,
          borderWidth: 0.5,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          borderCurve: 'continuous',
          gap: 16,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function ScreenHeading({ title, leading }: { title: string; leading?: ReactNode }) {
  const { typography } = useTheme();
  return (
    <View style={{ gap: 20 }}>
      {leading}
      <Text accessibilityRole="header" style={typography.heading}>
        {title}
      </Text>
    </View>
  );
}
export function Notice({
  message,
  error = false,
  dismissible = false,
}: {
  message: string;
  error?: boolean;
  dismissible?: boolean;
}) {
  const { colors } = useTheme();
  if (dismissible) return <DismissibleNotice message={message} error={error} />;
  return (
    <Text
      accessibilityRole={error ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      style={{
        color: error ? colors.error : colors.muted,
        fontSize: 15,
        lineHeight: 23,
        ...(error ? { padding: 14, borderRadius: 14, backgroundColor: colors.surfaceSoft } : {}),
      }}
    >
      {message}
    </Text>
  );
}
export function LoadingPanel() {
  const { colors } = useTheme();
  return (
    <Panel>
      <ActivityIndicator accessibilityLabel="Loading" color={colors.primary} />
    </Panel>
  );
}
export function RetryPanel({ issue, retry }: { issue: string; retry: () => void }) {
  return (
    <Panel>
      <Notice error message={issue} />
      <PrimaryButton label="Try again" variant="secondary" onPress={retry} />
    </Panel>
  );
}
