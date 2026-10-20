import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { displayAvatarUrl } from '../lib/imageUrls';
import { colors } from './theme';

type Props = {
  /** The profile picture, if any. */
  url: string | null | undefined;
  /** What the first letter comes from when there's no picture (or it fails to load). */
  name: string;
  size?: number;
};

/** A round profile picture, falling back to the first letter of the name on a brass circle. */
export function Avatar({ url: given, name, size = 30 }: Props) {
  // Only pictures in this project's storage, so a profile can't load an image from a server that logs viewers.
  const url = displayAvatarUrl(given);
  const [failed, setFailed] = useState<string | null>(null);
  const round = { width: size, height: size, borderRadius: size / 2 };
  const letter = name.replace(/^@/, '').charAt(0).toUpperCase() || '?';

  if (url && failed !== url) {
    return (
      <Image
        source={{ uri: url }}
        style={[styles.image, round]}
        onError={() => setFailed(url)}
        accessibilityIgnoresInvertColors
        testID="avatar-image"
      />
    );
  }
  return (
    <View style={[styles.circle, round]} testID="avatar-letter">
      <Text style={[styles.letter, { fontSize: size * 0.45 }]}>{letter}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { backgroundColor: colors.tint },
  circle: { backgroundColor: colors.brass, alignItems: 'center', justifyContent: 'center' },
  letter: { color: colors.ink, fontWeight: '700' },
});
