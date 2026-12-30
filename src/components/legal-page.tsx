import { router, type Href } from 'expo-router';
import { View } from 'react-native';

import { Group, ListRow, Screen, T, type IconName } from '@/components/ui';
import { dateText } from '@/lib/care';
import { trf } from '@/lib/i18n';
import { LEGAL_DATE, OWNER, type Point } from '@/lib/legal';
import { colors } from '@/theme';

/** The privacy page and the terms. Their words are in src/lib/legal.ts, together with the website's. */
export function LegalPage({ intro, points, next }: { intro: string; points: Point[]; next: { icon: IconName; title: string; to: Href } }) {
  return (
    <Screen>
      <T color={colors.inkSoft}>{intro}</T>
      <Group>
        {points.map((p) => (
          <View key={p.title} style={{ padding: 16, gap: 6 }}>
            <T v="h3" header>
              {p.title}
            </T>
            <T color={colors.inkSoft}>{p.body}</T>
          </View>
        ))}
      </Group>
      <Group inset={52}>
        <ListRow role="link" icon={next.icon} title={next.title} onPress={() => router.push(next.to)} />
      </Group>
      <View style={{ gap: 4 }}>
        {OWNER ? (
          <T v="caption" raw>
            {OWNER}
          </T>
        ) : null}
        <T v="caption">{trf('Last changed on {0}', dateText(LEGAL_DATE))}</T>
      </View>
    </Screen>
  );
}
