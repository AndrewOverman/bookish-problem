import { StyleSheet } from 'react-native';

export const colors = {
  background: '#FBF8F3',
  surface: '#FFFFFF',
  text: '#1F1B16',
  muted: '#6F665C',
  border: '#E6DED3',
  primary: '#8C4A2F',
  primaryText: '#FFFFFF',
  danger: '#B3261E',
};

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted },
  body: { fontSize: 15, color: colors.text },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 48, fontSize: 15 },
});
