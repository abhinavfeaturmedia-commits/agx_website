import type { PDFDocument as PdfLibDocument } from 'pdf-lib';
import {
  Agreement,
  AgreementEvent,
  AgreementFieldSchema,
  AgreementSigner,
  AgreementTemplateBody
} from '../types/crm';
import { AGX_BRAND, getActiveBrandConfig } from './pdfTemplates';

export interface AgreementTemplateVariables {
  client_name: string;
  company_name: string;
  client_email: string;
  project_name: string;
  commercial_value: string;
  start_date: string;
  expiry_date: string;
  agx_signatory: string;
  agreement_title: string;
}

export function buildAgreementTemplateVariables(params: {
  clientName?: string;
  companyName?: string;
  clientEmail?: string;
  projectName?: string;
  commercialValue?: number;
  startDate?: string;
  expiryDate?: string;
  agreementTitle?: string;
}): AgreementTemplateVariables {
  const brand = getActiveBrandConfig();
  return {
    client_name: params.clientName || params.companyName || 'Authorized Client Representative',
    company_name: params.companyName || params.clientName || 'Client Organization',
    client_email: params.clientEmail || '',
    project_name: params.projectName || 'Custom Engineering & AI Automation Engagement',
    commercial_value: Number(params.commercialValue || 0).toLocaleString('en-IN'),
    start_date: params.startDate || new Date().toISOString().split('T')[0],
    expiry_date: params.expiryDate || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    agx_signatory: brand.signatoryName || AGX_BRAND.signatoryName,
    agreement_title: params.agreementTitle || 'Service Agreement'
  };
}

export function interpolateTemplateVariables(text: string, vars: Partial<AgreementTemplateVariables>): string {
  if (!text) return '';
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key) => {
    const val = (vars as Record<string, string | undefined>)[key];
    return val !== undefined && val !== '' ? String(val) : full;
  });
}

export function renderSmartBodyWithVars(
  body: AgreementTemplateBody | null | undefined,
  vars: Partial<AgreementTemplateVariables>
): AgreementTemplateBody | null {
  if (!body) return null;
  return {
    subtitle: body.subtitle ? interpolateTemplateVariables(body.subtitle, vars) : undefined,
    intro: body.intro ? interpolateTemplateVariables(body.intro, vars) : undefined,
    sections: (body.sections || []).map((s) => ({
      ...s,
      title: interpolateTemplateVariables(s.title, vars),
      plainSummary: s.plainSummary ? interpolateTemplateVariables(s.plainSummary, vars) : undefined,
      body: interpolateTemplateVariables(s.body, vars)
    })),
    footerNote: body.footerNote ? interpolateTemplateVariables(body.footerNote, vars) : undefined
  };
}

export function buildSigningUrl(signingToken: string): string {
  if (!signingToken) return '';
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://agxperience.com';
  return `${origin}/sign?token=${encodeURIComponent(signingToken)}`;
}

export function buildWhatsappInviteText(params: {
  recipientName: string;
  agreementName: string;
  companyName?: string;
  signingUrl: string;
}): string {
  return (
    `Hi ${params.recipientName},\n\n` +
    `Your *${params.agreementName}* from *AGXPERIENCE* is ready for electronic review and signature.\n` +
    (params.companyName ? `Account: ${params.companyName}\n` : '') +
    `\nReview & Sign securely in 30 seconds (no login needed):\n${params.signingUrl}\n\n` +
    `Once signed, you will immediately receive a copy with the cryptographic signature certificate.`
  );
}

export function buildEmailInviteText(params: {
  recipientName: string;
  agreementName: string;
  commercialValue?: number;
  signingUrl: string;
}): { subject: string; body: string } {
  const brand = getActiveBrandConfig();
  return {
    subject: `Action Required: Sign "${params.agreementName}" — ${brand.enterpriseName}`,
    body:
      `Dear ${params.recipientName},\n\n` +
      `Please review and electronically sign "${params.agreementName}"` +
      (params.commercialValue ? ` (Engagement Value: INR ${params.commercialValue.toLocaleString('en-IN')})` : '') +
      ` to finalize onboarding with ${brand.enterpriseName}.\n\n` +
      `Open Guided Signing Room:\n${params.signingUrl}\n\n` +
      `You can review the summary or full legal clauses and draw, type, or upload your signature from mobile or desktop.\n\n` +
      `Warm regards,\n${brand.signatoryName}\n${brand.enterpriseName}`
  };
}

