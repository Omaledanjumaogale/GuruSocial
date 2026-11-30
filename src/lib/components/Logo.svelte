<script lang="ts">
	/**
	 * GuruSocial mark — an orbit-G: one continuous stroke forming the G, with a
	 * warm satellite for conversation and a cool one for reach, on a violet→cyan
	 * tile. It reads at 16px (favicon) and at 512px (installed app icon).
	 */
	let { size = 36, showWord = true, wordClass = '' } = $props();
	const uid = $props.id();
</script>

<span class="inline-flex items-center gap-2.5" aria-label="GuruSocial">
	<svg
		width={size}
		height={size}
		viewBox="0 0 48 48"
		fill="none"
		role="img"
		aria-hidden="true"
		class="shrink-0"
	>
		<defs>
			<linearGradient id="gs-bg-{uid}" x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
				<stop stop-color="#8B5CF6" />
				<stop offset="0.52" stop-color="#3B82F6" />
				<stop offset="1" stop-color="#06B6D4" />
			</linearGradient>
			<linearGradient id="gs-stroke-{uid}" x1="13" y1="13" x2="35" y2="35" gradientUnits="userSpaceOnUse">
				<stop stop-color="#FFFFFF" />
				<stop offset="1" stop-color="#DBEAFE" />
			</linearGradient>
			<radialGradient id="gs-sheen-{uid}" cx="0" cy="0" r="1" gradientTransform="translate(12 8) rotate(47) scale(40)">
				<stop stop-color="#FFFFFF" stop-opacity="0.34" />
				<stop offset="1" stop-color="#FFFFFF" stop-opacity="0" />
			</radialGradient>
		</defs>
		<rect width="48" height="48" rx="13" fill="url(#gs-bg-{uid})" />
		<rect width="48" height="48" rx="13" fill="url(#gs-sheen-{uid})" />
		<path
			d="M31.78 16.22A11 11 0 1 0 35 24H25.5"
			stroke="url(#gs-stroke-{uid})"
			stroke-width="5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
		<circle cx="38.6" cy="11.6" r="2.6" fill="#FDE68A" />
		<circle cx="9.4" cy="36.4" r="1.9" fill="#FFFFFF" opacity="0.86" />
	</svg>
	{#if showWord}
		<span class="font-display text-[1.06rem] font-bold tracking-[-0.02em] {wordClass}">
			Guru<span class="brand-gradient">Social</span>
		</span>
	{/if}
</span>
