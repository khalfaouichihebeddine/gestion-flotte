CREATE UNIQUE INDEX IF NOT EXISTS users_driver_chauffeur_unique
    ON users (chauffeur_id)
    WHERE role = 'driver' AND chauffeur_id IS NOT NULL;
