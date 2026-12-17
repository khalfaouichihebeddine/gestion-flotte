ALTER TABLE vehicules
    ADD COLUMN IF NOT EXISTS prix_litre NUMERIC(12, 3)
    CHECK (prix_litre IS NULL OR prix_litre > 0);
