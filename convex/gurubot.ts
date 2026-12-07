"use node";
import { v } from 'convex/values';
import { actionGeneric as action, internalActionGeneric as internalAction } from 'convex/server';
import { anyApi } from 'convex/server';

const api = anyApi;

/**
 * GuruBot Workforce bridge — GuruSocial side.
 *
 * The founder drives the GuruBot Workspace OS from the central E-WIN console,
 * which relays each instruction to gurubot.ewinproject.org. This module is the
 * platform end of the same workforce loop: a workspace owner can hand GuruSocial
 * work (a campaign, a content pipeline, an inbox triage) to a GuruBot agent and
 * read the agent's answer back inside GuruSocial's own Agents workspace.
 *
 * Contract (identical on both ends):
 *   POST {GURUBOT_CONSOLE_URL}/api/agent-console
 *   headers: authorization: Bearer {GURUBOT_CONSOLE_TOKEN}
 *            x-ewin-timestamp (ms), x-ewin-signature = hex HMAC-SHA256(timestamp + '.' + rawBody, EWIN_GURUSOCAL_SYNC_SECRET)
 *   body:    {action:'message', message, agentId, platformId:'gurusocial', conversationId}
 *   reply:   {ok, data:{thread:[{role,text,simulated?}]}, error?}
 *
 * When the console token is absent the action fails with a message that names
 * the missing variable — it never invents a reply.
 */

const DEFAULT_URL = 'https://gurubot.ewinproject.org';
const PLATFORM_ID = 'gurusocial';
const RELAY_TIMEOUT_MS = 45_000;

function consoleConfig(): { url: string; token: string } {
	const token = process.env.GURUBOT_CONSOLE_TOKEN;
	if (!token) throw new Error('The GuruBot workforce console is not connected yet (GURUBOT_CONSOLE_TOKEN is missing on this deployment).');
	const url = (process.env.GURUBOT_CONSOLE_URL || DEFAULT_URL).replace(/\/$/, '');
	return { url, token };
}

async function hmac(secret: string, message: string): Promise<string> {
	const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	const bytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
	return Array.from(new Uint8Array(bytes)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

interface ConsoleThreadMessage { role?: string; text?: string; simulated?: boolean }

/** Relay a founder instruction and return the agent's answer. */
const relay = internalAction({
	args: {
		message: v.string(),
		agentId: v.string(),
		conversationId: v.string()
	},
	returns: v.object({ reply: v.string(), simulated: v.boolean(), agents: v.array(v.object({ agentId: v.string(), text: v.string() })) }),
	handler: async (_ctx, { message, agentId, conversationId }) => {
		const text = message.trim();
		if (!text) throw new Error('Write the instruction you want the GuruBot agent to act on.');
		const { url, token } = consoleConfig();
		const rawBody = JSON.stringify({ action: 'message', message: text, agentId, platformId: PLATFORM_ID, conversationId });
		const timestamp = String(Date.now());
		const headers: Record<string, string> = {
			'content-type': 'application/json',
			authorization: `Bearer ${token}`,
			'x-ewin-timestamp': timestamp
		};
		const secret = process.env.EWIN_GURUSOCAL_SYNC_SECRET;
		if (secret) headers['x-ewin-signature'] = await hmac(secret, timestamp + '.' + rawBody);
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), RELAY_TIMEOUT_MS);
		let res: Response;
		try {
			res = await fetch(`${url}/api/agent-console`, { method: 'POST', headers, body: rawBody, signal: controller.signal });
		} catch (e: any) {
			throw new Error(`The GuruBot console did not answer (${String(e?.message ?? e)}). Nothing was sent to your agents.`);
		} finally {
			clearTimeout(timer);
		}
		const payload = (await res.json().catch(() => null)) as
			| { ok?: boolean; data?: { thread?: ConsoleThreadMessage[]; simulated?: boolean }; error?: string }
			| null;
		if (!res.ok || !payload?.ok) {
			throw new Error(payload?.error || `The GuruBot console rejected the request (${res.status}).`);
		}
		const agents = (payload.data?.thread ?? [])
			.filter((m) => m.role === 'agent' && typeof m.text === 'string')
			.map((m) => ({ agentId, text: String(m.text) }));
		return {
			reply: agents.length ? agents[agents.length - 1].text : 'The agent accepted the instruction and has not replied yet.',
			simulated: Boolean(payload.data?.simulated),
			agents
		};
	}
});

/**
 * Workspace-facing entry point. The session token authorises the call, so a
 * stranger cannot drive this deployment's GuruBot workforce.
 */
export const delegate = action({
	args: { token: v.string(), agentId: v.string(), message: v.string(), conversationId: v.string() },
	returns: v.object({ reply: v.string(), simulated: v.boolean() }),
	handler: async (ctx, { token, agentId, message, conversationId }) => {
		const session = await ctx.runQuery(api.authInternal.byToken, { token });
		if (!session) throw new Error('Your session has expired. Sign in again to reach GuruBot.');
		const result = await ctx.runAction(api.gurubot.relay, {
			agentId,
			message,
			conversationId: `${conversationId}:${session.userId}`
		});
		return { reply: result.reply, simulated: result.simulated };
	}
});
