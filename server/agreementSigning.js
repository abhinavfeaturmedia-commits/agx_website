// ============================================================================
// AGX DocuSeal-Inspired Agreement Templates, Magic Signing Links & Audit Trail
// ============================================================================
import crypto from 'crypto';

export const DEFAULT_AGREEMENT_TEMPLATES = [
  {
    id: 'tpl-agx-msa-v1',
    name: 'Master Service Agreement (MSA)',
    description: 'Standard enterprise contract covering scope, IP ownership, confidentiality, milestone billing (GST/TDS), and Indian arbitration.',
    category: 'Master Service Agreement',
    source_type: 'smart_html',
    page_count: 2,
    is_default: 1,
    created_by: 'AGX Legal System',
    roles_json: [
      { id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1, isCounterSigner: false },
      { id: 'agx', name: 'AGX Authorized Signatory', color: '#059669', order: 2, isCounterSigner: true }
    ],
    template_body: {
      subtitle: 'CONFIDENTIAL MASTER SERVICES & TECHNOLOGY DELIVERY AGREEMENT',
      intro: 'This Master Service Agreement ("Agreement") is entered into effective {{start_date}} between AGXPERIENCE ("Service Provider") and {{company_name}} ("Client", represented by {{client_name}}), for the delivery of {{project_name}} with a total commercial engagement value of ₹{{commercial_value}}.',
      sections: [
        {
          id: 'sec-scope',
          title: '1. Scope of Engineering & Deliverables',
          plainSummary: 'We build your custom software/AI automation in clear sprint milestones within the agreed roadmap.',
          body: 'Service Provider shall design, engineer, test, and deploy the software architecture, AI automation workflows, and digital infrastructure described in the approved project scope for {{project_name}}. Any material additions outside the approved sprint scope shall be documented via a mutual Change Request.'
        },
        {
          id: 'sec-ip',
          title: '2. Intellectual Property & 100% Client Ownership',
          plainSummary: 'Once milestones are paid, you own 100% of the custom code, workflows, and credentials created for you.',
          body: 'Upon receipt of corresponding milestone payments, all bespoke application source code, custom automation workflows, database schemas, and documentation authored specifically for Client shall vest exclusively in {{company_name}}. Pre-existing Service Provider utilities and open-source packages remain governed by their respective licenses.'
        },
        {
          id: 'sec-conf',
          title: '3. Confidentiality & Data Protection (DPDP Act)',
          plainSummary: 'Both sides keep business ideas, customer data, and API keys strictly private for 2 years.',
          body: 'Each party covenants to protect all confidential technical, commercial, customer, and credential information disclosed during this engagement with reasonable security safeguards under the Digital Personal Data Protection Act, 2023 and IT Rules for a period of two (2) years following expiry ({{expiry_date}}).'
        },
        {
          id: 'sec-billing',
          title: '4. Commercial Terms, GST & Statutory TDS',
          plainSummary: 'Total value is ₹{{commercial_value}} (plus applicable GST). Invoices are due within 15 days.',
          body: 'Client agrees to settle milestone invoices totaling ₹{{commercial_value}} (excluding applicable Goods and Services Tax at 18% and net of statutory TDS where applicable under the Income Tax Act, 1961) within fifteen (15) calendar days of invoice presentation.'
        },
        {
          id: 'sec-law',
          title: '5. Governing Law, Arbitration & Electronic Execution',
          plainSummary: 'Protected under Indian Contract & IT laws; any dispute is resolved cleanly via arbitration in Maharashtra.',
          body: 'This Agreement is governed by the laws of the Republic of India and constitutes a valid electronic contract under Section 10A of the Information Technology Act, 2000. Any unresolved dispute shall be referred to arbitration seated in Maharashtra, India under the Arbitration and Conciliation Act, 1996.'
        }
      ],
      footerNote: 'Executed electronically with cryptographic SHA-256 audit verification.'
    },
    fields_json: [
      { id: 'fld-cl-name', roleId: 'client', type: 'name', label: 'Authorized Signatory Name', required: true, page: 2, xPct: 8, yPct: 26, wPct: 38, hPct: 7, placeholder: 'Full legal name' },
      { id: 'fld-cl-company', roleId: 'client', type: 'company', label: 'Client Legal Entity / Company', required: true, page: 2, xPct: 8, yPct: 36, wPct: 38, hPct: 7, placeholder: 'Company name' },
      { id: 'fld-cl-gst', roleId: 'client', type: 'text', label: 'Designation / GSTIN (Optional)', required: false, page: 2, xPct: 8, yPct: 46, wPct: 38, hPct: 7, placeholder: 'Director / GSTIN' },
      { id: 'fld-cl-agree', roleId: 'client', type: 'checkbox', label: 'I confirm authority to sign and accept all MSA clauses', required: true, page: 2, xPct: 8, yPct: 56, wPct: 40, hPct: 6 },
      { id: 'fld-cl-sig', roleId: 'client', type: 'signature', label: 'Client Signature', required: true, page: 2, xPct: 8, yPct: 66, wPct: 38, hPct: 14 },
      { id: 'fld-cl-date', roleId: 'client', type: 'date', label: 'Date Signed', required: true, page: 2, xPct: 8, yPct: 83, wPct: 24, hPct: 6 },
      { id: 'fld-agx-name', roleId: 'agx', type: 'name', label: 'AGX Signatory Name', required: true, page: 2, xPct: 54, yPct: 26, wPct: 38, hPct: 7, defaultValue: 'Abhinav Ashok Gaikwad' },
      { id: 'fld-agx-sig', roleId: 'agx', type: 'signature', label: 'AGX Authorized Signature', required: true, page: 2, xPct: 54, yPct: 66, wPct: 38, hPct: 14 },
      { id: 'fld-agx-date', roleId: 'agx', type: 'date', label: 'AGX Date Signed', required: true, page: 2, xPct: 54, yPct: 83, wPct: 24, hPct: 6 }
    ]
  },
  {
    id: 'tpl-agx-nda-v1',
    name: 'Mutual Non-Disclosure Agreement (NDA)',
    description: 'Two-way confidentiality shield before sharing credentials, business workflows, or proprietary AI blueprints.',
    category: 'NDA',
    source_type: 'smart_html',
    page_count: 1,
    is_default: 1,
    created_by: 'AGX Legal System',
    roles_json: [
      { id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1, isCounterSigner: false },
      { id: 'agx', name: 'AGX Authorized Signatory', color: '#059669', order: 2, isCounterSigner: true }
    ],
    template_body: {
      subtitle: 'MUTUAL CONFIDENTIALITY & NON-DISCLOSURE COVENANT',
      intro: 'Effective {{start_date}}, AGXPERIENCE and {{company_name}} ({{client_name}}) mutually agree to protect all sensitive technical, financial, and operational disclosures exchanged in connection with {{project_name}}.',
      sections: [
        {
          id: 'nda-1',
          title: '1. Definition of Confidential Information',
          plainSummary: 'Includes API keys, customer lists, pricing, business SOPs, and software architecture.',
          body: 'Confidential Information encompasses all non-public source code, AI prompts, automation logic, credentials, client lists, commercial pricing, and strategic documentation disclosed orally, visually, or electronically by either party.'
        },
        {
          id: 'nda-2',
          title: '2. Non-Use & Security Obligations',
          plainSummary: 'Information is used ONLY to evaluate and build your project—never shared or sold.',
          body: 'Neither party shall disclose Confidential Information to unauthorized third parties or use it outside evaluating and executing {{project_name}}. Access shall be restricted strictly to personnel under binding confidentiality duties.'
        },
        {
          id: 'nda-3',
          title: '3. Term & Return of Materials',
          plainSummary: 'Confidentiality lasts through {{expiry_date}} and credentials can be revoked anytime.',
          body: 'Obligations under this Mutual NDA remain valid until {{expiry_date}} (minimum 2 years). Upon written request, the receiving party shall delete or return confidential materials except automated archival audit logs.'
        }
      ],
      footerNote: 'Valid under the Indian Contract Act, 1872 and Information Technology Act, 2000.'
    },
    fields_json: [
      { id: 'fld-nda-cl-name', roleId: 'client', type: 'name', label: 'Client Signatory Name', required: true, page: 1, xPct: 8, yPct: 64, wPct: 38, hPct: 6 },
      { id: 'fld-nda-cl-sig', roleId: 'client', type: 'signature', label: 'Client Signature', required: true, page: 1, xPct: 8, yPct: 73, wPct: 38, hPct: 14 },
      { id: 'fld-nda-cl-date', roleId: 'client', type: 'date', label: 'Date', required: true, page: 1, xPct: 8, yPct: 89, wPct: 24, hPct: 5 },
      { id: 'fld-nda-agx-name', roleId: 'agx', type: 'name', label: 'AGX Representative', required: true, page: 1, xPct: 54, yPct: 64, wPct: 38, hPct: 6, defaultValue: 'Abhinav Ashok Gaikwad' },
      { id: 'fld-nda-agx-sig', roleId: 'agx', type: 'signature', label: 'AGX Signature', required: true, page: 1, xPct: 54, yPct: 73, wPct: 38, hPct: 14 },
      { id: 'fld-nda-agx-date', roleId: 'agx', type: 'date', label: 'Date', required: true, page: 1, xPct: 54, yPct: 89, wPct: 24, hPct: 5 }
    ]
  },
  {
    id: 'tpl-agx-sow-v1',
    name: 'Statement of Work (SOW) & Onboarding Sign-Off',
    description: 'Project deliverables, 30-day sprint roadmap, milestone acceptance, and client onboarding checklist.',
    category: 'Statement of Work',
    source_type: 'smart_html',
    page_count: 1,
    is_default: 1,
    created_by: 'AGX Legal System',
    roles_json: [
      { id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1, isCounterSigner: false }
    ],
    template_body: {
      subtitle: 'PROJECT STATEMENT OF WORK & CLIENT ONBOARDING AUTHORIZATION',
      intro: 'This Statement of Work authorizes AGXPERIENCE to commence engineering and onboarding for {{project_name}} on behalf of {{company_name}} ({{client_name}}), starting {{start_date}}, for a total project investment of ₹{{commercial_value}}.',
      sections: [
        {
          id: 'sow-1',
          title: '1. Delivery Sprint & Onboarding Schedule',
          plainSummary: 'Week 1: Audit & Setup. Weeks 2–3: Build & Staging Demos. Week 4: QA & Go-Live.',
          body: 'Delivery follows AGXPERIENCE\'s structured sprint cadence: Discovery & Blueprint Architecture (Week 1), Core Engineering & Interactive Staging Previews (Weeks 2–3), and Production Hardening, QA Sign-Off & Team Handover (Week 4).'
        },
        {
          id: 'sow-2',
          title: '2. Client Portal & QA Ticket Acceptance',
          plainSummary: 'You get your private Client Portal link to track milestones, download files, and approve delivery.',
          body: 'Client will receive a private token-secured Client Portal to review deliverables, report QA tickets, and confirm milestone sign-off. Feedback on each milestone is requested within 5 business days of staging preview.'
        },
        {
          id: 'sow-3',
          title: '3. Commercial Investment & Milestone Schedule',
          plainSummary: 'Total project fee is ₹{{commercial_value}} + applicable taxes, billed across project milestones.',
          body: 'Total authorized SOW budget is ₹{{commercial_value}} (plus applicable 18% GST). Advance mobilization invoice is payable upon execution of this SOW to lock dedicated engineering bandwidth.'
        }
      ],
      footerNote: 'Signed SOW automatically activates project onboarding readiness in AGX Business OS.'
    },
    fields_json: [
      { id: 'fld-sow-name', roleId: 'client', type: 'name', label: 'Client Approver Name', required: true, page: 1, xPct: 8, yPct: 62, wPct: 40, hPct: 6 },
      { id: 'fld-sow-email', roleId: 'client', type: 'email', label: 'Client Portal Email', required: true, page: 1, xPct: 52, yPct: 62, wPct: 40, hPct: 6 },
      { id: 'fld-sow-chk', roleId: 'client', type: 'checkbox', label: 'I approve the project scope, timeline & advance billing terms', required: true, page: 1, xPct: 8, yPct: 71, wPct: 84, hPct: 5 },
      { id: 'fld-sow-sig', roleId: 'client', type: 'signature', label: 'Client Signature', required: true, page: 1, xPct: 8, yPct: 79, wPct: 44, hPct: 14 },
      { id: 'fld-sow-date', roleId: 'client', type: 'date', label: 'Approval Date', required: true, page: 1, xPct: 56, yPct: 83, wPct: 30, hPct: 6 }
    ]
  },
  {
    id: 'tpl-agx-retainer-v1',
    name: 'Monthly AI & DevOps Retainer Agreement',
    description: 'Ongoing SLA support, AI prompt tuning, server uptime monitoring, and monthly recurring billing agreement.',
    category: 'Retainer',
    source_type: 'smart_html',
    page_count: 1,
    is_default: 1,
    created_by: 'AGX Legal System',
    roles_json: [
      { id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1, isCounterSigner: false },
      { id: 'agx', name: 'AGX Authorized Signatory', color: '#059669', order: 2, isCounterSigner: true }
    ],
    template_body: {
      subtitle: 'RECURRING AI OPERATIONS, MAINTENANCE & DEVOPS RETAINER',
      intro: 'Effective {{start_date}} through {{expiry_date}}, AGXPERIENCE will provide dedicated monthly engineering maintenance, workflow monitoring, and priority SLA support for {{company_name}} at ₹{{commercial_value}}.',
      sections: [
        {
          id: 'ret-1',
          title: '1. Covered Maintenance & SLA Response',
          plainSummary: 'Covers uptime monitoring, bug fixes, API updates, and priority engineering hours.',
          body: 'Retainer includes proactive server & workflow health checks, dependency updates, AI model prompt optimization, and priority bug resolution for {{project_name}}.'
        },
        {
          id: 'ret-2',
          title: '2. Monthly Billing & Flexible Notice',
          plainSummary: 'Billed monthly with zero lock-in penalty—cancel anytime with 15 days notice.',
          body: 'Retainer fees of ₹{{commercial_value}} are invoiced on the 1st of each billing cycle. Either party may pause or terminate future cycles upon fifteen (15) calendar days written notice.'
        }
      ],
      footerNote: 'Electronic signature binds recurring SLA coverage for the active term.'
    },
    fields_json: [
      { id: 'fld-ret-cl-name', roleId: 'client', type: 'name', label: 'Client Signatory Name', required: true, page: 1, xPct: 8, yPct: 66, wPct: 38, hPct: 6 },
      { id: 'fld-ret-cl-sig', roleId: 'client', type: 'signature', label: 'Client Signature', required: true, page: 1, xPct: 8, yPct: 75, wPct: 38, hPct: 14 },
      { id: 'fld-ret-cl-date', roleId: 'client', type: 'date', label: 'Date', required: true, page: 1, xPct: 8, yPct: 91, wPct: 24, hPct: 5 },
      { id: 'fld-ret-agx-sig', roleId: 'agx', type: 'signature', label: 'AGX Countersignature', required: true, page: 1, xPct: 54, yPct: 75, wPct: 38, hPct: 14 },
      { id: 'fld-ret-agx-date', roleId: 'agx', type: 'date', label: 'Date', required: true, page: 1, xPct: 54, yPct: 91, wPct: 24, hPct: 5 }
    ]
  }
];

function extractClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) {
    return String(fwd).split(',')[0].trim().slice(0, 120);
  }
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 120);
}

function generateSigningToken() {
  return `sig_${crypto.randomBytes(20).toString('hex')}`;
}

export function computeCertificateHash(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export async function ensureDefaultAgreementTemplates({ query, execute }) {
  try {
    const rows = await query('SELECT COUNT(*) AS cnt FROM agreement_templates WHERE deleted_at IS NULL');
    const count = Number(rows?.[0]?.cnt || 0);
    if (count > 0) return;

    for (const tpl of DEFAULT_AGREEMENT_TEMPLATES) {
      await execute(
        `INSERT INTO agreement_templates
         (id, name, description, category, source_type, template_body, file_url, page_count, roles_json, fields_json, is_default, created_by)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE name = name`,
        [
          tpl.id,
          tpl.name,
          tpl.description,
          tpl.category,
          tpl.source_type,
          JSON.stringify(tpl.template_body),
          tpl.page_count,
          JSON.stringify(tpl.roles_json),
          JSON.stringify(tpl.fields_json),
          tpl.is_default,
          tpl.created_by
        ]
      );
    }
    console.log(`✅ [Agreements] Seeded ${DEFAULT_AGREEMENT_TEMPLATES.length} starter DocuSeal-style agreement templates.`);
  } catch (err) {
    console.warn('[Agreements] Starter template seed notice:', err.message);
  }
}

export function registerAgreementSigningRoutes({
  app,
  query,
  execute,
  withTransaction,
  requireCrmModuleAccess,
  checkRateLimit,
  createInternalNotification,
  writeServerAuditLog,
  parseDbJsonFields,
  sanitizeRowForTransport,
  getPartnershipScope,
  isRowVisibleToPartnership
}) {
  // 1. Admin: Send an agreement for electronic signature (creates signer tokens + snapshots template)
  app.post('/api/crm/agreements/:id/send', requireCrmModuleAccess('documents', 'POST'), async (req, res) => {
    const { id: agreementId } = req.params;
    const body = req.body || {};

    try {
      const incomingSigners = Array.isArray(body.signers) ? body.signers.filter((s) => s && s.name && s.email) : [];
      if (incomingSigners.length === 0) {
        return res.status(400).json({ success: false, error: 'At least one signer with name and email is required' });
      }

      const ip = extractClientIp(req);
      const ua = String(req.headers['user-agent'] || '').slice(0, 500);
      const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;

      const outcome = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
        const agrRows = await txQuery('SELECT * FROM agreements WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [agreementId]);
        const agreement = agrRows?.[0];
        if (!agreement) {
          const err = new Error('Agreement not found');
          err.statusCode = 404;
          throw err;
        }
        if (scope && !isRowVisibleToPartnership('agreements', agreement, scope)) {
          const err = new Error('Forbidden: Agreement is outside your partnership scope');
          err.statusCode = 403;
          throw err;
        }
        if (agreement.status === 'Signed') {
          const err = new Error('This agreement is already fully signed. Duplicate it to send a new version.');
          err.statusCode = 409;
          throw err;
        }

        // Revoke previous active signer records on re-send
        await txExec('UPDATE agreement_signers SET deleted_at = CURRENT_TIMESTAMP WHERE agreement_id = ? AND deleted_at IS NULL', [agreementId]);

        const signingOrder = body.signingOrder === 'sequential' ? 'sequential' : 'parallel';
        const mergedFieldValues = {
          ...(typeof agreement.field_values_json === 'string'
            ? (() => { try { return JSON.parse(agreement.field_values_json); } catch { return {}; } })()
            : (agreement.field_values_json || {})),
          ...(body.fieldValues && typeof body.fieldValues === 'object' ? body.fieldValues : {})
        };

        const fields = Array.isArray(body.fields)
          ? body.fields
          : (typeof agreement.fields_json === 'string'
            ? (() => { try { return JSON.parse(agreement.fields_json); } catch { return []; } })()
            : (agreement.fields_json || []));

        const renderedBody = body.renderedBody !== undefined ? body.renderedBody : agreement.rendered_body;

        const createdSigners = [];
        for (let i = 0; i < incomingSigners.length; i++) {
          const s = incomingSigners[i];
          const signerId = crypto.randomUUID ? crypto.randomUUID() : `sgn_${crypto.randomBytes(8).toString('hex')}`;
          const signingToken = generateSigningToken();
          const roleId = String(s.roleId || 'client');
          const roleName = String(s.roleName || 'Client Signatory');
          const order = Number(s.signerOrder) || (i + 1);
          const isAutoAgx = Boolean(body.autoStampAgx) && roleId === 'agx';
          const todayStr = new Date().toISOString().slice(0, 10);

          let signerFieldVals = {};
          if (isAutoAgx) {
            for (const f of fields) {
              if (f.roleId === 'agx') {
                if (f.type === 'date') signerFieldVals[f.id] = todayStr;
                else if (f.type === 'name') signerFieldVals[f.id] = s.name;
                else if (f.type === 'email') signerFieldVals[f.id] = s.email;
                else if (f.type === 'signature' || f.type === 'initials') {
                  signerFieldVals[f.id] = body.agxSignatureUrl || '/signature.png';
                }
                Object.assign(mergedFieldValues, signerFieldVals);
              }
            }
          }

          await txExec(
            `INSERT INTO agreement_signers
             (id, agreement_id, role_id, role_name, signer_order, name, email, phone, company, signing_token,
              status, signature_data, signature_type, field_values_json, signed_at, ip_address, user_agent)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              signerId,
              agreementId,
              roleId,
              roleName,
              order,
              String(s.name).trim(),
              String(s.email).trim().toLowerCase(),
              s.phone ? String(s.phone).trim() : null,
              s.company ? String(s.company).trim() : null,
              signingToken,
              isAutoAgx ? 'Signed' : 'Pending',
              isAutoAgx ? (body.agxSignatureUrl || '/signature.png') : null,
              isAutoAgx ? 'stamp' : null,
              JSON.stringify(signerFieldVals),
              isAutoAgx ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
              isAutoAgx ? ip : null,
              isAutoAgx ? ua : null
            ]
          );

          const [savedSigner] = await txQuery('SELECT * FROM agreement_signers WHERE id = ? LIMIT 1', [signerId]);
          createdSigners.push(savedSigner);
        }

        const anyPending = createdSigners.some((s) => s.status !== 'Signed');
        const nextStatus = anyPending ? 'Sent' : 'Signed';
        const nowSql = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const certHash = !anyPending
          ? computeCertificateHash({ agreementId, fields, mergedFieldValues, signers: createdSigners.map((s) => ({ id: s.id, email: s.email, signed_at: s.signed_at })) })
          : null;

        await txExec(
          `UPDATE agreements
           SET status = ?, signing_mode = 'esig', signing_order = ?,
               rendered_body = ?, fields_json = ?, field_values_json = ?,
               sent_at = COALESCE(sent_at, ?),
               signed_date = COALESCE(?, signed_date),
               completed_at = COALESCE(?, completed_at),
               certificate_hash = COALESCE(?, certificate_hash)
           WHERE id = ?`,
          [
            nextStatus,
            signingOrder,
            renderedBody ? (typeof renderedBody === 'string' ? renderedBody : JSON.stringify(renderedBody)) : null,
            JSON.stringify(fields || []),
            JSON.stringify(mergedFieldValues || {}),
            nowSql,
            !anyPending ? new Date().toISOString().slice(0, 10) : null,
            !anyPending ? nowSql : null,
            certHash,
            agreementId
          ]
        );

        const evtId = crypto.randomUUID ? crypto.randomUUID() : `evt_${crypto.randomBytes(8).toString('hex')}`;
        await txExec(
          `INSERT INTO agreement_events (id, agreement_id, signer_id, event_type, actor_name, actor_email, ip_address, user_agent, metadata_json)
           VALUES (?, ?, NULL, 'sent', ?, ?, ?, ?, ?)`,
          [
            evtId,
            agreementId,
            req.user.fullName || req.user.email,
            req.user.email || null,
            ip,
            ua,
            JSON.stringify({
              signingOrder,
              signerCount: createdSigners.length,
              recipients: createdSigners.map((s) => ({ name: s.name, email: s.email, role: s.role_name, autoStamped: s.status === 'Signed' }))
            })
          ]
        );

        const [updatedAgreement] = await txQuery('SELECT * FROM agreements WHERE id = ? LIMIT 1', [agreementId]);
        const events = await txQuery('SELECT * FROM agreement_events WHERE agreement_id = ? ORDER BY created_at ASC', [agreementId]);
        return {
          agreement: parseDbJsonFields(sanitizeRowForTransport('agreements', updatedAgreement)),
          signers: createdSigners.map((s) => parseDbJsonFields(s)),
          events: (events || []).map((e) => parseDbJsonFields(e))
        };
      });

      await writeServerAuditLog({
        userName: req.user.fullName,
        userRole: req.user.role,
        actionType: 'UPDATE',
        entityType: 'Agreement',
        entityId: agreementId,
        description: `Dispatched e-signature links for "${outcome.agreement.name}" to ${outcome.signers.map((s) => s.email).join(', ')}`
      });

      res.json({ success: true, data: outcome, mysqlPersisted: true });
    } catch (err) {
      console.error('[Agreement Send Error]', err.message);
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  });

  // 2. Admin: Void an active signing envelope
  app.post('/api/crm/agreements/:id/void', requireCrmModuleAccess('documents', 'PUT'), async (req, res) => {
    const { id: agreementId } = req.params;
    const reason = String(req.body?.reason || 'Voided by administrator').trim();
    const ip = extractClientIp(req);
    const ua = String(req.headers['user-agent'] || '').slice(0, 500);

    try {
      const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;
      const result = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
        const rows = await txQuery('SELECT * FROM agreements WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [agreementId]);
        const agr = rows?.[0];
        if (!agr) {
          const err = new Error('Agreement not found');
          err.statusCode = 404;
          throw err;
        }
        if (scope && !isRowVisibleToPartnership('agreements', agr, scope)) {
          const err = new Error('Forbidden');
          err.statusCode = 403;
          throw err;
        }
        await txExec('UPDATE agreements SET status = ?, declined_reason = ? WHERE id = ?', ['Voided', reason, agreementId]);
        const evtId = crypto.randomUUID ? crypto.randomUUID() : `evt_${crypto.randomBytes(8).toString('hex')}`;
        await txExec(
          `INSERT INTO agreement_events (id, agreement_id, event_type, actor_name, actor_email, ip_address, user_agent, metadata_json)
           VALUES (?, ?, 'voided', ?, ?, ?, ?, ?)`,
          [evtId, agreementId, req.user.fullName || 'Admin', req.user.email || null, ip, ua, JSON.stringify({ reason })]
        );
        const [updated] = await txQuery('SELECT * FROM agreements WHERE id = ? LIMIT 1', [agreementId]);
        const signers = await txQuery('SELECT * FROM agreement_signers WHERE agreement_id = ? AND deleted_at IS NULL ORDER BY signer_order ASC', [agreementId]);
        return {
          agreement: parseDbJsonFields(sanitizeRowForTransport('agreements', updated)),
          signers: (signers || []).map((s) => parseDbJsonFields(s))
        };
      });

      await writeServerAuditLog({
        userName: req.user.fullName,
        userRole: req.user.role,
        actionType: 'UPDATE',
        entityType: 'Agreement',
        entityId: agreementId,
        description: `Voided agreement signing links (${reason})`
      });

      res.json({ success: true, data: result });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  });

  // 3. Admin: Fetch full signing certificate & audit trail
  app.get('/api/crm/agreements/:id/certificate', requireCrmModuleAccess('documents', 'GET'), async (req, res) => {
    const { id: agreementId } = req.params;
    try {
      const rows = await query('SELECT * FROM agreements WHERE id = ? AND deleted_at IS NULL LIMIT 1', [agreementId]);
      const agr = rows?.[0];
      if (!agr) return res.status(404).json({ success: false, error: 'Agreement not found' });

      const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;
      if (scope && !isRowVisibleToPartnership('agreements', agr, scope)) {
        return res.status(403).json({ success: false, error: 'Forbidden' });
      }

      const [signers, events] = await Promise.all([
        query('SELECT * FROM agreement_signers WHERE agreement_id = ? AND deleted_at IS NULL ORDER BY signer_order ASC', [agreementId]),
        query('SELECT * FROM agreement_events WHERE agreement_id = ? ORDER BY created_at ASC', [agreementId])
      ]);

      res.json({
        success: true,
        data: {
          agreement: parseDbJsonFields(sanitizeRowForTransport('agreements', agr)),
          signers: (signers || []).map((s) => parseDbJsonFields(s)),
          events: (events || []).map((e) => parseDbJsonFields(e))
        }
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Public: Fetch signing session by magic token (no login required, rate-limited)
  app.get('/api/sign/:token', async (req, res) => {
    const ip = extractClientIp(req);
    if (!checkRateLimit(`sign_get:${ip}`, 120, 15 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many requests. Please try again in a few minutes.' });
    }
    const token = String(req.params.token || '').trim();
    if (!token) return res.status(400).json({ success: false, error: 'Signing token is required' });

    try {
      const ua = String(req.headers['user-agent'] || '').slice(0, 500);
      const data = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
        const sRows = await txQuery('SELECT * FROM agreement_signers WHERE signing_token = ? AND deleted_at IS NULL LIMIT 1', [token]);
        const signer = sRows?.[0];
        if (!signer) {
          const err = new Error('Signing link not found or revoked');
          err.statusCode = 404;
          throw err;
        }
        const aRows = await txQuery('SELECT * FROM agreements WHERE id = ? AND deleted_at IS NULL LIMIT 1', [signer.agreement_id]);
        const agreement = aRows?.[0];
        if (!agreement) {
          const err = new Error('Agreement no longer exists');
          err.statusCode = 404;
          throw err;
        }

        // Track first view cleanly
        if (signer.status === 'Pending' && agreement.status !== 'Voided' && agreement.status !== 'Cancelled' && agreement.status !== 'Signed') {
          const nowSql = new Date().toISOString().slice(0, 19).replace('T', ' ');
          await txExec(
            'UPDATE agreement_signers SET status = ?, viewed_at = COALESCE(viewed_at, ?), ip_address = COALESCE(ip_address, ?), user_agent = COALESCE(user_agent, ?) WHERE id = ?',
            ['Viewed', nowSql, ip, ua, signer.id]
          );
          if (agreement.status === 'Sent') {
            await txExec('UPDATE agreements SET status = ? WHERE id = ?', ['Viewed', agreement.id]);
            agreement.status = 'Viewed';
          }
          signer.status = 'Viewed';
          signer.viewed_at = signer.viewed_at || nowSql;
          const evtId = crypto.randomUUID ? crypto.randomUUID() : `evt_${crypto.randomBytes(8).toString('hex')}`;
          await txExec(
            `INSERT INTO agreement_events (id, agreement_id, signer_id, event_type, actor_name, actor_email, ip_address, user_agent)
             VALUES (?, ?, ?, 'viewed', ?, ?, ?, ?)`,
            [evtId, agreement.id, signer.id, signer.name, signer.email, ip, ua]
          );
        }

        const allSigners = await txQuery(
          'SELECT id, role_id, role_name, signer_order, name, status, signed_at, signature_data, signature_type, field_values_json FROM agreement_signers WHERE agreement_id = ? AND deleted_at IS NULL ORDER BY signer_order ASC',
          [agreement.id]
        );
        const events = await txQuery(
          'SELECT id, agreement_id, signer_id, event_type, actor_name, actor_email, ip_address, created_at FROM agreement_events WHERE agreement_id = ? ORDER BY created_at ASC',
          [agreement.id]
        );

        let canSignNow = signer.status !== 'Signed' && signer.status !== 'Declined' && !['Voided', 'Cancelled', 'Signed', 'Declined'].includes(agreement.status);
        let waitingForPreviousSigner = null;
        if (canSignNow && agreement.signing_order === 'sequential') {
          const blocking = (allSigners || []).find((other) => Number(other.signer_order) < Number(signer.signer_order) && other.status !== 'Signed');
          if (blocking) {
            canSignNow = false;
            waitingForPreviousSigner = `${blocking.name} (${blocking.role_name})`;
          }
        }

        return {
          agreement: parseDbJsonFields(sanitizeRowForTransport('agreements', agreement)),
          signer: parseDbJsonFields(signer),
          allSigners: (allSigners || []).map((s) => parseDbJsonFields(s)),
          events: (events || []).map((e) => parseDbJsonFields(e)),
          canSignNow,
          waitingForPreviousSigner
        };
      });

      res.json({ success: true, data });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  });

  // 5. Public: Submit signature & field values (computes SHA-256 certificate seal)
  app.post('/api/sign/:token/submit', async (req, res) => {
    const ip = extractClientIp(req);
    if (!checkRateLimit(`sign_submit:${ip}`, 40, 15 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many submission attempts. Please wait a few minutes.' });
    }
    const token = String(req.params.token || '').trim();
    const { signatureData, signatureType = 'draw', fieldValues = {}, signerNameOverride } = req.body || {};
    if (!token) return res.status(400).json({ success: false, error: 'Signing token is required' });

    const ua = String(req.headers['user-agent'] || '').slice(0, 500);

    try {
      const outcome = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
        const sRows = await txQuery('SELECT * FROM agreement_signers WHERE signing_token = ? AND deleted_at IS NULL FOR UPDATE', [token]);
        const signer = sRows?.[0];
        if (!signer) {
          const err = new Error('Signing link not found or revoked');
          err.statusCode = 404;
          throw err;
        }
        const aRows = await txQuery('SELECT * FROM agreements WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [signer.agreement_id]);
        const agreement = aRows?.[0];
        if (!agreement) {
          const err = new Error('Agreement not found');
          err.statusCode = 404;
          throw err;
        }
        if (['Voided', 'Cancelled', 'Declined'].includes(agreement.status)) {
          const err = new Error(`Agreement is ${agreement.status} and cannot be signed`);
          err.statusCode = 409;
          throw err;
        }
        if (signer.status === 'Signed') {
          const err = new Error('You have already signed this agreement');
          err.statusCode = 409;
          throw err;
        }

        const allSigners = await txQuery(
          'SELECT * FROM agreement_signers WHERE agreement_id = ? AND deleted_at IS NULL ORDER BY signer_order ASC FOR UPDATE',
          [agreement.id]
        );
        if (agreement.signing_order === 'sequential') {
          const blocking = allSigners.find((other) => Number(other.signer_order) < Number(signer.signer_order) && other.status !== 'Signed');
          if (blocking) {
            const err = new Error(`Sequential signing active: waiting for ${blocking.name} (${blocking.role_name}) first`);
            err.statusCode = 409;
            throw err;
          }
        }

        const parsedFields = typeof agreement.fields_json === 'string'
          ? (() => { try { return JSON.parse(agreement.fields_json); } catch { return []; } })()
          : (agreement.fields_json || []);

        const roleFields = parsedFields.filter((f) => f.roleId === signer.role_id);
        const needsSignature = roleFields.length === 0 || roleFields.some((f) => f.type === 'signature' && f.required);
        if (needsSignature && (!signatureData || String(signatureData).trim().length < 5)) {
          const err = new Error('Please draw, type, or upload your signature before submitting');
          err.statusCode = 400;
          throw err;
        }

        for (const f of roleFields) {
          if (!f.required) continue;
          const val = fieldValues?.[f.id];
          if (f.type === 'signature') {
            if (!val && !signatureData) {
              const err = new Error(`Required field missing: ${f.label}`);
              err.statusCode = 400;
              throw err;
            }
          } else if (f.type === 'checkbox') {
            if (val !== true && val !== 'true') {
              const err = new Error(`Please check required confirmation: ${f.label}`);
              err.statusCode = 400;
              throw err;
            }
          } else if (val === undefined || val === null || String(val).trim() === '') {
            const err = new Error(`Required field missing: ${f.label}`);
            err.statusCode = 400;
            throw err;
          }
        }

        const nowSql = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const cleanSignerVals = { ...(fieldValues || {}) };
        for (const f of roleFields) {
          if (f.type === 'signature' && !cleanSignerVals[f.id] && signatureData) {
            cleanSignerVals[f.id] = signatureData;
          }
          if (f.type === 'date' && !cleanSignerVals[f.id]) {
            cleanSignerVals[f.id] = new Date().toISOString().slice(0, 10);
          }
        }

        const finalName = signerNameOverride && String(signerNameOverride).trim()
          ? String(signerNameOverride).trim()
          : signer.name;

        await txExec(
          `UPDATE agreement_signers
           SET name = ?, status = 'Signed', signature_data = ?, signature_type = ?,
               field_values_json = ?, signed_at = ?, ip_address = ?, user_agent = ?
           WHERE id = ?`,
          [
            finalName,
            signatureData || null,
            signatureType,
            JSON.stringify(cleanSignerVals),
            nowSql,
            ip,
            ua,
            signer.id
          ]
        );

        const existingGlobalVals = typeof agreement.field_values_json === 'string'
          ? (() => { try { return JSON.parse(agreement.field_values_json); } catch { return {}; } })()
          : (agreement.field_values_json || {});
        const mergedFieldValues = { ...existingGlobalVals, ...cleanSignerVals };

        const signedEvtId = crypto.randomUUID ? crypto.randomUUID() : `evt_${crypto.randomBytes(8).toString('hex')}`;
        await txExec(
          `INSERT INTO agreement_events (id, agreement_id, signer_id, event_type, actor_name, actor_email, ip_address, user_agent, metadata_json)
           VALUES (?, ?, ?, 'signed', ?, ?, ?, ?, ?)`,
          [signedEvtId, agreement.id, signer.id, finalName, signer.email, ip, ua, JSON.stringify({ signatureType, roleName: signer.role_name })]
        );

        const refreshedSigners = await txQuery(
          'SELECT * FROM agreement_signers WHERE agreement_id = ? AND deleted_at IS NULL ORDER BY signer_order ASC',
          [agreement.id]
        );
        const allComplete = refreshedSigners.every((s) => s.status === 'Signed');

        let certificateHash = agreement.certificate_hash || null;
        if (allComplete) {
          certificateHash = computeCertificateHash({
            agreementId: agreement.id,
            name: agreement.name,
            renderedBody: agreement.rendered_body,
            fields: parsedFields,
            mergedFieldValues,
            signers: refreshedSigners.map((s) => ({
              id: s.id,
              role: s.role_name,
              name: s.name,
              email: s.email,
              signedAt: s.signed_at,
              ipAddress: s.ip_address
            }))
          });
          await txExec(
            `UPDATE agreements
             SET status = 'Signed', signed_date = ?, completed_at = ?, field_values_json = ?, certificate_hash = ?
             WHERE id = ?`,
            [new Date().toISOString().slice(0, 10), nowSql, JSON.stringify(mergedFieldValues), certificateHash, agreement.id]
          );
          const compEvtId = crypto.randomUUID ? crypto.randomUUID() : `evt_${crypto.randomBytes(8).toString('hex')}`;
          await txExec(
            `INSERT INTO agreement_events (id, agreement_id, signer_id, event_type, actor_name, actor_email, ip_address, user_agent, metadata_json)
             VALUES (?, ?, NULL, 'completed', 'AGX Signature Vault', NULL, ?, ?, ?)`,
            [compEvtId, agreement.id, ip, ua, JSON.stringify({ certificateHash })]
          );
        } else {
          await txExec(
            'UPDATE agreements SET status = ?, field_values_json = ? WHERE id = ?',
            ['Partially Signed', JSON.stringify(mergedFieldValues), agreement.id]
          );
        }

        const [updatedAgreement] = await txQuery('SELECT * FROM agreements WHERE id = ? LIMIT 1', [agreement.id]);
        const [updatedSigner] = await txQuery('SELECT * FROM agreement_signers WHERE id = ? LIMIT 1', [signer.id]);
        const events = await txQuery(
          'SELECT id, agreement_id, signer_id, event_type, actor_name, actor_email, ip_address, created_at FROM agreement_events WHERE agreement_id = ? ORDER BY created_at ASC',
          [agreement.id]
        );

        return {
          completed: allComplete,
          agreement: parseDbJsonFields(sanitizeRowForTransport('agreements', updatedAgreement)),
          signer: parseDbJsonFields(updatedSigner),
          allSigners: refreshedSigners.map((s) => ({
            id: s.id,
            role_id: s.role_id,
            role_name: s.role_name,
            signer_order: s.signer_order,
            name: s.name,
            status: s.status,
            signed_at: s.signed_at,
            signature_data: s.signature_data,
            signature_type: s.signature_type,
            field_values_json: parseDbJsonFields({ v: s.field_values_json }).v
          })),
          events: (events || []).map((e) => parseDbJsonFields(e))
        };
      });

      await createInternalNotification({
        title: outcome.completed ? 'Agreement Signed & Sealed ✍️' : 'Signer Completed Agreement Step ✍️',
        message: outcome.completed
          ? `${outcome.signer.name} completed signing "${outcome.agreement.name}". Certificate SHA-256 sealed.`
          : `${outcome.signer.name} signed "${outcome.agreement.name}". Waiting on remaining signer(s).`,
        type: outcome.completed ? 'success' : 'info',
        targetRole: 'documents',
        link: 'documents'
      });

      await writeServerAuditLog({
        userName: outcome.signer.name,
        userRole: 'Client Signatory',
        actionType: 'UPDATE',
        entityType: 'Agreement',
        entityId: outcome.agreement.id,
        description: `Electronic signature recorded for "${outcome.agreement.name}" by ${outcome.signer.name} (${outcome.signer.email}) from IP ${ip}`
      });

      res.json({ success: true, data: outcome, mysqlPersisted: true });
    } catch (err) {
      console.error('[Agreement Sign Submit Error]', err.message);
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  });

  // 6. Public: Decline to sign with reason
  app.post('/api/sign/:token/decline', async (req, res) => {
    const ip = extractClientIp(req);
    if (!checkRateLimit(`sign_decline:${ip}`, 30, 15 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many requests.' });
    }
    const token = String(req.params.token || '').trim();
    const reason = String(req.body?.reason || '').trim();
    if (!token) return res.status(400).json({ success: false, error: 'Signing token is required' });
    if (!reason) return res.status(400).json({ success: false, error: 'Please provide a brief reason for declining' });

    const ua = String(req.headers['user-agent'] || '').slice(0, 500);

    try {
      const outcome = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
        const sRows = await txQuery('SELECT * FROM agreement_signers WHERE signing_token = ? AND deleted_at IS NULL FOR UPDATE', [token]);
        const signer = sRows?.[0];
        if (!signer) {
          const err = new Error('Signing link not found');
          err.statusCode = 404;
          throw err;
        }
        const aRows = await txQuery('SELECT * FROM agreements WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [signer.agreement_id]);
        const agreement = aRows?.[0];
        if (!agreement || agreement.status === 'Signed') {
          const err = new Error('Signed agreements cannot be declined');
          err.statusCode = 409;
          throw err;
        }

        const nowSql = new Date().toISOString().slice(0, 19).replace('T', ' ');
        await txExec(
          'UPDATE agreement_signers SET status = ?, declined_at = ?, decline_reason = ?, ip_address = ?, user_agent = ? WHERE id = ?',
          ['Declined', nowSql, reason, ip, ua, signer.id]
        );
        await txExec(
          'UPDATE agreements SET status = ?, declined_reason = ? WHERE id = ?',
          ['Declined', reason, agreement.id]
        );
        const evtId = crypto.randomUUID ? crypto.randomUUID() : `evt_${crypto.randomBytes(8).toString('hex')}`;
        await txExec(
          `INSERT INTO agreement_events (id, agreement_id, signer_id, event_type, actor_name, actor_email, ip_address, user_agent, metadata_json)
           VALUES (?, ?, ?, 'declined', ?, ?, ?, ?, ?)`,
          [evtId, agreement.id, signer.id, signer.name, signer.email, ip, ua, JSON.stringify({ reason })]
        );

        return { agreementName: agreement.name, agreementId: agreement.id, signerName: signer.name, signerEmail: signer.email };
      });

      await createInternalNotification({
        title: 'Agreement Declined ⚠️',
        message: `${outcome.signerName} declined "${outcome.agreementName}": "${reason}"`,
        type: 'warning',
        targetRole: 'documents',
        link: 'documents'
      });

      await writeServerAuditLog({
        userName: outcome.signerName,
        userRole: 'Client Signatory',
        actionType: 'UPDATE',
        entityType: 'Agreement',
        entityId: outcome.agreementId,
        description: `Agreement "${outcome.agreementName}" declined by ${outcome.signerName}: ${reason}`
      });

      res.json({ success: true });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  });
}
