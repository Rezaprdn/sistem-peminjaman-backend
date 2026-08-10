// my-backend/index.js
require('dotenv').config(); // Wajib berada di baris paling atas
const express = require('express');
const db = require('./db'); // Memanggil db.js yang berada di folder yang sama

const app = express();

// Middleware agar backend bisa membaca body request berformat JSON
app.use(express.json());

// Rute tes utama
app.get('/', (req, res) => {
  res.send('Backend Peminjaman Alat (index.js) is running successfully!');
});

// ==============================================================================
// 1. ENDPOINT DATA KARYAWAN
// ==============================================================================

// GET /dataKaryawan — lihat semua karyawan
app.get('/dataKaryawan', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM dataKaryawan ORDER BY id DESC');
    res.status(200).json({ status: 'success', data: result.rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil data karyawan' });
  }
});

// POST /dataKaryawan — tambah karyawan baru
app.post('/dataKaryawan', async (req, res) => {
  const { namaKaryawan, nikKaryawan } = req.body;
  
  if (!namaKaryawan || !nikKaryawan) {
    return res.status(400).json({ status: 'error', message: 'Nama dan NIK karyawan wajib diisi!' });
  }

  try {
    const queryStr = 'INSERT INTO dataKaryawan (namaKaryawan, nikKaryawan) VALUES ($1, $2) RETURNING *';
    const result = await db.query(queryStr, [namaKaryawan, nikKaryawan]);
    
    res.status(201).json({ status: 'success', message: 'Karyawan baru berhasil ditambahkan', data: result.rows });
  } catch (err) {
    console.error(err.message);
    if (err.code === '23505') { // Error unik PostgreSQL jika NIK sudah kembar
      return res.status(400).json({ status: 'error', message: 'NIK Karyawan sudah terdaftar!' });
    }
    res.status(500).json({ status: 'error', message: 'Gagal menambahkan karyawan' });
  }
});

// ==============================================================================
// 2. ENDPOINT ALAT PERUSAHAAN
// ==============================================================================

// GET /alat — lihat semua alat
app.get('/alat', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM alatPerusahaan ORDER BY id DESC');
    res.status(200).json({ status: 'success', data: result.rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil data alat' });
  }
});

// POST /alat — Tambah alat baru
app.post('/alat', async (req, res) => {
  const { namaAlat, jumlahAlat } = req.body;
  if (!namaAlat) return res.status(400).json({ status: 'error', message: 'Nama alat wajib diisi!' });

  try {
    const queryStr = 'INSERT INTO alatPerusahaan (namaAlat, jumlahAlat) VALUES ($1, $2) RETURNING *';
    const result = await db.query(queryStr, [namaAlat, jumlahAlat || 1]);
    res.status(201).json({ status: 'success', data: result.rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ status: 'error', message: 'Gagal menambahkan alat' });
  }
});

// ==============================================================================
// 3. ENDPOINT LOGIKA PEMINJAMAN ALAT (DATABASE TRANSACTION)
// ==============================================================================

// POST /peminjamanAlat — catat peminjaman baru
app.post('/peminjamanAlat', async (req, res) => {
  const { idKaryawan, idAlat } = req.body;
  if (!idKaryawan || !idAlat) {
    return res.status(400).json({ status: 'error', message: 'idKaryawan dan idAlat wajib diisi!' });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN'); // Mulai transaksi aman

    // Cek ketersediaan alat
    const cekAlat = await client.query('SELECT statusAlat FROM alatPerusahaan WHERE id = $1', [idAlat]);
    if (cekAlat.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ status: 'error', message: 'Alat tidak ditemukan!' });
    }
    if (cekAlat.rows[0].statusalat !== 'tersedia') {
      await client.query('ROLLBACK');
      return res.status(400).json({ status: 'error', message: 'Alat sedang dipinjam!' });
    }

    // Insert ke riwayatPinjam
    const queryRiwayat = "INSERT INTO riwayatPinjam (idKaryawan, idAlat, statusPinjam) VALUES ($1, $2, 'dipinjam') RETURNING id";
    const resultRiwayat = await client.query(queryRiwayat, [idKaryawan, idAlat]);

    // Update status alat perusahaan
    await client.query("UPDATE alatPerusahaan SET statusAlat = 'dipinjam' WHERE id = $1", [idAlat]);

    await client.query('COMMIT'); // Simpan jika seluruh rentetan query berhasil
    res.status(201).json({ status: 'success', message: 'Alat berhasil dipinjam!', idRiwayat: resultRiwayat.rows[0].id });
  } catch (err) {
    await client.query('ROLLBACK'); // Batalkan semua jika ada satu saja query yang gagal
    console.error(err.message);
    res.status(500).json({ status: 'error', message: 'Gagal memproses peminjaman' });
  } finally {
    client.release(); // Kembalikan koneksi ke pool
  }
});

// PUT /pengembalianAlat/:id — kembalikan alat berdasarkan ID Riwayat Pinjam
app.put('/pengembalianAlat/:id', async (req, res) => {
  const { id } = req.params;
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');

    // Cek data riwayat pinjam
    const cekRiwayat = await client.query('SELECT idAlat, statusPinjam FROM riwayatPinjam WHERE id = $1', [id]);
    if (cekRiwayat.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ status: 'error', message: 'Riwayat tidak ditemukan!' });
    }
    if (cekRiwayat.rows[0].statuspinjam === 'dikembalikan') {
      await client.query('ROLLBACK');
      return res.status(400).json({ status: 'error', message: 'Alat sudah pernah dikembalikan!' });
    }

    const idAlat = cekRiwayat.rows[0].idalat;

    // Update riwayat pinjam
    await client.query("UPDATE riwayatPinjam SET jamKembali = CURRENT_TIMESTAMP, statusPinjam = 'dikembalikan' WHERE id = $1", [id]);
    // Kembalikan status alat perusahaan menjadi tersedia
    await client.query("UPDATE alatPerusahaan SET statusAlat = 'tersedia' WHERE id = $1", [idAlat]);

    await client.query('COMMIT');
    res.status(200).json({ status: 'success', message: 'Alat berhasil dikembalikan!' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err.message);
    res.status(500).json({ status: 'error', message: 'Gagal memproses pengembalian' });
  } finally {
    client.release();
  }
});

// ==============================================================================
// 4. ENDPOINT RIWAYAT PEMINJAMAN (INNER JOIN AGAR DATA LENGKAP)
// ==============================================================================

// GET /riwayat — lihat riwayat peminjaman beserta nama karyawan & nama alatnya
app.get('/riwayat', async (req, res) => {
  try {
    const queryStr = `
      SELECT r.id, k.namaKaryawan, k.nikKaryawan, a.namaAlat, r.jamPinjam, r.jamKembali, r.statusPinjam
      FROM riwayatPinjam r
      INNER JOIN dataKaryawan k ON r.idKaryawan = k.id
      INNER JOIN alatPerusahaan a ON r.idAlat = a.id
      ORDER BY r.jamPinjam DESC
    `;
    const result = await db.query(queryStr);
    res.status(200).json({ status: 'success', data: result.rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ status: 'error', message: 'Gagal mengambil data riwayat' });
  }
});

// Ambil PORT dari file .env (jika tidak terbaca otomatis dialihkan ke port 5000)
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(` Server backend berjalan di http://localhost:${PORT}`);
  console.log(`==================================================`);
});
