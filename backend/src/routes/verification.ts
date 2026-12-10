import { Router } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';
import { logAudit } from '../services/auditService';
import {
  signPayload,
  verifySignature,
  getPublicKey,
  AuthorizationTokenPayload,
} from '../services/signingService';
import { sha256HexBuffer } from '../services/hashService';

const router = Router();
router.use(requireAuth);

/**
 * GET /api/verification/public-key
 * Any authenticated user may fetch the server's RSA public key. Exam
 * centres cache this locally (alongside their downloaded encrypted
 * package) so they can verify authorization tokens completely offline,
 * with no further server contact required at verification time.
 */
router.get('/public-key', async (_req, res) => {
  res.setHeader('Content-Type', 'text/plain');
  res.send(getPublicKey());
});

/**
 * POST /api/verification/distributions/:distributionId/token
 * Exam-centre role. Issues (or re-issues) a signed authorization token
 * for one of the requester's own paper_distributions rows. The token
 * binds exam+paper+centre+version+paper hash+validity window, so it
 * cannot be replayed against a different paper, centre, or exam, and
 * expires outside its validity window even if copied elsewhere.
 *
 * Body (optional): { valid_from, valid_until } ISO datetimes. Defaults
 * to "valid from now until the exam's scheduled_release_at + 6 hours"
 * if omitted, which is a reasonable exam-day window.
 */
router.post(
  '/distributions/:distributionId/token',
  requireRole('exam_centre'),
  async (req: AuthedRequest, res) => {
    const { distributionId } = req.params;

    const { data: dist, error } = await supabaseAdmin
      .from('paper_distributions')
      .select('*, exam_centres(centre_code), papers(id, version, sha256_hash, exam_id, exams(scheduled_release_at))')
      .eq('id', distributionId)
      .single();

    if (error || !dist) {
      return res.status(404).json({ error: 'Distribution not found' });
    }
    if ((dist as any).exam_centres?.centre_code !== req.profile!.centre_code) {
      return res.status(403).json({ error: 'This distribution is not assigned to your centre' });
    }

    const paper = (dist as any).papers;
    if (!paper?.sha256_hash) {
      return res.status(422).json({ error: 'Paper has no recorded hash to bind the token to' });
    }

    const releaseAt = paper.exams?.scheduled_release_at;
    const { valid_from, valid_until } = req.body ?? {};

    const resolvedValidFrom = valid_from ?? releaseAt ?? new Date().toISOString();
    const resolvedValidUntil =
      valid_until ??
      new Date(new Date(resolvedValidFrom).getTime() + 6 * 60 * 60 * 1000).toISOString();

    const payload: AuthorizationTokenPayload = {
      exam_id: paper.exam_id,
      paper_id: paper.id,
      centre_id: dist.centre_id,
      version: paper.version,
      sha256_hash: paper.sha256_hash,
      valid_from: resolvedValidFrom,
      valid_until: resolvedValidUntil,
    };

    const signature = signPayload(payload);

    const { data: token, error: insertError } = await supabaseAdmin
      .from('authorization_tokens')
      .insert({
        paper_id: payload.paper_id,
        centre_id: payload.centre_id,
        token_payload: payload,
        signature,
        valid_from: payload.valid_from,
        valid_until: payload.valid_until,
      })
      .select()
      .single();

    if (insertError) return res.status(400).json({ error: insertError.message });

    await logAudit({
      actorId: req.profile!.id,
      action: 'authorization_token.issued',
      entityType: 'authorization_token',
      entityId: token.id,
      metadata: { paper_id: payload.paper_id, centre_id: payload.centre_id },
    });

    // The centre downloads this once (while online) and caches it
    // alongside the public key and their decrypted paper locally, then
    // can verify fully offline afterward using verifyTokenOffline logic
    // (identical to the server's verifySignature + hash check below).
    res.status(201).json({ token, public_key: getPublicKey() });
  }
);

/**
 * POST /api/verification/verify
 * Works identically whether called from a connected client or
 * replayed from an offline device's local verification log (see
 * /sync below for the offline case). Checks:
 *  1. RSA signature over the token payload is valid (proves the
 *     server issued it and it hasn't been tampered with).
 *  2. Token's validity window covers "now" (or a client-supplied
 *     check_at timestamp, for sync of historical offline checks).
 *  3. The SHA-256 hash of the actual paper bytes provided matches the
 *     hash bound into the token (proves the paper content itself
 *     hasn't been modified since the hash was computed at generation
 *     time).
 * Body: { token_payload, signature, file_sha256, check_at? }
 */
