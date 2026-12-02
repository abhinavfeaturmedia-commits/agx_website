// ============================================================================
// AGX Idempotent MySQL Schema & Migration Helper
// Runs safely on boot to eliminate schema drift without losing live records.
// ============================================================================
import { hashPassword } from './security.js';

const TABLE_DDL = [
  `CREATE TABLE IF NOT EXISTS \`partner_eod_reports\` (
    \`id\` VARCHAR(36) NOT NULL,
    \`partner_id\` VARCHAR(36) NOT NULL,
    \`partner_name\` VARCHAR(255) NOT NULL,
    \`date\` VARCHAR(32) NOT NULL,
    \`city\` VARCHAR(128) NULL,
    \`primary_category\` VARCHAR(128) NOT NULL,
    \`secondary_category\` VARCHAR(128) NULL,
    \`metrics\` JSON NULL,
    \`observations\` JSON NULL,
    \`submitted_at\` VARCHAR(64) NULL,
    \`reviewed_by_admin\` TINYINT(1) NOT NULL DEFAULT 0,
    \`admin_feedback\` TEXT NULL,
    \`reviewed_at\` VARCHAR(64) NULL,
    \`reviewed_by\` VARCHAR(255) NULL,
    \`deleted_at\` DATETIME NULL,
    \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    KEY \`idx_eod_partner\` (\`partner_id\`),
    KEY \`idx_eod_date\` (\`date\`),
    KEY \`idx_eod_deleted\` (\`deleted_at\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`demo_booking_requests\` (
    \`id\` VARCHAR(36) NOT NULL,
    \`partner_id\` VARCHAR(36) NOT NULL,
    \`partner_name\` VARCHAR(255) NOT NULL,
    \`referral_id\` VARCHAR(36) NULL,
    \`client_name\` VARCHAR(255) NOT NULL,
    \`company\` VARCHAR(255) NOT NULL,
    \`phone\` VARCHAR(64) NULL,
    \`city\` VARCHAR(128) NULL,
    \`product\` VARCHAR(128) NOT NULL,
    \`current_process\` VARCHAR(255) NULL,
    \`identified_problem\` TEXT NULL,
    \`attendees\` TEXT NULL,
    \`slot_preference_1\` VARCHAR(128) NULL,
    \`slot_preference_2\` VARCHAR(128) NULL,
    \`confirmed_slot\` VARCHAR(128) NULL,
    \`meeting_link\` TEXT NULL,
    \`assigned_tech_lead\` VARCHAR(255) NULL,
    \`status\` VARCHAR(64) NOT NULL DEFAULT 'Requested',
    \`demo_notes\` TEXT NULL,
    \`next_step\` TEXT NULL,
    \`deleted_at\` DATETIME NULL,
    \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    KEY \`idx_demo_partner\` (\`partner_id\`),
    KEY \`idx_demo_referral\` (\`referral_id\`),
    KEY \`idx_demo_status\` (\`status\`),
    KEY \`idx_demo_deleted\` (\`deleted_at\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`partner_gametape_reviews\` (
    \`id\` VARCHAR(36) NOT NULL,
    \`partner_id\` VARCHAR(36) NOT NULL,
    \`partner_name\` VARCHAR(255) NOT NULL,
    \`prospect_business\` VARCHAR(255) NOT NULL,
    \`call_date\` VARCHAR(32) NOT NULL,
    \`reviewer_name\` VARCHAR(255) NOT NULL,
    \`scores\` JSON NULL,
    \`overall_notes\` TEXT NULL,
    \`one_improvement_focus\` TEXT NULL,
    \`deleted_at\` DATETIME NULL,
    \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    KEY \`idx_gametape_partner\` (\`partner_id\`),
    KEY \`idx_gametape_date\` (\`call_date\`),
    KEY \`idx_gametape_deleted\` (\`deleted_at\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`notification_reads\` (
    \`notification_id\` VARCHAR(36) NOT NULL,
    \`user_id\` VARCHAR(36) NOT NULL,
    \`read_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (\`notification_id\`, \`user_id\`),
    KEY \`idx_notif_reads_user\` (\`user_id\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`agreement_templates\` (
    \`id\` VARCHAR(36) NOT NULL,
    \`name\` VARCHAR(255) NOT NULL,
    \`description\` TEXT NULL,
    \`category\` VARCHAR(64) NOT NULL DEFAULT 'Master Service Agreement',
    \`source_type\` VARCHAR(32) NOT NULL DEFAULT 'smart_html',
    \`template_body\` JSON NULL,
    \`file_url\` TEXT NULL,
    \`page_count\` INT NOT NULL DEFAULT 1,
    \`roles_json\` JSON NULL,
    \`fields_json\` JSON NULL,
    \`is_default\` TINYINT(1) NOT NULL DEFAULT 0,
    \`created_by\` VARCHAR(255) NULL,
    \`deleted_at\` DATETIME NULL,
    \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    KEY \`idx_agr_tpl_category\` (\`category\`),
    KEY \`idx_agr_tpl_deleted\` (\`deleted_at\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`agreement_signers\` (
    \`id\` VARCHAR(36) NOT NULL,
    \`agreement_id\` VARCHAR(36) NOT NULL,
    \`role_id\` VARCHAR(64) NOT NULL DEFAULT 'client',
    \`role_name\` VARCHAR(128) NOT NULL DEFAULT 'Client Signatory',
    \`signer_order\` INT NOT NULL DEFAULT 1,
    \`name\` VARCHAR(255) NOT NULL,
    \`email\` VARCHAR(255) NOT NULL,
    \`phone\` VARCHAR(64) NULL,
    \`company\` VARCHAR(255) NULL,
    \`signing_token\` VARCHAR(128) NOT NULL,
    \`status\` VARCHAR(32) NOT NULL DEFAULT 'Pending',
    \`signature_data\` LONGTEXT NULL,
    \`signature_type\` VARCHAR(32) NULL,
    \`field_values_json\` JSON NULL,
    \`viewed_at\` DATETIME NULL,
    \`signed_at\` DATETIME NULL,
    \`declined_at\` DATETIME NULL,
    \`decline_reason\` TEXT NULL,
    \`ip_address\` VARCHAR(128) NULL,
    \`user_agent\` TEXT NULL,
    \`deleted_at\` DATETIME NULL,
    \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uq_agr_signer_token\` (\`signing_token\`),
    KEY \`idx_agr_signer_agreement\` (\`agreement_id\`),
    KEY \`idx_agr_signer_status\` (\`status\`),
    KEY \`idx_agr_signer_deleted\` (\`deleted_at\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`agreement_events\` (
    \`id\` VARCHAR(36) NOT NULL,
    \`agreement_id\` VARCHAR(36) NOT NULL,
    \`signer_id\` VARCHAR(36) NULL,
    \`event_type\` VARCHAR(32) NOT NULL,
    \`actor_name\` VARCHAR(255) NOT NULL,
    \`actor_email\` VARCHAR(255) NULL,
    \`ip_address\` VARCHAR(128) NULL,
    \`user_agent\` TEXT NULL,
    \`metadata_json\` JSON NULL,
    \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    KEY \`idx_agr_evt_agreement\` (\`agreement_id\`),
    KEY \`idx_agr_evt_type\` (\`event_type\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`company_settings\` (
    \`id\` VARCHAR(36) NOT NULL,
    \`settings_json\` JSON NOT NULL,
    \`updated_by\` VARCHAR(255) NULL,
    \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
];

const COLUMN_PATCHES = {
  profiles: [
    ['token_version', 'INT NOT NULL DEFAULT 1'],
    ['totp_enabled', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['totp_secret_encrypted', 'TEXT NULL']
  ],
  leads: [
    ['sop_stage', "VARCHAR(128) NULL DEFAULT 'Prospect Identified'"],
    ['product_category', 'VARCHAR(128) NULL'],
    ['budget_range', 'VARCHAR(128) NULL'],
    ['qualification', 'JSON NULL'],
    ['problem_identified', 'TEXT NULL'],
    ['current_process', 'VARCHAR(255) NULL'],
    ['drive_folder_id', 'VARCHAR(255) NULL'],
    ['drive_folder_url', 'TEXT NULL']
  ],
  lead_activities: [
    ['deleted_at', 'DATETIME NULL']
  ],
  project_milestones: [
    ['description', 'TEXT NULL'],
    ['sort_order', 'INT NOT NULL DEFAULT 0'],
    ['deleted_at', 'DATETIME NULL']
  ],
  tasks: [
    ['origin_issue_id', 'VARCHAR(36) NULL'],
    ['subtasks', 'JSON NULL'],
    ['comments', 'JSON NULL']
  ],
  invoices: [
    ['recipient_name', 'VARCHAR(255) NULL'],
    ['contact_person', 'VARCHAR(255) NULL'],
    ['client_email', 'VARCHAR(255) NULL'],
    ['client_address', 'TEXT NULL'],
    ['is_recurring', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['recurring_interval', 'VARCHAR(32) NULL'],
    ['next_recurrence_date', 'DATE NULL'],
    ['credit_note_number', 'VARCHAR(64) NULL'],
    ['refund_amount', 'DECIMAL(14, 2) NULL'],
    ['parent_invoice_id', 'VARCHAR(36) NULL'],
    ['reminder_log', 'JSON NULL']
  ],
  credentials_vault: [
    ['rotation_reminder_days', 'INT NULL DEFAULT 90'],
    ['last_rotated_at', 'DATETIME NULL']
  ],
  documents: [
    ['referral_id', 'VARCHAR(36) NULL'],
    ['download_url', 'TEXT NULL'],
    ['drive_file_id', 'VARCHAR(255) NULL'],
    ['drive_folder_id', 'VARCHAR(255) NULL'],
    ['drive_folder_url', 'TEXT NULL']
  ],
  notifications: [
    ['target_role', 'VARCHAR(64) NULL'],
    ['deleted_at', 'DATETIME NULL']
  ],
  audit_logs: [
    ['deleted_at', 'DATETIME NULL']
  ],
  partners: [
    ['token_version', 'INT NOT NULL DEFAULT 1'],
    ['google_id', 'VARCHAR(255) NULL'],
    ['avatar_url', 'TEXT NULL'],
    ['terms_accepted', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['terms_accepted_at', 'DATETIME NULL'],
    ['terms_version', "VARCHAR(32) NULL DEFAULT '1.0'"],
    ['is_custom_rate', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['custom_commission_rate', 'DECIMAL(6,4) NULL'],
    ['custom_rate_reason', 'VARCHAR(255) NULL'],
    ['custom_rate_set_at', 'DATETIME NULL'],
    ['custom_rate_set_by', 'VARCHAR(255) NULL'],
    ['primary_product_focus', 'VARCHAR(128) NULL'],
    ['secondary_product_focus', 'VARCHAR(128) NULL'],
    ['sprint_goal', 'VARCHAR(255) NULL']
  ],
  partner_referrals: [
    ['city', 'VARCHAR(128) NULL'],
    ['product_category', 'VARCHAR(128) NULL'],
    ['budget_range', 'VARCHAR(128) NULL'],
    ['sop_stage', "VARCHAR(128) NULL DEFAULT 'Prospect Identified'"],
    ['problem_identified', 'TEXT NULL'],
    ['current_process', 'VARCHAR(255) NULL'],
    ['cash_collected_amount', 'DECIMAL(14, 2) NOT NULL DEFAULT 0.00'],
    ['next_action', 'TEXT NULL'],
    ['next_follow_up_date', 'DATE NULL'],
    ['follow_up_cadence_day', 'INT NOT NULL DEFAULT 1'],
    ['qualification', 'JSON NULL'],
    ['demo_request_id', 'VARCHAR(36) NULL'],
    ['demo_scheduled_at', 'VARCHAR(128) NULL'],
    ['utr_submissions', 'JSON NULL'],
    ['drive_folder_id', 'VARCHAR(255) NULL'],
    ['drive_folder_url', 'TEXT NULL']
  ],
  partner_payouts: [
    ['tds_rate', 'DECIMAL(5, 4) NOT NULL DEFAULT 0.0500'],
    ['tds_amount', 'DECIMAL(14, 2) NOT NULL DEFAULT 0.00'],
    ['net_disbursed', 'DECIMAL(14, 2) NOT NULL DEFAULT 0.00'],
    ['voucher_number', 'VARCHAR(64) NULL'],
    ['utr_number', 'VARCHAR(128) NULL'],
    ['pan_tax_id', 'VARCHAR(32) NULL']
  ],
  quotations: [
    ['recipient_name', 'VARCHAR(255) NULL'],
    ['company_name', 'VARCHAR(255) NULL'],
    ['service_title', 'VARCHAR(255) NULL'],
    ['target_type', "VARCHAR(32) NULL DEFAULT 'client'"],
    ['client_email', 'VARCHAR(255) NULL'],
    ['client_address', 'TEXT NULL'],
    ['contact_person', 'VARCHAR(255) NULL']
  ],
  agreements: [
    ['template_id', 'VARCHAR(36) NULL'],
    ['signing_mode', "VARCHAR(32) NULL DEFAULT 'manual'"],
    ['signing_order', "VARCHAR(32) NULL DEFAULT 'parallel'"],
    ['rendered_body', 'JSON NULL'],
    ['fields_json', 'JSON NULL'],
    ['field_values_json', 'JSON NULL'],
    ['signed_file_url', 'TEXT NULL'],
    ['certificate_hash', 'VARCHAR(128) NULL'],
    ['declined_reason', 'TEXT NULL'],
    ['sent_at', 'DATETIME NULL'],
    ['completed_at', 'DATETIME NULL']
  ]
};

export async function ensureSchemaIntegrity({ query, execute }) {
  try {
    for (const ddl of TABLE_DDL) {
      await execute(ddl);
    }

    for (const [tableName, columns] of Object.entries(COLUMN_PATCHES)) {
      try {
        const rows = await query(
          `SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
          [tableName]
        );
        const existingMap = new Map(
          (rows || []).map((r) => [r.COLUMN_NAME, String(r.DATA_TYPE || '').toLowerCase()])
        );
        for (const [colName, colDef] of columns) {
          if (!existingMap.has(colName)) {
            await execute(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${colName}\` ${colDef}`);
            console.log(`✅ [DB Migration] Added ${tableName}.${colName}`);
          } else if (
            tableName === 'partner_referrals' &&
            colName === 'demo_scheduled_at' &&
            existingMap.get(colName) !== 'varchar'
          ) {
            await execute(`ALTER TABLE \`partner_referrals\` MODIFY COLUMN \`demo_scheduled_at\` ${colDef}`);
            console.log(`✅ [DB Migration] Modified partner_referrals.demo_scheduled_at to ${colDef}`);
          }
        }
      } catch (tableErr) {
        console.warn(`[DB Migration Notice] ${tableName}:`, tableErr.message);
      }
    }

    // Optional initial staff password bootstrap ONLY via explicit environment variable for NULL-hash profiles
    const bootstrapPassword = (process.env.INITIAL_STAFF_PASSWORD || '').trim();
    if (bootstrapPassword && bootstrapPassword.length >= 8) {
      const uninitialized = await query(
        'SELECT id FROM profiles WHERE password_hash IS NULL AND deleted_at IS NULL'
      );
      if (uninitialized && uninitialized.length > 0) {
        const hashed = hashPassword(bootstrapPassword);
        await execute(
          'UPDATE profiles SET password_hash = ? WHERE password_hash IS NULL AND deleted_at IS NULL',
          [hashed]
        );
        console.log(`✅ [DB Security] Initialized password hashes for ${uninitialized.length} uninitialized profile(s) from INITIAL_STAFF_PASSWORD.`);
      }
    }
  } catch (err) {
    console.warn('[DB Migration] Startup schema sync notice:', err.message);
  }
}
