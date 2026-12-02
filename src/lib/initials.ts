/**
 * Inisial dua huruf dari nama, dipakai sebagai pengganti foto profil.
 *
 * Dipisah ke sini karena dua tempat menggambarnya — avatar sidebar dan
 * pratinjau di Pengaturan Akun — dan keduanya harus menampilkan huruf yang
 * sama untuk orang yang sama.
 */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}
