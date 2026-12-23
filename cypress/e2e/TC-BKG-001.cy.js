/// <reference types="cypress" />

// ============================================================
// TC-BKG-001 - Admin membuat Booking Manual dengan data valid
// Alur: login -> buka form Booking Manual -> isi data valid -> Simpan Booking
// Hasil: toast sukses muncul dan booking baru tampil di tabel verifikasi
// CATATAN DATA: test ini menyimpan booking permanen ke court_bookings
// (server/data/tournaments.sqlite). Tiap run memakai slot kosong pertama.
// ============================================================
import { loginAsAdmin, openManualBookingForm, fillManualBooking } from '../support/helpers'

describe('TC-BKG-001 - Booking manual data valid', () => {
  beforeEach(() => {
    loginAsAdmin()
    openManualBookingForm()
  })

  it('Admin mengisi form booking manual valid dan booking berhasil dibuat', () => {
    const nama = `Tester Cypress ${Date.now()}`
    fillManualBooking({ name: nama, phone: '081234567890' }) // HP 12 digit (valid)

    cy.get('#manual-booking-submit-btn').click()

    cy.get('#toast-container')
      .should('contain.text', 'berhasil dibuat')
    cy.get('#admin-bookings-tbody')
      .should('contain.text', nama)
    cy.screenshot('TC-BKG-001')
  })
})
