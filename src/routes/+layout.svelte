<script lang="ts">
	import '../app.css';
	import { restoreSession } from '$lib/data';
	import { afterNavigate } from '$app/navigation';
	import { onMount } from 'svelte';

	let { children } = $props();

	/**
	 * One title per surface. The shell ships a static title for first paint and
	 * crawlers; this keeps the tab accurate as the operator moves around.
	 */
	const TITLES: Record<string, string> = {
		'/': 'GuruSocial — Social Command Center',
		'/auth': 'Sign in · GuruSocial',
		'/pricing': 'Pricing · GuruSocial',
		'/docs': 'API & MCP docs · GuruSocial',
		'/console': 'Operator console · GuruSocial',
		'/dashboard': 'Dashboard · GuruSocial',
		'/dashboard/analytics': 'Analytics · GuruSocial',
		'/dashboard/composer': 'Composer · GuruSocial',
		'/dashboard/ecosystem': 'Ecosystem & wallet · GuruSocial',
		'/dashboard/inbox': 'Unified inbox · GuruSocial',
		'/dashboard/calendar': 'Calendar · GuruSocial',
		'/dashboard/campaigns': 'Campaigns · GuruSocial',
		'/dashboard/listening': 'Listening · GuruSocial',
		'/dashboard/reports': 'Reports · GuruSocial'
	};
	const titleFor = (pathname: string) => {
		if (TITLES[pathname]) return TITLES[pathname];
		const segment = pathname.split('/').filter(Boolean).at(-1);
		if (!segment) return TITLES['/'];
		const label = segment.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
		return pathname.startsWith('/dashboard') ? label + ' · GuruSocial' : TITLES['/'];
	};
	const applyTitle = (pathname: string) => {
		const next = titleFor(pathname);
		if (document.title !== next) document.title = next;
	};
	afterNavigate(({ to }) => {
		if (to) applyTitle(to.url.pathname);
	});

	onMount(() => {
		applyTitle(location.pathname);

		// Never block rendering on session restoration: children render
		// immediately, and the guard in dashboard/+layout.svelte waits for the
		// `ready` flag instead of flashing or redirecting on a stale read.
		restoreSession().catch(() => {});

		if ('serviceWorker' in navigator && import.meta.env.PROD) {
			navigator.serviceWorker
				.register('/sw.js')
				.then((registration) => {
					registration.addEventListener('updatefound', () => {
						const worker = registration.installing;
						if (!worker) return;
						worker.addEventListener('statechange', () => {
							if (worker.state === 'installed' && navigator.serviceWorker.controller) {
								worker.postMessage({ type: 'GS_SKIP_WAITING' });
							}
						});
					});
				})
				.catch(() => {});
		}
	});
</script>

{@render children()}
