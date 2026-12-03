-- Asterisk 18 PJSIP Realtime schema for CodesApp per-agent SIP endpoints.
-- Asterisk only READS these (endpoint/auth/aor). Dynamic REGISTER contacts stay
-- in astdb (Asterisk default) so Asterisk never writes to MariaDB — no ps_contacts.
CREATE DATABASE IF NOT EXISTS asterisk CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS asterisk.ps_aors (
  id                 VARCHAR(255) NOT NULL PRIMARY KEY,
  max_contacts       INT          DEFAULT NULL,
  remove_existing    VARCHAR(5)   DEFAULT 'yes',
  qualify_frequency  INT          DEFAULT NULL,
  maximum_expiration INT          DEFAULT NULL,
  minimum_expiration INT          DEFAULT NULL,
  default_expiration INT          DEFAULT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS asterisk.ps_auths (
  id        VARCHAR(255) NOT NULL PRIMARY KEY,
  auth_type VARCHAR(16)  DEFAULT 'userpass',
  username  VARCHAR(255) DEFAULT NULL,
  password  VARCHAR(255) DEFAULT NULL,
  realm     VARCHAR(255) DEFAULT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS asterisk.ps_endpoints (
  id                      VARCHAR(255) NOT NULL PRIMARY KEY,
  transport               VARCHAR(64)  DEFAULT NULL,
  aors                    VARCHAR(255) DEFAULT NULL,
  auth                    VARCHAR(255) DEFAULT NULL,
  context                 VARCHAR(64)  DEFAULT 'from-agent',
  disallow                VARCHAR(64)  DEFAULT 'all',
  allow                   VARCHAR(255) DEFAULT 'opus',
  webrtc                  VARCHAR(5)   DEFAULT 'no',
  dtls_auto_generate_cert VARCHAR(5)   DEFAULT 'no',
  media_encryption        VARCHAR(16)  DEFAULT 'no',
  direct_media            VARCHAR(5)   DEFAULT 'no',
  ice_support             VARCHAR(5)   DEFAULT 'no',
  rtp_symmetric           VARCHAR(5)   DEFAULT 'yes',
  force_rport             VARCHAR(5)   DEFAULT 'yes',
  rewrite_contact         VARCHAR(5)   DEFAULT 'yes',
  dtmf_mode               VARCHAR(16)  DEFAULT 'rfc4733',
  callerid                VARCHAR(255) DEFAULT NULL,
  company_id              INT          DEFAULT NULL,
  user_id                 INT          DEFAULT NULL
) ENGINE=InnoDB;

-- ── Multi-number WhatsApp trunks (Dec-2026) ───────────────────────────────
-- Per WhatsApp number CodesApp (SipTrunkAuthService) writes ps_auths
-- wa-in-<pnid> / wa-out-<pnid> and an outbound trunk endpoint wa-<pnid>, and a
-- realtime `meta` endpoint (shadows the static pjsip.conf block) whose auth
-- list holds every number. Trunk endpoints need these extra columns.
-- (Run as root: the app user has only SELECT/INSERT/UPDATE/DELETE on asterisk.)
ALTER TABLE asterisk.ps_endpoints
  ADD COLUMN IF NOT EXISTS outbound_auth VARCHAR(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS from_user VARCHAR(64) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS from_domain VARCHAR(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS identify_by VARCHAR(80) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS media_encryption_optimistic VARCHAR(5) DEFAULT NULL,
  MODIFY COLUMN auth VARCHAR(2000) DEFAULT NULL;
