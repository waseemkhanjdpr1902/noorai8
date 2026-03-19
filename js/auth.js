/* ============================================================
   NoorAI — Authentication System
   js/auth.js
   NOTE: Uses localStorage for demo. Replace API calls with
         your real backend (Node/Django/Firebase/Supabase etc.)
   ============================================================ */

const Auth = (() => {

  /* ── Simple password hash (for demo) ─────────────────────── */
  async function hashPassword(password) {
    const msgBuffer = new TextEncoder().encode(password + 'noorai_salt_2026');
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray  = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2,'0')).join('');
  }

  /* ── Token generation ─────────────────────────────────────── */
  function generateToken() {
    const arr = new Uint8Array(32);
    crypto.getRandomValues(arr);
    return Array.from(arr).map(b => b.toString(16).padStart(2,'0')).join('');
  }

  /* ── Get all stored users ─────────────────────────────────── */
  function getUsers() {
    try { return JSON.parse(localStorage.getItem('noorai_users') || '[]'); }
    catch { return []; }
  }

  /* ── Save users list ──────────────────────────────────────── */
  function saveUsers(users) {
    localStorage.setItem('noorai_users', JSON.stringify(users));
  }

  /* ── Public API ───────────────────────────────────────────── */

  /**
   * Register a new user
   * @param {string} name
   * @param {string} email
   * @param {string} password
   * @returns {Promise<{success, user, error}>}
   */
  async function register(name, email, password) {
    if (!name?.trim() || !email?.trim() || !password)
      return { success: false, error: 'All fields are required.' };

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return { success: false, error: 'Please enter a valid email address.' };

    if (password.length < 8)
      return { success: false, error: 'Password must be at least 8 characters.' };

    const users = getUsers();
    if (users.find(u => u.email.toLowerCase() === email.toLowerCase()))
      return { success: false, error: 'An account with this email already exists.' };

    const hashed = await hashPassword(password);
    const token  = generateToken();
    const user   = {
      id:        crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36),
      name:      name.trim(),
      email:     email.toLowerCase().trim(),
      password:  hashed,
      plan:      'free',
      aiMessages: 0,
      aiResetDate: new Date().toISOString().slice(0, 7), // YYYY-MM
      habits:    [],
      bookmarks: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    users.push(user);
    saveUsers(users);

    // Save session (without password)
    const sessionUser = { ...user };
    delete sessionUser.password;
    localStorage.setItem(CONFIG.TOKEN_KEY, token);
    localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(sessionUser));

    return { success: true, user: sessionUser };
  }

  /**
   * Log in an existing user
   * @param {string} email
   * @param {string} password
   * @returns {Promise<{success, user, error}>}
   */
  async function login(email, password) {
    if (!email || !password)
      return { success: false, error: 'Email and password are required.' };

    const users  = getUsers();
    const found  = users.find(u => u.email.toLowerCase() === email.toLowerCase().trim());
    if (!found)
      return { success: false, error: 'No account found with this email.' };

    const hashed = await hashPassword(password);
    if (found.password !== hashed)
      return { success: false, error: 'Incorrect password. Please try again.' };

    const token = generateToken();
    const sessionUser = { ...found };
    delete sessionUser.password;

    localStorage.setItem(CONFIG.TOKEN_KEY, token);
    localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(sessionUser));

    return { success: true, user: sessionUser };
  }

  /**
   * Log out the current user
   */
  function logout() {
    localStorage.removeItem(CONFIG.TOKEN_KEY);
    localStorage.removeItem(CONFIG.USER_KEY);
    window.location.href = '/login';
  }

  /**
   * Get current session user
   * @returns {Object|null}
   */
  function getCurrentUser() {
    try {
      const token = localStorage.getItem(CONFIG.TOKEN_KEY);
      if (!token) return null;
      return JSON.parse(localStorage.getItem(CONFIG.USER_KEY) || 'null');
    } catch { return null; }
  }

  /**
   * Check if user is authenticated
   * @returns {boolean}
   */
  function isAuthenticated() {
    return !!getCurrentUser();
  }

  /**
   * Require auth — redirect to login if not logged in
   * @param {string} [redirectTo]
   */
  function requireAuth(redirectTo) {
    if (!isAuthenticated()) {
      const loginUrl = '/login' + (redirectTo ? `?next=${encodeURIComponent(redirectTo)}` : '');
      window.location.href = loginUrl;
      return false;
    }
    return true;
  }

  /**
   * Require guest — redirect to dashboard if already logged in
   */
  function requireGuest() {
    if (isAuthenticated()) {
      window.location.href = '/dashboard';
      return false;
    }
    return true;
  }

  /**
   * Update user's plan after successful payment
   * @param {string} planId - 'pro' | 'lifetime'
   */
  function updatePlan(planId) {
    const user = getCurrentUser();
    if (!user) return false;

    user.plan = planId;
    user.planUpdatedAt = new Date().toISOString();
    user.updatedAt = new Date().toISOString();

    localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(user));

    // Also update in users array
    const users = getUsers();
    const idx   = users.findIndex(u => u.id === user.id);
    if (idx !== -1) {
      users[idx] = { ...users[idx], plan: planId, planUpdatedAt: user.planUpdatedAt, updatedAt: user.updatedAt };
      saveUsers(users);
    }
    return true;
  }

  /**
   * Update user profile
   * @param {object} data - {name, email}
   */
  async function updateProfile(data) {
    const user = getCurrentUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const users = getUsers();
    const idx   = users.findIndex(u => u.id === user.id);
    if (idx === -1) return { success: false, error: 'User not found.' };

    if (data.name) { users[idx].name = data.name.trim(); user.name = data.name.trim(); }
    if (data.email) {
      const emailExists = users.find(u => u.email.toLowerCase() === data.email.toLowerCase() && u.id !== user.id);
      if (emailExists) return { success: false, error: 'Email already in use.' };
      users[idx].email = data.email.toLowerCase().trim();
      user.email = data.email.toLowerCase().trim();
    }
    users[idx].updatedAt = new Date().toISOString();
    user.updatedAt = users[idx].updatedAt;

    saveUsers(users);
    localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(user));
    return { success: true, user };
  }

  /**
   * Change password
   * @param {string} currentPassword
   * @param {string} newPassword
   */
  async function changePassword(currentPassword, newPassword) {
    const user = getCurrentUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const users = getUsers();
    const dbUser = users.find(u => u.id === user.id);
    if (!dbUser) return { success: false, error: 'User not found.' };

    const currentHashed = await hashPassword(currentPassword);
    if (dbUser.password !== currentHashed) return { success: false, error: 'Current password is incorrect.' };

    if (newPassword.length < 8) return { success: false, error: 'New password must be at least 8 characters.' };

    const newHashed = await hashPassword(newPassword);
    dbUser.password  = newHashed;
    dbUser.updatedAt = new Date().toISOString();

    const idx = users.findIndex(u => u.id === user.id);
    users[idx] = dbUser;
    saveUsers(users);

    return { success: true };
  }

  /**
   * Check if user's plan allows a feature
   * @param {string} feature
   * @returns {boolean}
   */
  function canAccess(feature) {
    const user = getCurrentUser();
    if (!user) return false;
    const plan = CONFIG.PLANS[user.plan] || CONFIG.PLANS.free;
    return !!plan[feature];
  }

  /**
   * Check & increment AI message usage
   * @returns {boolean} - whether user can send a message
   */
  function checkAiUsage() {
    const user = getCurrentUser();
    if (!user) return false;

    const plan = CONFIG.PLANS[user.plan] || CONFIG.PLANS.free;
    if (plan.ai_messages_per_month === -1) return true; // unlimited

    const currentMonth = new Date().toISOString().slice(0, 7);
    if (user.aiResetDate !== currentMonth) {
      user.aiMessages = 0;
      user.aiResetDate = currentMonth;
    }

    if (user.aiMessages >= plan.ai_messages_per_month) return false;

    user.aiMessages++;
    localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(user));

    // Update in users array too
    const users = getUsers();
    const idx   = users.findIndex(u => u.id === user.id);
    if (idx !== -1) { users[idx].aiMessages = user.aiMessages; users[idx].aiResetDate = user.aiResetDate; saveUsers(users); }

    return true;
  }

  /**
   * Get remaining AI messages this month
   * @returns {number|string} - count or 'unlimited'
   */
  function getRemainingMessages() {
    const user = getCurrentUser();
    if (!user) return 0;
    const plan = CONFIG.PLANS[user.plan] || CONFIG.PLANS.free;
    if (plan.ai_messages_per_month === -1) return 'unlimited';
    const currentMonth = new Date().toISOString().slice(0, 7);
    const used = (user.aiResetDate === currentMonth) ? (user.aiMessages || 0) : 0;
    return Math.max(0, plan.ai_messages_per_month - used);
  }

  /**
   * Save a bookmark
   */
  function addBookmark(surah, ayah) {
    const user = getCurrentUser();
    if (!user) return false;
    if (!user.bookmarks) user.bookmarks = [];
    const key = `${surah}:${ayah}`;
    if (!user.bookmarks.includes(key)) {
      user.bookmarks.push(key);
      localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(user));
      const users = getUsers();
      const idx   = users.findIndex(u => u.id === user.id);
      if (idx !== -1) { users[idx].bookmarks = user.bookmarks; saveUsers(users); }
    }
    return true;
  }

  function removeBookmark(surah, ayah) {
    const user = getCurrentUser();
    if (!user || !user.bookmarks) return false;
    const key = `${surah}:${ayah}`;
    user.bookmarks = user.bookmarks.filter(b => b !== key);
    localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(user));
    const users = getUsers();
    const idx   = users.findIndex(u => u.id === user.id);
    if (idx !== -1) { users[idx].bookmarks = user.bookmarks; saveUsers(users); }
    return true;
  }

  function isBookmarked(surah, ayah) {
    const user = getCurrentUser();
    if (!user || !user.bookmarks) return false;
    return user.bookmarks.includes(`${surah}:${ayah}`);
  }

  /* ── Return public methods ────────────────────────────────── */
  return {
    register,
    login,
    logout,
    getCurrentUser,
    isAuthenticated,
    requireAuth,
    requireGuest,
    updatePlan,
    updateProfile,
    changePassword,
    canAccess,
    checkAiUsage,
    getRemainingMessages,
    addBookmark,
    removeBookmark,
    isBookmarked,
  };

})();
