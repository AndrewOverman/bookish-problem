import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../lib/auth';
import { profileName, useMyProfile } from '../lib/profile';
import { Avatar } from './Avatar';
import { colors, typeScale, ui } from './theme';

/** A row for the top of Settings on phones, where there's no sidebar to hold the account. Opens Profile. */
export function ProfileLink({ onPress }: { onPress: () => void }) {
  const { session } = useAuth();
  const profile = useMyProfile(session?.user.id);
  if (!session) return null;
  const name = profile ? profileName(profile) : (session.user.email ?? '');
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel="Profile" style={[ui.card, styles.link]}>
      <Avatar url={profile?.avatar_url} name={name} size={44} />
      <View style={{ flex: 1 }}>
        <Text style={[ui.body, styles.name]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={ui.subtitle} numberOfLines={1}>
          {session.user.email}
        </Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontWeight: '700' },
  chevron: { fontSize: typeScale.section, color: colors.muted },
});
