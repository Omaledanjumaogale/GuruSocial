<script lang="ts">
	import Logo from '$lib/components/Logo.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import { signIn, signUp, completeOAuth, friendlyError, CONVEX_HTTP_URL, PUBLIC_APP_URL, backendMode } from '$lib/data';
	import { goto } from '$app/navigation';
	import { toast } from '$lib/stores/toast';
	import { onMount } from 'svelte';

	let mode = $state<'signin' | 'signup'>('signin');
	let email = $state('');
	let name = $state('');
	let password = $state('');
	let confirm = $state('');
	let busy = $state(false);
	let slow = $state(false);
	let error = $state('');
	let notice = $state('');
	let fieldErrors = $state<Record<string, string>>({});

	const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
	const GITHUB_CLIENT_ID = import.meta.env.VITE_GITHUB_CLIENT_ID as string | undefined;
	const oauthReady = $derived(!!CONVEX_HTTP_URL && (!!GOOGLE_CLIENT_ID || !!GITHUB_CLIENT_ID));
	const title = $derived(mode === 'signin' ? 'Welcome back' : 'Create your workspace');

	onMount(async () => {
		// OAuth callback lands here: /auth?token=...&provider=google
		const params = new URLSearchParams(location.search);
		const oauthError = params.get('oauth_error');
		if (oauthError) {
			error = `Sign-in failed: ${oauthError}`;
			history.replaceState(null, '', '/auth');
			return;
		}
		const oauthToken = params.get('token');
		if (oauthToken) {
			busy = true;
			try {
				await completeOAuth(oauthToken);
				toast(`Signed in via ${params.get('provider') ?? 'OAuth'}. Welcome!`);
				history.replaceState(null, '', '/dashboard');
				await goto('/dashboard', { replaceState: true });
			} catch (e) {
				error = friendlyError(e);
				history.replaceState(null, '', '/auth');
			} finally {
				busy = false;
			}
		}
	});

	function startOAuth(provider: 'google' | 'github') {
		const clientId = provider === 'google' ? GOOGLE_CLIENT_ID : GITHUB_CLIENT_ID;
		if (!CONVEX_HTTP_URL || !clientId) {
			toast(`Add ${provider === 'google' ? 'VITE_GOOGLE_CLIENT_ID' : 'VITE_GITHUB_CLIENT_ID'} to enable this provider.`, 'info');
			return;
		}
		const state = btoa(JSON.stringify({ a: PUBLIC_APP_URL, s: Math.random().toString(36).slice(2), p: provider }));
		const redirectUri = `${CONVEX_HTTP_URL}/oauth/${provider}/callback`;
		const url =
			provider === 'google'
				? `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('openid email profile')}&state=${encodeURIComponent(state)}&prompt=select_account`
				: `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent('read:user user:email')}&state=${encodeURIComponent(state)}`;
		location.href = url;
	}

	/**
	 * Single sign-on through the central E-WIN hub. The hub authenticates the
	 * account, then calls this deployment's signed /integrations/ewin/session
	 * endpoint and sends the browser back here with ?token=…&provider=ewin —
	 * the same landing path the OAuth providers use, handled in onMount above.
	 */
	function startEwin() {
		const here = `${location.origin}/auth`;
		location.href = `https://ewinproject.org/api/sso/start?platform=gurusocial&return=${encodeURIComponent(here)}`;
	}

	function validate(): boolean {
		const errors: Record<string, string> = {};
		if (!email.includes('@')) errors.email = 'Enter a valid email address.';
		if (password.length < 8) errors.password = 'Password must be at least 8 characters.';
		if (mode === 'signup') {
			if (!name.trim()) errors.name = 'Tell us what to call you.';
			if (confirm !== password) errors.confirm = 'Passwords do not match.';
		}
		fieldErrors = errors;
		return Object.keys(errors).length === 0;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		error = '';
		notice = '';
		if (!validate()) return;
		busy = true;
		slow = false;
		// Honest feedback on a slow network instead of a frozen button.
		const slowTimer = setTimeout(() => (slow = true), 6000);
		try {
			if (mode === 'signup') {
				await signUp(email, name, password);
				toast('Welcome to GuruSocial! Your workspace is ready.');
			} else {
				await signIn(email, password);
				toast('Welcome back.');
			}
			await goto('/dashboard', { replaceState: true });
		} catch (e) {
			error = friendlyError(e);
			if (/already exists/i.test(error)) {
				notice = 'That email is registered — switch to sign in instead.';
			}
		} finally {
			clearTimeout(slowTimer);
			slow = false;
			busy = false;
		}
	}

	function switchMode() {
		mode = mode === 'signin' ? 'signup' : 'signin';
		error = '';
		notice = '';
		fieldErrors = {};
	}
