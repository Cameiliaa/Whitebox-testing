/// <reference types="cypress" />

// ============================================================
// TC-BKG-002 - Admin membuat Booking Manual dengan HP tidak valid
// Alur: login -> buka form -> isi HP 8 digit -> Simpan Booking
// Hasil: pesan error HP tampil, booking TIDAK tersimpan
// Aturan: HP harus 9-14 digit angka. 8 digit = di bawah batas bawah.
// ============================================================
import { loginAsAdmin, openManualBookingForm, fillManualBooking } from '../support/helpers'

describe('TC-BKG-002 - Booking manual HP tidak valid', () => {
  beforeEach(() => {
    loginAsAdmin()
    openManualBookingForm()
  })

  it('Admin mengisi HP 8 digit dan muncul pesan error, booking tidak tersimpan', () => {
    const nama = `Tester HP Invalid ${Date.now()}`
    fillManualBooking({ name: nama, phone: '08123456' }) // 8 digit (tidak valid)

    // Pesan error langsung muncul saat mengetik
    cy.get('#manual-cust-phone-error')
      .should('be.visible')
      .and('contain.text', 'Nomor HP kurang')
    cy.get('#manual-cust-phone').should('have.attr', 'aria-invalid', 'true')

    cy.get('#manual-booking-submit-btn').click()

    // Submit diblokir: modal tetap terbuka, tidak ada toast sukses, data tidak masuk tabel
    cy.get('#manual-cust-name').should('be.visible')
    cy.get('#toast-container').should('not.contain.text', 'berhasil dibuat')
    cy.get('#admin-bookings-tbody').should('not.contain.text', nama)
    cy.screenshot('TC-BKG-002')
  })
})
