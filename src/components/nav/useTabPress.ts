import type { BottomTabBarProps } from 'expo-router/js-tabs';

/** Mirrors the default tab bar: fire tabPress so screens can react, then switch tabs. */
export function useTabPress({ state, navigation }: Pick<BottomTabBarProps, 'state' | 'navigation'>) {
  const focusedName = state.routes[state.index]?.name;

  const press = (name: string) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (focusedName !== name && !event.defaultPrevented) navigation.navigate(route.name, route.params);
  };

  return { focusedName, press };
}
