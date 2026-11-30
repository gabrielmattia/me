import type { SetStateAction } from "react";
import { useCallback, useEffect, useState } from "react";

function read<T>(key: string, initial: T): T {
	try {
		const raw = window.localStorage.getItem(key);
		if (raw != null) return merge(initial, JSON.parse(raw));
	} catch {
		/* storage unavailable */
	}
	return initial;
}

/**
 * SSR-safe localStorage state: renders the default on the server/first paint,
 * then hydrates from storage after mount. The key may change at runtime
 * (per class / per spec namespaces): the value is reloaded for the new key and
 * never written across keys.
 */
export function useLocalStorage<T>(key: string, initial: T) {
	const [state, setState] = useState<{ key: string | null; value: T }>({
		key: null,
		value: initial,
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: initial é um literal default; só a key dispara reload
	useEffect(() => {
		setState({ key, value: read(key, initial) });
		// initial is a default literal; only the key drives reloads
	}, [key]);

	useEffect(() => {
		if (state.key !== key) return;
		try {
			window.localStorage.setItem(key, JSON.stringify(state.value));
		} catch {
			/* ignore */
		}
	}, [key, state]);

	const value = state.key === key || state.key === null ? state.value : initial;

	// biome-ignore lint/correctness/useExhaustiveDependencies: initial é um literal default; só a key importa
	const setValue = useCallback(
		(next: SetStateAction<T>) =>
			setState((s) => {
				const base = s.key === key || s.key === null ? s.value : initial;
				const v =
					typeof next === "function" ? (next as (prev: T) => T)(base) : next;
				return { key: s.key ?? null, value: v };
			}),
		[key],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: initial é um literal default; só a key importa
	const reset = useCallback(
		() => setState((s) => ({ key: s.key, value: initial })),
		[key],
	);
	return [value, setValue, reset] as const;
}

/** Reads a stored JSON value once (client only). */
export function readStored<T>(key: string): T | null {
	try {
		const raw = window.localStorage.getItem(key);
		return raw == null ? null : (JSON.parse(raw) as T);
	} catch {
		return null;
	}
}

// merge objects shallowly so new default keys survive old stored values
function isPlain(v: unknown): v is Record<string, unknown> {
	return !!v && typeof v === "object" && !Array.isArray(v);
}

function merge<T>(initial: T, stored: unknown): T {
	if (isPlain(initial) && isPlain(stored)) return { ...initial, ...stored };
	return stored as T;
}
