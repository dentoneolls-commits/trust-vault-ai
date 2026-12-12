import type { QuestionItem, VaultDocument } from '../types';

export const SAMPLE_VAULT_DOCS: VaultDocument[] = [
  {
    id: 'sample-soc2-policy',
    title: 'SOC 2 Type II Information Security Policy (2026)',
    framework: 'SOC2',
    updatedAtLabel: 'Sample Policy · 4 Sections',
    content: `[Page 1]
Section 1.1 — Access Control & Multi-Factor Authentication (MFA)
SecurityFill Production Infrastructure enforces phishing-resistant Multi-Factor Authentication (FIDO2/WebAuthn or hardware TOTP) across 100% of workforce identity accounts, cloud console logins, VPN gateways, and production database bastions. Administrative SSH access uses short-lived ephemeral certificates with 4-hour maximum TTL.

[Page 4]
Section 2.3 — Encryption at Rest and in Transit
All customer data, policy documents, and questionnaire artifacts are encrypted at rest using AES-256-GCM with customer-isolated envelope keys rotated automatically every 90 days via Cloud KMS. All external and internal service-to-service traffic is encrypted in transit using TLS 1.3 (minimum TLS 1.2 with AEAD ciphers).

[Page 9]
Section 4.1 — Vulnerability Management & Penetration Testing
Automated container and dependency vulnerability scanning executes on every CI/CD pull request and daily against production images. Critical CVEs (CVSS >= 9.0) are remediated within 24 hours; High CVEs within 7 days. An independent CREST-certified third party performs gray-box application and infrastructure penetration testing annually, with executive attestation summaries available under NDA.

[Page 12]
Section 5.2 — Incident Response & Breach Notification
SecurityFill maintains a 24/7 Security Operations Center (SOC) with automated SIEM correlation and PagerDuty escalation. Confirmed security incidents impacting customer confidentiality or integrity trigger formal customer notification within 24 hours of confirmation (and no later than 72 hours for regulatory GDPR events).`,
  },
  {
    id: 'sample-iso27001-policy',
    title: 'ISO/IEC 27001:2022 Statement of Applicability & Business Continuity',
    framework: 'ISO27001',
    updatedAtLabel: 'Sample Policy · 3 Sections',
    content: `[Page 2]
Control A.8.13 — Information Backup & Disaster Recovery
Automated incremental database snapshots run every 15 minutes with continuous point-in-time recovery (PITR) and cross-region replication across two geographically separated availability regions. Recovery Point Objective (RPO) is <= 15 minutes and Recovery Time Objective (RTO) is <= 2 hours. Full failover restoration drills are tested and logged semi-annually.

[Page 6]
Control A.5.19 — Supplier & Sub-Processor Risk Management
All sub-processors handling customer data undergo annual SOC 2 Type II or ISO 27001 verification prior to onboarding and annually thereafter. Data Processing Agreements (DPAs) and Standard Contractual Clauses (SCCs) are executed before any production integration.

[Page 10]
Control A.6.3 — Security Awareness Training & Background Screening
All employees and contractors complete mandatory background verification prior to start date and annual secure coding, phishing defense, and privacy compliance training with >= 90% pass verification.`,
  },
  {
    id: 'sample-gdpr-policy',
    title: 'GDPR Data Protection & Privacy Addendum (DPA)',
    framework: 'GDPR',
    updatedAtLabel: 'Sample Policy · 2 Sections',
    content: `[Page 3]
Article 17 & 32 — Data Subject Rights, Retention & Deletion
Customer policy documents and questionnaire responses are logically tenant-isolated. Upon written customer request or contract termination, all tenant artifacts and backups expire and are cryptographically purged within 30 calendar days. Data Subject Access Requests (DSARs) and erasure requests are fulfilled within 15 business days.

[Page 7]
Article 44 — Cross-Border Transfers & AI Model Training Exclusion
Customer prompts, uploaded questionnaires, and Knowledge Vault documents are NEVER used to train foundation or third-party AI models. Zero-data-retention enterprise API inference agreements ensure transient processing only.`,
  },
];

export const SAMPLE_QUESTIONS: QuestionItem[] = [
  {
    question_id: 'SEC-01',
    original_question: 'Is Multi-Factor Authentication (MFA) enforced for all administrative and production system access?',
  },
  {
    question_id: 'SEC-02',
    original_question: 'What encryption standards and key rotation policies are applied to customer data at rest and in transit?',
  },
  {
    question_id: 'SEC-03',
    original_question: 'How frequently do you perform independent third-party penetration testing and remediate critical vulnerabilities?',
  },
  {
    question_id: 'SEC-04',
    original_question: 'What are your Recovery Time Objective (RTO), Recovery Point Objective (RPO), and backup testing cadence?',
  },
  {
    question_id: 'SEC-05',
    original_question: 'Within what timeframe do you notify customers after confirming a security incident or data breach?',
  },
  {
    question_id: 'SEC-06',
    original_question: 'Are customer documents or questionnaire payloads ever used to train AI foundation models?',
  },
  {
    question_id: 'SEC-07',
    original_question: 'Do you support customer-managed encryption keys (BYOK / CMEK) stored inside the customer AWS KMS account?',
  },
  {
    question_id: 'SEC-08',
    original_question: 'Are your physical data centers certified to FedRAMP High and DoD Impact Level 5 (IL5)?',
  },
];
