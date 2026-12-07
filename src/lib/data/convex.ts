/**
 * Convex provider — the only data path. Talks to a deployed Convex backend
 * (set VITE_CONVEX_URL, then run `npx convex deploy`). Function names mirror
 * the `convex/` modules exactly.
 */
import { ConvexHttpClient } from 'convex/browser';
import { anyApi } from 'convex/server';
import type { DataProvider } from '../types';

const api = anyApi;

/**
 * Every backend call is bounded. Without a deadline a stalled request leaves the
 * sign-in button reading "Working…" forever — the reported "not responsive"
 * symptom — because the promise never settles.
 */
const CALL_TIMEOUT_MS = 20_000;

function withTimeout<T>(promise: Promise<T>, action: string): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() =>
				reject(
					new Error(
						`The server timed out while trying to ${action}. Check your connection and try again.`
					)
				),
			CALL_TIMEOUT_MS
		);
	});
	return Promise.race([promise, deadline]).finally(() => {
		if (timer) clearTimeout(timer);
	}) as Promise<T>;
}

export function createConvexProvider(url: string): DataProvider {
	const client = new ConvexHttpClient(url);

	/**
	 * Convex deliberately hides backend exception text in production. When the
	 * deployment itself is unavailable (plan limit, outage, cold-start failure)
	 * every call fails with an opaque "Server Error [Request ID: …]"; showing that
	 * to someone trying to sign in is both alarming and useless. Infrastructure
	 * failures get one calm, actionable sentence; application errors pass through.
	 */
	const INFRASTRUCTURE_FAILURE =
		/Server Error|Request ID|exceeded the free plan|deployments have been disabled|Failed to fetch|NetworkError|load failed/i;

	const friendlyMessage = (message: string): string => {
		if (!INFRASTRUCTURE_FAILURE.test(message)) return message;
		return "GuruSocial's cloud backend is temporarily unavailable. Nothing you entered was lost — retry in a moment. If this keeps happening, contact support with the time you saw it.";
	};

	const wrap = async <T>(fn: () => Promise<T>): Promise<T> => {
		try {
			return await fn();
		} catch (e: any) {
			const raw = String(e?.message ?? e).replace(/^Error: /, '').trim();
			throw new Error(friendlyMessage(raw));
		}
	};

	const call = <T>(fn: () => Promise<T>, action: string): Promise<T> =>
		wrap(() => withTimeout(fn(), action));

	/**
	 * Auth outcomes arrive as values rather than exceptions because production
	 * Convex redacts thrown messages. Without this, "wrong password" and "email
	 * already exists" reached the user as an opaque request-id server error.
	 */
	type AuthResult =
		| { ok: true; token: string; userId: string; user: unknown }
		| { ok: false; error: string };
	const unwrapAuth = (res: AuthResult) => {
		if (!res.ok) throw new Error(res.error);
		return { token: res.token, userId: res.userId, user: res.user as any };
	};

	/**
	 * Function-shape tolerance for staggered deploys: a new frontend can be live
	 * for a few minutes before the backend deployment lands, and Convex does not
	 * always say *why* a call failed (a missing function can surface as an opaque
	 * "Server Error" with only a request id). So the alternate call shape is
	 * attempted whenever the first fails; if both fail, the original error is the
	 * one the user sees.
	 */
	const callOr = async <T>(
		primary: () => Promise<T>,
		fallback: () => Promise<T>,
		action: string
	): Promise<T> => {
		try {
			return await call(primary, action);
		} catch (original) {
			try {
				return await fallback();
			} catch {
				throw original;
			}
		}
	};

	return {
		auth: {
			signUp: async (email, name, password) => {
				const res = (await call(
					() => client.mutation(api.auth.signUp, { email, name, password }),
					'create your workspace'
				)) as unknown as AuthResult;
				return unwrapAuth(res);
			},
			signIn: async (email, password) => {
				const res = (await call(
					() => client.mutation(api.auth.signIn, { email, password }),
					'sign you in'
				)) as unknown as AuthResult;
				return unwrapAuth(res);
			},
			signOut: (token) => call(() => client.mutation(api.auth.signOut, { token }), 'sign you out'),
			me: (token) =>
				callOr(
					() => client.query(api.auth.me, { token }),
					() => client.mutation(api.auth.me, { token }),
					'restore your session'
				),
			updateProfile: (token, patch) => wrap(() => client.mutation(api.auth.updateProfile, { token, ...patch })),
			changePassword: (token, current, next) => wrap(() => client.mutation(api.auth.changePassword, { token, current, next })),
			initWorkspace: (token) => wrap(() => client.mutation(api.seed.initWorkspace, { token }))
		},
		profiles: {
			list: (token) => wrap(() => client.query(api.profiles.list, { token })),
			connect: (token, platform, mode, credential, handle, displayName) =>
				wrap(() => client.mutation(api.profiles.connect, { token, platform, mode, credential, handle, displayName })),
			disconnect: (token, profileId) => wrap(() => client.mutation(api.profiles.disconnect, { token, profileId }))
		},
		posts: {
			create: (token, post) =>
				wrap(() =>
					client.mutation(api.posts.create, {
						token, content: post.content, platforms: post.platforms,
						scheduledAt: post.scheduledAt ?? undefined, mediaUrls: post.mediaUrls,
						mediaType: post.mediaType ?? undefined, firstComment: post.firstComment ?? undefined,
						hashtags: post.hashtags, draft: post.draft, pendingApproval: post.pendingApproval,
						campaignId: post.campaignId ?? undefined, tags: post.tags, generatedBy: post.generatedBy
					})
				),
			update: (token, postId, patch) => wrap(() => client.mutation(api.posts.update, { token, postId, ...patch })),
			approve: (token, postId, approve, note) => wrap(() => client.mutation(api.posts.approve, { token, postId, approve, note })),
			remove: (token, postId, deleteOnPlatform) => wrap(() => client.mutation(api.posts.remove, { token, postId, deleteOnPlatform })),
			list: (token, filters) => wrap(() => client.query(api.posts.list, { token, ...filters })),
			get: (token, postId) => wrap(() => client.query(api.posts.get, { token, postId })),
			nextFreeSlot: (token) => wrap(() => client.query(api.posts.nextFreeSlot, { token })),
			queueSlots: (token) => wrap(() => client.query(api.posts.listQueueSlots, { token })),
			upsertQueueSlot: (token, platform, dayOfWeek, timeOfDay, active) =>
				wrap(() => client.mutation(api.posts.upsertQueueSlot, { token, platform, dayOfWeek, timeOfDay, active }))
		},
		analytics: {
			overview: (token, days) => wrap(() => client.query(api.analytics.overview, { token, days })),
			topPosts: (token, metric, limit) => wrap(() => client.query(api.analytics.topPosts, { token, metric: metric as any, limit })),
			audience: (token) => wrap(() => client.query(api.analytics.audience, { token })),
			competitors: (token) => wrap(() => client.query(api.analytics.competitors, { token })),
			addCompetitor: (token, c) => wrap(() => client.mutation(api.analytics.addCompetitor, { token, ...c })),
			removeCompetitor: (token, id) => wrap(() => client.mutation(api.analytics.removeCompetitor, { token, id }))
		},
		inbox: {
			list: (token, filters) => wrap(() => client.query(api.inbox.list, { token, ...filters })),
			mark: (token, id, status) => wrap(() => client.mutation(api.inbox.mark, { token, id, status: status as any })),
			reply: (token, id, message) => wrap(() => client.mutation(api.inbox.reply, { token, id, message })),
			toContact: (token, id) => wrap(() => client.mutation(api.inbox.toContact, { token, id }))
		},
		automations: {
			list: (token) => wrap(() => client.query(api.automations.list, { token })),
			create: (token, a) =>
				wrap(() =>
					client.mutation(api.automations.create, {
						token, name: a.name, kind: a.kind as any, platforms: a.platforms,
						triggerType: a.triggerType, keywords: a.keywords, minSentiment: undefined,
						responseTemplate: a.responseTemplate, usesAi: a.usesAi, enabled: a.enabled
					})
				),
			toggle: (token, id, enabled) => wrap(() => client.mutation(api.automations.toggle, { token, id, enabled })),
			remove: (token, id) => wrap(() => client.mutation(api.automations.remove, { token, id })),
			run: (token, automationId, inboxItemId) => wrap(() => client.mutation(api.automations.run, { token, automationId, inboxItemId })),
			agentRuns: (token, limit) => wrap(() => client.query(api.automations.agentRuns, { token, limit }))
		},
		crm: {
			contacts: (token, stage) => wrap(() => client.query(api.crm.list, { token, stage })),
			upsertContact: (token, c) =>
				wrap(() =>
					client.mutation(api.crm.upsert, {
						token, name: c.name, handle: c.handle, platform: c.platform,
						stage: c.stage as any, value: c.value, notes: c.notes
					})
				),
			moveStage: (token, id, stage) => wrap(() => client.mutation(api.crm.moveStage, { token, id, stage: stage as any })),
			removeContact: (token, id) => wrap(() => client.mutation(api.crm.remove, { token, id })),
			campaigns: (token) => wrap(() => client.query(api.crm.campaigns, { token })),
			createCampaign: (token, c) => wrap(() => client.mutation(api.crm.createCampaign, { token, ...c })),
			brandKits: (token) => wrap(() => client.query(api.crm.brandKits, { token })),
			upsertBrandKit: (token, k) => wrap(() => client.mutation(api.crm.upsertBrandKit, { token, ...k })),
			visualTemplates: (token) => wrap(() => client.query(api.crm.visualTemplates, { token })),
			seedVisualTemplates: (token) => wrap(() => client.mutation(api.crm.seedVisualTemplates, { token }))
		},
		keys: {
			listKeys: (token) => wrap(() => client.query(api.keys.listKeys, { token })),
			createKey: (token, name, scopes, mode) => wrap(() => client.mutation(api.keys.createKey, { token, name, scopes, mode })),
			revokeKey: (token, id) => wrap(() => client.mutation(api.keys.revokeKey, { token, id })),
			webhooks: (token) => wrap(() => client.query(api.keys.webhooks, { token })),
			addWebhook: (token, url, events) => wrap(() => client.mutation(api.keys.addWebhook, { token, url, events })),
			removeWebhook: (token, id) => wrap(() => client.mutation(api.keys.removeWebhook, { token, id })),
			logs: (token, limit) => wrap(() => client.query(api.keys.logs, { token, limit })),
			auditTrail: (token, limit) => wrap(() => client.query(api.keys.auditTrail, { token, limit }))
		},
		ewin: {
			issueCode: (token) => call(() => client.mutation(api.ewin.issueCode, { token }), 'generate a hub code'),
			status: (token) =>
				callOr(
					() => client.query(api.ewin.status, { token }),
					// Only used when the deployed backend predates this query.
					async () => ({
						linked: false,
						hubUserId: null,
						hubEmail: null,
						linkedAt: null,
						lastReportAt: null,
						syncedAt: null,
						history: []
					}),
					'read the hub connection'
				),
			disconnect: (token) => call(() => client.mutation(api.ewin.disconnect, { token }), 'disconnect the hub')
		},
		ai: {
			generate: (token, req) => wrap(() => client.action(api.ai.generate, { token, topic: req.topic, sourceText: req.sourceText ?? undefined, platforms: req.platforms }))
		},
		media: {
			presignUpload: (token, fileName, contentType) => wrap(() => client.action(api.media.presignUpload, { token, fileName, contentType })),
			registerAsset: (token, a) => wrap(() => client.mutation(api.workspaceExtra.register, { token, ...a })),
			listAssets: (token) => wrap(() => client.query(api.workspaceExtra.list, { token })),
			removeAsset: (token, id) => wrap(() => client.mutation(api.workspaceExtra.remove, { token, assetId: id })),
			approvals: (token) => wrap(() => client.query(api.workspaceExtra.pendingApprovals, { token })),
			decideApproval: (token, postId, decision, note) => wrap(() => client.mutation(api.workspaceExtra.decideApproval, { token, postId, decision, note })),
			listening: (token) => wrap(() => client.query(api.workspaceExtra.listKeywords, { token })),
			addKeyword: (token, keyword, platforms) => wrap(() => client.mutation(api.workspaceExtra.addKeyword, { token, keyword, platforms })),
			removeKeyword: (token, id) => wrap(() => client.mutation(api.workspaceExtra.removeKeyword, { token, keywordId: id }))
		},
		billing: {
		preflight: (token, actionKey, target) => wrap(() => client.mutation(api.billing.preflight, { token, actionKey, target })),
		hold: (token, refId) => wrap(() => client.mutation(api.billing.hold, { token, refId })),
		release: (token, refId, resultId) => wrap(() => client.mutation(api.billing.release, { token, refId, resultId })),
		refund: (token, refId) => wrap(() => client.mutation(api.billing.refund, { token, refId })),
		liveBalance: (token) => wrap(() => client.action(api.billing.liveBalance, { token })),
		heartbeat: (token) => wrap(() => client.action(api.billing.heartbeat, { token }))
	},
	harvest: {
			list: (token) => wrap(() => client.query(api.harvest.list, { token })),
			create: (token, j) => wrap(() => client.mutation(api.harvest.create, { token, ...j } as any)),
			updateStatus: (token, id, status, patch) => wrap(() => client.mutation(api.harvest.updateStatus, { token, id, status: status as any, ...patch })),
			remove: (token, id) => wrap(() => client.mutation(api.harvest.remove, { token, id }))
		},
		messaging: {
			conversations: (token) => wrap(() => client.query(api.messaging.conversations, { token })),
			messages: (token, conversationId) => wrap(() => client.query(api.messaging.messages, { token, conversationId })),
			send: (token, conversationId, body) => wrap(() => client.mutation(api.messaging.send, { token, conversationId, body })),
			start: (token, subject, body) => wrap(() => client.mutation(api.messaging.start, { token, subject, body })),
			unreadCount: (token) => wrap(() => client.query(api.messaging.unreadCount, { token })),
			markRead: (token, conversationId) => wrap(() => client.mutation(api.messaging.markRead, { token, conversationId }))
		},
		workforce: {
			delegate: (token, agentId, message, conversationId) =>
				wrap(() => client.action(api.gurubot.delegate, { token, agentId, message, conversationId }))
		},
		notifications: {
			list: (token, limit) => wrap(() => client.query(api.notifications.list, { token, limit })),
			unreadCount: (token) => wrap(() => client.query(api.notifications.unreadCount, { token })),
			markRead: (token, id) => wrap(() => client.mutation(api.notifications.markRead, { token, id })),
			markAllRead: (token) => wrap(() => client.mutation(api.notifications.markAllRead, { token })),
			preferences: (token) => wrap(() => client.query(api.notifications.preferences, { token })),
			savePreferences: (token, prefs) =>
				wrap(() => client.mutation(api.notifications.savePreferences, { token, ...prefs }))
		}
	};
}