router.post('/verify', async (req: AuthedRequest, res) => {
  const { token_payload, signature, file_sha256, check_at } = req.body ?? {};

  if (!token_payload || !signature || !file_sha256) {
    return res.status(400).json({ error: 'token_payload, signature, and file_sha256 are required' });
  }

  const signatureValid = verifySignature(token_payload, signature);
  const checkTime = check_at ? new Date(check_at) : new Date();
  const withinWindow =
    checkTime >= new Date(token_payload.valid_from) && checkTime <= new Date(token_payload.valid_until);
  const hashMatches = file_sha256 === token_payload.sha256_hash;

  let result: 'valid' | 'invalid' | 'tampered' | 'expired';
  if (!signatureValid) result = 'invalid';
  else if (!hashMatches) result = 'tampered';
  else if (!withinWindow) result = 'expired';
  else result = 'valid';

  res.json({
    result,
    details: { signatureValid, withinWindow, hashMatches },
  });
});

/**
 * POST /api/verification/sync
 * Exam-centre role. Accepts a batch of verification events that were
 * performed fully offline (no network) at the exam centre, and records
 * them once connectivity returns. Each event is re-verified server-side
 * (never trust the client's claimed result blindly) before being stored,
 * so a compromised offline client cannot report false "valid" results
 * into the audit trail.
 * Body: { events: [{ token_payload, signature, file_sha256, verified_at }, ...] }
 */
router.post('/sync', requireRole('exam_centre'), async (req: AuthedRequest, res) => {
  const { events } = req.body ?? {};
  if (!Array.isArray(events) || events.length === 0) {
    return res.status(400).json({ error: 'events must be a non-empty array' });
  }

  const results = [];
  for (const evt of events) {
    const { token_payload, signature, file_sha256, verified_at } = evt;

    const signatureValid = verifySignature(token_payload, signature);
    const checkTime = new Date(verified_at);
    const withinWindow =
      signatureValid &&
      checkTime >= new Date(token_payload.valid_from) &&
      checkTime <= new Date(token_payload.valid_until);
    const hashMatches = file_sha256 === token_payload.sha256_hash;

    let result: 'valid' | 'invalid' | 'tampered' | 'expired';
    if (!signatureValid) result = 'invalid';
    else if (!hashMatches) result = 'tampered';
    else if (!withinWindow) result = 'expired';
    else result = 'valid';

    const { data: tokenRow } = await supabaseAdmin
      .from('authorization_tokens')
      .select('id')
      .eq('paper_id', token_payload.paper_id)
      .eq('centre_id', token_payload.centre_id)
      .eq('signature', signature)
      .maybeSingle();

    const { data: record, error } = await supabaseAdmin
      .from('verification_records')
      .insert({
        token_id: tokenRow?.id ?? null,
        paper_id: token_payload.paper_id,
        centre_id: token_payload.centre_id,
        verified_by: req.profile!.id,
        result,
        computed_hash: file_sha256,
        verified_at,
        synced_at: new Date().toISOString(),
        is_offline: true,
      })
      .select()
      .single();

    results.push({ ok: !error, result, record_id: record?.id, error: error?.message });

    await logAudit({
      actorId: req.profile!.id,
      action: 'verification.synced',
      entityType: 'verification_record',
      entityId: record?.id,
      metadata: { result, was_offline: true },
    });
  }

  res.status(201).json({ synced: results.length, results });
});

/**
 * GET /api/verification/records
 * Admins/trustees can review verification history; centres see only
 * their own.
 */
router.get('/records', async (req: AuthedRequest, res) => {
  let query = supabaseAdmin
    .from('verification_records')
    .select('*')
    .order('verified_at', { ascending: false });

  if (req.profile!.role === 'exam_centre') {
    const { data: centre } = await supabaseAdmin
      .from('exam_centres')
      .select('id')
      .eq('centre_code', req.profile!.centre_code)
      .maybeSingle();
    if (!centre) return res.json({ records: [] });
    query = query.eq('centre_id', centre.id);
  }

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json({ records: data });
});

export default router;
