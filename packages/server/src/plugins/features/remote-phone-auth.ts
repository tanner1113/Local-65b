import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';

/**
 * Mount point for the remote-phone-auth worker.
 *
 * Add Fastify hooks here for session cookies, role checks, and audit logging.
 * Persist auth settings through ctx.settings.remote / ctx.storedSettings.remote
 * and ctx.updateSettings({ remote }).
 *
 * Replace the core placeholder password hash in settings-store writes if needed;
 * stored hashes currently live on ctx.storedSettings.remote.officerPasswordHash
 * and stewardPasswordHash.
 *
 * Suggested route prefixes:
 * - /api/auth
 * - /api/pair
 * - /api/remote
 * - /scan  (mobile camera UI is served by the client)
 */
export async function registerRemotePhoneAuth(app: FastifyInstance, ctx: AppContext): Promise<void> {
  void app;
  void ctx;
}
