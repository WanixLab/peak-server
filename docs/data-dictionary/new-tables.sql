-- 3 ตารางใหม่ (consent_topics ต้องสร้างก่อน user_consents)

CREATE TABLE password_reset_tokens (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash varchar(64) NOT NULL,
  expires_at timestamp NOT NULL,
  used_at timestamp,
  created_at timestamp NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_password_reset_tokens_hash ON password_reset_tokens (token_hash);
CREATE INDEX idx_password_reset_tokens_user ON password_reset_tokens (user_id);

CREATE TABLE consent_topics (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  code varchar(100) NOT NULL,
  title varchar(500) NOT NULL,
  content text NOT NULL,
  version int NOT NULL DEFAULT 1,
  is_required bool NOT NULL DEFAULT FALSE,
  is_published bool NOT NULL DEFAULT TRUE,
  sort_order int NOT NULL DEFAULT 1,
  is_active bool NOT NULL DEFAULT TRUE,
  created_by varchar(255) NOT NULL,
  created_at timestamp DEFAULT NOW(),
  updated_by varchar(255),
  updated_at timestamp
);

CREATE UNIQUE INDEX uq_consent_topics_code ON consent_topics (code) WHERE (is_active = true);

CREATE TABLE user_consents (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  consent_topic_id uuid NOT NULL REFERENCES consent_topics(id),
  topic_version int NOT NULL,
  is_accepted bool NOT NULL,
  ip_address varchar(100),
  user_agent text,
  responded_at timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_consents_user_topic ON user_consents (user_id, consent_topic_id, responded_at DESC);
CREATE INDEX idx_user_consents_topic_version ON user_consents (consent_topic_id, topic_version);

