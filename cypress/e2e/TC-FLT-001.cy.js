/// <reference types="cypress" />

// ============================================================
// TC-FLT-001 - Admin memfilter booking dengan filter "Lunas"
// Alur: login -> tab "Verifikasi Booking & QRIS" -> klik filter "Lunas"
// Hasil: tombol Lunas aktif dan tabel hanya memuat booking berstatus
//        LUNAS/Disetujui (atau pesan kosong), tanpa "Menunggu Verifikasi".
// Fitur ini hanya membaca data (tidak ada perubahan database).
// ============================================================
import { loginAsAdmin } from '../support/helpers'

describe('TC-FLT-001 - Filter booking Lunas', () => {
  beforeEach(() => {
    loginAsAdmin()
    cy.get('#admin-tab-bookings-btn').click()
  })

  it('Admin klik filter Lunas dan tabel hanya menampilkan booking lunas', () => {
    cy.get('#filter-paid-btn').click()

    // Tombol aktif berubah (kelas bg-white), tombol Semua tidak aktif lagi
    cy.get('#filter-paid-btn').should('have.class', 'bg-white')
    cy.get('#filter-all-btn').should('not.have.class', 'bg-white')

    // Isi tabel sesuai filter: tidak ada status "Menunggu Verifikasi";
    // bila ada baris, semuanya berstatus lunas/disetujui.
    cy.get('#admin-bookings-tbody').should($tbody => {
      const text = $tbody.text()
      expect(text, 'tidak memuat Menunggu Verifikasi').not.to.match(/menunggu verifikasi/i)
      const rows = $tbody.find('tr')
      if (!/tidak ada pesanan pada filter ini/i.test(text)) {
        rows.each((_, tr) => {
          expect(tr.innerText, 'status baris').to.match(/lunas|disetujui/i)
        })
      }
    })
    cy.screenshot('TC-FLT-001')
  })
})
