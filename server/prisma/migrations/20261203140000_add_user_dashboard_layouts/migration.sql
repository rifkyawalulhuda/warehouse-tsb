-- Susunan kartu dashboard milik satu akun, per dashboard.
--
-- Satu baris per (akun, dashboard). `card_order` memuat SEMUA kartu termasuk
-- yang disembunyikan, supaya kartu yang dimunculkan lagi kembali ke tempat
-- semula; `hidden` adalah himpunan bagian dari `card_order`.
--
-- Tanpa baris berarti "pakai susunan bawaan": tidak ada penyemaian saat akun
-- dibuat, sehingga akun lama tidak perlu disentuh dan versi berikutnya tetap
-- bebas mengubah susunan bawaan tanpa memaksa semua orang menyesuaikan.

CREATE TYPE "DashboardSurface" AS ENUM ('CUSTOMER_HOME', 'STAFF_DASHBOARD');

CREATE TABLE "user_dashboard_layouts" (
    "user_id" UUID NOT NULL,
    "surface" "DashboardSurface" NOT NULL,
    "card_order" TEXT[] NOT NULL,
    "hidden" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_dashboard_layouts_pkey" PRIMARY KEY ("user_id", "surface")
);

-- Menghapus akun ikut menghapus susunannya: preferensi tampilan tidak punya
-- arti tanpa pemiliknya, dan menyisakannya hanya membuat baris yatim.
ALTER TABLE "user_dashboard_layouts" ADD CONSTRAINT "user_dashboard_layouts_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
