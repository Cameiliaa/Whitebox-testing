// ==================== CANCELLATION LOGIC ====================
async function confirmCancelBooking(bookingId) {
  const b = AppState.adminBookings.find(item => item.id === bookingId);
  if (!b) return;

  const reason = await window.promptDialog(
    `Booking ${b.id} atas nama ${b.name} akan dibatalkan dan slotnya kembali tersedia.`,
    'Permintaan pembatalan dari pelanggan',
    { title: 'Alasan pembatalan', placeholder: 'Tuliskan alasan pembatalan' }
  );
  if (reason === null) return;

  const adminNote = (b.adminNote ? b.adminNote + ' | ' : '') + `Dibatalkan oleh Admin: ${reason || 'Permintaan pelanggan'}`;
  try {
    var notification = await persistAdminBookingStatus(b, 'DIBATALKAN', adminNote);
  } catch (error) {
    showToast(error.message, 'error');
    return;
  }
  b.status = 'DIBATALKAN';
  b.adminNote = adminNote;

  // Free all court slots of this booking
  if (b.courtSlots && b.courtSlots.length > 0) {
    b.courtSlots.forEach(s => {
      if (AppState.bookedSlots[s.dateKey] && AppState.bookedSlots[s.dateKey][s.courtId]) {
        AppState.bookedSlots[s.dateKey][s.courtId] = AppState.bookedSlots[s.dateKey][s.courtId].filter(t => t !== s.time);
      }
    });
  }

  renderAdminDashboard();
  renderAdminBookingsTable();
  renderAdminScheduleMatrix();
  renderScheduleGrid();

  showToast(notification.emailSent === false && notification.notificationError
    ? notification.notificationError
    : notification.emailSent
      ? `Booking ${b.id} dibatalkan. Email pemberitahuan dikirim.`
      : `Booking ${b.id} dibatalkan. Slot lapangan kembali tersedia!`,
  notification.emailSent === false && notification.notificationError ? 'error' : 'info');
}

function confirmCancelSlot(bookingId, courtId, dateKey, slotTime) {
  const b = AppState.adminBookings.find(item => item.id === bookingId);
  if (!b) {
    if (AppState.bookedSlots[dateKey] && AppState.bookedSlots[dateKey][courtId]) {
      AppState.bookedSlots[dateKey][courtId] = AppState.bookedSlots[dateKey][courtId].filter(t => t !== slotTime);
      renderAdminScheduleMatrix();
      renderScheduleGrid();
      showToast(`Slot jam ${slotTime} berhasil dibatalkan dan dibuka kembali.`, 'info');
    }
    return;
  }
  confirmCancelBooking(bookingId);
}
