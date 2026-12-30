// Staging-only entrypoint. The MCP route is a read-only identity probe: it has
// no R2 binding, no import of document tools and no ability to read/write files.
import { handleProbe } from '../mcp/probe.mjs';
import handler from 'vinext/server/fetch-handler';
import { runWithConnectorBinding } from '../lib/connector-context';
import type { ConnectorBinding } from '../lib/connector-contract.mjs';

export default {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    if (new URL(request.url).pathname === '/mcp') return handleProbe(request, { secret:(env as Cloudflare.Env & { HWP_PROBE_SECRET?: string }).HWP_PROBE_SECRET });
    let binding = ctx.props?.CONNECTORS;
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() { return Date.now() >= expiresAt ? { status:'request_context_expired' } : (preview.getContext?.() ?? { status:'binding_unavailable' }); },
        async invoke(connectorId, actionName, args) { return Date.now() >= expiresAt ? { status:'request_context_expired', message:'This request has expired. Please try again.' } : preview.invoke(connectorId, actionName, args); },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
};
