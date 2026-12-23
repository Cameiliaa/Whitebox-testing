function isValidIndonesianBookingPhone(value) {
  return typeof value === 'string' && /^[0-9]{9,14}$/.test(value);
}

function getIndonesianBookingPhoneError(value) {
  if (typeof value !== 'string' || value.length === 0) return '';
  if (/\s/.test(value)) return 'Spasi tidak boleh digunakan. Masukkan angka saja.';
  if (/\p{L}/u.test(value)) return 'Huruf tidak boleh digunakan. Masukkan angka saja.';
  if (/[^0-9]/.test(value)) return 'Simbol tidak boleh digunakan. Masukkan angka saja.';
  if (value.length < 9) return 'Nomor HP kurang. Masukkan minimal 9 digit angka.';
  if (value.length > 14) return 'Nomor HP terlalu panjang. Maksimal 14 digit angka.';
  return '';
}

function updateBookingPhoneValidation(input) {
  const message = getIndonesianBookingPhoneError(input.value);
  const valid = message === '';
  const error = document.getElementById(`${input.id}-error`);
  input.setAttribute('aria-invalid', String(input.value.length > 0 && !valid));
  input.classList.toggle('border-red-500', input.value.length > 0 && !valid);
  input.classList.toggle('focus:border-red-500', input.value.length > 0 && !valid);
  input.classList.toggle('focus:ring-red-100', input.value.length > 0 && !valid);
  input.classList.toggle('focus:ring-1', input.value.length > 0 && !valid);
  input.classList.toggle('border-slate-300', input.value.length === 0 || valid);
  input.classList.toggle('focus:border-emerald-500', input.value.length === 0 || valid);
  input.classList.toggle('focus:ring-emerald-500', input.value.length === 0 || valid);
  input.classList.toggle('focus:ring-1', input.value.length === 0 || valid);
  if (error) {
    error.textContent = message;
    error.classList.toggle('hidden', input.value.length === 0 || valid);
  }
  return valid;
}

// Helper Format Rupiah
function formatRp(val) {
  return 'Rp ' + Number(val).toLocaleString('id-ID');
}

// Show Toast Notification
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `px-4 py-3 rounded-xl shadow-xl text-xs font-bold text-white flex items-center gap-2 transform transition-all duration-300 pointer-events-auto ${
    type === 'success' ? 'bg-emerald-600' : type === 'error' ? 'bg-red-600' : 'bg-slate-900'
  }`;
  toast.innerHTML = `<i data-lucide="${type === 'success' ? 'check-circle' : 'info'}" class="w-4 h-4"></i> <span>${message}</span>`;
  container.appendChild(toast);
  lucide.createIcons();

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}
