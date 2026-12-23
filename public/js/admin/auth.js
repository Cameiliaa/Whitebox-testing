(() => {
  const modal = document.getElementById('admin-login-modal');
  const form = document.getElementById('admin-login-form');
  const registerForm = document.getElementById('admin-register-form');
  const forgotForm = document.getElementById('admin-forgot-form');
  const resetForm = document.getElementById('admin-reset-form');
  const error = document.getElementById('admin-login-error');
  const submit = document.getElementById('admin-login-submit');
  const registerMessage = document.getElementById('admin-register-message');
  const registerSubmit = document.getElementById('admin-register-submit');
  const forgotMessage = document.getElementById('admin-forgot-message');
  const forgotSubmit = document.getElementById('admin-forgot-submit');
  const resetMessage = document.getElementById('admin-reset-message');
  const resetSubmit = document.getElementById('admin-reset-submit');
  let clicks = [];
  let authenticated = false;
  let previousFocus;
  let busy = false;
  async function request(path, options = {}) {
    const response = await fetch(`/api/admin/${path}`, { credentials: 'same-origin', ...options });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || 'Server tidak dapat dihubungi. Coba lagi.');
    }
    return response;
  }
  function openLogin(message = '') {
    previousFocus = document.activeElement;
    showLoginForm();
    modal.hidden = false;
    modal.style.display = 'flex';
    error.textContent = message;
    document.getElementById('admin-username').focus();
  }
  function showLoginForm(message = '', success = false) {
    form.hidden = false;
    form.style.display = 'block';
    registerForm.hidden = true;
    registerForm.style.display = 'none';
    forgotForm.hidden = true;
    forgotForm.style.display = 'none';
    resetForm.hidden = true;
    resetForm.style.display = 'none';
    error.textContent = message;
    error.classList.toggle('text-emerald-700', success);
    error.classList.toggle('text-red-700', !success);
    document.getElementById('admin-username').focus();
  }
  function showRegisterForm() {
    form.hidden = true;
    form.style.display = 'none';
    forgotForm.hidden = true;
    forgotForm.style.display = 'none';
    resetForm.hidden = true;
    resetForm.style.display = 'none';
    registerForm.hidden = false;
    registerForm.style.display = 'block';
    registerMessage.textContent = '';
    document.getElementById('admin-register-name').focus();
  }
  function showForgotForm() {
    form.hidden = true;
    form.style.display = 'none';
    registerForm.hidden = true;
    registerForm.style.display = 'none';
    resetForm.hidden = true;
    resetForm.style.display = 'none';
    forgotForm.hidden = false;
    forgotForm.style.display = 'block';
    forgotMessage.textContent = '';
    document.getElementById('admin-forgot-email').focus();
  }
  function showResetForm(token) {
    form.hidden = true;
    form.style.display = 'none';
    registerForm.hidden = true;
    registerForm.style.display = 'none';
    forgotForm.hidden = true;
    forgotForm.style.display = 'none';
    resetForm.hidden = false;
    resetForm.style.display = 'block';
    document.getElementById('admin-reset-token').value = token;
    resetMessage.textContent = '';
    document.getElementById('admin-reset-password').focus();
  }
  function closeLogin() {
    if (busy) return;
    modal.hidden = true;
    modal.style.display = 'none';
    form.reset();
    forgotForm.reset();
    resetForm.reset();
    previousFocus?.focus();
  }
  async function enterAdmin() {
    const sessionResponse = await request('session');
    const current = await sessionResponse.json();
    if (!current.authenticated) throw new Error('Sesi admin tidak aktif. Silakan login kembali.');
    const response = await request('panel');
    const panel = await response.text();
    document.getElementById('admin-view').outerHTML = panel;
    authenticated = true;
    const owner = current.role === 'OWNER';
    AppState.adminRole = current.role;
    const ownerTab = document.getElementById('admin-tab-owner-btn');
    ownerTab.hidden = !owner;
    const ownerPanel = document.getElementById('admin-panel-owner');
    if (!owner) ownerPanel.classList.add('hidden');
    ownerPanel.setAttribute('aria-hidden', String(!owner));
    document.getElementById('admin-dashboard-title').textContent =
      owner ? 'Owner Dashboard Badminton Hub' : 'Admin Dashboard Badminton Hub';
    document.getElementById('admin-dashboard-description').textContent =
      owner ? 'Kelola operasional arena dan akses admin Badminton Hub.' : 'Kelola verifikasi pembayaran QRIS, jadwal lapangan, dan penguncian pemeliharaan.';
    if (AppState.adminTab === 'owner' && !owner) AppState.adminTab = 'bookings';
    if (AppState.currentRole !== 'ADMIN') applyAdminView(true);
    try {
      await loadVenueData('/api/admin/venue');
      const bookingsResponse = await request('bookings');
      const { bookings } = await bookingsResponse.json();
      if (!Array.isArray(bookings)) throw new Error('Server tidak mengirim daftar pesanan yang valid.');
      AppState.adminBookings = bookings;
      bookings.filter(booking => !['DITOLAK', 'Ditolak', 'DIBATALKAN'].includes(booking.status))
        .flatMap(booking => booking.courtSlots ?? []).forEach(slot => {
          AppState.bookedSlots[slot.dateKey] ??= {};
          AppState.bookedSlots[slot.dateKey][slot.courtId] ??= [];
          if (!AppState.bookedSlots[slot.dateKey][slot.courtId].includes(slot.time)) {
            AppState.bookedSlots[slot.dateKey][slot.courtId].push(slot.time);
          }
        });
      renderAdminDashboard();
    } catch (err) {
      showToast(`Gagal memuat pesanan tersimpan: ${err.message}`, 'error');
    }
    closeLogin();
  }
  window.registerAdminLogoClick = () => {
    if (authenticated) return;
    const time = Date.now();
    clicks = clicks.filter(value => time - value < 2500);
    clicks.push(time);
    if (clicks.length >= 5) { clicks = []; openLogin(); }
  };
  window.toggleRole = () => {
    if (authenticated) location.assign('/');
    else openLogin();
  };
  window.logoutAdmin = async () => {
    try {
      await request('logout', { method: 'POST' });
      location.replace('/');
    } catch (err) { showToast('Gagal keluar. Periksa koneksi dan coba lagi.', 'error'); }
  };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    submit.disabled = true;
    submit.textContent = 'Memeriksa…';
    error.textContent = '';
    try {
      const response = await request('login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: form.username.value.trim(), password: form.password.value })
      });
      const result = await response.json();
      if (!result.authenticated) throw new Error('Login gagal. Coba lagi.');
      busy = false;
      await enterAdmin();
    } catch (err) {
      error.textContent = err.message;
      error.classList.add('text-red-700');
      error.classList.remove('text-emerald-700');
      form.password.value = '';
      form.password.focus();
    } finally {
      busy = false;
      submit.disabled = false;
      submit.textContent = 'Masuk';
    }
  });
  forgotForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    forgotSubmit.disabled = true;
    forgotSubmit.textContent = 'Mengirim…';
    forgotMessage.textContent = '';
    forgotMessage.classList.remove('text-red-700', 'text-emerald-700');
    forgotMessage.classList.add('text-slate-600');
    try {
      const response = await request('password/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotForm.email.value.trim() })
      });
      const result = await response.json();
      forgotMessage.textContent = result.message;
      forgotMessage.classList.add('text-emerald-700');
      forgotForm.reset();
    } catch (err) {
      forgotMessage.textContent = err.message;
      forgotMessage.classList.add('text-red-700');
    } finally {
      busy = false;
      forgotSubmit.disabled = false;
      forgotSubmit.textContent = 'Kirim tautan reset';
    }
  });
  resetForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const password = resetForm.password.value;
    if (password !== resetForm.confirmPassword.value) {
      resetMessage.textContent = 'Konfirmasi password belum sama.';
      resetForm.confirmPassword.focus();
      return;
    }
    busy = true;
    resetSubmit.disabled = true;
    resetSubmit.textContent = 'Menyimpan…';
    resetMessage.textContent = '';
    try {
      const response = await request('password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetForm.token.value, password })
      });
      const result = await response.json();
      resetForm.reset();
      showLoginForm(result.message, true);
    } catch (err) {
      resetMessage.textContent = err.message;
    } finally {
      busy = false;
      resetSubmit.disabled = false;
      resetSubmit.textContent = 'Simpan password baru';
    }
  });
  registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    registerSubmit.disabled = true;
    registerSubmit.textContent = 'Mengirim…';
    registerMessage.style.color = '#b91c1c';
    registerMessage.textContent = '';
    try {
      const response = await request('register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: registerForm.fullName.value.trim(),
          username: registerForm.username.value.trim(),
          email: registerForm.email.value.trim(),
          password: registerForm.password.value
        })
      });
      const result = await response.json();
      registerMessage.style.color = result.applicantEmailSent && result.ownerEmailSent ? '#047857' : '#b45309';
      registerMessage.textContent = result.message;
      registerForm.reset();
    } catch (err) {
      registerMessage.textContent = err.message;
    } finally {
      busy = false;
      registerSubmit.disabled = false;
      registerSubmit.textContent = 'Kirim Permintaan Persetujuan';
    }
  });
  document.getElementById('admin-show-register').addEventListener('click', showRegisterForm);
  document.getElementById('admin-show-login').addEventListener('click', showLoginForm);
  document.getElementById('admin-show-forgot').addEventListener('click', showForgotForm);
  document.getElementById('admin-forgot-back').addEventListener('click', showLoginForm);
  document.getElementById('admin-reset-back').addEventListener('click', showLoginForm);
  document.getElementById('admin-register-close').addEventListener('click', closeLogin);
  document.getElementById('admin-login-close').addEventListener('click', closeLogin);
  document.getElementById('admin-forgot-close').addEventListener('click', closeLogin);
  document.getElementById('admin-reset-close').addEventListener('click', closeLogin);
  modal.addEventListener('click', event => { if (event.target === modal) closeLogin(); });
  modal.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeLogin();
    if (event.key === 'Tab') {
      const elements = [...modal.querySelectorAll('button:not(:disabled), input:not([type="hidden"])')]
        .filter(element => element.getClientRects().length > 0);
      const first = elements[0], last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  async function checkSession(restore = false) {
    try {
      const response = await request('session');
      const result = await response.json();
      if (result.authenticated && restore) await enterAdmin();
      else if (!result.authenticated && authenticated) location.replace('/');
    } catch {
      if (authenticated) location.replace('/');
    }
  }
  const resetToken = new URLSearchParams(location.search).get('resetAdminPassword');
  if (resetToken) {
    const url = new URL(location.href);
    url.searchParams.delete('resetAdminPassword');
    history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    openLogin();
    showResetForm(resetToken);
  } else checkSession(true);
  setInterval(() => { if (authenticated) checkSession(); }, 30000);
  window.addEventListener('focus', () => { if (authenticated) checkSession(); });
})();