/**
 * Standard PDF Type-1 fonts use WinAnsi encoding.
 * Convert Rupee, arrows, bullets, and smart punctuation cleanly so pdf-lib never throws.
 */
function toWinAnsi(text: string): string {
  return String(text || '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/[•●▪]/g, '*')
    .replace(/→/g, '->')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[✅✓✔]/g, '[OK]')
    .replace(/[⚠️❌✖]/g, '[!]')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function wrapLines(text: string, maxChars: number): string[] {
  const clean = toWinAnsi(text).replace(/\r\n/g, '\n');
  const out: string[] = [];
  for (const para of clean.split('\n')) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      if ((line + ' ' + words[i]).length <= maxChars) {
        line += ' ' + words[i];
      } else {
        out.push(line);
        line = words[i];
      }
    }
    out.push(line);
  }
  return out;
}

async function fetchImageBytes(urlOrDataUrl: string): Promise<{ bytes: Uint8Array; kind: 'png' | 'jpg' } | null> {
  try {
    if (!urlOrDataUrl) return null;
    if (urlOrDataUrl.startsWith('data:image/')) {
      const isJpg = urlOrDataUrl.startsWith('data:image/jpeg') || urlOrDataUrl.startsWith('data:image/jpg');
      const base64 = urlOrDataUrl.split(',')[1];
      if (!base64) return null;
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { bytes, kind: isJpg ? 'jpg' : 'png' };
    }
    const res = await fetch(urlOrDataUrl);
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const buf = new Uint8Array(await res.arrayBuffer());
    const kind: 'png' | 'jpg' = ct.includes('jpeg') || ct.includes('jpg') || urlOrDataUrl.toLowerCase().endsWith('.jpg') ? 'jpg' : 'png';
    return { bytes: buf, kind };
  } catch {
    return null;
  }
}

