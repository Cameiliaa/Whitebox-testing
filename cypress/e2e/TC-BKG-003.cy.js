/// <reference types="cypress" />

// ============================================================
// TC-BKG-003 - Admin membuat Booking Manual dengan kuantitas produk 1000
// Alur: login -> buka form -> isi data valid + kuantitas produk 1000 -> Simpan
// Hasil: ditolak (batas maksimum kuantitas 999), booking TIDAK tersimpan
// Catatan: kuantitas 0 pada form berarti "produk tidak dipilih" (bukan error),
// sehingga batas atas 1000 yang dipakai sebagai kasus tidak valid.
// ============================================================
import { loginAsAdmin, openManualBookingForm, fillManualBooking } from '../support/helpers'

describe('TC-BKG-003 - Booking manual kuantitas produk 1000', () => {
  beforeEach(() => {
    loginAsAdmin()
    openManualBookingForm()
  })

  it('Admin mengisi kuantitas produk 1000 dan booking ditolak', () => {
    const nama = `Tester Qty Invalid ${Date.now()}`
    fillManualBooking({ name: nama, phone: '081234567890', qty: 1000 })

    // Input kuantitas melanggar atribut max=999
    cy.get('#manual-booking-products input[type="number"]')
      .first()
      .then($input => {
        expect($input[0].validity.rangeOverflow, 'kuantitas melebihi max').to.be.true
      })

        // Aplikasi menonaktifkan tombol Simpan saat kuantitas tidak valid
    cy.get('#manual-booking-submit-btn').should('be.disabled')

    // Modal tetap terbuka, tidak ada toast sukses, data tidak masuk tabel
    cy.get('#manual-cust-name').should('be.visible')
    cy.get('#toast-container').should('not.contain.text', 'berhasil dibuat')
    cy.get('#admin-bookings-tbody').should('not.contain.text', nama)
    cy.screenshot('TC-BKG-003')
  })
})
