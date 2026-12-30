// Illustrative additions to the Sites Vinext starter's worker/index.ts.
// Copy mcp/remote.mjs, engine/rhwp.mjs and the reconstructed WASM into the
// project; preserve the starter's existing connector-context handling.
import { handleMcp } from '../mcp/remote.mjs';
import { createD1Approver } from '../mcp/approval.mjs';
import initRhwp, { HwpDocument } from '../engine/rhwp.mjs';
import rhwpModule from '../engine/rhwp_bg.wasm';

let enginePromise: Promise<{HwpDocument: typeof HwpDocument}> | undefined;
function getEngine() {
  return enginePromise ??= initRhwp({module_or_path: rhwpModule})
    .then(() => ({ HwpDocument }))
    .catch(error => { enginePromise = undefined; throw error; });
}

// Before enabling either route, prove that the actual Sites gateway removes
// client-supplied identity headers and provides authenticated identities on
// both browser and MCP requests. This example does not authenticate them.
// Create the approval table by migration and provide an owner-only approval
// interface. Set allowedOrigins from trusted deployment configuration, never
// from Host, forwarded headers, or the request's Origin.
// Inside the starter's worker.fetch(request, env, ctx), before its normal handler:
// if (new URL(request.url).pathname === '/mcp') {
//   return handleMcp(request, { bucket: env.DOCUMENTS, getEngine,
//     authorizeUser: createD1Approver(env.DB), allowedOrigins: verifiedOrigins });
// }
// The browser document handler must use the same approval callback and an
// independently verified identity supplied as ctx.identity. Do not forward a
// raw client-supplied identity header or derive it from URL, cookies, or body.
