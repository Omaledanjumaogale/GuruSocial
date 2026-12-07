import { v } from 'convex/values';
import { mutationGeneric as mutation } from 'convex/server';
import { requireUser } from './lib';

/**
 * Workspace initialisation — creates the records a new account genuinely needs
 * and nothing else.
 *
 * Earlier revisions of this module wrote a "starter dataset": nine connected
 * profiles with invented handles, a month of sample posts, fabricated analytics,
 * inbox threads and a CRM pipeline. That is gone. A new workspace is empty
 * because the workspace is empty: the first post a person sees is one they
 * wrote, and the first follower count is one a real channel reported.
 *
 * What remains is configuration, which has a correct default and invents no
 * facts: the workspace row, the owner membership, and the weekly posting slots
 * the scheduler reads before it has any history to learn from. Idempotent, so
 * sign-up and the dashboard's first load can both call it.
 */
export const initWorkspace = mutation({
	args: { token: v.string() },
	returns: v.null(),
	handler: async (ctx, { token }) => {
		const user = await requireUser(ctx, token);

		const owned = await ctx.db
			.query('workspaces')
			.withIndex('by_owner', (q) => q.eq('ownerId', user._id))
			.first();

		if (!owned) {
			const workspaceId = await ctx.db.insert('workspaces', {
				name: `${user.name}'s workspace`,
				ownerId: user._id,
				plan: user.plan,
				createdAt: Date.now()
			});
			await ctx.db.insert('members', { workspaceId, userId: user._id, role: 'owner' });
		}

		const existingSlots = await ctx.db
			.query('queueSlots')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.first();
		if (existingSlots) return null;

		// A default weekly cadence: weekday mornings and early evenings. These are
		// settings the user edits, not measurements we claim to have made.
		const slots = [
			{ dayOfWeek: 1, timeOfDay: '09:00' },
			{ dayOfWeek: 3, timeOfDay: '13:00' },
			{ dayOfWeek: 5, timeOfDay: '17:00' }
		];
		for (const slot of slots) {
			await ctx.db.insert('queueSlots', {
				userId: user._id,
				platform: 'all',
				dayOfWeek: slot.dayOfWeek,
				timeOfDay: slot.timeOfDay,
				active: true
			});
		}

		await ctx.db.insert('auditLog', {
			userId: user._id,
			actor: 'system',
			action: 'workspace.created',
			target: 'workspace',
			detail: 'Workspace initialised with default weekly posting slots',
			createdAt: Date.now()
		});
		return null;
	}
});
