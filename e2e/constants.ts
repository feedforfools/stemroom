export const PORT = 3100;
export const BASE_URL = `http://localhost:${PORT}`;
export const DB_NAME = 'stemroom_e2e';
export const DB_URL = `postgres://localhost/${DB_NAME}`;

// Local dev passwords (docs/milestones.md); override for another environment.
export const BAND_PASSWORD = process.env.E2E_BAND_PASSWORD ?? 'band';
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'admin';

export const SONG_SLUG = 'fixture-song';
export const SONG_TITLE = 'Fixture Song';
