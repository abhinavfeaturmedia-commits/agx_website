// ============================================================================
// AGX DocuSeal-Inspired Agreements & Client E-Signature E2E Verification Suite
// Spawns server.js against live MySQL with isolated prefixed records and full cleanup.
// ============================================================================
import 'dotenv/config';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import db, { query, execute, checkDbConnection } from '../server/db.js';
import { hashPassword } from '../server/security.js';
import { ensureSchemaIntegrity } from '../server/schemaMigration.js';
import { ensureDefaultAgreementTemplates } from '../server/agreementSigning.js';

const TEST_PORT = 5211;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return await res.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not start within ${timeoutMs}ms`);
}

async function runTests() {
  console.log('\n======================================================================');
  console.log('✍️  RUNNING AGX AGREEMENTS & CLIENT SIGNING E2E TEST SUITE');
  console.log('======================================================================\n');

  const dbHealth = await checkDbConnection();
  if (!dbHealth.connected) {
    throw new Error(`MySQL connection failed: ${dbHealth.error || 'unreachable'}`);
  }
  await ensureSchemaIntegrity({ query, execute });
  await ensureDefaultAgreementTemplates({ query, execute });

  let passed = 0;
  let failed = 0;
  async function check(name, fn) {
    try {
      await fn();
      passed++;
      console.log(`  \x1b[32m✔ [PASS]\x1b[0m ${name}`);
    } catch (err) {
      failed++;
      console.error(`  \x1b[31m✖ [FAIL]\x1b[0m ${name} -> ${err?.message || err}`);
    }
  }

  const runId = `esig_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const adminId = `${runId}_admin`;
  const adminEmail = `${runId}_admin@agx.test`;
  const adminPass = 'SignSuiteAdmin@2026!';
  const clientId = `${runId}_client`;
  const projectId = `${runId}_proj`;
  const portalToken = `prj_${runId}`;
  const tplId = `${runId}_tpl`;
  const agr1Id = `${runId}_agr1`;
  const agr2Id = `${runId}_agr2`;

  await execute(
    `INSERT INTO profiles (id, email, full_name, role, department, password_hash, is_active, token_version, permissions)
     VALUES (?, ?, 'Signing Suite Admin', 'Super Admin', 'Operations', ?, 1, 1, ?)`,
    [adminId, adminEmail, hashPassword(adminPass), JSON.stringify({ all: true })]
  );

  await execute(
    `INSERT INTO clients (id, name, company, email, status)
     VALUES (?, 'Rohan Sharma', ?, ?, 'Active')`,
    [clientId, `Test Logistics ${runId}`, `${runId}_client@acme.test`]
  );

  await execute(
    `INSERT INTO projects (id, name, client_id, client_name, service_type, status, portal_token, portal_enabled)
     VALUES (?, ?, ?, ?, 'AI Automation', 'PLANNING', ?, 1)`,
    [projectId, `Project ${runId}`, clientId, `Test Logistics ${runId}`, portalToken]
  );

  const child = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      SERVER_PORT: String(TEST_PORT),
      HOST: '127.0.0.1',
      JWT_SECRET: process.env.JWT_SECRET || 'agx-test-jwt-secret-key-minimum-32-chars-ok',
      VAULT_MASTER_KEY: process.env.VAULT_MASTER_KEY || 'agx-test-vault-master-key-32-chars-minimum-ok',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  child.stderr.on('data', (d) => { stderrBuf += d.toString(); });

  try {
    await waitForServer(BASE_URL);

    // 1. Admin login
    let adminToken = '';
    await check('Admin authenticates & retrieves starter agreement templates via /api/crm/all', async () => {
      const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail, password: adminPass }),
      });
      const loginJson = await loginRes.json();
      assert.equal(loginRes.status, 200);
      adminToken = loginJson.token;
      assert.ok(adminToken);

      const allRes = await fetch(`${BASE_URL}/api/crm/all`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const allJson = await allRes.json();
      assert.equal(allRes.status, 200);
      assert.ok((allJson.data?.agreementTemplates || []).length >= 4, 'Expected >= 4 seeded agreement templates');
    });

    // 2. Create custom template
    await check('POST /api/crm/agreement_templates creates reusable blueprint with pinned fields', async () => {
      const res = await fetch(`${BASE_URL}/api/crm/agreement_templates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          id: tplId,
          name: `Custom SOW ${runId}`,
          category: 'Statement of Work',
          source_type: 'smart_html',
          page_count: 1,
          roles_json: [
            { id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1 },
            { id: 'agx', name: 'AGX Authorized Signatory', color: '#059669', order: 2 }
          ],
          fields_json: [
            { id: 'f_name', roleId: 'client', type: 'name', label: 'Client Name', required: true, page: 1, xPct: 10, yPct: 60, wPct: 35, hPct: 7 },
            { id: 'f_chk', roleId: 'client', type: 'checkbox', label: 'Accept Terms', required: true, page: 1, xPct: 10, yPct: 70, wPct: 40, hPct: 6 },
            { id: 'f_sig', roleId: 'client', type: 'signature', label: 'Client Signature', required: true, page: 1, xPct: 10, yPct: 78, wPct: 38, hPct: 14 },
            { id: 'f_agx_sig', roleId: 'agx', type: 'signature', label: 'AGX Signature', required: true, page: 1, xPct: 54, yPct: 78, wPct: 38, hPct: 14 }
          ]
        }),
      });
      const json = await res.json();
      assert.equal(res.status, 201);
      assert.equal(json.data.id, tplId);
    });

    // 3. Create agreement & dispatch signing links (with auto-stamped AGX signature)
    let clientSignToken = '';
    await check('POST /api/crm/agreements/:id/send generates unique signing token & auto-stamps AGX', async () => {
      const createRes = await fetch(`${BASE_URL}/api/crm/agreements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          id: agr1Id,
          name: `Agreement ${runId}`,
          agreement_type: 'Statement of Work',
          client_id: clientId,
          project_id: projectId,
          commercial_value: 150000,
          status: 'Draft',
          template_id: tplId
        }),
      });
      assert.equal(createRes.status, 201);

      const sendRes = await fetch(`${BASE_URL}/api/crm/agreements/${agr1Id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          signingOrder: 'parallel',
          autoStampAgx: true,
          agxSignatureUrl: '/signature.png',
          fields: [
            { id: 'f_name', roleId: 'client', type: 'name', label: 'Client Name', required: true, page: 1, xPct: 10, yPct: 60, wPct: 35, hPct: 7 },
            { id: 'f_chk', roleId: 'client', type: 'checkbox', label: 'Accept Terms', required: true, page: 1, xPct: 10, yPct: 70, wPct: 40, hPct: 6 },
            { id: 'f_sig', roleId: 'client', type: 'signature', label: 'Client Signature', required: true, page: 1, xPct: 10, yPct: 78, wPct: 38, hPct: 14 },
            { id: 'f_agx_sig', roleId: 'agx', type: 'signature', label: 'AGX Signature', required: true, page: 1, xPct: 54, yPct: 78, wPct: 38, hPct: 14 }
          ],
          signers: [
            { roleId: 'client', roleName: 'Client Signatory', signerOrder: 1, name: 'Rohan Sharma', email: `${runId}_client@acme.test`, company: `Test Logistics ${runId}` },
            { roleId: 'agx', roleName: 'AGX Authorized Signatory', signerOrder: 2, name: 'Abhinav Ashok Gaikwad', email: 'abhinav@agxperience.com' }
          ]
        }),
      });
      const sendJson = await sendRes.json();
      assert.equal(sendRes.status, 200);
      assert.equal(sendJson.data.agreement.status, 'Sent');
      const cSigner = sendJson.data.signers.find((s) => s.role_id === 'client');
      const aSigner = sendJson.data.signers.find((s) => s.role_id === 'agx');
      assert.ok(cSigner?.signing_token?.startsWith('sig_'));
      assert.equal(aSigner?.status, 'Signed', 'AGX countersigner should be auto-stamped');
      clientSignToken = cSigner.signing_token;
    });

    // 4. Client Portal & Public Signing GET
    await check('Client Portal & Public GET /api/sign/:token track viewed event without leaking other tokens', async () => {
      const portalRes = await fetch(`${BASE_URL}/api/portal/${portalToken}`);
      const portalJson = await portalRes.json();
      assert.equal(portalRes.status, 200);
      assert.ok(portalJson.data.agreements.some((a) => a.id === agr1Id));
      const agxPortalSigner = portalJson.data.agreementSigners.find((s) => s.role_id === 'agx');
      assert.equal(agxPortalSigner.signing_token, '', 'Portal must strip AGX internal countersign token');

      const signGetRes = await fetch(`${BASE_URL}/api/sign/${clientSignToken}`);
      const signGetJson = await signGetRes.json();
      assert.equal(signGetRes.status, 200);
      assert.equal(signGetJson.data.canSignNow, true);
      assert.equal(signGetJson.data.agreement.status, 'Viewed');
      assert.ok(signGetJson.data.allSigners.every((s) => s.signing_token === undefined), 'Public endpoint must not expose other signers tokens');
    });

    // 5. Required field validation & full submission with SHA-256 seal
    await check('POST /api/sign/:token/submit validates required fields, seals SHA-256 hash & marks Signed', async () => {
      // Missing required checkbox should fail with 400
      const badRes = await fetch(`${BASE_URL}/api/sign/${clientSignToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signatureData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
          signatureType: 'draw',
          fieldValues: { f_name: 'Rohan Sharma', f_chk: false }
        }),
      });
      assert.equal(badRes.status, 400);

      const goodSig = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const okRes = await fetch(`${BASE_URL}/api/sign/${clientSignToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signatureData: goodSig,
          signatureType: 'draw',
          fieldValues: { f_name: 'Rohan Sharma', f_chk: true, f_sig: goodSig }
        }),
      });
      const okJson = await okRes.json();
      assert.equal(okRes.status, 200);
      assert.equal(okJson.data.completed, true);
      assert.equal(okJson.data.agreement.status, 'Signed');
      assert.match(okJson.data.agreement.certificate_hash, /^[a-f0-9]{64}$/);

      const certRes = await fetch(`${BASE_URL}/api/crm/agreements/${agr1Id}/certificate`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const certJson = await certRes.json();
      assert.equal(certRes.status, 200);
      assert.ok(certJson.data.events.some((e) => e.event_type === 'completed'));
    });

    // 6. Decline & Void workflows
    await check('Decline and Void flows update status and block further signing', async () => {
      await fetch(`${BASE_URL}/api/crm/agreements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ id: agr2Id, name: `Decline Test ${runId}`, agreement_type: 'NDA', client_id: clientId, status: 'Draft' }),
      });
      const sendRes = await fetch(`${BASE_URL}/api/crm/agreements/${agr2Id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          signers: [{ roleId: 'client', roleName: 'Client', name: 'Rohan', email: 'rohan@acme.test' }]
        }),
      });
      const sendJson = await sendRes.json();
      const tok2 = sendJson.data.signers[0].signing_token;

      const decRes = await fetch(`${BASE_URL}/api/sign/${tok2}/decline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Need net-30 terms' }),
      });
      assert.equal(decRes.status, 200);

      const retryRes = await fetch(`${BASE_URL}/api/sign/${tok2}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signatureData: 'data:image/png;base64,AAA=', signatureType: 'draw', fieldValues: {} }),
      });
      assert.equal(retryRes.status, 409);

      const voidRes = await fetch(`${BASE_URL}/api/crm/agreements/${agr2Id}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ reason: 'Superseded by v2' }),
      });
      const voidJson = await voidRes.json();
      assert.equal(voidRes.status, 200);
      assert.equal(voidJson.data.agreement.status, 'Voided');
    });
  } finally {
    child.kill('SIGTERM');
    try {
      await execute('DELETE FROM agreement_events WHERE agreement_id IN (?, ?)', [agr1Id, agr2Id]);
      await execute('DELETE FROM agreement_signers WHERE agreement_id IN (?, ?)', [agr1Id, agr2Id]);
      await execute('DELETE FROM agreements WHERE id IN (?, ?)', [agr1Id, agr2Id]);
      await execute('DELETE FROM agreement_templates WHERE id = ?', [tplId]);
      await execute('DELETE FROM projects WHERE id = ?', [projectId]);
      await execute('DELETE FROM clients WHERE id = ?', [clientId]);
      await execute('DELETE FROM profiles WHERE id = ?', [adminId]);
      await execute('DELETE FROM audit_logs WHERE entity_id IN (?, ?, ?)', [agr1Id, agr2Id, tplId]);
      await execute("DELETE FROM notifications WHERE message LIKE ?", [`%${runId}%`]);
    } catch (cleanErr) {
      console.error('[Cleanup Notice]', cleanErr.message);
    }
    await db.pool?.end?.().catch(() => {});
  }

  console.log('\n======================================================================');
  console.log(`🏁 AGREEMENTS E2E SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================================\n');
  if (failed > 0) {
    console.error('Server stderr:\n', stderrBuf.slice(-1500));
    process.exit(1);
  }
}

runTests().catch(async (err) => {
  console.error('Fatal test runner error:', err);
  await db.pool?.end?.().catch(() => {});
  process.exit(1);
});
