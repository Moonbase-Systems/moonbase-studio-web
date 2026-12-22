/**
 * A choice of the Studio view kept in `localStorage` on this computer, not in the project.
 * Read once on mount (the view renders only in the browser), written on each change. A private
 * window keeps the choice only for this page.
 */
export function useStoredChoice<T extends string>(key: string, parse: (stored: string | null) => T): Ref<T> {
  const choice = ref<T>(parse(null)) as Ref<T>;

  onMounted(() => {
    try {
      choice.value = parse(localStorage.getItem(key));
    } catch {
      // A private window keeps the choice only for this page.
    }
  });

  watch(choice, (value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // A private window keeps the choice only for this page.
    }
  });

  return choice;
}
