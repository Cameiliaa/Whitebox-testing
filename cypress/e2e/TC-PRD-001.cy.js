/// <reference types="cypress" />

// ============================================================
// TC-PRD-001 - Admin menambah produk sewa alat/kafe dengan data valid
// Alur: login -> tab "Kelola Sewa Alat & Kafe" -> + Tambah Barang Baru
//       -> isi form -> Simpan Barang
// Hasil: toast sukses muncul dan produk tampil di daftar katalog.
// CLEANUP: produk uji dihapus lagi di akhir test supaya katalog bersih
// (data disimpan permanen di SQLite). Jika test berhenti sebelum cleanup,
// hapus produk "E2E Grip ..." secara manual dari tab yang sama.
// ============================================================
import { loginAsAdmin } from '../support/helpers'

describe('TC-PRD-001 - Tambah produk valid', () => {
  beforeEach(() => {
    loginAsAdmin()
    cy.get('#admin-tab-products-btn').click()
  })

  it('Admin menambah produk uji dan produk tampil di katalog', () => {
    const nama = `E2E Grip ${Date.now()}`

    cy.contains('button', '+ Tambah Barang Baru').click()
    cy.get('#product-form').should('be.visible')
    cy.get('#prod-form-name').type(nama)
    cy.get('#prod-form-price').clear().type('15000')
    cy.get('#prod-form-unit').type('pcs')
    cy.get('#prod-form-desc').type('Produk uji otomatis Cypress')
    cy.get('#product-form button[type="submit"]').click()

    cy.get('#toast-container')
      .should('contain.text', `Barang ${nama} berhasil disimpan`)
    cy.get('#admin-products-cards-container')
      .should('contain.text', nama)
    cy.screenshot('TC-PRD-001')

    // ---- Cleanup: hapus produk uji lewat dialog konfirmasi ----
    cy.contains('#admin-products-cards-container h4', nama)
      .parents('div')
      .filter((_, el) => Cypress.$(el).find('button[title="Hapus Produk"]').length === 1)
      .first()
      .find('button[title="Hapus Produk"]')
      .click()

    cy.get('dialog[open]').should('contain.text', 'Hapus produk?')
    cy.get('dialog[open]').contains('button', 'Hapus produk').click()

    cy.get('#toast-container')
      .should('contain.text', `${nama} berhasil dihapus dari katalog.`)
    cy.get('#admin-products-cards-container')
      .should('not.contain.text', nama)
  })
}) 
