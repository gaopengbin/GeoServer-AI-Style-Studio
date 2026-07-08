import { watch } from "vue";

const STORAGE_PREFIX = "gisai:";

export interface PersistOptions<S extends object> {
  /** localStorage 完整 key（自动加前缀） */
  key: string;
  /** 仅持久化指定字段；不传则持久化整个 state */
  pick?: (keyof S)[];
}

/**
 * 给 Pinia store 的 state 自动加 localStorage 持久化。
 * 调用时机：在 store setup 内部，state 创建完毕之后。
 */
export function persistRef<S extends object>(state: S, options: PersistOptions<S>): void {
  const storageKey = STORAGE_PREFIX + options.key;

  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<S>;
      const target = options.pick ?? (Object.keys(parsed) as (keyof S)[]);
      for (const k of target) {
        if (k in parsed) {
          (state as Record<keyof S, unknown>)[k] = parsed[k] as S[keyof S];
        }
      }
    }
  } catch (e) {
    console.warn("[persistence] load failed", storageKey, e);
  }

  watch(
    () => {
      if (!options.pick) return { ...state };
      const slice: Partial<S> = {};
      for (const k of options.pick) slice[k] = state[k];
      return slice;
    },
    (value) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(value));
      } catch (e) {
        console.warn("[persistence] save failed", storageKey, e);
      }
    },
    { deep: true },
  );
}
