// server.js
require('dotenv').config(); // <-- WAJIB DI PALING ATAS agar file .env terbaca
const express = require('express');
const db = require('./db');

const app = express();

app.use(express.json());

// Endpoint Tes Koneksi Database
app.get('/api/test-db', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM alatperusahaan');
    res.status(200).json({
      status: 'success',
      message: 'Backend berhasil terhubung ke database aman db_pinjamalat_kantor!',
      total_alat: result.rows.length,
      data: result.rows
    });
  } catch (err) {
    console.error('Error Database:', err.message);
    res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil data dari database',
      error: err.message
    });
  }
});

// AMBIL PORT DARI .ENV (Jika di .env tidak ada, baru otomatis pakai 5000)
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(` Server backend berjalan di http://localhost:${PORT}`);
  console.log(`==================================================`);
});
