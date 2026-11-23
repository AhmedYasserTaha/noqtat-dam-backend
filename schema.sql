CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0,
  blood_type TEXT NOT NULL CHECK (blood_type IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  governorate_id TEXT,
  district_id TEXT,
  is_available BOOLEAN NOT NULL DEFAULT true,
  notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  last_donation_at TIMESTAMPTZ,
  donations_count INTEGER NOT NULL DEFAULT 0,
  fcm_token TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- type 'blood_request' = طلب دم، type 'normal' = منشور المجتمع
CREATE TABLE posts (
  id SERIAL PRIMARY KEY,
  author_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('normal','blood_request')),
  text TEXT,
  blood_type TEXT CHECK (blood_type IS NULL OR blood_type IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  bags_needed INTEGER CHECK (bags_needed IS NULL OR bags_needed > 0),
  bags_collected INTEGER NOT NULL DEFAULT 0 CHECK (bags_collected >= 0),
  hospital_name TEXT,
  governorate_id TEXT,
  district_id TEXT,
  urgency TEXT CHECK (urgency IS NULL OR urgency IN ('critical','within_24h','scheduled')),
  deadline TIMESTAMPTZ,
  contact_phone TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','fulfilled','cancelled')),
  is_verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX posts_feed_idx ON posts (type, status, blood_type);

-- "هتبرع": متبرع واحد لكل طلب
CREATE TABLE pledges (
  post_id INTEGER NOT NULL REFERENCES posts(id),
  donor_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('on_the_way','donated','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, donor_id)
);

-- استرجاع كلمة السر بكود على رقم الموبايل
CREATE TABLE password_resets (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
