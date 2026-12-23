// ==================== INITIALIZATION ====================
window.addEventListener('DOMContentLoaded', async () => {
  try {
    await loadVenueData();
  } catch (error) {
    showToast(`Data venue belum dapat dimuat dari server: ${error.message}`, 'error');
  }
  renderDateSelector();
  renderScheduleGrid();
  renderStoreProducts();
  renderFacilities();
  updateCartUI();
  lucide.createIcons();
});
