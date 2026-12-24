import { Screen } from '@/components/screen';
import { AppearancePicker } from '@/components/appearance-picker';

export default function AppearanceScreen() {
  return (
    <Screen insetTop={false}>
      <AppearancePicker />
    </Screen>
  );
}
