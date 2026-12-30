/**
 * Read-only owner-managed approval lookup. A migration must create this table;
 * requests never create schema or grant access. Caller IDs are Site-scoped and
 * must come from a verified Sites gateway. Administration is deliberately out
 * of scope until owner authentication and membership management are verified.
 */
export function createD1Approver(db) {
 if(!db || typeof db.prepare!=='function')throw Error('Approval database required');
 return async function authorizeUser(userId) {
  if(typeof userId!=='string'||userId.length<1||userId.length>512)return false;
  const row=await db.prepare('SELECT approved FROM document_access_approvals WHERE user_id = ? LIMIT 1').bind(userId).first();
  return row?.approved===1;
 };
}

/** Fail closed if the deployment has no approval service or it fails. */
export async function isApproved(ctx, userId) {
 if(typeof ctx?.authorizeUser!=='function')return false;
 try{return (await ctx.authorizeUser(userId))===true}catch{return false}
}
