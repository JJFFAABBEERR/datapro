/**
 * Adversarial verification test matrix for DataPro Analytics Coach Firestore Rules.
 * Covers the Dirty Dozen payloads defined in security_spec.md.
 */

export const DIRTY_DOZEN_CASES = [
  { name: '01_unauthenticated_read', path: '/users/u1/matches/m1', op: 'get', auth: null, expected: 'PERMISSION_DENIED' },
  { name: '02_unverified_email_write', path: '/users/u1', op: 'create', auth: { uid: 'u1', token: { email_verified: false } }, expected: 'PERMISSION_DENIED' },
  { name: '03_cross_user_pii_read', path: '/users/u1', op: 'get', auth: { uid: 'u2', token: { email_verified: true } }, expected: 'PERMISSION_DENIED' },
  { name: '04_cross_user_match_write', path: '/users/u1/matches/m1', op: 'create', auth: { uid: 'u2', token: { email_verified: true } }, expected: 'PERMISSION_DENIED' },
  { name: '05_identity_spoofing_owner', path: '/users/u1/matches/m1', op: 'create', auth: { uid: 'u1', token: { email_verified: true } }, payloadOverride: { ownerId: 'u2' }, expected: 'PERMISSION_DENIED' },
  { name: '06_shadow_ghost_field', path: '/users/u1/matches/m1', op: 'create', auth: { uid: 'u1', token: { email_verified: true } }, payloadOverride: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: '07_orphaned_match_write', path: '/users/u1/matches/m1', op: 'create', auth: { uid: 'u1', token: { email_verified: true } }, missingParent: '/users/u1', expected: 'PERMISSION_DENIED' },
  { name: '08_path_id_poisoning', path: '/users/u1/matches/bad$id..', op: 'create', auth: { uid: 'u1', token: { email_verified: true } }, expected: 'PERMISSION_DENIED' },
  { name: '09_oversized_observaciones', path: '/users/u1/matches/m1', op: 'update', auth: { uid: 'u1', token: { email_verified: true } }, payloadOverride: { observaciones: 'x'.repeat(5000) }, expected: 'PERMISSION_DENIED' },
  { name: '10_immutable_created_at_mutation', path: '/users/u1/matches/m1', op: 'update', auth: { uid: 'u1', token: { email_verified: true } }, payloadOverride: { createdAt: '1999-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: '11_forged_client_timestamp', path: '/users/u1/matches/m1', op: 'create', auth: { uid: 'u1', token: { email_verified: true } }, payloadOverride: { updatedAt: '1999-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: '12_oversized_media_payload', path: '/users/u1/matches/m1/media/img1', op: 'create', auth: { uid: 'u1', token: { email_verified: true } }, payloadOverride: { dataUrl: 'a'.repeat(300000) }, expected: 'PERMISSION_DENIED' },
];
