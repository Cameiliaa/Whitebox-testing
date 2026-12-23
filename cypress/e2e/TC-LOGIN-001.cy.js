/// <reference types="cypress" />

// ============================================================
// TC-LOGIN-001 - Admin login dengan data valid
// Alur: buka aplikasi -> klik logo 5x -> isi kredensial -> Masuk
// Hasil: modal login tertutup dan panel admin tampil (Mode: ADMINISTRATOR)
// Akun diambil dari cypress.env.json (ADMIN_USER, ADMIN_PASS).
// ============================================================
import { loginAsAdmin } from '../support/helpers'

describe('TC-LOGIN-001 - Admin login valid', () => {
  it('Admin login dengan kredensial valid dan masuk ke dashboard', () => {
    loginAsAdmin()

    cy.get('#admin-login-modal').should('not.be.visible')
    cy.contains(/Dashboard Badminton Hub/).should('be.visible')
    cy.contains('Mode: ADMINISTRATOR').should('be.visible')
    cy.screenshot('TC-LOGIN-001')
  })
})

