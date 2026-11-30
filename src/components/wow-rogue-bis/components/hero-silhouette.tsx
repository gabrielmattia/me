import { useId } from "react";
import { cn } from "@/components/wow-rogue-bis/lib/utils";

export type WeaponKind =
	| "daggers"
	| "swordShield"
	| "staff"
	| "bow"
	| "greatsword";

/**
 * Original stylized hooded figure (hand-drawn SVG, no game art). The same body
 * is reused for every class: eyes take the class color and the weapons change
 * with the role (daggers, sword + shield, staff, bow, greatsword).
 */
export function HeroSilhouette({
	className,
	color = "oklch(0.9 0.15 95)",
	weaponKind = "daggers",
	label = "Silhueta do personagem",
}: {
	className?: string;
	color?: string;
	weaponKind?: WeaponKind;
	label?: string;
}) {
	const uid = useId().replace(/:/g, "");
	const g = (n: string) => `${n}-${uid}`;

	return (
		<svg
			viewBox="0 0 240 440"
			className={cn("h-full w-auto", className)}
			role="img"
			aria-label={label}
		>
			<defs>
				<radialGradient id={g("aura")} cx="50%" cy="45%" r="50%">
					<stop offset="0%" stopColor="oklch(0.55 0.1 70)" stopOpacity="0.32" />
					<stop
						offset="55%"
						stopColor="oklch(0.4 0.08 50)"
						stopOpacity="0.12"
					/>
					<stop offset="100%" stopColor="oklch(0.2 0.02 40)" stopOpacity="0" />
				</radialGradient>
				<linearGradient id={g("body")} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0%" stopColor="#2b2420" />
					<stop offset="55%" stopColor="#17120f" />
					<stop offset="100%" stopColor="#0b0908" />
				</linearGradient>
				<linearGradient id={g("cloak")} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0%" stopColor="#1d1714" />
					<stop offset="100%" stopColor="#070605" stopOpacity="0.9" />
				</linearGradient>
				<linearGradient id={g("blade")} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0%" stopColor="#d9d3c4" />
					<stop offset="100%" stopColor="#6f6a60" />
				</linearGradient>
				<filter id={g("glow")} x="-200%" y="-200%" width="500%" height="500%">
					<feGaussianBlur stdDeviation="2.2" result="b" />
					<feMerge>
						<feMergeNode in="b" />
						<feMergeNode in="SourceGraphic" />
					</feMerge>
				</filter>
			</defs>

			{/* aura + rune circle */}
			<ellipse
				cx="120"
				cy="200"
				rx="118"
				ry="190"
				fill={`url(#${g("aura")})`}
			/>
			<circle
				cx="120"
				cy="190"
				r="104"
				fill="none"
				stroke="oklch(0.75 0.11 80)"
				strokeOpacity="0.14"
				strokeDasharray="2 7"
			/>
			<circle
				cx="120"
				cy="190"
				r="92"
				fill="none"
				stroke="oklch(0.75 0.11 80)"
				strokeOpacity="0.08"
			/>
			{/* ground shadow */}
			<ellipse cx="120" cy="428" rx="78" ry="8" fill="#000" opacity="0.55" />

			{/* cloak (behind body) */}
			<path
				d="M94 100 C64 108 44 160 36 362 Q56 350 72 368 L120 262 L168 368 Q184 350 204 362 C196 160 176 108 146 100 Z"
				fill={`url(#${g("cloak")})`}
				stroke="oklch(0.7 0.09 75)"
				strokeOpacity="0.22"
				strokeWidth="1"
			/>

			{/* body */}
			<path
				d="M96 98 C78 102 62 108 56 126 C52 142 52 160 55 176 L50 232 L61 240 L69 180 L74 152 L80 205 L84 240 L78 330 L75 412 L66 426 L102 426 L102 412 L110 300 L120 270 L130 300 L138 412 L138 426 L174 426 L165 412 L162 330 L156 240 L160 205 L166 152 L171 180 L179 240 L190 232 L185 176 C188 160 188 142 184 126 C178 108 162 102 144 98 Z"
				fill={`url(#${g("body")})`}
				stroke="oklch(0.78 0.1 80)"
				strokeOpacity="0.35"
				strokeWidth="1.2"
				strokeLinejoin="round"
			/>

			{/* pauldrons */}
			<path
				d="M56 128 C60 108 80 100 96 100 L92 118 C80 116 66 122 58 136 Z"
				fill="#2f2723"
				stroke="oklch(0.78 0.1 80)"
				strokeOpacity="0.4"
			/>
			<path
				d="M184 128 C180 108 160 100 144 100 L148 118 C160 116 174 122 182 136 Z"
				fill="#2f2723"
				stroke="oklch(0.78 0.1 80)"
				strokeOpacity="0.4"
			/>

			{/* chest strap + belt */}
			<path
				d="M72 120 L158 212"
				stroke="oklch(0.72 0.1 75)"
				strokeOpacity="0.28"
				strokeWidth="5"
				strokeLinecap="round"
			/>
			<path
				d="M82 212 L158 212 L157 225 L83 225 Z"
				fill="#231c18"
				stroke="oklch(0.78 0.1 80)"
				strokeOpacity="0.45"
			/>
			<rect
				x="113"
				y="210"
				width="14"
				height="17"
				rx="2"
				fill="none"
				stroke="oklch(0.82 0.12 82)"
				strokeOpacity="0.7"
			/>
			{/* knee guards / boots */}
			<path
				d="M79 322 L104 318 L102 340 L78 342 Z"
				fill="#241d19"
				stroke="oklch(0.78 0.1 80)"
				strokeOpacity="0.25"
			/>
			<path
				d="M161 322 L136 318 L138 340 L162 342 Z"
				fill="#241d19"
				stroke="oklch(0.78 0.1 80)"
				strokeOpacity="0.25"
			/>
			<path
				d="M75 396 L103 396 M137 396 L165 396"
				stroke="oklch(0.78 0.1 80)"
				strokeOpacity="0.25"
			/>

			{/* hood */}
			<path
				d="M120 26 C104 30 93 44 92 62 C90 77 92 88 96 99 L144 99 C148 88 150 77 148 62 C147 44 136 30 120 26 Z"
				fill={`url(#${g("body")})`}
				stroke="oklch(0.78 0.1 80)"
				strokeOpacity="0.4"
				strokeWidth="1.2"
			/>
			<ellipse cx="120" cy="70" rx="15" ry="18" fill="#050404" />
			{/* eyes */}
			<g filter={`url(#${g("glow")})`} fill={color}>
				<ellipse
					cx="113.5"
					cy="68"
					rx="3.4"
					ry="1.3"
					transform="rotate(12 113.5 68)"
				/>
				<ellipse
					cx="126.5"
					cy="68"
					rx="3.4"
					ry="1.3"
					transform="rotate(-12 126.5 68)"
				/>
			</g>
			{/* face mask */}
			<path
				d="M104 74 Q120 84 136 74 L139 93 Q120 101 101 93 Z"
				fill="#1c1613"
				stroke="oklch(0.78 0.1 80)"
				strokeOpacity="0.3"
			/>

			<Weapons kind={weaponKind} g={g} />
		</svg>
	);
}

