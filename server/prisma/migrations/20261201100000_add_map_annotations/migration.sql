-- Anotasi denah: zona dan teks di atas gambar.
-- JSON, bukan tabel: daftar elemen selalu dibaca dan ditulis utuh.
ALTER TABLE "warehouses"
  ADD COLUMN "map_annotations" JSONB NOT NULL DEFAULT '[]';