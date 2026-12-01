-- Ukuran pin dock di denah, per gudang (persen terhadap ukuran dasar).
--
-- Default 100 mempertahankan tampilan lama: semua gudang yang sudah punya
-- denah tidak berubah rupa setelah migrasi ini.

ALTER TABLE "warehouses" ADD COLUMN "map_pin_scale" INTEGER NOT NULL DEFAULT 100;