</script>

<div class="grid min-h-screen lg:grid-cols-2">
	<div class="hidden flex-col justify-between border-r border-ink-700 bg-ink-900 p-10 lg:flex">
		<a href="/" class="flex items-center gap-2.5">
			<Logo size={40} wordClass="text-lg" />
		</a>
		<div>
			<h2 class="max-w-md font-display text-display-sm font-semibold leading-[1.12] tracking-tight text-white">
				Your entire social operation, harmonized.
			</h2>
			<p class="mt-4 max-w-md text-sm leading-relaxed text-slate-400">
				Publishing, scheduling, a unified inbox, analytics, CRM, agent automations, an MCP server and a developer
				API — across 15 platforms. A new workspace opens empty and real: connect a channel and your own content, drafts and analytics appear.
			</p>
			<ul class="mt-6 space-y-2 text-sm text-slate-300">
				{#each ['One queue across every network', 'Approval flow with role-based access', 'Private messaging with the operator team', 'Installable app, offline shell'] as line}
					<li class="flex items-start gap-2"><span class="mt-0.5 text-mint-400" aria-hidden="true">✓</span>{line}</li>
				{/each}
			</ul>
		</div>
		<p class="text-xs text-slate-500">
			{backendMode === 'convex' ? 'Secure E-WIN cloud sign-in.' : 'Sign-in is unavailable: this build shipped without VITE_CONVEX_URL.'}
			Nothing is published to a real platform until you connect it.
		</p>
	</div>

	<div class="flex items-center justify-center p-6">
		<div class="w-full max-w-sm">
			<div class="mb-8 flex items-center gap-2.5 lg:hidden">
				<Logo size={40} wordClass="text-lg" />
			</div>

			<h1 class="font-display text-3xl font-semibold leading-tight tracking-tight text-white">{title}</h1>
			<p class="mt-1.5 text-sm text-slate-400">
				{mode === 'signin' ? 'Sign in to your command center.' : 'Free to start. No credit card required.'}
			</p>

			{#if oauthReady}
				<div class="mt-6 space-y-2">
					{#if GOOGLE_CLIENT_ID}
						<button type="button" class="btn btn-ghost w-full py-3" onclick={() => startOAuth('google')}>
							<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.52 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"/></svg>
							Continue with Google
						</button>
					{/if}
					{#if GITHUB_CLIENT_ID}
						<button type="button" class="btn btn-ghost w-full py-3" onclick={() => startOAuth('github')}>
							<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.07 1.83 2.81 1.3 3.5 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.11-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.65 1.66.24 2.88.12 3.18.77.84 1.23 1.91 1.23 3.22 0 4.61-2.8 5.62-5.48 5.92.43.37.81 1.1.81 2.22l-.01 3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3Z"/></svg>
							Continue with GitHub
						</button>
					{/if}
					<div class="flex items-center gap-3 py-1 text-2xs uppercase tracking-widest text-slate-600">
						<span class="h-px flex-1 bg-ink-700"></span> or email <span class="h-px flex-1 bg-ink-700"></span>
					</div>
				</div>
			{/if}

			{#if backendMode === 'convex'}
				<p class="mt-4 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-2xs leading-relaxed text-slate-500">
					Already part of the E-WIN ecosystem? Use <span class="font-semibold text-slate-300">Continue with E-WIN</span> in your
					hub account — the hub signs you in here with a one-time session, so there is no second password to remember.
				</p>
			{/if}

			<form class="mt-4 space-y-4" onsubmit={submit} novalidate>
				{#if mode === 'signup'}
					<div>
						<label class="label" for="name">Your name</label>
						<input
							class="input"
							id="name"
							bind:value={name}
							placeholder="Ada Lovelace"
							autocomplete="name"
							aria-invalid={!!fieldErrors.name}
							aria-describedby={fieldErrors.name ? 'name-error' : undefined}
						/>
						{#if fieldErrors.name}<p class="mt-1 text-xs text-rose-300" id="name-error">{fieldErrors.name}</p>{/if}
					</div>
				{/if}
				<div>
					<label class="label" for="email">Email</label>
					<input
						class="input"
						id="email"
						type="email"
						bind:value={email}
						placeholder="you@company.com"
						autocomplete="email"
						required
						aria-invalid={!!fieldErrors.email}
						aria-describedby={fieldErrors.email ? 'email-error' : undefined}
					/>
					{#if fieldErrors.email}<p class="mt-1 text-xs text-rose-300" id="email-error">{fieldErrors.email}</p>{/if}
				</div>
				<div>
					<label class="label" for="password">Password</label>
					<input
						class="input"
						id="password"
						type="password"
						bind:value={password}
						placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
						required
						autocomplete={mode === 'signup' ? 'new-password' : 'current-password'}
						aria-invalid={!!fieldErrors.password}
						aria-describedby={fieldErrors.password ? 'password-error' : undefined}
					/>
					{#if fieldErrors.password}<p class="mt-1 text-xs text-rose-300" id="password-error">{fieldErrors.password}</p>{/if}
				</div>
				{#if mode === 'signup'}
					<div>
						<label class="label" for="confirm">Confirm password</label>
						<input
							class="input"
							id="confirm"
							type="password"
							bind:value={confirm}
							autocomplete="new-password"
							aria-invalid={!!fieldErrors.confirm}
							aria-describedby={fieldErrors.confirm ? 'confirm-error' : undefined}
						/>
						{#if fieldErrors.confirm}<p class="mt-1 text-xs text-rose-300" id="confirm-error">{fieldErrors.confirm}</p>{/if}
					</div>
				{/if}

				<div aria-live="polite">
					{#if error}
						<p class="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-sm text-rose-300" role="alert">{error}</p>
					{/if}
					{#if notice}
						<p class="mt-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2.5 text-sm text-sky-300">{notice}</p>
					{/if}
				</div>

				<button class="btn btn-primary w-full py-3" disabled={busy} aria-busy={busy}>
					{busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create workspace & start'}
				</button>
				{#if slow}
					<p class="text-center text-2xs text-slate-500" aria-live="polite">
						Still connecting — a slow connection can take a few seconds. Nothing is lost; retry if it stalls.
					</p>
				{/if}
			</form>

			<div class="mt-5">
				<div class="mb-4 flex items-center gap-3 text-3xs font-bold uppercase tracking-widest text-slate-600">
					<span class="h-px flex-1 bg-ink-700"></span>or<span class="h-px flex-1 bg-ink-700"></span>
				</div>
				<button type="button" class="btn btn-ghost w-full" onclick={startEwin} disabled={backendMode !== 'convex'}>
					Continue with E-WIN
				</button>
				<p class="mt-2 text-center text-2xs leading-relaxed text-slate-500">
					One E-WIN account for GuruSocial, GuruMarketer, LinkedInPark and the whole ecosystem.
				</p>
			</div>

			<p class="mt-6 text-center text-sm text-slate-400">
				{mode === 'signin' ? 'New to GuruSocial? ' : 'Already have a workspace? '}
				<button type="button" class="font-semibold text-guru-300 hover:underline" onclick={switchMode}>
					{mode === 'signin' ? 'Create one free' : 'Sign in'}
				</button>
			</p>
			<div class="mt-4 flex justify-center gap-4 text-xs text-slate-500">
				<ThemeToggle compact />
				<a href="/" class="hover:text-slate-300">← Back to site</a>
				<a href="/console" class="hover:text-slate-300">Operator console</a>
			</div>
		</div>
	</div>
</div>
