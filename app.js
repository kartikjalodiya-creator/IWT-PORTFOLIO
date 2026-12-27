/* =========================================================
   app.js — Dashboard, User Info, Friends, IndexedDB Resume & Reviews
   ========================================================= */

(function () {
  "use strict";

  const Auth = window.PortfolioAuth;
  if (!Auth) return;

  // Enforce authentication before initializing dashboard UI.
  let currentUser = Auth.requireAuth();
  if (!currentUser) return;

  const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB
  const DB_NAME = "PortfolioResumeDB";
  const DB_VERSION = 1;
  const STORE_NAME = "resumes";

  let currentResumeUrl = null;
  let currentResumeRecord = null;
  let selectedRating = 0;

  /* ---------------------------------------------------------
     IndexedDB Helpers for Resume PDF Storage
     --------------------------------------------------------- */
  function openResumeDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = function (event) {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "userId" });
        }
      };
      request.onsuccess = function (event) {
        resolve(event.target.result);
      };
      request.onerror = function () {
        reject(request.error);
      };
    });
  }

  async function saveResumeRecord(userId, file) {
    const db = await openResumeDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const record = {
        userId: userId,
        fileName: file.name,
        fileSize: file.size,
        updatedAt: new Date().toISOString(),
        blob: file
      };
      store.put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getResumeRecord(userId) {
    const db = await openResumeDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(userId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteResumeRecord(userId) {
    const db = await openResumeDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ---------------------------------------------------------
     Formatting Helpers
     --------------------------------------------------------- */
  function formatDateTime(isoString) {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "Unknown";
    return date.toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short"
    });
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  /* ---------------------------------------------------------
     Dashboard Initialization
     --------------------------------------------------------- */
  document.addEventListener("DOMContentLoaded", function () {
    Auth.initTheme();
    initLiveClock();
    initNavigation();
    initUserInfo();
    initFriends();
    initResume();
    initReviews();

    syncUserUI();
  });

  function syncUserUI() {
    document.getElementById("topbarUserName").textContent = currentUser.name;
    document.getElementById("homeGreetingName").textContent = currentUser.name;
    document.getElementById("infoUserId").textContent = String(currentUser.id);
    document.getElementById("infoUserName").textContent = currentUser.name;
    document.getElementById("infoUserEmail").textContent = currentUser.email;
    document.getElementById("infoUserCreated").textContent = formatDateTime(currentUser.createdAt);

    const orNotAdded = (val) => (val !== undefined && val !== null && String(val).trim() !== "" ? String(val).trim() : "Not added");

    document.getElementById("infoUserLocation").textContent = orNotAdded(currentUser.location);
    document.getElementById("infoUserAge").textContent =
      typeof currentUser.age === "number" && !Number.isNaN(currentUser.age) ? String(currentUser.age) : "Not added";
    document.getElementById("infoUserCourse").textContent = orNotAdded(currentUser.course);
    document.getElementById("infoUserCollege").textContent = orNotAdded(currentUser.college);
    document.getElementById("infoUserYear").textContent = orNotAdded(currentUser.yearSemester);
    document.getElementById("infoUserBio").textContent = orNotAdded(currentUser.bio);

    const skillsContainer = document.getElementById("infoUserSkills");
    skillsContainer.textContent = "";
    const skills = Array.isArray(currentUser.skills) ? currentUser.skills : [];
    if (skills.length === 0) {
      skillsContainer.textContent = "Not added";
    } else {
      const grid = document.createElement("div");
      grid.className = "skills-grid";
      skills.forEach((skill) => {
        const badge = document.createElement("span");
        badge.className = "skill-badge";
        badge.textContent = skill;
        grid.appendChild(badge);
      });
      skillsContainer.appendChild(grid);
    }
  }

  /* ---------------------------------------------------------
     Live Date & Time
     --------------------------------------------------------- */
  function initLiveClock() {
    const clockEl = document.getElementById("liveDateTime");
    function updateClock() {
      const now = new Date();
      clockEl.textContent = now.toLocaleString(undefined, {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
    }
    updateClock();
    setInterval(updateClock, 1000);
  }

  /* ---------------------------------------------------------
     Sidebar Navigation, Mobile Drawer & Logout
     --------------------------------------------------------- */
  function initNavigation() {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebarBackdrop");
    const menuToggleBtn = document.getElementById("menuToggleBtn");
    const closeSidebarBtn = document.getElementById("closeSidebarBtn");
    const navButtons = document.querySelectorAll(".nav-item[data-section]");
    const sections = document.querySelectorAll(".page-section");
    const logoutBtn = document.getElementById("logoutBtn");

    function openDrawer() {
      sidebar.classList.add("open");
      backdrop.classList.remove("hidden");
      menuToggleBtn.setAttribute("aria-expanded", "true");
    }

    function closeDrawer() {
      sidebar.classList.remove("open");
      backdrop.classList.add("hidden");
      menuToggleBtn.setAttribute("aria-expanded", "false");
    }

    menuToggleBtn.addEventListener("click", openDrawer);
    closeSidebarBtn.addEventListener("click", closeDrawer);
    backdrop.addEventListener("click", closeDrawer);

    navButtons.forEach((btn) => {
      btn.addEventListener("click", function () {
        const target = btn.getAttribute("data-section");

        navButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        sections.forEach((sec) => {
          sec.classList.toggle("hidden", sec.id !== "section-" + target);
        });

        closeDrawer();
      });
    });

    logoutBtn.addEventListener("click", function () {
      Auth.clearSession();
      window.location.href = "index.html";
    });
  }

  /* ---------------------------------------------------------
     User Info View / Edit Mode, Validation & Skills
     --------------------------------------------------------- */
  function initUserInfo() {
    const profileMessage = document.getElementById("profileMessage");
    const profileViewCard = document.getElementById("profileViewCard");
    const profileEditCard = document.getElementById("profileEditCard");
    const editProfileBtn = document.getElementById("editProfileBtn");
    const cancelEditProfileBtn = document.getElementById("cancelEditProfileBtn");
    const editProfileForm = document.getElementById("editProfileForm");

    const readOnlyId = document.getElementById("editReadOnlyId");
    const readOnlyEmail = document.getElementById("editReadOnlyEmail");
    const readOnlyCreated = document.getElementById("editReadOnlyCreated");

    const nameInput = document.getElementById("editProfileName");
    const ageInput = document.getElementById("editProfileAge");
    const locationInput = document.getElementById("editProfileLocation");
    const courseInput = document.getElementById("editProfileCourse");
    const collegeInput = document.getElementById("editProfileCollege");
    const yearSelect = document.getElementById("editProfileYear");
    const bioInput = document.getElementById("editProfileBio");
    const bioCounter = document.getElementById("bioCharCounter");

    const skillInput = document.getElementById("editSkillInput");
    const addSkillBtn = document.getElementById("addSkillBtn");
    const editSkillsList = document.getElementById("editSkillsList");

    const nameError = document.getElementById("editProfileNameError");
    const ageError = document.getElementById("editProfileAgeError");
    const locationError = document.getElementById("editProfileLocationError");
    const courseError = document.getElementById("editProfileCourseError");
    const collegeError = document.getElementById("editProfileCollegeError");
    const yearError = document.getElementById("editProfileYearError");
    const bioError = document.getElementById("editProfileBioError");
    const skillError = document.getElementById("editSkillError");

    let draftSkills = [];

    function setFieldError(inputEl, errorEl, msg) {
      if (msg) {
        errorEl.textContent = msg;
        errorEl.classList.remove("hidden");
        inputEl.classList.add("input-invalid");
      } else {
        errorEl.textContent = "";
        errorEl.classList.add("hidden");
        inputEl.classList.remove("input-invalid");
      }
    }

    function clearEditErrors() {
      setFieldError(nameInput, nameError, "");
      setFieldError(ageInput, ageError, "");
      setFieldError(locationInput, locationError, "");
      setFieldError(courseInput, courseError, "");
      setFieldError(collegeInput, collegeError, "");
      setFieldError(yearSelect, yearError, "");
      setFieldError(bioInput, bioError, "");
      setFieldError(skillInput, skillError, "");
    }

    function updateBioCounter() {
      bioCounter.textContent = bioInput.value.length + " / 250";
    }

    function renderDraftSkills() {
      editSkillsList.textContent = "";
      draftSkills.forEach((skill, idx) => {
        const tag = document.createElement("span");
        tag.className = "skill-tag-removable";

        const text = document.createElement("span");
        text.textContent = skill;

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "skill-remove-btn";
        removeBtn.setAttribute("aria-label", "Remove " + skill);
        removeBtn.textContent = "×";
        removeBtn.addEventListener("click", function () {
          draftSkills.splice(idx, 1);
          setFieldError(skillInput, skillError, "");
          renderDraftSkills();
        });

        tag.appendChild(text);
        tag.appendChild(removeBtn);
        editSkillsList.appendChild(tag);
      });
    }

    function addDraftSkill() {
      const cleaned = skillInput.value.trim().replace(/\s+/g, " ");
      if (!cleaned) {
        setFieldError(skillInput, skillError, "Please enter a skill.");
        return;
      }
      if (cleaned.length > 30) {
        setFieldError(skillInput, skillError, "Skill must be 30 characters or fewer.");
        return;
      }
      if (draftSkills.length >= 15) {
        setFieldError(skillInput, skillError, "Maximum of 15 skills allowed.");
        return;
      }
      const exists = draftSkills.some((s) => s.toLowerCase() === cleaned.toLowerCase());
      if (exists) {
        setFieldError(skillInput, skillError, "Duplicate skill already added.");
        return;
      }

      setFieldError(skillInput, skillError, "");
      draftSkills.push(cleaned);
      skillInput.value = "";
      renderDraftSkills();
    }

    function enterEditMode() {
      Auth.hideAlert(profileMessage);
      clearEditErrors();

      readOnlyId.value = String(currentUser.id);
      readOnlyEmail.value = currentUser.email;
      readOnlyCreated.value = formatDateTime(currentUser.createdAt);

      nameInput.value = currentUser.name || "";
      ageInput.value = typeof currentUser.age === "number" ? String(currentUser.age) : "";
      locationInput.value = currentUser.location || "";
      courseInput.value = currentUser.course || "";
      collegeInput.value = currentUser.college || "";
      yearSelect.value = currentUser.yearSemester || "";
      bioInput.value = currentUser.bio || "";
      updateBioCounter();

      draftSkills = Array.isArray(currentUser.skills) ? [...currentUser.skills] : [];
      skillInput.value = "";
      renderDraftSkills();

      profileViewCard.classList.add("hidden");
      profileEditCard.classList.remove("hidden");
    }

    function exitEditMode() {
      clearEditErrors();
      draftSkills = [];
      profileEditCard.classList.add("hidden");
      profileViewCard.classList.remove("hidden");
    }

    editProfileBtn.addEventListener("click", enterEditMode);
    cancelEditProfileBtn.addEventListener("click", exitEditMode);

    bioInput.addEventListener("input", updateBioCounter);
    addSkillBtn.addEventListener("click", addDraftSkill);
    skillInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        addDraftSkill();
      }
    });

    editProfileForm.addEventListener("submit", function (e) {
      e.preventDefault();
      Auth.hideAlert(profileMessage);
      clearEditErrors();

      const nameCheck = Auth.validateName(nameInput.value);
      const ageRaw = ageInput.value.trim();
      const locationVal = locationInput.value.trim().replace(/\s+/g, " ");
      const courseVal = courseInput.value.trim().replace(/\s+/g, " ");
      const collegeVal = collegeInput.value.trim().replace(/\s+/g, " ");
      const yearVal = yearSelect.value.trim();
      const bioVal = bioInput.value.trim();

      let hasError = false;

      if (!nameCheck.valid) {
        setFieldError(nameInput, nameError, nameCheck.error);
        hasError = true;
      }

      let parsedAge = null;
      if (ageRaw !== "") {
        if (!/^\d+$/.test(ageRaw)) {
          setFieldError(ageInput, ageError, "Age must be a whole number from 13 to 100.");
          hasError = true;
        } else {
          parsedAge = Number(ageRaw);
          if (parsedAge < 13 || parsedAge > 100) {
            setFieldError(ageInput, ageError, "Age must be a whole number from 13 to 100.");
            hasError = true;
          }
        }
      }

      if (locationVal.length > 80) {
        setFieldError(locationInput, locationError, "Location must be 80 characters or fewer.");
        hasError = true;
      }
      if (courseVal.length > 80) {
        setFieldError(courseInput, courseError, "Course must be 80 characters or fewer.");
        hasError = true;
      }
      if (collegeVal.length > 80) {
        setFieldError(collegeInput, collegeError, "College must be 80 characters or fewer.");
        hasError = true;
      }
      if (bioVal.length > 250) {
        setFieldError(bioInput, bioError, "Bio must be 250 characters or fewer.");
        hasError = true;
      }

      if (hasError) return;

      const users = Auth.getUsers();
      const idx = users.findIndex((u) => u.id === currentUser.id);
      if (idx === -1) {
        Auth.clearSession();
        window.location.replace("index.html");
        return;
      }

      users[idx] = {
        ...users[idx],
        name: nameCheck.value,
        age: parsedAge,
        location: locationVal,
        course: courseVal,
        college: collegeVal,
        yearSemester: yearVal,
        bio: bioVal,
        skills: [...draftSkills]
      };

      Auth.saveUsers(users);
      currentUser = users[idx];
      Auth.setSession(currentUser);

      syncUserUI();
      renderReviews();
      exitEditMode();
      Auth.showAlert(profileMessage, "Profile updated", "success");
    });
  }

  /* ---------------------------------------------------------
     Friends Management (localStorage, no self or duplicates)
     --------------------------------------------------------- */
  function getFriendsMap() {
    const map = Auth.readJSON(Auth.STORAGE_KEYS.friends, {});
    return map && typeof map === "object" && !Array.isArray(map) ? map : {};
  }

  function getUserFriendIds(userId) {
    const map = getFriendsMap();
    const list = map[String(userId)];
    return Array.isArray(list) ? list : [];
  }

  function saveUserFriendIds(userId, ids) {
    const map = getFriendsMap();
    map[String(userId)] = ids;
    Auth.writeJSON(Auth.STORAGE_KEYS.friends, map);
  }

  function initFriends() {
    const addFriendForm = document.getElementById("addFriendForm");
    const friendSelect = document.getElementById("friendSelect");
    const friendsMessage = document.getElementById("friendsMessage");

    addFriendForm.addEventListener("submit", function (e) {
      e.preventDefault();
      Auth.hideAlert(friendsMessage);

      const selectedId = Number(friendSelect.value);
      if (!selectedId) {
        Auth.showAlert(friendsMessage, "Please select a user to add.", "error");
        return;
      }

      if (selectedId === currentUser.id) {
        Auth.showAlert(friendsMessage, "You cannot add yourself as a friend.", "error");
        return;
      }

      const friendIds = getUserFriendIds(currentUser.id);
      if (friendIds.includes(selectedId)) {
        Auth.showAlert(friendsMessage, "This user is already in your friends list.", "error");
        return;
      }

      const users = Auth.getUsers();
      const targetUser = users.find((u) => u.id === selectedId);
      if (!targetUser) {
        Auth.showAlert(friendsMessage, "Selected user account no longer exists.", "error");
        return;
      }

      friendIds.push(selectedId);
      saveUserFriendIds(currentUser.id, friendIds);
      renderFriends();
      Auth.showAlert(friendsMessage, targetUser.name + " added to your friends.", "success");
    });

    renderFriends();
  }

  function renderFriends() {
    const users = Auth.getUsers();
    const friendIds = getUserFriendIds(currentUser.id);
    const friendSelect = document.getElementById("friendSelect");
    const addFriendBtn = document.getElementById("addFriendBtn");
    const noUsersHint = document.getElementById("noAvailableUsersHint");
    const friendsList = document.getElementById("friendsList");
    const friendsCount = document.getElementById("friendsCount");
    const emptyState = document.getElementById("emptyFriendsState");

    // Populate dropdown with other registered users not yet added
    friendSelect.textContent = "";
    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = "-- Choose a user --";
    friendSelect.appendChild(defaultOpt);

    const availableUsers = users.filter(
      (u) => u.id !== currentUser.id && !friendIds.includes(u.id)
    );

    availableUsers.forEach((u) => {
      const opt = document.createElement("option");
      opt.value = String(u.id);
      opt.textContent = u.name + " (ID: " + u.id + ")";
      friendSelect.appendChild(opt);
    });

    const hasAvailable = availableUsers.length > 0;
    friendSelect.disabled = !hasAvailable;
    addFriendBtn.disabled = !hasAvailable;
    noUsersHint.classList.toggle("hidden", hasAvailable);

    // Render current friends list safely using textContent
    friendsList.textContent = "";
    const activeFriends = friendIds
      .map((id) => users.find((u) => u.id === id))
      .filter(Boolean);

    friendsCount.textContent = String(activeFriends.length);
    emptyState.classList.toggle("hidden", activeFriends.length > 0);

    activeFriends.forEach((friend) => {
      const li = document.createElement("li");
      li.className = "entity-item";

      const meta = document.createElement("div");
      meta.className = "entity-meta";

      const nameEl = document.createElement("strong");
      nameEl.textContent = friend.name;

      const subEl = document.createElement("span");
      subEl.textContent = friend.email + " • ID: " + friend.id;

      meta.appendChild(nameEl);
      meta.appendChild(subEl);

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "btn btn-danger btn-sm";
      removeBtn.textContent = "Remove";
      removeBtn.addEventListener("click", function () {
        const updated = getUserFriendIds(currentUser.id).filter((id) => id !== friend.id);
        saveUserFriendIds(currentUser.id, updated);
        renderFriends();
      });

      li.appendChild(meta);
      li.appendChild(removeBtn);
      friendsList.appendChild(li);
    });
  }

  /* ---------------------------------------------------------
     Resume PDF Upload, Preview, Replace, Download & Delete
     --------------------------------------------------------- */
  function initResume() {
    const fileInput = document.getElementById("resumeFileInput");
    const uploadBtn = document.getElementById("uploadResumeBtn");
    const downloadBtn = document.getElementById("downloadResumeBtn");
    const deleteBtn = document.getElementById("deleteResumeBtn");
    const resumeMessage = document.getElementById("resumeMessage");

    uploadBtn.addEventListener("click", function () {
      fileInput.click();
    });

    fileInput.addEventListener("change", async function () {
      Auth.hideAlert(resumeMessage);
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (!file) return;

      const isPdf =
        file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      if (!isPdf) {
        Auth.showAlert(resumeMessage, "Only PDF files are allowed.", "error");
        return;
      }

      if (file.size > MAX_RESUME_BYTES) {
        Auth.showAlert(resumeMessage, "File exceeds the 5 MB size limit.", "error");
        return;
      }

      try {
        const record = await saveResumeRecord(currentUser.id, file);
        displayResume(record);
        Auth.showAlert(resumeMessage, "Resume saved successfully.", "success");
      } catch (_err) {
        Auth.showAlert(resumeMessage, "Could not save resume to browser storage.", "error");
      }
    });

    downloadBtn.addEventListener("click", function () {
      if (!currentResumeRecord || !currentResumeUrl) return;
      const link = document.createElement("a");
      link.href = currentResumeUrl;
      link.download = currentResumeRecord.fileName || "resume.pdf";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    });

    deleteBtn.addEventListener("click", async function () {
      Auth.hideAlert(resumeMessage);
      try {
        await deleteResumeRecord(currentUser.id);
        clearResumeDisplay();
        Auth.showAlert(resumeMessage, "Resume deleted.", "success");
      } catch (_err) {
        Auth.showAlert(resumeMessage, "Could not delete resume.", "error");
      }
    });

    loadStoredResume();
  }

  async function loadStoredResume() {
    try {
      const record = await getResumeRecord(currentUser.id);
      if (record && record.blob) {
        displayResume(record);
      } else {
        clearResumeDisplay();
      }
    } catch (_err) {
      clearResumeDisplay();
    }
  }

  function displayResume(record) {
    if (currentResumeUrl) {
      URL.revokeObjectURL(currentResumeUrl);
    }
    currentResumeRecord = record;
    currentResumeUrl = URL.createObjectURL(record.blob);

    document.getElementById("resumePreviewFrame").src = currentResumeUrl;
    document.getElementById("resumePreviewWrapper").classList.remove("hidden");
    document.getElementById("uploadResumeBtn").textContent = "Replace PDF";
    document.getElementById("downloadResumeBtn").classList.remove("hidden");
    document.getElementById("deleteResumeBtn").classList.remove("hidden");
    document.getElementById("resumeFileMeta").textContent =
      record.fileName +
      " (" +
      formatBytes(record.fileSize) +
      ") • Updated " +
      formatDateTime(record.updatedAt);
  }

  function clearResumeDisplay() {
    if (currentResumeUrl) {
      URL.revokeObjectURL(currentResumeUrl);
      currentResumeUrl = null;
    }
    currentResumeRecord = null;
    document.getElementById("resumePreviewFrame").removeAttribute("src");
    document.getElementById("resumePreviewWrapper").classList.add("hidden");
    document.getElementById("uploadResumeBtn").textContent = "Upload PDF";
    document.getElementById("downloadResumeBtn").classList.add("hidden");
    document.getElementById("deleteResumeBtn").classList.add("hidden");
    document.getElementById("resumeFileMeta").textContent = "No resume uploaded yet.";
  }

  /* ---------------------------------------------------------
     Star Ratings & Comments (localStorage, instant render)
     --------------------------------------------------------- */
  function getReviews() {
    const reviews = Auth.readJSON(Auth.STORAGE_KEYS.reviews, []);
    return Array.isArray(reviews) ? reviews : [];
  }

  function saveReviews(reviews) {
    Auth.writeJSON(Auth.STORAGE_KEYS.reviews, reviews);
  }

  function initReviews() {
    const starButtons = document.querySelectorAll("#starRatingInput .star-btn");
    const reviewForm = document.getElementById("reviewForm");
    const reviewComment = document.getElementById("reviewComment");
    const reviewMessage = document.getElementById("reviewMessage");

    function updateStarUI(rating) {
      starButtons.forEach((btn) => {
        const val = Number(btn.getAttribute("data-rating"));
        btn.classList.toggle("active", val <= rating);
      });
    }

    starButtons.forEach((btn) => {
      btn.addEventListener("click", function () {
        selectedRating = Number(btn.getAttribute("data-rating"));
        updateStarUI(selectedRating);
      });
    });

    reviewForm.addEventListener("submit", function (e) {
      e.preventDefault();
      Auth.hideAlert(reviewMessage);

      const submitBtn = reviewForm.querySelector('button[type="submit"]');
      if (submitBtn && submitBtn.disabled) return;

      const comment = reviewComment.value.trim();
      if (selectedRating < 1 || selectedRating > 5) {
        Auth.showAlert(reviewMessage, "Please select a star rating (1 to 5).", "error");
        return;
      }

      if (!comment) {
        Auth.showAlert(reviewMessage, "Please enter a comment.", "error");
        return;
      }

      const reviews = getReviews();
      const duplicateReview = reviews.some(
        (r) =>
          r.authorId === currentUser.id &&
          Number(r.rating) === selectedRating &&
          String(r.comment || "").trim().toLowerCase() === comment.toLowerCase()
      );
      if (duplicateReview) {
        Auth.showAlert(reviewMessage, "You have already posted this exact review.", "error");
        return;
      }

      if (submitBtn) submitBtn.disabled = true;

      reviews.unshift({
        id: Date.now(),
        authorId: currentUser.id,
        authorName: currentUser.name,
        rating: selectedRating,
        comment: comment,
        createdAt: new Date().toISOString()
      });

      saveReviews(reviews);
      selectedRating = 0;
      updateStarUI(0);
      reviewComment.value = "";
      renderReviews();
      Auth.showAlert(reviewMessage, "Review posted.", "success");

      if (submitBtn) submitBtn.disabled = false;
    });

    renderReviews();
  }

  function renderReviews() {
    const reviews = getReviews();
    const users = Auth.getUsers();
    const reviewsList = document.getElementById("reviewsList");
    const reviewsCount = document.getElementById("reviewsCount");
    const averageRating = document.getElementById("averageRating");
    const emptyState = document.getElementById("emptyReviewsState");

    reviewsCount.textContent = String(reviews.length);
    emptyState.classList.toggle("hidden", reviews.length > 0);

    if (reviews.length === 0) {
      averageRating.textContent = "No ratings yet";
    } else {
      const total = reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0);
      const avg = (total / reviews.length).toFixed(1);
      averageRating.textContent = avg + " / 5 ★";
    }

    reviewsList.textContent = "";
    reviews.forEach((review) => {
      const li = document.createElement("li");
      li.className = "entity-item review-item";

      const top = document.createElement("div");
      top.className = "review-top";

      // Resolve latest user name if the author still exists
      const authorRecord = users.find((u) => u.id === review.authorId);
      const authorLabel = authorRecord ? authorRecord.name : review.authorName;

      const authorEl = document.createElement("strong");
      authorEl.textContent = authorLabel;

      const starsEl = document.createElement("span");
      starsEl.className = "review-stars";
      const filled = Math.max(0, Math.min(5, Number(review.rating) || 0));
      starsEl.textContent = "★".repeat(filled) + "☆".repeat(5 - filled);

      top.appendChild(authorEl);
      top.appendChild(starsEl);

      const commentEl = document.createElement("p");
      commentEl.className = "review-comment";
      commentEl.textContent = review.comment;

      const timeEl = document.createElement("span");
      timeEl.className = "muted-text small-note";
      timeEl.textContent = formatDateTime(review.createdAt);

      li.appendChild(top);
      li.appendChild(commentEl);
      li.appendChild(timeEl);
      reviewsList.appendChild(li);
    });
  }
})();