export async function downloadSignedAgreementPdf(params: {
  agreement: Agreement;
  signers?: AgreementSigner[];
  events?: AgreementEvent[];
}): Promise<void> {
  const { agreement, signers = [], events = [] } = params;
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');

  const mergedValues: Record<string, string | boolean> = { ...(agreement.fieldValues || {}) };
  for (const s of signers) {
    if (s.fieldValues) Object.assign(mergedValues, s.fieldValues);
  }

  let pdfDoc: PdfLibDocument;
  const hasUploadedPdf = Boolean(agreement.fileUrl && agreement.fileUrl !== '#' && agreement.fileUrl.toLowerCase().includes('.pdf'));

  if (hasUploadedPdf && agreement.fileUrl) {
    try {
      const resp = await fetch(agreement.fileUrl);
      if (!resp.ok) throw new Error('Could not fetch source PDF');
      const existingBytes = await resp.arrayBuffer();
      pdfDoc = await PDFDocument.load(existingBytes);
    } catch {
      pdfDoc = await PDFDocument.create();
    }
  } else {
    pdfDoc = await PDFDocument.create();
  }

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);
  const brand = getActiveBrandConfig();

  const fields: AgreementFieldSchema[] = agreement.fields || [];

  // If no existing PDF pages were loaded, synthesize clean A4 document pages from renderedBody
  if (pdfDoc.getPageCount() === 0) {
    const pageW = 595.28;
    const pageH = 841.89;
    let page = pdfDoc.addPage([pageW, pageH]);
    let y = pageH - 52;

    const ensureSpace = (needed: number) => {
      if (y - needed < 64) {
        page = pdfDoc.addPage([pageW, pageH]);
        y = pageH - 52;
      }
    };

    // Header banner
    page.drawRectangle({ x: 40, y: y - 10, width: pageW - 80, height: 34, color: rgb(0.06, 0.08, 0.12) });
    page.drawText(toWinAnsi(`${brand.enterpriseName}  |  LEGAL AGREEMENT`), {
      x: 52,
      y: y + 2,
      size: 11,
      font: fontBold,
      color: rgb(0.8, 1, 0)
    });
    page.drawText(toWinAnsi(`Status: ${agreement.status.toUpperCase()}`), {
      x: pageW - 165,
      y: y + 2,
      size: 9,
      font: fontBold,
      color: rgb(1, 1, 1)
    });
    y -= 36;

    page.drawText(toWinAnsi(agreement.name), { x: 40, y, size: 16, font: fontBold, color: rgb(0.07, 0.09, 0.14) });
    y -= 18;
    page.drawText(
      toWinAnsi(`Type: ${agreement.agreementType}  |  Client: ${agreement.clientName}  |  Value: Rs. ${(agreement.commercialValue || 0).toLocaleString('en-IN')}`),
      { x: 40, y, size: 9, font: fontRegular, color: rgb(0.35, 0.39, 0.45) }
    );
    y -= 14;
    page.drawText(
      toWinAnsi(`Effective: ${agreement.startDate || 'N/A'} to ${agreement.expiryDate || 'N/A'}`),
      { x: 40, y, size: 9, font: fontRegular, color: rgb(0.35, 0.39, 0.45) }
    );
    y -= 18;
    page.drawLine({ start: { x: 40, y }, end: { x: pageW - 40, y }, thickness: 1, color: rgb(0.85, 0.87, 0.9) });
    y -= 18;

    const body = agreement.renderedBody;
    if (body?.intro) {
      for (const ln of wrapLines(body.intro, 92)) {
        ensureSpace(16);
        page.drawText(ln, { x: 40, y, size: 10, font: fontRegular, color: rgb(0.15, 0.18, 0.24) });
        y -= 14;
      }
      y -= 8;
    }

    const sections = body?.sections || [
      { id: 's1', title: '1. Scope & Deliverables', body: 'Service Provider will deliver agreed software engineering and AI workflow services.' },
      { id: 's2', title: '2. Intellectual Property & Confidentiality', body: 'All bespoke client deliverables vest in Client upon full settlement; confidential data remains protected for 2 years.' },
      { id: 's3', title: '3. Governing Law', body: 'Governed by the laws of India and Information Technology Act, 2000 Section 10A.' }
    ];

    for (const sec of sections) {
      ensureSpace(44);
      page.drawText(toWinAnsi(sec.title), { x: 40, y, size: 11, font: fontBold, color: rgb(0.07, 0.09, 0.14) });
      y -= 15;
      for (const ln of wrapLines(sec.body, 94)) {
        ensureSpace(15);
        page.drawText(ln, { x: 40, y, size: 9.5, font: fontRegular, color: rgb(0.22, 0.25, 0.32) });
        y -= 13.5;
      }
      y -= 8;
    }

    // Ensure at least as many pages exist as max field page if fields are pinned on page 2
    const maxFieldPage = fields.reduce((m, f) => Math.max(m, Number(f.page) || 1), 1);
    while (pdfDoc.getPageCount() < maxFieldPage) {
      pdfDoc.addPage([pageW, pageH]);
    }
  }

  // Stamp filled fields & signatures across target pages
  const pages = pdfDoc.getPages();
  for (const field of fields) {
    const pageIdx = Math.max(0, Math.min(pages.length - 1, (Number(field.page) || 1) - 1));
    const page = pages[pageIdx];
    const { width: pW, height: pH } = page.getSize();
    const x = (field.xPct / 100) * pW;
    const w = (field.wPct / 100) * pW;
    const h = (field.hPct / 100) * pH;
    const y = pH - ((field.yPct + field.hPct) / 100) * pH;

    let rawVal = mergedValues[field.id];
    if ((rawVal === undefined || rawVal === '') && (field.type === 'signature' || field.type === 'initials')) {
      const roleSigner = signers.find((s) => s.roleId === field.roleId && s.signatureData);
      if (roleSigner?.signatureData) rawVal = roleSigner.signatureData;
    }

    page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      borderColor: rgb(0.82, 0.85, 0.9),
      borderWidth: 0.75,
      color: rgb(0.98, 0.99, 1)
    });

    page.drawText(toWinAnsi(field.label), {
      x: x + 4,
      y: y + h - 9,
      size: 6.5,
      font: fontBold,
      color: rgb(0.45, 0.49, 0.56)
    });

    if ((field.type === 'signature' || field.type === 'initials') && typeof rawVal === 'string' && rawVal.length > 4) {
      const imgData = await fetchImageBytes(rawVal);
      if (imgData) {
        try {
          const embedded = imgData.kind === 'jpg'
            ? await pdfDoc.embedJpg(imgData.bytes)
            : await pdfDoc.embedPng(imgData.bytes);
          const availH = Math.max(12, h - 14);
          const availW = Math.max(20, w - 8);
          const scale = Math.min(availW / embedded.width, availH / embedded.height);
          const drawW = embedded.width * scale;
          const drawH = embedded.height * scale;
          page.drawImage(embedded, {
            x: x + (w - drawW) / 2,
            y: y + 3,
            width: drawW,
            height: drawH
          });
        } catch {
          page.drawText('[Signed Electronically]', { x: x + 6, y: y + 8, size: 9, font: fontBold, color: rgb(0.05, 0.45, 0.25) });
        }
      }
    } else if (field.type === 'checkbox') {
      const checked = rawVal === true || rawVal === 'true';
      page.drawText(checked ? '[X] Confirmed' : '[ ] Unchecked', {
        x: x + 6,
        y: y + Math.max(6, h / 2 - 4),
        size: 8.5,
        font: fontBold,
        color: checked ? rgb(0.04, 0.5, 0.25) : rgb(0.45, 0.49, 0.56)
      });
    } else if (rawVal !== undefined && rawVal !== '') {
      page.drawText(toWinAnsi(String(rawVal)).slice(0, 64), {
        x: x + 6,
        y: y + Math.max(6, h / 2 - 5),
        size: 9,
        font: fontRegular,
        color: rgb(0.08, 0.1, 0.15)
      });
    }
  }

  // Append Certificate of Electronic Signature page
  const certPage = pdfDoc.addPage([595.28, 841.89]);
  let cy = 790;
  certPage.drawRectangle({ x: 36, y: cy - 16, width: 523, height: 42, color: rgb(0.06, 0.08, 0.12) });
  certPage.drawText('CERTIFICATE OF ELECTRONIC SIGNATURE & AUDIT TRAIL', {
    x: 48,
    y: cy,
    size: 12,
    font: fontBold,
    color: rgb(0.8, 1, 0)
  });
  cy -= 38;

  certPage.drawText(toWinAnsi(`Document: ${agreement.name}`), { x: 36, y: cy, size: 11, font: fontBold, color: rgb(0.08, 0.1, 0.15) });
  cy -= 15;
  certPage.drawText(toWinAnsi(`Agreement ID: ${agreement.id}   |   Status: ${agreement.status}`), { x: 36, y: cy, size: 8.5, font: fontMono, color: rgb(0.35, 0.39, 0.45) });
  cy -= 14;
  certPage.drawText(toWinAnsi(`SHA-256 Integrity Seal: ${agreement.certificateHash || 'Pending final completion'}`), {
    x: 36,
    y: cy,
    size: 8,
    font: fontMono,
    color: rgb(0.1, 0.45, 0.25)
  });
  cy -= 24;

  certPage.drawText('SIGNING PARTIES', { x: 36, y: cy, size: 10, font: fontBold, color: rgb(0.08, 0.1, 0.15) });
  cy -= 14;
  for (const s of signers) {
    certPage.drawRectangle({ x: 36, y: cy - 52, width: 523, height: 58, borderColor: rgb(0.85, 0.88, 0.92), borderWidth: 0.75, color: rgb(0.98, 0.98, 0.99) });
    certPage.drawText(toWinAnsi(`${s.roleName}: ${s.name} (${s.email})`), { x: 46, y: cy - 8, size: 9.5, font: fontBold, color: rgb(0.08, 0.1, 0.15) });
    certPage.drawText(
      toWinAnsi(`Status: ${s.status}  |  Signed: ${s.signedAt || 'Pending'}  |  IP: ${s.ipAddress || 'N/A'}`),
      { x: 46, y: cy - 23, size: 8, font: fontRegular, color: rgb(0.35, 0.39, 0.45) }
    );
    if (s.signatureData) {
      const imgData = await fetchImageBytes(s.signatureData);
      if (imgData) {
        try {
          const emb = imgData.kind === 'jpg' ? await pdfDoc.embedJpg(imgData.bytes) : await pdfDoc.embedPng(imgData.bytes);
          const sc = Math.min(110 / emb.width, 36 / emb.height);
          certPage.drawImage(emb, { x: 435, y: cy - 46, width: emb.width * sc, height: emb.height * sc });
        } catch {}
      }
    }
    cy -= 66;
  }

  cy -= 10;
  certPage.drawText('CHRONOLOGICAL AUDIT LOG', { x: 36, y: cy, size: 10, font: fontBold, color: rgb(0.08, 0.1, 0.15) });
  cy -= 14;
  for (const ev of events.slice(0, 18)) {
    if (cy < 50) break;
    certPage.drawText(
      toWinAnsi(`${ev.createdAt || ''}  [${ev.eventType.toUpperCase()}]  ${ev.actorName}${ev.actorEmail ? ` (${ev.actorEmail})` : ''}  IP: ${ev.ipAddress || 'system'}`),
      { x: 40, y: cy, size: 7.5, font: fontMono, color: rgb(0.25, 0.29, 0.35) }
    );
    cy -= 12;
  }

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeSlug = (agreement.name || 'agreement').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48);
  link.href = url;
  link.download = `AGX-${safeSlug}-${agreement.status}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
