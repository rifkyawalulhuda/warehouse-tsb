-- Denah gudang: satu gambar per gudang, dan satu titik per dock.
--
-- Titik disimpan TERNORMALISASI 0..1 terhadap lebar/tinggi gambar, bukan dalam
-- piksel. Alasannya: denah hampir selalu diganti dengan hasil pindai atau foto
-- yang resolusinya berbeda. Piksel akan membuat setiap titik meleset saat itu
-- terjadi; rasio terhadap gambar tetap benar untuk resolusi apa pun.
--
-- `map_points_stale` sengaja berupa kolom, bukan sekadar pemberitahuan di layar:
-- titik hanya dijamin benar untuk gambar tempat ia ditaruh. Bendera ini bertahan
-- sampai Admin menyatakan titiknya sudah diperiksa, karena peta yang meleset
-- lebih buruk daripada tidak ada peta sama sekali.
ALTER TABLE "warehouses"
  ADD COLUMN IF NOT EXISTS "map_image_url" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "map_points_stale" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "docks"
  ADD COLUMN IF NOT EXISTS "map_x" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "map_y" DOUBLE PRECISION;
