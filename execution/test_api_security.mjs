// ============================================================================
// AGX Express Server Security, RBAC & Financial API Verification Suite
// Tests real Express endpoints on server.js against configured MySQL database
// Uses uniquely prefixed isolated test entities with full cleanup in finally.
// ============================================================================
import 'dotenv/config';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import db, { query, execute, checkDbConnection } from '../server/db.js';
import { hashPassword } from '../server/security.js';
import { ensureSchemaIntegrity } from '../server/schemaMigration.js';

const TEST_PORT = 5199;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry until healthy
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not become healthy within ${timeoutMs}ms`);
}

async function runTests() {
  console.log('\n======================================================================');
  console.log('🔐 RUNNING AGX EXPRESS API SECURITY & BUSINESS WORKFLOW TEST SUITE');
  console.log('======================================================================\n');

  const dbHealth = await checkDbConnection();
  if (!dbHealth.connected) {
    throw new Error(`MySQL connection required for API security suite failed: ${dbHealth.error || 'unreachable'}`);
  }
  await ensureSchemaIntegrity({ query, execute });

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

  const runId = `sec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const adminProfileId = `${runId}_admin_prof`;
  const partnerMgrProfileId = `${runId}_pmgr_prof`;
  const adminEmail = `${runId}_admin@agx.test`;
  const partnerMgrEmail = `${runId}_pmgr@agx.test`;
  const adminPass = 'SecAdminPass@2026!';
  const partnerMgrPass = 'SecPartMgrPass@2026!';

  const tracked = {
    profileIds: [adminProfileId, partnerMgrProfileId],
    partnerIds: [],
    leadIds: [],
    clientIds: [],
    projectIds: [],
    invoiceIds: [],
    paymentIds: [],
    payoutIds: [],
    referralIds: [],
    credentialIds: [],
    auditIds: [],
    issueIds: [],
  };

  // Seed isolated temporary Super Admin & Partnership staff users directly in MySQL
  await execute(
    `INSERT INTO profiles (id, email, full_name, role, department, password_hash, is_active, token_version, permissions)
     VALUES (?, ?, ?, 'Super Admin', 'Security QA', ?, 1, 1, ?)`,
    [adminProfileId, adminEmail, 'Security Admin QA', hashPassword(adminPass), JSON.stringify({ all: true })]
  );
  await execute(
    `INSERT INTO profiles (id, email, full_name, role, department, password_hash, is_active, token_version, permissions)
     VALUES (?, ?, ?, 'Partnership', 'Growth Partnerships', ?, 1, 1, ?)`,
    [partnerMgrProfileId, partnerMgrEmail, 'Partnership Scope QA', hashPassword(partnerMgrPass), JSON.stringify({ leads: true, clients: true, projects: true })]
  );

  const child = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      SERVER_PORT: String(TEST_PORT),
      HOST: '127.0.0.1',
      JWT_SECRET: process.env.JWT_SECRET || 'agx-test-jwt-secret-key-minimum-32-chars-ok',
      VAULT_MASTER_KEY: process.env.VAULT_MASTER_KEY || 'agx-test-vault-master-key-32-chars-minimum-ok',
      VAULT_PIN: process.env.VAULT_PIN || '998877',
      ALLOWED_ORIGINS: `http://127.0.0.1:${TEST_PORT},http://localhost:5173`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  child.stderr.on('data', (d) => { stderrBuf += d.toString(); });

  const vaultPinToVerify = (process.env.VAULT_PIN || '998877').trim();

  try {
    const health = await waitForServer(BASE_URL);

    await check('GET /api/health confirms MySQL mode and 24-table schema integrity', async () => {
      assert.equal(health.status, 'healthy');
      assert.equal(health.database?.connected, true);
      assert.equal(health.database?.mode, 'MySQL');
      assert.ok(health.schemaTablesCount >= 24, `Expected >=24 schema tables, got ${health.schemaTablesCount}`);
    });

    await check('CRIT-1: x-bypass-auth: local header and unauthenticated CRM routes return 401', async () => {
      const rBypass = await fetch(`${BASE_URL}/api/crm/all`, { headers: { 'x-bypass-auth': 'local' } });
      const rLeads = await fetch(`${BASE_URL}/api/crm/leads`);
      const rIssues = await fetch(`${BASE_URL}/api/crm/project_issues`);
      const rPwd = await fetch(`${BASE_URL}/api/auth/update-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: adminProfileId, newPassword: 'HackedPassword123' }),
      });
      const rGoogle = await fetch(`${BASE_URL}/api/auth/google/partner`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'abhinav@agxperience.com', googleToken: 'forged-token' }),
      });
      assert.equal(rBypass.status, 401);
      assert.equal(rLeads.status, 401);
      assert.equal(rIssues.status, 401);
      assert.equal(rPwd.status, 401);
      assert.equal(rGoogle.status, 401);
    });

    let adminToken = '';
    let partnerMgrToken = '';
    await check('Staff Super Admin & Partnership logins verify PBKDF2 hashes and strip password_hash', async () => {
      const resA = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail, password: adminPass }),
      });
      const jsonA = await resA.json();
      assert.equal(resA.status, 200);
      assert.ok(jsonA.token);
      assert.equal(jsonA.user.password_hash, undefined);
      adminToken = jsonA.token;

      const resP = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: partnerMgrEmail, password: partnerMgrPass }),
      });
      const jsonP = await resP.json();
      assert.equal(resP.status, 200);
      assert.ok(jsonP.token);
      partnerMgrToken = jsonP.token;
    });

    let partnerToken = '';
    let partnerId = '';
    const testRefCode = `AGX-SEC-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const testPartnerEmail = `${runId}_partner@agx.test`;
    const testPartnerPass = 'PartnerStrong@2026!';

    await check('Partner provisioning, PBKDF2 activation, strict Partner JWT isolation & dashboard scoping', async () => {
      const createRes = await fetch(`${BASE_URL}/api/crm/partners`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Security Test Partner',
          email: testPartnerEmail,
          company: 'SecGrowth LLP',
          referral_code: testRefCode,
          commission_rate: 0.10,
          status: 'Active',
          payout_method: 'UPI',
          terms_accepted: true,
          payout_details: {
            upiId: 'secpartner@okaxis',
            panTaxId: 'ABCDE1234F',
            termsAccepted: true,
          },
        }),
      });
      const created = await createRes.json();
      assert.ok(createRes.status === 200 || createRes.status === 201);
      partnerId = created.data.id;
      tracked.partnerIds.push(partnerId);

      const setPwdRes = await fetch(`${BASE_URL}/api/auth/partner/update-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ partnerId, newPassword: testPartnerPass }),
      });
      assert.equal(setPwdRes.status, 200);

      const loginRes = await fetch(`${BASE_URL}/api/auth/partner/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: testPartnerEmail, password: testPartnerPass }),
      });
      const loginJson = await loginRes.json();
      assert.equal(loginRes.status, 200);
      assert.ok(loginJson.token);
      assert.equal(loginJson.partner.password_hash, undefined);
      partnerToken = loginJson.token;

      // Partner JWT blocked from internal CRM endpoints
      const rAll = await fetch(`${BASE_URL}/api/crm/all`, { headers: { Authorization: `Bearer ${partnerToken}` } });
      const rLeads = await fetch(`${BASE_URL}/api/crm/leads`, { headers: { Authorization: `Bearer ${partnerToken}` } });
      assert.equal(rAll.status, 403);
      assert.equal(rLeads.status, 403);

      const dashRes = await fetch(`${BASE_URL}/api/partner/dashboard`, { headers: { Authorization: `Bearer ${partnerToken}` } });
      const dashJson = await dashRes.json();
      assert.equal(dashRes.status, 200);
      assert.equal(dashJson.data.partner.id, partnerId);
    });

    await check('Partnership role RBAC blocks Partners/Audit/Profiles and enforces row isolation on /api/crm/all & /api/crm/:table', async () => {
      const rPartners = await fetch(`${BASE_URL}/api/crm/partners`, { headers: { Authorization: `Bearer ${partnerMgrToken}` } });
      const rAudit = await fetch(`${BASE_URL}/api/crm/audit_logs`, { headers: { Authorization: `Bearer ${partnerMgrToken}` } });
      const rProfiles = await fetch(`${BASE_URL}/api/crm/profiles`, { headers: { Authorization: `Bearer ${partnerMgrToken}` } });
      assert.equal(rPartners.status, 403);
      assert.equal(rAudit.status, 403);
      assert.equal(rProfiles.status, 403);

      const ownedLeadRes = await fetch(`${BASE_URL}/api/crm/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerMgrToken}` },
        body: JSON.stringify({
          name: 'Partnership Owned Lead',
          company: 'Owned Co',
          estimated_deal_value: 75000,
          assigned_to: 'Partnership Scope QA',
          status: 'NEW',
        }),
      }).then((r) => r.json());
      const ownedLeadId = ownedLeadRes.data.id;
      tracked.leadIds.push(ownedLeadId);

      const alienLeadRes = await fetch(`${BASE_URL}/api/crm/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Unrelated House Lead',
          company: 'Other House Corp',
          estimated_deal_value: 90000,
          assigned_to: 'Security Admin QA',
          status: 'NEW',
        }),
      }).then((r) => r.json());
      const alienLeadId = alienLeadRes.data.id;
      tracked.leadIds.push(alienLeadId);

      const mgrLeads = await fetch(`${BASE_URL}/api/crm/leads`, {
        headers: { Authorization: `Bearer ${partnerMgrToken}` },
      }).then((r) => r.json());
      assert.ok(mgrLeads.data.some((l) => l.id === ownedLeadId), 'Partnership user must see own lead');
      assert.ok(!mgrLeads.data.some((l) => l.id === alienLeadId), 'Partnership user must NOT see unowned lead via GET /api/crm/leads');

      const mgrAll = await fetch(`${BASE_URL}/api/crm/all`, {
        headers: { Authorization: `Bearer ${partnerMgrToken}` },
      }).then((r) => r.json());
      assert.ok((mgrAll.data.leads || []).some((l) => l.id === ownedLeadId));
      assert.ok(!(mgrAll.data.leads || []).some((l) => l.id === alienLeadId), 'Partnership /api/crm/all must filter unowned leads');
    });

    await check('Audit log immutability (PUT/DELETE -> 403) and server-derived actor on POST /api/crm/audit_logs', async () => {
      const postAudit = await fetch(`${BASE_URL}/api/crm/audit_logs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          userName: 'Spoofed Attacker',
          userRole: 'Partner',
          actionType: 'CREATE',
          entityType: 'Lead',
          description: `Audit tamper test ${runId}`,
        }),
      });
      const postJson = await postAudit.json();
      assert.ok(postAudit.status === 200 || postAudit.status === 201);
      const auditId = postJson.data.id;
      tracked.auditIds.push(auditId);
      assert.equal(postJson.data.user_name, 'Security Admin QA', 'Server must derive audit user_name from verified JWT');
      assert.equal(postJson.data.user_role, 'Super Admin', 'Server must derive audit user_role from verified JWT');

      const rPut = await fetch(`${BASE_URL}/api/crm/audit_logs/${auditId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ description: 'Tampered' }),
      });
      const rDel = await fetch(`${BASE_URL}/api/crm/audit_logs/${auditId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(rPut.status, 403);
      assert.equal(rDel.status, 403);
    });

    await check('Vault AES-256-GCM encryption, __PROTECTED__ transport mask, PIN verify & reveal', async () => {
      const createRes = await fetch(`${BASE_URL}/api/crm/credentials_vault`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          platform_name: `SecVault_${runId}`,
          username: 'vault_qa',
          password_encrypted: 'SuperSecretPass!99',
          api_key_encrypted: 'sk_live_sec_987654321',
          environment: 'Production',
          status: 'Active',
        }),
      });
      const created = await createRes.json();
      assert.ok(createRes.status === 200 || createRes.status === 201);
      const credId = created.data.id;
      tracked.credentialIds.push(credId);
      assert.equal(created.data.password_encrypted, '__PROTECTED__');
      assert.equal(created.data.api_key_encrypted, '__PROTECTED__');

      const badPin = await fetch(`${BASE_URL}/api/crm/vault/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ passcode: '000000' }),
      });
      assert.equal(badPin.status, 401);

      const goodPin = await fetch(`${BASE_URL}/api/crm/vault/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ passcode: vaultPinToVerify }),
      });
      const pinJson = await goodPin.json();
      assert.equal(goodPin.status, 200);
      assert.ok(pinJson.vaultToken);

      const revealJson = await fetch(`${BASE_URL}/api/crm/credentials/${credId}/reveal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-vault-token': pinJson.vaultToken,
        },
      }).then((r) => r.json());
      assert.equal(revealJson.password, 'SuperSecretPass!99');
      assert.equal(revealJson.apiKey, 'sk_live_sec_987654321');
    });

    let referralId = '';
    let portalToken = '';
    let convertedProjectId = '';
    let convertedClientId = '';
    await check('Consultation attribution -> Atomic lead conversion (idempotent) -> Milestone invoice -> Delete unlocks milestone', async () => {
      const buyerEmail = `buyer.${runId}@acme.test`;
      const consultRes = await fetch(`${BASE_URL}/api/public/consultation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Consultation Test Buyer',
          email: buyerEmail,
          company: 'Acme Automation Sec',
          interestedService: 'AI Agent Pipeline',
          estimatedDealValue: 100000,
          referralCode: testRefCode,
        }),
      });
      const consultJson = await consultRes.json();
      assert.equal(consultRes.status, 201);
      assert.equal(consultJson.referralLinked, true);
      const createdLeadId = consultJson.id || consultJson.lead?.id;
      assert.ok(createdLeadId, 'Expected created lead id from consultation endpoint');
      tracked.leadIds.push(createdLeadId);

      const dashJson = await fetch(`${BASE_URL}/api/partner/dashboard`, {
        headers: { Authorization: `Bearer ${partnerToken}` },
      }).then((r) => r.json());
      const ref = (dashJson.data.referrals || []).find((r) => r.client_email === buyerEmail);
      assert.ok(ref, 'Partner referral created from public consultation');
      referralId = ref.id;
      tracked.referralIds.push(referralId);

      // Atomic Lead -> Client + Project + Milestones conversion
      const convRes = await fetch(`${BASE_URL}/api/crm/leads/${createdLeadId}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ milestoneSplit: '50/50', dealValue: 100000 }),
      });
      const convJson = await convRes.json();
      assert.ok(convRes.status === 200 || convRes.status === 201, `Expected 200/201 from lead convert, got ${convRes.status}`);
      assert.equal(convJson.data.alreadyConverted, false);
      assert.equal(convJson.data.milestones.length, 2);
      assert.ok(String(convJson.data.client.createdAt || convJson.data.client.created_at || '').endsWith('Z'), 'Converted client createdAt must be UTC ISO ending with Z');
      convertedClientId = convJson.data.client.id;
      convertedProjectId = convJson.data.project.id;
      portalToken = convJson.data.project.portalToken || convJson.data.project.portal_token || '';
      tracked.clientIds.push(convertedClientId);
      tracked.projectIds.push(convertedProjectId);

      // Idempotent retry does not create duplicate client/project
      const retryJson = await fetch(`${BASE_URL}/api/crm/leads/${createdLeadId}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ milestoneSplit: '50/50', dealValue: 100000 }),
      }).then((r) => r.json());
      assert.equal(retryJson.data.alreadyConverted, true);

      // Milestone -> Invoice -> Delete unlocks milestone
      const msId = convJson.data.milestones[0].id;
      const msInvRes = await fetch(`${BASE_URL}/api/crm/milestones/${msId}/invoice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ isGst: false }),
      });
      const msInvJson = await msInvRes.json();
      assert.equal(msInvRes.status, 201);
      const msInvId = msInvJson.data.invoice.id;
      tracked.invoiceIds.push(msInvId);

      // Verify Partnership user is STILL denied access to this alien client invoice on GET /api/crm/invoices
      const mgrInvoices = await fetch(`${BASE_URL}/api/crm/invoices`, {
        headers: { Authorization: `Bearer ${partnerMgrToken}` },
      }).then((r) => r.json());
      assert.ok(!(mgrInvoices.data || []).some((inv) => inv.id === msInvId), 'Partnership user must NOT see unowned invoice');

      const delInvRes = await fetch(`${BASE_URL}/api/crm/invoices/${msInvId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(delInvRes.status, 200);

      const msAfterRows = await query('SELECT is_invoiced, invoice_id FROM project_milestones WHERE id = ?', [msId]);
      assert.equal(Number(msAfterRows[0].is_invoiced), 0, 'Deleting invoice must unlock milestone is_invoiced');
      assert.equal(msAfterRows[0].invoice_id, null, 'Deleting invoice must clear milestone invoice_id');
    });

    await check('Payment ledger partial + full settlement without double counting', async () => {
      const invRes = await fetch(`${BASE_URL}/api/crm/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          invoice_number: `INV-SEC-${Date.now().toString().slice(-5)}`,
          client_id: convertedClientId,
          project_id: convertedProjectId,
          client_name: 'Acme Automation Sec',
          subtotal: 100000,
          tax: 0,
          total: 100000,
          paid_amount: 0,
          status: 'Sent',
          currency: 'INR',
        }),
      }).then((r) => r.json());
      const invoiceId = invRes.data.id;
      tracked.invoiceIds.push(invoiceId);

      const p1 = await fetch(`${BASE_URL}/api/crm/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          invoice_id: invoiceId,
          client_id: convertedClientId,
          project_id: convertedProjectId,
          client_name: 'Acme Automation Sec',
          amount: 40000,
          payment_method: 'NEFT',
          status: 'Paid',
          payment_date: new Date().toISOString().slice(0, 10),
        }),
      }).then((r) => r.json());
      tracked.paymentIds.push(p1.data.id);

      const allAfterFirst = await fetch(`${BASE_URL}/api/crm/all`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }).then((r) => r.json());
      const invMid = allAfterFirst.data.invoices.find((i) => i.id === invoiceId);
      const clientMid = allAfterFirst.data.clients.find((c) => c.id === convertedClientId);
      assert.equal(Number(invMid.paid_amount ?? invMid.paidAmount), 40000);
      assert.equal(invMid.status, 'Partially Paid');
      assert.equal(Number(clientMid.outstanding_amount ?? clientMid.outstandingAmount), 60000);

      const p2 = await fetch(`${BASE_URL}/api/crm/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          invoice_id: invoiceId,
          client_id: convertedClientId,
          project_id: convertedProjectId,
          client_name: 'Acme Automation Sec',
          amount: 60000,
          payment_method: 'UPI',
          status: 'Paid',
          payment_date: new Date().toISOString().slice(0, 10),
        }),
      }).then((r) => r.json());
      tracked.paymentIds.push(p2.data.id);

      const allFinal = await fetch(`${BASE_URL}/api/crm/all`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }).then((r) => r.json());
      const invFinal = allFinal.data.invoices.find((i) => i.id === invoiceId);
      const clientFinal = allFinal.data.clients.find((c) => c.id === convertedClientId);
      assert.equal(Number(invFinal.paid_amount ?? invFinal.paidAmount), 100000);
      assert.equal(invFinal.status, 'Paid');
      assert.equal(Number(clientFinal.outstanding_amount ?? clientFinal.outstandingAmount), 0);
    });

    await check('Partner UTR verification + FOR UPDATE payout race guard + Reject balance release', async () => {
      // Create a clean separate referral without invoice conflicts or verify ₹50,000 UTR on referral
      const ref2Res = await fetch(`${BASE_URL}/api/crm/partner_referrals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          partner_id: partnerId,
          client_name: 'UTR Wallet Client',
          company: 'UTR Labs',
          deal_value: 50000,
          deal_status: 'PROPOSAL SENT',
          sop_stage: 'Proposal Sent',
        }),
      }).then((r) => r.json());
      const utrRefId = ref2Res.data.id;
      tracked.referralIds.push(utrRefId);

      // Verify ₹50,000 UTR claim -> inserts settled payment & earns ₹5,000 (10%) for partner
      const verifyRes = await fetch(`${BASE_URL}/api/crm/partner_referrals/${utrRefId}/verify-utr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          utrNumber: `UTRSEC${Date.now().toString().slice(-6)}`,
          amount: 50000,
          paymentDate: new Date().toISOString().slice(0, 10),
          approve: true,
        }),
      });
      const verifyJson = await verifyRes.json();
      assert.equal(verifyRes.status, 200);
      if (verifyJson.data?.payment?.id) tracked.paymentIds.push(verifyJson.data.payment.id);

      // Check unlocked balance now >= 5000 (actually 15000 if 100k from previous check counted too, check exact pending!)
      const dashBefore = await fetch(`${BASE_URL}/api/partner/dashboard`, {
        headers: { Authorization: `Bearer ${partnerToken}` },
      }).then((r) => r.json());
      const availableBefore = Number(dashBefore.data.partner.pendingEarnings || 0);
      assert.ok(availableBefore >= 5000, `Expected partner unlocked commission >=5000, got ${availableBefore}`);

      // Try requesting overdraft > availableBefore -> must fail with 400
      const overdraftRes = await fetch(`${BASE_URL}/api/partner/payouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({ amount: availableBefore + 1000, paymentMethod: 'UPI' }),
      });
      assert.equal(overdraftRes.status, 400);

      // Leave exactly 1000 unlocked by withdrawing (availableBefore - 1000), then race two concurrent 1000 withdrawals
      const firstAmt = Math.max(1000, availableBefore - 1000);
      const pFirstRes = await fetch(`${BASE_URL}/api/partner/payouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({ amount: firstAmt, paymentMethod: 'UPI' }),
      });
      const pFirstJson = await pFirstRes.json();
      assert.equal(pFirstRes.status, 201);
      assert.equal(pFirstJson.data.tds_amount, Math.round(firstAmt * 0.05));
      tracked.payoutIds.push(pFirstJson.data.id);

      // Race two ₹1,000 requests when only ₹1,000 remains unlocked
      const [race1, race2] = await Promise.all([
        fetch(`${BASE_URL}/api/partner/payouts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
          body: JSON.stringify({ amount: 1000, paymentMethod: 'UPI' }),
        }).then(async (r) => ({ status: r.status, json: await r.json() })),
        fetch(`${BASE_URL}/api/partner/payouts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
          body: JSON.stringify({ amount: 1000, paymentMethod: 'UPI' }),
        }).then(async (r) => ({ status: r.status, json: await r.json() })),
      ]);
      for (const r of [race1, race2]) {
        if (r.json?.data?.id) tracked.payoutIds.push(r.json.data.id);
      }
      const successes = [race1, race2].filter((r) => r.status === 201);
      const rejects = [race1, race2].filter((r) => r.status === 400);
      assert.equal(successes.length, 1, 'FOR UPDATE lock must allow exactly 1 concurrent withdrawal for remaining ₹1,000');
      assert.equal(rejects.length, 1, 'Second concurrent withdrawal must fail with 400 overdraft');

      // Admin rejects the first Pending payout -> must restore unlocked balance
      const rejRes = await fetch(`${BASE_URL}/api/crm/partner_payouts/${pFirstJson.data.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ reason: 'Bank IFSC mismatch test' }),
      });
      const rejJson = await rejRes.json();
      assert.equal(rejRes.status, 200);
      assert.equal(rejJson.data.status, 'Rejected');

      const dashAfterReject = await fetch(`${BASE_URL}/api/partner/dashboard`, {
        headers: { Authorization: `Bearer ${partnerToken}` },
      }).then((r) => r.json());
      assert.ok(Number(dashAfterReject.data.partner.pendingEarnings) >= firstAmt, 'Rejecting Pending payout must restore partner balance');
    });

    await check('Notifications batch PUT /api/crm/notifications/all/read succeeds cleanly', async () => {
      const res = await fetch(`${BASE_URL}/api/crm/notifications/all/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = await res.json();
      assert.equal(res.status, 200);
      assert.equal(json.success, true);
    });

    await check('Client Portal GET /api/portal/:token and POST/PUT issues work cleanly for test project', async () => {
      if (!portalToken) {
        portalToken = `prj_sec_${crypto.randomBytes(6).toString('hex')}`;
        await execute('UPDATE projects SET portal_token = ?, portal_enabled = 1 WHERE id = ?', [portalToken, convertedProjectId]);
      }
      const getRes = await fetch(`${BASE_URL}/api/portal/${portalToken}`);
      assert.equal(getRes.status, 200);

      const issueRes = await fetch(`${BASE_URL}/api/portal/${portalToken}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Webhook timeout on staging',
          description: 'Seeing intermittent 504 on callback endpoint',
          issueType: 'Bug',
          priority: 'High',
          reporterName: 'QA Client',
          reporterEmail: 'qa@acme.test',
        }),
      });
      const issueJson = await issueRes.json();
      assert.equal(issueRes.status, 201);
      tracked.issueIds.push(issueJson.data.id);

      const closeRes = await fetch(`${BASE_URL}/api/portal/${portalToken}/issues/${issueJson.data.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CLOSED' }),
      });
      assert.equal(closeRes.status, 200);
    });

    await check('Protected /uploads rejects unauthenticated & SVG requests while allowing authenticated access', async () => {
      const noAuthUpload = await fetch(`${BASE_URL}/uploads/crm-documents/nonexistent.pdf`);
      assert.equal(noAuthUpload.status, 401, 'Unauthenticated /uploads must return 401');

      const svgUpload = await fetch(`${BASE_URL}/uploads/crm-documents/xss.svg`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.ok([400, 403].includes(svgUpload.status), 'SVG upload fetch must be blocked');

      const authedUpload = await fetch(`${BASE_URL}/uploads/crm-documents/nonexistent.pdf`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(authedUpload.status, 404, 'Authenticated valid extension missing file must return 404');
    });

    await check('TOTP 2FA setup requires currentPassword & issues otpauth secret without enabling until verified', async () => {
      const noPwdSetup = await fetch(`${BASE_URL}/api/auth/totp/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({}),
      });
      assert.equal(noPwdSetup.status, 401, 'TOTP setup without currentPassword must return 401');

      const setupRes = await fetch(`${BASE_URL}/api/auth/totp/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ currentPassword: adminPass }),
      });
      assert.equal(setupRes.status, 200);
      const setupJson = await setupRes.json();
      assert.ok(setupJson.secret && setupJson.otpauthUrl?.startsWith('otpauth://totp/'));

      const badEnableRes = await fetch(`${BASE_URL}/api/auth/totp/enable`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ secret: setupJson.secret, code: '000000', setupToken: setupJson.setupToken }),
      });
      assert.ok([400, 401].includes(badEnableRes.status), 'Invalid TOTP verification code must not enable 2FA');
    });

    await check('Action RBAC blocks Sales Executive quotations DELETE & Finance + alien Partnership POST & tests Trash/Batch/CompanySettings', async () => {
      const salesProfId = `${runId}_sales_prof`;
      const salesEmail = `${runId}_sales@agx.test`;
      const salesPass = 'SecSalesPass@2026!';
      tracked.profileIds.push(salesProfId);
      await execute(
        `INSERT INTO profiles (id, email, full_name, role, department, password_hash, is_active, token_version, permissions)
         VALUES (?, ?, ?, 'Sales Executive', 'Sales', ?, 1, 1, ?)`,
        [salesProfId, salesEmail, 'Sales Scope QA', hashPassword(salesPass), JSON.stringify({ leads: { view: true, create: true, edit: true, delete: false }, clients: { view: true, create: false, edit: false, delete: false }, finance: false })]
      );
      const salesLogin = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: salesEmail, password: salesPass }),
      }).then((r) => r.json());
      const salesToken = salesLogin.token;
      assert.ok(salesToken, 'Temporary Sales Executive must obtain JWT');

      const getQuotesRes = await fetch(`${BASE_URL}/api/crm/quotations`, {
        headers: { Authorization: `Bearer ${salesToken}` },
      });
      assert.equal(getQuotesRes.status, 200, 'Sales Executive with leads.view can read /api/crm/quotations');

      const delQuoteRes = await fetch(`${BASE_URL}/api/crm/quotations/00000000-0000-0000-0000-000000000000`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${salesToken}` },
      });
      assert.equal(delQuoteRes.status, 403, 'DELETE /api/crm/quotations by Sales Executive must return 403');

      const getInvRes = await fetch(`${BASE_URL}/api/crm/invoices`, {
        headers: { Authorization: `Bearer ${salesToken}` },
      });
      assert.equal(getInvRes.status, 403, 'Sales Executive without finance access must be blocked from /api/crm/invoices');

      const delLeadActionRes = await fetch(`${BASE_URL}/api/crm/leads/00000000-0000-0000-0000-000000000000`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${salesToken}` },
      });
      assert.equal(delLeadActionRes.status, 403, 'Granular leads.delete=false must return 403 on DELETE /api/crm/leads');

      if (convertedClientId) {
        const alienInvRes = await fetch(`${BASE_URL}/api/crm/invoices`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerMgrToken}` },
          body: JSON.stringify({
            invoice_number: `INV-ALIEN-${Date.now()}`,
            client_id: convertedClientId,
            client_name: 'Acme Automation Sec',
            subtotal: 5000,
            total: 5000,
            issue_date: new Date().toISOString().slice(0, 10),
            due_date: new Date().toISOString().slice(0, 10),
          }),
        });
        assert.equal(alienInvRes.status, 403, 'Partnership POST against unowned client must return 403');
      }

      const settingsRes = await fetch(`${BASE_URL}/api/crm/company-settings`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(settingsRes.status, 200, 'GET /api/crm/company-settings must return 200');

      const createLeadRes = await fetch(`${BASE_URL}/api/crm/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'SecBatch Disposable Lead',
          company: 'SecBatch Corp',
          estimated_deal_value: 25000,
        }),
      });
      assert.ok([200, 201].includes(createLeadRes.status), 'Creating disposable lead must return 200 or 201');
      const createdLeadJson = await createLeadRes.json();
      const batchLeadId = createdLeadJson.data?.id;
      assert.ok(batchLeadId);

      const batchUpdRes = await fetch(`${BASE_URL}/api/crm/leads/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ ids: [batchLeadId], action: 'update', patch: { priority: 'Urgent' } }),
      });
      assert.equal(batchUpdRes.status, 200);
      const batchUpdJson = await batchUpdRes.json();
      assert.equal(batchUpdJson.count, 1, 'Batch update must affect 1 lead');

      const batchDelRes = await fetch(`${BASE_URL}/api/crm/leads/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ ids: [batchLeadId], action: 'delete' }),
      });
      assert.equal(batchDelRes.status, 200);
      const batchDelJson = await batchDelRes.json();
      assert.equal(batchDelJson.count, 1, 'Batch delete must affect 1 lead');

      const trashRes = await fetch(`${BASE_URL}/api/crm/trash?module=leads`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(trashRes.status, 200);
      const trashJson = await trashRes.json();
      assert.ok((trashJson.items || trashJson.data || []).some((it) => it.id === batchLeadId), 'Deleted lead must appear in /api/crm/trash');

      const forbiddenPurgeRes = await fetch(`${BASE_URL}/api/crm/leads/purge/${batchLeadId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${partnerMgrToken}` },
      });
      assert.equal(forbiddenPurgeRes.status, 403, 'Non-Super Admin must be blocked from permanent Trash purge');

      const purgeRes = await fetch(`${BASE_URL}/api/crm/leads/purge/${batchLeadId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(purgeRes.status, 200, 'Super Admin permanent Trash purge must succeed');
    });

    await check('POST /api/auth/logout emits Clear-Site-Data and revokes JWT via token_version', async () => {
      const beforeMe = await fetch(`${BASE_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(beforeMe.status, 200);

      const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(logoutRes.status, 200);
      const clearHeader = logoutRes.headers.get('clear-site-data') || '';
      assert.ok(clearHeader.includes('storage') || clearHeader.includes('cookies'), `Expected Clear-Site-Data header, got "${clearHeader}"`);

      const afterMe = await fetch(`${BASE_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(afterMe.status, 401, 'Old JWT must be rejected immediately after logout token_version bump');
    });

    await check('OpenAPI spec <=30 canonical operations with BearerAuth & production dist/index.html CSP hygiene', async () => {
      const openapiPath = path.resolve(process.cwd(), 'public/openapi.json');
      const spec = JSON.parse(fs.readFileSync(openapiPath, 'utf8'));
      const paths = Object.keys(spec.paths || {});
      assert.ok(paths.length > 0 && paths.length <= 30, `OpenAPI must stay <=30 paths (found ${paths.length})`);
      assert.ok(!paths.some((p) => p.includes('manage_')), 'OpenAPI must not contain phantom manage_* routes');
      assert.ok(spec.components?.securitySchemes?.BearerAuth, 'OpenAPI must declare BearerAuth');

      const distHtmlPath = path.resolve(process.cwd(), 'dist/index.html');
      assert.ok(fs.existsSync(distHtmlPath), 'dist/index.html must exist after Vite build');
      const distHtml = fs.readFileSync(distHtmlPath, 'utf8');
      assert.ok(!distHtml.includes('cdn.tailwindcss.com'), 'Production HTML must not load Tailwind Play CDN');
      assert.ok(!distHtml.includes('cdnjs.cloudflare.com'), 'Production HTML must not load GSAP CDN');
      assert.ok(!distHtml.includes('cdn.jsdelivr.net'), 'Production HTML must not load Lenis CDN');
      const inlineScripts = [...distHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
        .filter((m) => !/\bsrc=/i.test(m[1]) && !/application\/ld\+json/i.test(m[1]) && m[2].trim().length > 0);
      assert.equal(inlineScripts.length, 0, 'Production dist/index.html must have zero inline executable scripts for strict CSP');
    });
  } finally {
    child.kill('SIGTERM');

    // Cascading cleanup of every test entity in MySQL (child before parent)
    try {
      const cleanIn = async (table, col, ids) => {
        const list = (ids || []).filter(Boolean);
        if (list.length === 0) return;
        await execute(`DELETE FROM \`${table}\` WHERE \`${col}\` IN (${list.map(() => '?').join(',')})`, list);
      };

      await cleanIn('audit_logs', 'id', tracked.auditIds);
      await cleanIn('notification_reads', 'user_id', tracked.profileIds);
      await execute("DELETE FROM notification_reads WHERE notification_id IN (SELECT id FROM notifications WHERE message LIKE '%Consultation Test Buyer%' OR message LIKE '%Security Test Partner%' OR message LIKE '%Acme Automation Sec%')");
      await execute("DELETE FROM notifications WHERE message LIKE '%Consultation Test Buyer%' OR message LIKE '%Security Test Partner%' OR message LIKE '%Acme Automation Sec%'");
      await execute("DELETE FROM audit_logs WHERE description LIKE ? OR description LIKE '%Acme Automation Sec%' OR description LIKE '%Consultation Test Buyer%' OR description LIKE '%Security Test Partner%'", [`%${runId}%`]);
      await execute("DELETE FROM payments WHERE notes LIKE '%Acme Automation Sec%' OR notes LIKE '%UTR Labs%' OR notes LIKE '%UTR Wallet Client%' OR client_id IN (SELECT id FROM clients WHERE company = 'Acme Automation Sec') OR project_id IN (SELECT id FROM projects WHERE client_name = 'Acme Automation Sec')");
      await cleanIn('payments', 'id', tracked.paymentIds);
      await cleanIn('payments', 'client_id', tracked.clientIds);
      await cleanIn('payments', 'project_id', tracked.projectIds);
      await execute("DELETE FROM project_issues WHERE reporter_email = 'qa@acme.test'");
      await cleanIn('project_issues', 'id', tracked.issueIds);
      await execute("DELETE FROM tasks WHERE project_id IN (SELECT id FROM projects WHERE client_name = 'Acme Automation Sec')");
      await execute("DELETE FROM project_milestones WHERE project_id IN (SELECT id FROM projects WHERE client_name = 'Acme Automation Sec')");
      await execute("DELETE FROM invoices WHERE client_name = 'Acme Automation Sec'");
      await execute("DELETE FROM partner_payouts WHERE partner_id IN (SELECT id FROM partners WHERE company = 'SecGrowth LLP')");
      await execute("DELETE FROM partner_referrals WHERE company IN ('Acme Automation Sec', 'UTR Labs') OR partner_id IN (SELECT id FROM partners WHERE company = 'SecGrowth LLP')");
      await execute("DELETE FROM projects WHERE client_name = 'Acme Automation Sec'");
      await execute("DELETE FROM clients WHERE company = 'Acme Automation Sec'");
      await execute("DELETE FROM leads WHERE email LIKE ? OR company IN ('Acme Automation Sec', 'Owned Co', 'Other House Corp', 'SecBatch Corp')", [`%${runId}%`]);
      await execute("DELETE FROM partners WHERE company = 'SecGrowth LLP'");
      await execute("DELETE FROM credentials_vault WHERE platform_name LIKE 'SecVault_%'");
      await cleanIn('credentials_vault', 'id', tracked.credentialIds);
      await cleanIn('partner_payouts', 'id', tracked.payoutIds);
      await cleanIn('partner_payouts', 'partner_id', tracked.partnerIds);
      await cleanIn('partner_referrals', 'id', tracked.referralIds);
      await cleanIn('partner_referrals', 'partner_id', tracked.partnerIds);
      await cleanIn('invoices', 'id', tracked.invoiceIds);
      await cleanIn('invoices', 'project_id', tracked.projectIds);
      await cleanIn('project_milestones', 'project_id', tracked.projectIds);
      await cleanIn('tasks', 'project_id', tracked.projectIds);
      await cleanIn('lead_activities', 'lead_id', tracked.leadIds);
      await cleanIn('projects', 'id', tracked.projectIds);
      await cleanIn('clients', 'id', tracked.clientIds);
      await cleanIn('leads', 'id', tracked.leadIds);
      await cleanIn('partners', 'id', tracked.partnerIds);
      await cleanIn('profiles', 'id', tracked.profileIds);
    } catch (cleanErr) {
      console.error('[Test Cleanup Warning]', cleanErr.message);
    }

    await db.pool?.end?.().catch(() => {});
  }

  console.log('\n======================================================================');
  console.log(`🏁 API SECURITY & WORKFLOW VERIFICATION: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================================\n');

  if (failed > 0) {
    console.error('Server stderr diagnostics:\n', stderrBuf.slice(-1500));
    process.exit(1);
  }
}

runTests().catch(async (err) => {
  console.error('Fatal API test runner error:', err);
  await db.pool?.end?.().catch(() => {});
  process.exit(1);
});
