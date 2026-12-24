/** Small JSON cache in localStorage for data a work screen needs offline (menu, config, kitchen list). */
export const offlineCache = {
  read<T>(key: string): T | null {
    try {
      const raw = localStorage.getItem(`rm-pos:cache:${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  write(key: string, value: unknown) {
    try {
      localStorage.setItem(`rm-pos:cache:${key}`, JSON.stringify(value));
    } catch {
      // Storage full or disabled: the POS still works online.
    }
  },
};
