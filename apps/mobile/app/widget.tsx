import { Redirect, useLocalSearchParams, type Href } from 'expo-router';
import { useSupabase } from '@/providers/supabase-provider';
import { widgetRoute } from '@/hooks/use-direct-logging';

export default function WidgetLink() {
  const { session, access } = useSupabase();
  const { activityKey, action } = useLocalSearchParams<{ activityKey?: string; action?: string }>();
  if (access === 'restoring') return null;
  return <Redirect href={widgetRoute(session?.user.id ?? 'guest', activityKey, action) as Href} />;
}
