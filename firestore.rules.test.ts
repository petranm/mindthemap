/**
 * Dirty Dozen security rule verification specification for DenkVeld Firestore.
 * Run with @firebase/rules-unit-testing against the Firebase Local Emulator Suite.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Unverified admin email spoof rejected', path: 'users/spoof_uid', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Self-assigned admin privilege escalation rejected', path: 'users/user_1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Self-role elevation on update rejected', path: 'users/user_1', op: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow ghost field on user create rejected', path: 'users/user_1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'PII blanket read on /users rejected for non-admin', path: 'users/user_2', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Project identity spoofing (mismatched ownerId) rejected', path: 'projects/proj_1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Viewer write attempt on /projects rejected', path: 'projects/proj_1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Immutable ownerId/createdAt tampering rejected', path: 'projects/proj_1', op: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Client timestamp forgery rejected', path: 'projects/proj_1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'ID poisoning (>128 chars) rejected', path: `projects/${'a'.repeat(200)}`, op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned snapshot without parent project rejected', path: 'projects/missing_proj/snapshots/latest', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Audit log tampering or non-admin list rejected', path: 'auditLogs/log_1', op: 'update', expected: 'PERMISSION_DENIED' },
] as const;