const GOLD = "oklch(0.8 0.12 82)";

function Weapons({ kind, g }: { kind: WeaponKind; g: (n: string) => string }) {
	const blade = `url(#${g("blade")})`;
	const glow = `url(#${g("glow")})`;
	switch (kind) {
		case "swordShield":
			return (
				<>
					{/* shield on the left arm */}
					<path
						d="M28 214 L84 214 L84 262 Q84 296 56 312 Q28 296 28 262 Z"
						fill="#2a221d"
						stroke={GOLD}
						strokeWidth="2"
					/>
					<path
						d="M56 222 L56 300 M36 248 L76 248"
						stroke={GOLD}
						strokeOpacity="0.55"
						strokeWidth="2"
					/>
					{/* sword on the right */}
					<rect x="182.5" y="226" width="5" height="16" rx="1" fill="#3a2a1f" />
					<path
						d="M174 243 L196 243"
						stroke={GOLD}
						strokeWidth="3"
						strokeLinecap="round"
					/>
					<path
						d="M181 245 L189 245 L185 318 Z"
						fill={blade}
						filter={glow}
						opacity="0.92"
					/>
				</>
			);
		case "staff":
			return (
				<>
					<path
						d="M190 120 L182 420"
						stroke="#4a3626"
						strokeWidth="6"
						strokeLinecap="round"
					/>
					<path
						d="M190 120 L182 420"
						stroke={GOLD}
						strokeOpacity="0.35"
						strokeWidth="1.5"
					/>
					<circle
						cx="190"
						cy="112"
						r="11"
						fill="none"
						stroke={GOLD}
						strokeWidth="2"
					/>
					<circle
						cx="190"
						cy="112"
						r="6"
						fill="oklch(0.85 0.12 230)"
						filter={glow}
						opacity="0.9"
					/>
				</>
			);
		case "bow":
			return (
				<>
					<path
						d="M44 150 Q4 250 44 350"
						fill="none"
						stroke="#5a4130"
						strokeWidth="6"
						strokeLinecap="round"
					/>
					<path
						d="M44 150 Q4 250 44 350"
						fill="none"
						stroke={GOLD}
						strokeOpacity="0.4"
						strokeWidth="1.5"
					/>
					<path
						d="M44 150 L44 350"
						stroke="#d9d3c4"
						strokeOpacity="0.55"
						strokeWidth="1"
					/>
				</>
			);
		case "greatsword":
			return (
				<>
					<rect x="183" y="214" width="6" height="26" rx="1" fill="#3a2a1f" />
					<path
						d="M170 241 L202 241"
						stroke={GOLD}
						strokeWidth="3.5"
						strokeLinecap="round"
					/>
					<path
						d="M181 244 L191 244 L186 400 Z"
						fill={blade}
						filter={glow}
						opacity="0.92"
					/>
				</>
			);
		default:
			return (
				<>
					{[55, 185].map((x) => (
						<g key={x}>
							<rect
								x={x - 2.5}
								y="230"
								width="5"
								height="14"
								rx="1"
								fill="#3a2a1f"
							/>
							<path
								d={`M${x - 8} 245 L${x + 8} 245`}
								stroke={GOLD}
								strokeWidth="2.5"
								strokeLinecap="round"
							/>
							<path
								d={`M${x - 3} 247 L${x + 3} 247 L${x} 294 Z`}
								fill={blade}
								filter={glow}
								opacity="0.9"
							/>
						</g>
					))}
				</>
			);
	}
}
