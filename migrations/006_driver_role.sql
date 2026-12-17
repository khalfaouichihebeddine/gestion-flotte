ALTER TABLE users
    DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE users
    ADD CONSTRAINT users_role_check
    CHECK (role IN ('admin', 'viewer', 'driver'));

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS chauffeur_id BIGINT REFERENCES chauffeurs(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS users_chauffeur_id_idx
    ON users (chauffeur_id);
