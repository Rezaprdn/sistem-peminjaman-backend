// my-backend/db.js
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || undefined,
  database: process.env.DB_NAME,
  port: process.env.DB_PORT || 5432,
  max: 10,
  idleTimeoutMillis: 30000,
  // Otomatis mengaktifkan fitur SSL jika DB_SSL di .env bernilai 'true'
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
});

// Tes koneksi saat aplikasi pertama kali berjalan
pool.connect((err, client, release) => {
  if (err) {
    return console.error('Koneksi database PostgreSQL GAGAL:', err.stack);
  }
  console.log('Koneksi database PostgreSQL BERHASIL terhubung.');
  release();
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};
