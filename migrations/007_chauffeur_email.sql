ALTER TABLE chauffeurs
    ADD COLUMN IF NOT EXISTS email TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS chauffeurs_email_lower_unique
    ON chauffeurs (LOWER(email))
    WHERE email IS NOT NULL AND BTRIM(email) <> '';
