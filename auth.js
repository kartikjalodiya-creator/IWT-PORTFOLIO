/* =========================================================
   auth.js — Shared Storage, Cleanup, SHA-256 Auth & Guard
   ========================================================= */

(function () {
  "use strict";

  const STORAGE_KEYS = {
    users: "portfolio_users",
    session: "portfolio_session",
    friends: "portfolio_friends",
    reviews: "portfolio_reviews",
    theme: "portfolio_theme"
  };

  const EMAIL_TYPOS = {
    "gmial.com": "gmail.com",
    "gamil.com": "gmail.com",
    "gmal.com": "gmail.com",
    "gmai.com": "gmail.com",
    "gnail.com": "gmail.com",
    "gimail.com": "gmail.com",
    "gmail.co": "gmail.com",
    "gmaill.com": "gmail.com"
  };

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  /**
   * Pure-JS SHA-256 fallback for non-secure contexts (e.g., file://)
   * where window.crypto.subtle is unavailable.
   */
  function sha256Fallback(str) {
    const bytes = new TextEncoder().encode(str);
    const words = [];
    for (let i = 0; i < bytes.length; i++) {
      words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
    }
    words[bytes.length >> 2] |= 0x80 << (24 - (bytes.length % 4) * 8);
    words[(((bytes.length + 8) >> 6) << 4) + 15] = bytes.length * 8;

    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    let H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    const r = (x, n) => (x >>> n) | (x << (32 - n));

    for (let i = 0; i < words.length; i += 16) {
      const W = new Array(64);
      for (let t = 0; t < 16; t++) W[t] = words[i + t] | 0;
      for (let t = 16; t < 64; t++) {
        const s0 = r(W[t - 15], 7) ^ r(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        const s1 = r(W[t - 2], 17) ^ r(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const S1 = r(e, 6) ^ r(e, 11) ^ r(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
        const S0 = r(a, 2) ^ r(a, 13) ^ r(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      H = [
        (H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0,
        (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0
      ];
    }
    return H.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
  }

  /**
   * Hash password with Web Crypto SHA-256, falling back if unavailable.
   */
  async function sha256(text) {
    if (window.crypto && window.crypto.subtle) {
      const data = new TextEncoder().encode(text);
      const hashBuffer = await window.crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    return sha256Fallback(text);
  }

  /* ---------------------------------------------------------
     Validation Helpers
     --------------------------------------------------------- */
  function validateName(raw) {
    const value = String(raw || "").trim();
    if (value.length < 3 || value.length > 50) {
      return { valid: false, value, error: "Name must be 3–50 characters." };
    }
    if (!/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(value)) {
      return { valid: false, value, error: "Use letters and single spaces only." };
    }
    return { valid: true, value, error: "" };
  }

  function validateEmail(raw) {
    const value = String(raw || "").trim().toLowerCase();
    if (!value) {
      return { valid: false, value, error: "Email address is required.", suggestion: "" };
    }
    if (/\s/.test(value)) {
      return { valid: false, value, error: "Email cannot contain spaces.", suggestion: "" };
    }
    if (value.includes("..")) {
      return { valid: false, value, error: "Email cannot contain double dots (..).", suggestion: "" };
    }

    const parts = value.split("@");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { valid: false, value, error: "Enter a valid email like name@example.com.", suggestion: "" };
    }

    const [local, domain] = parts;
    if (local.startsWith(".") || local.endsWith(".") || !/^[a-z0-9._+-]+$/.test(local)) {
      return { valid: false, value, error: "Enter a valid email like name@example.com.", suggestion: "" };
    }

    const domainParts = domain.split(".");
    if (
      domainParts.length < 2 ||
      domainParts.some((p) => !p || !/^[a-z0-9-]+$/.test(p) || p.startsWith("-") || p.endsWith("-")) ||
      domainParts[domainParts.length - 1].length < 2
    ) {
      return { valid: false, value, error: "Email must include a valid domain and extension.", suggestion: "" };
    }

    const suggestionDomain = EMAIL_TYPOS[domain] || "";
    const suggestion = suggestionDomain ? "Did you mean " + suggestionDomain + "?" : "";
    return { valid: true, value, error: "", suggestion };
  }

  function evaluatePasswordRules(pw) {
    const value = String(pw || "");
    return {
      length: value.length >= 8 && value.length <= 64,
      upper: /[A-Z]/.test(value),
      lower: /[a-z]/.test(value),
      number: /[0-9]/.test(value),
      special: /[^A-Za-z0-9\s]/.test(value),
      nospace: value.length > 0 && !/\s/.test(value)
    };
  }

  function isPasswordStrong(rules) {
    return rules.length && rules.upper && rules.lower && rules.number && rules.special && rules.nospace;
  }

  /* ---------------------------------------------------------
     Storage Cleanup & Deduplication
     --------------------------------------------------------- */
  function cleanupStorageData() {
    const rawUsers = readJSON(STORAGE_KEYS.users, []);
    const usersList = Array.isArray(rawUsers) ? rawUsers : [];

    // Sort oldest valid first by createdAt
    const validCandidates = usersList
      .filter((u) => {
        if (!u || typeof u !== "object") return false;
        if (typeof u.id !== "number" || !Number.isInteger(u.id) || u.id < 1) return false;
        if (typeof u.passwordHash !== "string" || !u.passwordHash) return false;
        const emailCheck = validateEmail(u.email);
        return emailCheck.valid;
      })
      .map((u, idx) => ({
        ...u,
        email: String(u.email).trim().toLowerCase(),
        name: String(u.name || "User").trim() || "User",
        createdAt: u.createdAt || new Date(0).toISOString(),
        _order: idx
      }))
      .sort((a, b) => {
        const ta = Date.parse(a.createdAt) || 0;
        const tb = Date.parse(b.createdAt) || 0;
        return ta !== tb ? ta - tb : a._order - b._order;
      });

    const emailToKeptUser = new Map();
    const idRemap = new Map();
    const usedIds = new Set();
    const cleanedUsers = [];

    let maxId = 100;
    validCandidates.forEach((u) => {
      if (u.id > maxId) maxId = u.id;
    });

    validCandidates.forEach((u) => {
      const existing = emailToKeptUser.get(u.email);
      if (existing) {
        // Duplicate email: map duplicate user's ID to oldest valid user's ID
        idRemap.set(u.id, existing.id);
        return;
      }

      let assignedId = u.id;
      if (usedIds.has(assignedId)) {
        maxId += 1;
        assignedId = maxId;
        idRemap.set(u.id, assignedId);
      }
      usedIds.add(assignedId);

      const cleanUser = {
        id: assignedId,
        name: u.name,
        email: u.email,
        passwordHash: u.passwordHash,
        createdAt: u.createdAt,
        location: typeof u.location === "string" ? u.location : "",
        age: typeof u.age === "number" ? u.age : null,
        course: typeof u.course === "string" ? u.course : "",
        college: typeof u.college === "string" ? u.college : "",
        yearSemester: typeof u.yearSemester === "string" ? u.yearSemester : "",
        bio: typeof u.bio === "string" ? u.bio : "",
        skills: Array.isArray(u.skills) ? u.skills.filter((s) => typeof s === "string" && s.trim()) : []
      };
      emailToKeptUser.set(u.email, cleanUser);
      cleanedUsers.push(cleanUser);
    });

    writeJSON(STORAGE_KEYS.users, cleanedUsers);

    const resolveId = (id) => {
      let current = id;
      const seen = new Set();
      while (idRemap.has(current) && !seen.has(current)) {
        seen.add(current);
        current = idRemap.get(current);
      }
      return usedIds.has(current) ? current : null;
    };

    // Update session reference if needed
    const session = readJSON(STORAGE_KEYS.session, null);
    if (session && typeof session.id === "number") {
      const mappedId = resolveId(session.id);
      const userObj = mappedId ? cleanedUsers.find((u) => u.id === mappedId) : null;
      if (userObj) {
        setSession(userObj);
      } else {
        clearSession();
      }
    } else if (session !== null) {
      clearSession();
    }

    // Clean friends map: remap IDs, drop invalid/self/duplicates
    const rawFriends = readJSON(STORAGE_KEYS.friends, {});
    const cleanedFriends = {};
    if (rawFriends && typeof rawFriends === "object" && !Array.isArray(rawFriends)) {
      Object.keys(rawFriends).forEach((key) => {
        const ownerId = resolveId(Number(key));
        const list = rawFriends[key];
        if (!ownerId || !Array.isArray(list)) return;

        if (!cleanedFriends[String(ownerId)]) {
          cleanedFriends[String(ownerId)] = [];
        }
        const targetSet = new Set(cleanedFriends[String(ownerId)]);
        list.forEach((fid) => {
          const resolvedFriend = resolveId(Number(fid));
          if (resolvedFriend && resolvedFriend !== ownerId) {
            targetSet.add(resolvedFriend);
          }
        });
        cleanedFriends[String(ownerId)] = Array.from(targetSet);
      });
    }
    writeJSON(STORAGE_KEYS.friends, cleanedFriends);

    // Clean reviews: remap authorId, drop invalid, deduplicate identical reviews (keep oldest)
    const rawReviews = readJSON(STORAGE_KEYS.reviews, []);
    const reviewsList = Array.isArray(rawReviews) ? rawReviews : [];
    const seenReviewKeys = new Set();
    const cleanedReviews = [];

    // Sort oldest first so deduplication keeps oldest, then restore newest-first order
    const validReviews = reviewsList
      .filter((r) => r && typeof r === "object" && Number(r.rating) >= 1 && Number(r.rating) <= 5 && String(r.comment || "").trim())
      .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));

    validReviews.forEach((r) => {
      const mappedAuthor = typeof r.authorId === "number" ? resolveId(r.authorId) : null;
      const authorId = mappedAuthor || r.authorId;
      const normalizedComment = String(r.comment).trim().toLowerCase();
      const dedupeKey = String(authorId) + "|" + Number(r.rating) + "|" + normalizedComment;
      if (seenReviewKeys.has(dedupeKey)) return;
      seenReviewKeys.add(dedupeKey);
      cleanedReviews.push({
        ...r,
        authorId: authorId,
        comment: String(r.comment).trim()
      });
    });

    cleanedReviews.reverse();
    writeJSON(STORAGE_KEYS.reviews, cleanedReviews);
  }

  function getUsers() {
    const users = readJSON(STORAGE_KEYS.users, []);
    return Array.isArray(users) ? users : [];
  }

  function saveUsers(users) {
    writeJSON(STORAGE_KEYS.users, users);
  }

  function getSession() {
    const session = readJSON(STORAGE_KEYS.session, null);
    if (!session || typeof session.id !== "number") return null;
    const users = getUsers();
    return users.find((u) => u.id === session.id) || null;
  }

  function setSession(user) {
    writeJSON(STORAGE_KEYS.session, {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt
    });
  }

  function clearSession() {
    localStorage.removeItem(STORAGE_KEYS.session);
  }

  function requireAuth() {
    cleanupStorageData();
    const user = getSession();
    if (!user) {
      clearSession();
      window.location.replace("index.html");
      return null;
    }
    return user;
  }

  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    const initialTheme = saved === "dark" ? "dark" : "light";
    applyTheme(initialTheme);

    const toggleBtn = document.getElementById("themeToggle");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", function () {
        const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
        const next = current === "dark" ? "light" : "dark";
        applyTheme(next);
        localStorage.setItem(STORAGE_KEYS.theme, next);
      });
    }
  }

  function applyTheme(theme) {
    if (theme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    const toggleBtn = document.getElementById("themeToggle");
    if (toggleBtn) {
      toggleBtn.textContent = theme === "dark" ? "Light Mode" : "Dark Mode";
    }
  }

  function showAlert(el, message, type) {
    if (!el) return;
    el.textContent = message;
    el.className = "alert " + (type === "success" ? "success" : "error");
  }

  function hideAlert(el) {
    if (!el) return;
    el.textContent = "";
    el.className = "alert hidden";
  }

  window.PortfolioAuth = {
    STORAGE_KEYS,
    readJSON,
    writeJSON,
    validateName,
    getUsers,
    saveUsers,
    getSession,
    setSession,
    clearSession,
    requireAuth,
    initTheme,
    showAlert,
    hideAlert
  };

  /* ---------------------------------------------------------
     Auth Page Logic (index.html)
     --------------------------------------------------------- */
  document.addEventListener("DOMContentLoaded", function () {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");
    if (!loginForm || !registerForm) return;

    cleanupStorageData();
    initTheme();

    if (getSession()) {
      window.location.replace("dashboard.html");
      return;
    }

    const loginTab = document.getElementById("loginTab");
    const registerTab = document.getElementById("registerTab");
    const authHeading = document.getElementById("authHeading");
    const authSubheading = document.getElementById("authSubheading");
    const authMessage = document.getElementById("authMessage");

    const loginEmailInput = document.getElementById("loginEmail");
    const loginPasswordInput = document.getElementById("loginPassword");
    const loginEmailError = document.getElementById("loginEmailError");
    const loginPasswordError = document.getElementById("loginPasswordError");
    const loginSubmitBtn = document.getElementById("loginSubmitBtn");

    const regNameInput = document.getElementById("regName");
    const regEmailInput = document.getElementById("regEmail");
    const regPasswordInput = document.getElementById("regPassword");
    const regConfirmInput = document.getElementById("regConfirmPassword");
    const regNameError = document.getElementById("regNameError");
    const regEmailError = document.getElementById("regEmailError");
    const regEmailSuggestion = document.getElementById("regEmailSuggestion");
    const regPasswordError = document.getElementById("regPasswordError");
    const regConfirmError = document.getElementById("regConfirmError");
    const registerSubmitBtn = document.getElementById("registerSubmitBtn");
    const checklistItems = document.querySelectorAll("#passwordChecklist li");

    let isRegistering = false;
    let isLoggingIn = false;

    function setFieldError(inputEl, errorEl, message) {
      if (message) {
        errorEl.textContent = message;
        errorEl.classList.remove("hidden");
        inputEl.classList.add("input-invalid");
      } else {
        errorEl.textContent = "";
        errorEl.classList.add("hidden");
        inputEl.classList.remove("input-invalid");
      }
    }

    function clearAllErrors() {
      hideAlert(authMessage);
      setFieldError(loginEmailInput, loginEmailError, "");
      setFieldError(loginPasswordInput, loginPasswordError, "");
      setFieldError(regNameInput, regNameError, "");
      setFieldError(regEmailInput, regEmailError, "");
      setFieldError(regPasswordInput, regPasswordError, "");
      setFieldError(regConfirmInput, regConfirmError, "");
      regEmailSuggestion.textContent = "";
      regEmailSuggestion.classList.add("hidden");
    }

    function switchMode(mode) {
      clearAllErrors();
      const isLogin = mode === "login";

      loginTab.classList.toggle("active", isLogin);
      loginTab.setAttribute("aria-selected", String(isLogin));
      registerTab.classList.toggle("active", !isLogin);
      registerTab.setAttribute("aria-selected", String(!isLogin));

      loginForm.classList.toggle("hidden", !isLogin);
      registerForm.classList.toggle("hidden", isLogin);

      authHeading.textContent = isLogin ? "Welcome Back" : "Create Account";
      authSubheading.textContent = isLogin
        ? "Sign in to access your portfolio dashboard."
        : "Register a new account stored locally in your browser.";
    }

    loginTab.addEventListener("click", () => switchMode("login"));
    registerTab.addEventListener("click", () => switchMode("register"));

    // Show / Hide password toggles
    document.querySelectorAll(".toggle-password-btn").forEach((btn) => {
      btn.addEventListener("click", function () {
        const targetId = btn.getAttribute("data-target");
        const input = document.getElementById(targetId);
        if (!input) return;
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.textContent = show ? "Hide" : "Show";
      });
    });

    // Live email typo suggestion
    regEmailInput.addEventListener("input", function () {
      const check = validateEmail(regEmailInput.value);
      if (check.suggestion) {
        regEmailSuggestion.textContent = check.suggestion;
        regEmailSuggestion.classList.remove("hidden");
      } else {
        regEmailSuggestion.textContent = "";
        regEmailSuggestion.classList.add("hidden");
      }
      if (regEmailError.textContent) {
        setFieldError(regEmailInput, regEmailError, check.valid ? "" : check.error);
      }
    });

    // Live password checklist
    function updateChecklistUI(password) {
      const rules = evaluatePasswordRules(password);
      checklistItems.forEach((li) => {
        const rule = li.getAttribute("data-rule");
        li.classList.toggle("met", Boolean(rules[rule]));
      });
      return rules;
    }

    regPasswordInput.addEventListener("input", function () {
      updateChecklistUI(regPasswordInput.value);
      if (regPasswordError.textContent) {
        const rules = evaluatePasswordRules(regPasswordInput.value);
        setFieldError(
          regPasswordInput,
          regPasswordError,
          isPasswordStrong(rules) ? "" : "Password does not meet all requirements."
        );
      }
    });

    // Create Account Submit
    registerForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (isRegistering) return;
      clearAllErrors();

      const nameCheck = validateName(regNameInput.value);
      const emailCheck = validateEmail(regEmailInput.value);
      const rules = updateChecklistUI(regPasswordInput.value);
      const password = regPasswordInput.value;
      const confirmPassword = regConfirmInput.value;

      let hasError = false;

      if (!nameCheck.valid) {
        setFieldError(regNameInput, regNameError, nameCheck.error);
        hasError = true;
      }

      if (!emailCheck.valid) {
        setFieldError(regEmailInput, regEmailError, emailCheck.error);
        hasError = true;
      } else if (emailCheck.suggestion) {
        regEmailSuggestion.textContent = emailCheck.suggestion;
        regEmailSuggestion.classList.remove("hidden");
      }

      if (!isPasswordStrong(rules)) {
        setFieldError(regPasswordInput, regPasswordError, "Password must meet all requirements above.");
        hasError = true;
      }

      if (password !== confirmPassword) {
        setFieldError(regConfirmInput, regConfirmError, "Passwords do not match.");
        hasError = true;
      }

      if (hasError) return;

      const users = getUsers();
      const duplicate = users.some((u) => u.email.toLowerCase() === emailCheck.value);
      if (duplicate) {
        setFieldError(regEmailInput, regEmailError, "Account already exists");
        showAlert(authMessage, "Account already exists", "error");
        return;
      }

      isRegistering = true;
      registerSubmitBtn.disabled = true;
      registerSubmitBtn.textContent = "Creating Account...";

      try {
        const nextId = users.length === 0 ? 101 : Math.max(...users.map((u) => u.id)) + 1;
        const passwordHash = await sha256(password);

        const newUser = {
          id: nextId,
          name: nameCheck.value,
          email: emailCheck.value,
          passwordHash: passwordHash,
          createdAt: new Date().toISOString()
        };

        users.push(newUser);
        saveUsers(users);
        setSession(newUser);

        showAlert(authMessage, "Account created successfully! Redirecting...", "success");
        setTimeout(() => {
          window.location.href = "dashboard.html";
        }, 650);
      } catch (_err) {
        showAlert(authMessage, "Could not create account. Please try again.", "error");
        isRegistering = false;
        registerSubmitBtn.disabled = false;
        registerSubmitBtn.textContent = "Create Account";
      }
    });

    // Login Submit
    loginForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (isLoggingIn) return;
      clearAllErrors();

      const email = String(loginEmailInput.value || "").trim().toLowerCase();
      const password = loginPasswordInput.value;
      let hasError = false;

      if (!email) {
        setFieldError(loginEmailInput, loginEmailError, "Please enter your email address.");
        hasError = true;
      }
      if (!password) {
        setFieldError(loginPasswordInput, loginPasswordError, "Please enter your password.");
        hasError = true;
      }
      if (hasError) return;

      isLoggingIn = true;
      loginSubmitBtn.disabled = true;
      loginSubmitBtn.textContent = "Signing In...";

      try {
        const users = getUsers();
        const user = users.find((u) => u.email.toLowerCase() === email);
        if (!user) {
          showAlert(authMessage, "Invalid email or password", "error");
          setFieldError(loginPasswordInput, loginPasswordError, "Invalid email or password");
          return;
        }

        const inputHash = await sha256(password);
        if (inputHash !== user.passwordHash) {
          showAlert(authMessage, "Invalid email or password", "error");
          setFieldError(loginPasswordInput, loginPasswordError, "Invalid email or password");
          return;
        }

        setSession(user);
        window.location.href = "dashboard.html";
      } catch (_err) {
        showAlert(authMessage, "Sign in failed. Please try again.", "error");
      } finally {
        isLoggingIn = false;
        loginSubmitBtn.disabled = false;
        loginSubmitBtn.textContent = "Sign In";
      }
    });
  });
})();
