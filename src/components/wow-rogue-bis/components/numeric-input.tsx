import type { ComponentProps, FocusEvent, KeyboardEvent } from "react";
import { useState } from "react";
import { Input } from "@/components/wow-rogue-bis/components/ui/input";

type NativeProps = Omit<
	ComponentProps<"input">,
	"value" | "onChange" | "type" | "min" | "max" | "inputMode" | "pattern"
>;

export interface NumericInputProps extends NativeProps {
	value: number;
	onValueChange: (value: number) => void;
	min?: number;
	max?: number;
	/** Accept only integers (default) or decimals (`.` or `,` as separator). */
	decimal?: boolean;
}

const INT_RE = /^\d*$/;
const DEC_RE = /^\d*(?:[.,]\d*)?$/;

function parse(raw: string): number {
	const s = raw.replace(",", ".");
	if (s === "" || s === ".") return Number.NaN;
	return Number(s);
}

/**
 * Text input for numbers with a local draft: typing never gets clamped mid-keystroke.
 * Valid in-range values are applied immediately; blur/Enter clamps and Escape/invalid restores.
 */
export function NumericInput({
	value,
	onValueChange,
	min = Number.NEGATIVE_INFINITY,
	max = Number.POSITIVE_INFINITY,
	decimal = false,
	onFocus,
	onBlur,
	onKeyDown,
	...props
}: NumericInputProps) {
	const [draft, setDraft] = useState(() => String(value));
	const [synced, setSynced] = useState(value);

	// External change (slider, reset): resync the draft unless it already represents that value.
	if (value !== synced) {
		setSynced(value);
		if (parse(draft) !== value) setDraft(String(value));
	}

	const inRange = (n: number) => Number.isFinite(n) && n >= min && n <= max;

	const commit = () => {
		const n = parse(draft);
		if (!Number.isFinite(n)) {
			setDraft(String(value));
			return;
		}
		const clamped = Math.min(max, Math.max(min, decimal ? n : Math.round(n)));
		setDraft(String(clamped));
		if (clamped !== value) onValueChange(clamped);
	};

	return (
		<Input
			{...props}
			type="text"
			inputMode={decimal ? "decimal" : "numeric"}
			pattern={decimal ? "[0-9]*[.,]?[0-9]*" : "[0-9]*"}
			autoComplete="off"
			value={draft}
			onChange={(e) => {
				const next = e.target.value.trim();
				if (!(decimal ? DEC_RE : INT_RE).test(next)) return;
				setDraft(next);
				const n = parse(next);
				if (inRange(n) && n !== value) onValueChange(n);
			}}
			onFocus={(e: FocusEvent<HTMLInputElement>) => {
				e.currentTarget.select();
				onFocus?.(e);
			}}
			onBlur={(e: FocusEvent<HTMLInputElement>) => {
				commit();
				onBlur?.(e);
			}}
			onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
				if (e.key === "Enter") {
					commit();
					e.currentTarget.select();
				} else if (e.key === "Escape") {
					setDraft(String(value));
					e.currentTarget.select();
				}
				onKeyDown?.(e);
			}}
		/>
	);
}
