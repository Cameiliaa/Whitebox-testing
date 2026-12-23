// ==================== CHECKOUT & QRIS MODAL ====================
function openCheckoutModal() {
  if (AppState.cart.length === 0) {
    showToast('Keranjang Anda masih kosong!', 'error');
    return;
  }
  toggleCartDrawer(false);

  // Compute total
  let subtotal = AppState.cart.reduce((s, i) => s + (i.price * i.qty), 0);
  let courtSlots = AppState.cart.filter(i => i.type === 'court').reduce((s, i) => s + i.qty, 0);
  let discount = courtSlots >= 2 ? Math.round(subtotal * 0.1) : 0;
  let grandTotal = subtotal - discount;

  document.getElementById('modal-bill-amount').innerText = formatRp(grandTotal);
  document.getElementById('checkout-modal').classList.remove('hidden');
  lucide.createIcons();
}

function closeCheckoutModal() {
  document.getElementById('checkout-modal').classList.add('hidden');
}

function simulateCopyTotal() {
  const amountText = document.getElementById('modal-bill-amount').innerText;
  navigator.clipboard?.writeText(amountText);
  showToast(`Nominal ${amountText} berhasil disalin!`);
}

function handleProofUpload(e) {
  const file = e.target.files[0];
  if (file) {
    AppState.uploadedProofData = file.name;
    document.getElementById('proof-filename').innerText = file.name;
    document.getElementById('proof-preview-container').classList.remove('hidden');
    showToast('Bukti transfer terpilih.');
    lucide.createIcons();
  }
}

function simulateAutoProof() {
  AppState.uploadedProofData = 'struk_qris_sukses_' + Date.now() + '.jpg';
  document.getElementById('proof-filename').innerText = AppState.uploadedProofData;
  document.getElementById('proof-preview-container').classList.remove('hidden');
  showToast('Simulasi bukti pembayaran siap.');
  lucide.createIcons();
}

async function handleCheckoutSubmit(e) {
  e.preventDefault();

  const name = document.getElementById('cust-name').value.trim();
  const phoneInput = document.getElementById('cust-phone').value;
  const phone = phoneInput.trim();
  const email = document.getElementById('cust-email').value.trim();

  if (!name || !phone || !email) {
    showToast('Mohon lengkapi Nama, WhatsApp, dan ALAMAT EMAIL Anda!', 'error');
    return;
  }
  if (!isValidIndonesianBookingPhone(phoneInput)) {
    showToast('Nomor WhatsApp harus terdiri dari 9–14 digit angka tanpa +62.', 'error');
    return;
  }

  // Calculate totals
  let subtotal = AppState.cart.reduce((s, i) => s + (i.price * i.qty), 0);
  let courtSlots = AppState.cart.filter(i => i.type === 'court').reduce((s, i) => s + i.qty, 0);
  let discount = courtSlots >= 2 ? Math.round(subtotal * 0.1) : 0;
  let grandTotal = subtotal - discount;

  // Detail item description and structured slots
  const courtSlotsArray = [];
  const addonsArray = [];

  AppState.cart.forEach(item => {
    if (item.type === 'court') {
      courtSlotsArray.push({
        courtId: item.courtId,
        courtName: item.courtName,
        dateKey: item.dateKey,
        dateLabel: item.dateLabel,
        time: item.time,
        price: item.price
      });

    } else {
      addonsArray.push({
        name: item.name,
        qty: item.qty,
        price: item.price
      });
    }
  });

  const itemDetailsSummary = AppState.cart.map(item => {
    if (item.type === 'court') {
      return `${item.courtName} (${item.time} - ${item.dateLabel})`;
    }
    return `${item.name} (${item.qty}x)`;
  }).join(' · ');

  const newBooking = {
    name: name,
    phone: phone,
    email: email,
    details: itemDetailsSummary,
    courtSlots: courtSlotsArray,
    addons: addonsArray,
    total: grandTotal,
    proofUploaded: true,
    proofFileName: AppState.uploadedProofData || 'struk_transfer_qris.jpg',
    status: 'Menunggu Verifikasi',
    adminNote: '',
    timestamp: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
    receiptData: {
      refId: 'QRIS-BCA-' + Math.floor(1000000 + Math.random() * 9000000),
      sender: name,
      bank: 'BCA Mobile / QRIS',
      amount: grandTotal
    }
  };

  let bookingEmailSent = false;
  let bookingEmailError = '';
  try {
    const response = await fetch('/api/account/bookings', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newBooking.name,
        phone: newBooking.phone,
        email: newBooking.email,
        details: newBooking.details,
        courtSlots: newBooking.courtSlots,
        addons: newBooking.addons,
        total: newBooking.total,
        proofFileName: newBooking.proofFileName
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.booking) throw new Error(result.error || 'Pesanan tidak dapat disimpan. Coba lagi.');
    bookingEmailSent = result.emailSent === true;
    bookingEmailError = result.notificationError || '';
    Object.assign(newBooking, result.booking);
  } catch (error) {
    showToast(error.message, 'error');
    return;
  }

  newBooking.courtSlots.forEach(slot => {
    AppState.bookedSlots[slot.dateKey] ??= {};
    AppState.bookedSlots[slot.dateKey][slot.courtId] ??= [];
    if (!AppState.bookedSlots[slot.dateKey][slot.courtId].includes(slot.time)) {
      AppState.bookedSlots[slot.dateKey][slot.courtId].push(slot.time);
    }
  });

  // Push to Admin Verification queue
  AppState.adminBookings.unshift(newBooking);
  AppState.latestCustomerBookingId = newBooking.id;
  window.dispatchEvent(new CustomEvent('customer:history-updated'));

  // Show Nav Ticket button
  const navTicketBtn = document.getElementById('my-ticket-nav-btn');
  if (navTicketBtn) navTicketBtn.classList.remove('hidden');

  // Clear cart
  AppState.cart = [];
  updateCartUI();
  renderScheduleGrid();

  // Close checkout modal & open ticket modal
  closeCheckoutModal();
  openTicketModalForBooking(newBooking);

  showToast(bookingEmailSent
    ? `Pesanan tersimpan dan tanda terima dikirim ke ${newBooking.email}.`
    : `${bookingEmailError || 'Pesanan berhasil dibuat, tetapi email tanda terima gagal dikirim.'} Periksa inbox dan folder spam.`, bookingEmailSent ? 'success' : 'error');
}
