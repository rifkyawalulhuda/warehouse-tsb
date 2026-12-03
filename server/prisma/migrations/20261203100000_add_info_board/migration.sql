-- Papan Informasi customer: pengumuman, jam kantor, dan panduan di Beranda.
--
-- Tiga tabel terpisah karena tiga umur data yang berbeda: item berlaku jangka
-- panjang dan bisa kedaluwarsa, langkah hanya milik panduan dan selalu ditulis
-- utuh bersama itemnya, sedangkan "sudah dibaca" milik satu akun. Menaruh
-- read_at di item akan menghilangkan titik "BARU" untuk semua orang.

CREATE TYPE "InfoKind" AS ENUM ('ANNOUNCEMENT', 'HOURS', 'GUIDE');

CREATE TABLE "info_items" (
    "id" UUID NOT NULL,
    "kind" "InfoKind" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "body" VARCHAR(4000) NOT NULL DEFAULT '',
    "warehouse_id" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "published_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "info_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "info_steps" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "title" VARCHAR(120),
    "body" VARCHAR(2000),
    "image_url" VARCHAR(255),
    "video_url" VARCHAR(500),

    CONSTRAINT "info_steps_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "info_reads" (
    "item_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "info_reads_pkey" PRIMARY KEY ("item_id", "user_id")
);

-- Customer membaca daftar dengan filter (jenis, aktif, sudah terbit).
CREATE INDEX "info_items_kind_is_active_published_at_idx"
  ON "info_items"("kind", "is_active", "published_at");

-- Langkah selalu dibaca berurutan untuk satu item.
CREATE INDEX "info_steps_item_id_sort_order_idx"
  ON "info_steps"("item_id", "sort_order");

-- Untuk menandai "sudah dibaca" milik satu akun tanpa memindai seluruh tabel.
CREATE INDEX "info_reads_user_id_idx"
  ON "info_reads"("user_id");

-- Menghapus gudang ikut menghapus informasinya: item yang menunjuk gudang
-- yang sudah tidak ada tidak akan pernah terlihat oleh siapa pun.
ALTER TABLE "info_items" ADD CONSTRAINT "info_items_warehouse_id_fkey"
FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- Menghapus akun Admin tidak boleh menghapus pengumuman yang sudah terbit;
-- jejak penulis cukup dikosongkan.
ALTER TABLE "info_items" ADD CONSTRAINT "info_items_created_by_id_fkey"
FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "info_steps" ADD CONSTRAINT "info_steps_item_id_fkey"
FOREIGN KEY ("item_id") REFERENCES "info_items"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "info_reads" ADD CONSTRAINT "info_reads_item_id_fkey"
FOREIGN KEY ("item_id") REFERENCES "info_items"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "info_reads" ADD CONSTRAINT "info_reads_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
