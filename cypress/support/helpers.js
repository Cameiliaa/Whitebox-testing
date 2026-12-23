// Helper bersama untuk semua spec Badminton Hub.
// Aplikasi adalah SPA: URL selalu "/", jadi navigasi dilakukan lewat klik.

// Login admin: klik logo 5x dalam 2,5 detik membuka modal login.
export function loginAsAdmin() {
  cy.viewport(1440, 900)
  cy.visit('/')
  for (let i = 0; i < 5; i++) {
    cy.get('#brand-logo-link').click()
  }
  cy.get('#admin-login-modal').should('be.visible')

  cy.env(['ADMIN_USER', 'ADMIN_PASS']).then(({ ADMIN_USER, ADMIN_PASS }) => {
    cy.get('#admin-username').type(ADMIN_USER)
    cy.get('#admin-password').type(ADMIN_PASS, { log: false })
    cy.get('#admin-login-submit').click()
  })

  cy.contains('Mode: ADMINISTRATOR').should('be.visible')
}

// Buka modal "Tambah Booking Manual (Walk-In / Kasir)".
export function openManualBookingForm() {
  cy.contains('button', '+ Booking Manual / Walk-In').click()
  cy.get('#manual-cust-name').should('be.visible')
}

// Pilih opsi pertama yang tidak disabled dan nilainya tidak kosong.
// Opsi diisi dinamis oleh aplikasi, jadi tunggu sampai muncul (Cypress mengulang should).
function pickFirstEnabled(selector) {
  cy.get(`${selector} option:not([disabled])`).should($opts => {
    const hasReal = [...$opts].some(o => o.value !== '')
    expect(hasReal, `${selector} punya opsi yang bisa dipilih`).to.be.true
  })
  cy.get(`${selector} option:not([disabled])`).then($opts => {
    const opt = [...$opts].find(o => o.value !== '')
    cy.get(selector).select(opt.value)
  })
}

// Isi seluruh form booking manual. qty bersifat opsional (produk pertama).
export function fillManualBooking({ name, phone, qty }) {
  cy.get('#manual-cust-name').clear().type(name)
  cy.get('#manual-cust-phone').clear().type(phone)
  pickFirstEnabled('#manual-booking-date')
  pickFirstEnabled('#manual-booking-court')
  pickFirstEnabled('#manual-booking-hour')
  pickFirstEnabled('#manual-booking-duration')
  if (qty !== undefined) {
    cy.get('#manual-booking-products input[type="number"]')
      .first()
      .clear()
      .type(String(qty))
  }
}