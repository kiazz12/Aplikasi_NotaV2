import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Nota — Catatan Keuanganmu',
    short_name: 'Nota',
    description: 'Catat pemasukan, pengeluaran, dan bukti transaksi dalam satu ruang keuangan yang sederhana.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f3f7f5',
    theme_color: '#f3f7f5',
    lang: 'id',
    icons: [
      { src: '/pwa-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
