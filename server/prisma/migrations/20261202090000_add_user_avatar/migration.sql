-- Foto profil pengguna.
-- URL berkas di folder unggahan, bukan isi gambarnya: baris user dibaca di
-- setiap /auth/me dan pemeriksaan realtime, jadi blob di kolom ini akan
-- memperlambat jalur yang paling sering dilewati.
-- NULL = tampilkan inisial huruf nama (perilaku lama, tanpa backfill).
ALTER TABLE "users"
  ADD COLUMN "avatar_url" VARCHAR(300);
