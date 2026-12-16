/* ==========================================================================
   Sports Talent Discovery Platform - Vanilla JavaScript
   Flask + SQLite REST API Integration, Athlete & Coach Discovery,
   Shortlisting, Trial Invitations, Opportunities, Search/Filtering & CRUD
   ========================================================================== */

(function () {
  "use strict";

  // Backend API Configuration (overrideable via window.API_BASE_URL if needed)
const API_BASE_URL = window.API_BASE_URL || (window.location.protocol === "file:" ? "http://127.0.0.1:5000" : "");

  // Media Validation Rules
  const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
  const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime", "video/ogg"];
  const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB
  const ALLOWED_DOC_EXTENSIONS = [".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png"];
  const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB

  // Page Titles for Sidebar Views
  const VIEW_TITLES = {
    dashboard: "Dashboard",
    "athlete-registration": "Athlete Registration",
    "coach-registration": "Coach Registration",
    "athlete-profiles": "Athlete Profiles",
    "discover-athletes": "Discover Athletes",
    "coach-directory": "Coach Directory",
    opportunities: "Opportunities",
    statistics: "Statistics",
  };

  // ========================================================================
  // 1. Static Sports Categories & Opportunities Catalog
  // ========================================================================

  // Featured Sports Categories
  const SPORTS_CATEGORIES = [
    { name: "Cricket", icon: "cricket" },
    { name: "Football", icon: "football" },
    { name: "Basketball", icon: "basketball" },
    { name: "Volleyball", icon: "volleyball" },
    { name: "Badminton", icon: "badminton" },
    { name: "Athletics", icon: "athletics" },
    { name: "Hockey", icon: "hockey" },
    { name: "Kabaddi", icon: "kabaddi" },
    { name: "Other Sports", icon: "other" },
  ];

  // Sample Opportunities covering all requested opportunity categories
  const SAMPLE_OPPORTUNITIES = [
    {
      id: 1,
      category: "Sports Academy Trials",
      typeBadge: "Trial",
      title: "National Grassroots Sports Academy Trials",
      org: "Khel Vikas Residential Academy",
      sport: "Athletics",
      location: "Hisar, Haryana",
      eligibility: "Age 14 – 18 (District/State Medalists)",
      eventDate: "2026-12-18",
      desc: "Full residential academy selection trials with electronic sprint timing, vertical jump testing, and nutrition scholarships.",
    },
    {
      id: 2,
      category: "Cricket Team Selection",
      typeBadge: "Trial",
      title: "U-19 Regional Cricket Team Selection Trials",
      org: "West Zone Cricket Association",
      sport: "Cricket",
      location: "Pune, Maharashtra",
      eligibility: "Age 15 – 19 (Pacers, Spinners & Top-Order)",
      eventDate: "2026-12-22",
      desc: "Open selection trials for rural and district cricketers featuring speed-gun pace evaluation and net match simulation.",
    },
    {
      id: 3,
      category: "Football Club Trials",
      typeBadge: "Trial",
      title: "Youth Premier Football Club Open Trials",
      org: "Highland United Football Club",
      sport: "Football",
      location: "Shillong, Meghalaya",
      eligibility: "U-17 & U-19 Players",
      eventDate: "2026-12-27",
      desc: "11v11 scouting matches evaluated by AFC-licensed coaches to select midfielders, wingers, and defenders for youth squads.",
    },
    {
      id: 4,
      category: "Local Sports Tournaments",
      typeBadge: "Scholarship",
      title: "Inter-District Rural Kabaddi & Hockey Tournament",
      org: "Deccan District Sports Council",
      sport: "Kabaddi",
      location: "Warangal, Telangana",
      eligibility: "Open Rural Club Teams (Under 70 kg)",
      eventDate: "2027-01-05",
      desc: "Competitive knockout tournament watched by state selectors and academy scouts with MVP talent grants.",
    },
    {
      id: 5,
      category: "Talent Identification Camps",
      typeBadge: "Camp",
      title: "National Talent Identification Combine",
      org: "Apex Multi-Sport Scouting Network",
      sport: "Badminton",
      location: "Coimbatore, Tamil Nadu",
      eligibility: "Age 13 – 19 (All Disciplines Welcome)",
      eventDate: "2027-01-11",
      desc: "3-day athletic combine measuring agility, endurance, and match temperament across court and track athletes.",
    },
    {
      id: 6,
      category: "Coaching Camps",
      typeBadge: "Camp",
      title: "High-Performance Winter Hockey & Basketball Coaching Camp",
      org: "National Rural Coaching Alliance",
      sport: "Hockey",
      location: "Shahabad, Haryana",
      eligibility: "Age 15 – 20",
      eventDate: "2027-01-16",
      desc: "Intensive 7-day technical coaching camp led by FIH and national federation coaches focusing on tactical gameplay.",
    },
  ];

  // ========================================================================
  // 2. Backend API Client & Application State (SQLite Source of Truth)
  // ========================================================================

  // Active Application State loaded from Flask + SQLite backend
  let athletes = [];
  let coaches = [];
  let shortlists = [];
  let trialInvitations = [];

  let isLoadingData = false;
  let hasLoadError = false;
  let isSubmittingAthlete = false;
  let isSubmittingCoach = false;
  let isSubmittingInvite = false;
  let isDeletingRecord = false;

  /**
   * Perform an HTTP request against the Flask backend API and parse JSON errors.
   */
  async function apiRequest(endpoint, options = {}) {
    const url = `${API_BASE_URL}${endpoint}`;
    const headers = Object.assign({}, options.headers || {});
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }

    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers,
      });
    } catch (networkError) {
      throw new Error(
        `Unable to connect to the backend server at ${API_BASE_URL}. Please ensure the Flask server is running.`
      );
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch (parseError) {
      payload = null;
    }

    if (!response.ok) {
      const msg =
        (payload && payload.error) ||
        `Request failed with status ${response.status} (${response.statusText}).`;
      const apiError = new Error(msg);
      apiError.status = response.status;
      apiError.details = payload && payload.details ? payload.details : null;
      throw apiError;
    }

    return payload;
  }

  function setLoadingState(loading, message = "Loading records from backend database...") {
    isLoadingData = loading;
    if (apiLoadingText) apiLoadingText.textContent = message;
    if (apiLoadingBanner) apiLoadingBanner.hidden = !loading;
  }

  function setApiErrorBanner(message = "") {
    hasLoadError = Boolean(message);
    if (apiErrorText) apiErrorText.textContent = message;
    if (apiErrorBanner) apiErrorBanner.hidden = !message;
  }

  /**
   * Fetch all primary entities from the Flask/SQLite backend and refresh the UI.
   */
  async function loadAllDataFromBackend({ showLoader = true, silentSuccess = true } = {}) {
    if (showLoader) {
      setLoadingState(true, "Loading athletes, coaches, shortlists, and trial invitations...");
    }
    setApiErrorBanner("");

    try {
      const [athleteRows, coachRows, shortlistRows, invitationRows] = await Promise.all([
        apiRequest("/api/athletes"),
        apiRequest("/api/coaches"),
        apiRequest("/api/shortlists"),
        apiRequest("/api/trial-invitations"),
      ]);

      athletes = Array.isArray(athleteRows) ? athleteRows : [];
      coaches = Array.isArray(coachRows) ? coachRows : [];
      shortlists = Array.isArray(shortlistRows) ? shortlistRows : [];
      trialInvitations = Array.isArray(invitationRows) ? invitationRows : [];

      refreshAllViews();
      if (!silentSuccess) {
        showToast("Synced latest records from the SQLite database.");
      }
      return true;
    } catch (error) {
      setApiErrorBanner(error.message);
      refreshAllViews();
      showToast(error.message, "error");
      return false;
    } finally {
      if (showLoader) {
        setLoadingState(false);
      }
    }
  }

  // Track simulated opportunity applications in-session
  const appliedOpportunityIds = new Set();

  // Session-only temporary media URLs (for videos or session previews)
  const sessionPhotoUrls = {};
  const sessionVideoUrls = {};

  // Active Edit / Delete / Filter State
  let editingAthleteId = null;
  let editingCoachId = null;
  let pendingDeleteAction = null;

  let pendingAthPhotoUrl = "";
  let pendingAthPhotoSessionOnly = false;
  let pendingAthVideoUrl = "";
  let pendingAthVideoName = "";
  let pendingAthVideoSizeKb = 0;

  let pendingCoachPhotoUrl = "";
  let pendingCoachPhotoSessionOnly = false;
  let pendingCoachDocName = "";

  let toastTimer = null;
  let activeProfileSport = "All";
  let activeOppCategory = "All";

  // ========================================================================
  // 3. DOM References
  // ========================================================================

  const sidebar = document.getElementById("sidebar");
  const sidebarOverlay = document.getElementById("sidebarOverlay");
  const sidebarToggle = document.getElementById("sidebarToggle");
  const sidebarClose = document.getElementById("sidebarClose");
  const pageTitle = document.getElementById("pageTitle");

  const navButtons = document.querySelectorAll(".nav-item[data-view]");
  const viewSections = document.querySelectorAll(".view-section");

  const notificationBtn = document.getElementById("notificationBtn");
  const notificationDropdown = document.getElementById("notificationDropdown");
  const notificationCount = document.getElementById("notificationCount");
  const clearNotificationsBtn = document.getElementById("clearNotificationsBtn");

  // Dashboard Statistic Elements
  const totalAthletesStat = document.getElementById("totalAthletesStat");
  const totalCoachesStat = document.getElementById("totalCoachesStat");
  const totalSportsStat = document.getElementById("totalSportsStat");
  const totalOpportunitiesStat = document.getElementById("totalOpportunitiesStat");
  const athSidebarCount = document.getElementById("athSidebarCount");
  const coachSidebarCount = document.getElementById("coachSidebarCount");

  // Grids & Containers
  const featuredAthletesGrid = document.getElementById("featuredAthletesGrid");
  const featuredSportsGrid = document.getElementById("featuredSportsGrid");
  const allProfilesGrid = document.getElementById("allProfilesGrid");
  const coachesDirectoryGrid = document.getElementById("coachesDirectoryGrid");
  const profileSportTabs = document.getElementById("profileSportTabs");

  // Discover Athletes Elements
  const activeCoachSelect = document.getElementById("activeCoachSelect");
  const activeShortlistCount = document.getElementById("activeShortlistCount");
  const viewShortlistBtn = document.getElementById("viewShortlistBtn");
  const discoverAthletesGrid = document.getElementById("discoverAthletesGrid");
  const discoverSearch = document.getElementById("discoverSearch");
  const discoverSport = document.getElementById("discoverSport");
  const discoverAge = document.getElementById("discoverAge");
  const discoverGender = document.getElementById("discoverGender");
  const discoverState = document.getElementById("discoverState");
  const discoverCity = document.getElementById("discoverCity");
  const discoverExperience = document.getElementById("discoverExperience");
  const discoverLevel = document.getElementById("discoverLevel");
  const resetDiscoverBtn = document.getElementById("resetDiscoverBtn");
  const discoverCount = document.getElementById("discoverCount");

  // Coach Directory & Shortlists Elements
  const coachSearch = document.getElementById("coachSearch");
  const coachFilterSport = document.getElementById("coachFilterSport");
  const coachFilterLocation = document.getElementById("coachFilterLocation");
  const coachFilterExp = document.getElementById("coachFilterExp");
  const coachFilterLevel = document.getElementById("coachFilterLevel");
  const resetCoachFilterBtn = document.getElementById("resetCoachFilterBtn");
  const coachDiscoverCount = document.getElementById("coachDiscoverCount");
  const coachDirectoryCards = document.getElementById("coachDirectoryCards");
  const shortlistCoachSelect = document.getElementById("shortlistCoachSelect");
  const shortlistedAthletesGrid = document.getElementById("shortlistedAthletesGrid");
  const shortlistSection = document.getElementById("shortlistSection");

  // Opportunities & Trial Invitations Elements
  const opportunitiesGrid = document.getElementById("opportunitiesGrid");
  const opportunityTypeTabs = document.getElementById("opportunityTypeTabs");
  const athleteInviteFilter = document.getElementById("athleteInviteFilter");
  const inviteStatusFilter = document.getElementById("inviteStatusFilter");
  const trialInvitationsGrid = document.getElementById("trialInvitationsGrid");
  const trialInviteForm = document.getElementById("trialInviteForm");
  const trialInviteSection = document.getElementById("trialInviteSection");
  const inviteAthleteSelect = document.getElementById("inviteAthleteSelect");
  const inviteCoachSelect = document.getElementById("inviteCoachSelect");
  const inviteSport = document.getElementById("inviteSport");
  const inviteDate = document.getElementById("inviteDate");
  const inviteLocation = document.getElementById("inviteLocation");
  const inviteMessage = document.getElementById("inviteMessage");

  const sampleCoachesList = document.getElementById("sampleCoachesList");
  const sportDistributionChart = document.getElementById("sportDistributionChart");

  // Athlete Form Elements
  const athleteRegForm = document.getElementById("athleteRegForm");
  const athleteFormHeading = document.getElementById("athleteFormHeading");
  const athleteFormSubheading = document.getElementById("athleteFormSubheading");
  const athleteEditBadge = document.getElementById("athleteEditBadge");
  const athleteSubmitBtn = document.getElementById("athleteSubmitBtn");
  const athleteSuccessBanner = document.getElementById("athleteSuccessBanner");
  const athleteSuccessText = document.getElementById("athleteSuccessText");
  const athDobInput = document.getElementById("athDob");
  const athAgeInput = document.getElementById("athAge");
  const athPhotoInput = document.getElementById("athPhoto");
  const athPhotoPreviewWrap = document.getElementById("athPhotoPreviewWrap");
  const athVideoInput = document.getElementById("athVideo");
  const athVideoPreviewContainer = document.getElementById("athVideoPreviewContainer");
  const athVideoPreview = document.getElementById("athVideoPreview");
  const athVideoFileName = document.getElementById("athVideoFileName");
  const clearAthVideoBtn = document.getElementById("clearAthVideoBtn");
  const cancelAthleteBtn = document.getElementById("cancelAthleteBtn");

  // Coach Form Elements
  const coachRegForm = document.getElementById("coachRegForm");
  const coachFormHeading = document.getElementById("coachFormHeading");
  const coachFormSubheading = document.getElementById("coachFormSubheading");
  const coachEditBadge = document.getElementById("coachEditBadge");
  const coachSubmitBtn = document.getElementById("coachSubmitBtn");
  const coachSuccessBanner = document.getElementById("coachSuccessBanner");
  const coachSuccessText = document.getElementById("coachSuccessText");
  const coachPhotoInput = document.getElementById("coachPhoto");
  const coachPhotoPreviewWrap = document.getElementById("coachPhotoPreviewWrap");
  const coachDocInput = document.getElementById("coachDoc");
  const coachDocMeta = document.getElementById("coachDocMeta");
  const cancelCoachBtn = document.getElementById("cancelCoachBtn");

  // Modals & Toast
  const athleteModal = document.getElementById("athleteModal");
  const athleteModalBody = document.getElementById("athleteModalBody");
  const closeAthleteModal = document.getElementById("closeAthleteModal");

  const confirmModal = document.getElementById("confirmModal");
  const confirmModalTitle = document.getElementById("confirmModalTitle");
  const confirmModalMessage = document.getElementById("confirmModalMessage");
  const confirmCancelBtn = document.getElementById("confirmCancelBtn");
  const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");

  const toastEl = document.getElementById("toast");

  // Backend Status & Invite Submit Button References
  const apiLoadingBanner = document.getElementById("apiLoadingBanner");
  const apiLoadingText = document.getElementById("apiLoadingText");
  const apiErrorBanner = document.getElementById("apiErrorBanner");
  const apiErrorText = document.getElementById("apiErrorText");
  const retryApiBtn = document.getElementById("retryApiBtn");
  const inviteSubmitBtn = document.getElementById("inviteSubmitBtn");

  // ========================================================================
  // 4. Utility & Validation Helpers
  // ========================================================================

  /**
   * Display a temporary toast notification ("success", "error", or "info").
   */
  function showToast(message, variant = "success") {
    toastEl.textContent = message;
    toastEl.className = `toast toast-${variant}`;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3600);
  }

  /**
   * Validate shared Personal Information fields for both Athletes and Coaches.
   * Returns the calculated age when DOB is valid.
   */
  function validatePersonalInfo({ fields, errPrefix, minAge, maxAge, excludeId, roleLabel, fail }) {
    if (!fields.name.value.trim() || fields.name.value.trim().length < 2) {
      fail(fields.name, `err-${errPrefix}Name`, `Please enter the ${roleLabel}'s full name.`);
    }

    const calculatedAge = calculateAgeFromDob(fields.dob.value);
    if (!fields.dob.value) {
      fail(fields.dob, `err-${errPrefix}Dob`, "Date of birth is required.");
    } else if (calculatedAge === "" || calculatedAge < minAge || calculatedAge > maxAge) {
      const rangeMsg =
        minAge === 18
          ? "Coach must be at least 18 years old."
          : `Please enter a valid date of birth (age ${minAge}–${maxAge}).`;
      fail(fields.dob, `err-${errPrefix}Dob`, rangeMsg);
    }

    if (!fields.gender.value) {
      fail(fields.gender, `err-${errPrefix}Gender`, "Please select a gender.");
    }

    const emailVal = fields.email.value.trim();
    if (!emailVal) {
      fail(fields.email, `err-${errPrefix}Email`, "Email address is required.");
    } else if (!isValidEmail(emailVal)) {
      fail(fields.email, `err-${errPrefix}Email`, "Please enter a valid email address.");
    } else if (isDuplicateEmail(emailVal, excludeId)) {
      fail(fields.email, `err-${errPrefix}Email`, "This email is already registered on the platform.");
    }

    if (!fields.mobile.value.trim()) {
      fail(fields.mobile, `err-${errPrefix}Mobile`, "Mobile number is required.");
    } else if (!isValidMobile(fields.mobile.value)) {
      fail(fields.mobile, `err-${errPrefix}Mobile`, "Enter a valid 10 to 15 digit mobile number.");
    }

    if (!fields.city.value.trim()) {
      fail(fields.city, `err-${errPrefix}City`, "City is required.");
    }

    if (!fields.state.value.trim()) {
      fail(fields.state, `err-${errPrefix}State`, "State is required.");
    }

    return calculatedAge;
  }

  function getInitials(fullName) {
    const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "ST";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function calculateAgeFromDob(dobString) {
    if (!dobString) return "";
    const birthDate = new Date(dobString + "T00:00:00");
    if (Number.isNaN(birthDate.getTime())) return "";
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age -= 1;
    }
    return age;
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  }

  function isValidMobile(mobile) {
    const digitsOnly = mobile.replace(/[\s\-()+]/g, "");
    return /^\d{10,15}$/.test(digitsOnly);
  }

  function isDuplicateEmail(email, excludeRecordId) {
    const normalized = email.trim().toLowerCase();
    const existsInAthletes = athletes.some(
      (a) => a.id !== excludeRecordId && a.email.toLowerCase() === normalized
    );
    const existsInCoaches = coaches.some(
      (c) => c.id !== excludeRecordId && c.email.toLowerCase() === normalized
    );
    return existsInAthletes || existsInCoaches;
  }

  function setFieldError(inputEl, errorId, message) {
    const errEl = document.getElementById(errorId);
    if (inputEl) {
      inputEl.classList.toggle("input-error", Boolean(message));
    }
    if (errEl) {
      errEl.textContent = message || "";
    }
  }

  function clearFormErrors(formEl) {
    formEl.querySelectorAll(".input-error").forEach((el) => el.classList.remove("input-error"));
    formEl.querySelectorAll(".field-error").forEach((el) => {
      el.textContent = "";
    });
  }

  function getResolvedPhotoUrl(record) {
    if (sessionPhotoUrls[record.id]) return sessionPhotoUrls[record.id];
    return record.photoUrl || "";
  }

  function getActiveCoachId() {
    if (activeCoachSelect && activeCoachSelect.value) {
      return activeCoachSelect.value;
    }
    return coaches.length ? coaches[0].id : "";
  }

  function isAthleteShortlistedByCoach(coachId, athleteId) {
    if (!coachId) return false;
    return shortlists.some((item) => item.coachId === coachId && item.athleteId === athleteId);
  }

  // ========================================================================
  // 5. Navigation & Mobile Sidebar
  // ========================================================================

  function navigateTo(viewId) {
    if (!VIEW_TITLES[viewId]) return;

    navButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewId);
    });

    viewSections.forEach((section) => {
      const isMatch = section.id === `view-${viewId}`;
      section.hidden = !isMatch;
      section.classList.toggle("active", isMatch);
    });

    pageTitle.textContent = VIEW_TITLES[viewId];
    closeMobileSidebar();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openMobileSidebar() {
    sidebar.classList.add("open");
    sidebarOverlay.classList.add("active");
  }

  function closeMobileSidebar() {
    sidebar.classList.remove("open");
    sidebarOverlay.classList.remove("active");
  }

  // ========================================================================
  // 6. Dynamic Dropdowns, Statistics & View Refresh
  // ========================================================================

  function getSportAthleteCount(sportName) {
    return athletes.filter((a) => a.primarySport === sportName).length;
  }

  function updateDashboardStatistics() {
    if (totalAthletesStat) totalAthletesStat.textContent = String(athletes.length);
    if (totalCoachesStat) totalCoachesStat.textContent = String(coaches.length);
    if (totalSportsStat) totalSportsStat.textContent = String(SPORTS_CATEGORIES.length);
    if (totalOpportunitiesStat) totalOpportunitiesStat.textContent = String(SAMPLE_OPPORTUNITIES.length);
    if (athSidebarCount) athSidebarCount.textContent = String(athletes.length);
    if (coachSidebarCount) coachSidebarCount.textContent = String(coaches.length);
  }

  function populateDynamicDropdowns() {
    // Populate State Filter in Discover Athletes
    if (discoverState) {
      const currentState = discoverState.value || "All";
      const states = Array.from(new Set(athletes.map((a) => a.state).filter(Boolean))).sort();
      discoverState.innerHTML =
        `<option value="All">All States</option>` +
        states.map((st) => `<option value="${st}">${st}</option>`).join("");
      discoverState.value = states.includes(currentState) ? currentState : "All";
    }

    // Populate Active Coach Selector (Discover Athletes) & Shortlist Coach Selector (Coach Directory)
    const coachOptions = coaches.length
      ? coaches.map((c) => `<option value="${c.id}">${c.fullName} (${c.primarySport})</option>`).join("")
      : `<option value="">No registered coaches</option>`;

    if (activeCoachSelect) {
      const prevActive = activeCoachSelect.value;
      activeCoachSelect.innerHTML = coachOptions;
      if (coaches.some((c) => c.id === prevActive)) {
        activeCoachSelect.value = prevActive;
      }
    }

    if (shortlistCoachSelect) {
      const prevShortlistCoach = shortlistCoachSelect.value;
      shortlistCoachSelect.innerHTML = coachOptions;
      if (coaches.some((c) => c.id === prevShortlistCoach)) {
        shortlistCoachSelect.value = prevShortlistCoach;
      }
    }

    updateActiveShortlistCounter();

    // Populate Trial Invitation Athlete & Coach Selects & Athlete Inbox Filter
    if (inviteAthleteSelect) {
      const prevAth = inviteAthleteSelect.value;
      inviteAthleteSelect.innerHTML =
        `<option value="">Select athlete</option>` +
        athletes.map((a) => `<option value="${a.id}">${a.fullName} (${a.primarySport} • ${a.id})</option>`).join("");
      if (athletes.some((a) => a.id === prevAth)) {
        inviteAthleteSelect.value = prevAth;
      }
    }

    if (inviteCoachSelect) {
      const prevCoa = inviteCoachSelect.value;
      inviteCoachSelect.innerHTML =
        `<option value="">Select coach</option>` +
        coaches.map((c) => `<option value="${c.id}">${c.fullName} (${c.primarySport} • ${c.id})</option>`).join("");
      if (coaches.some((c) => c.id === prevCoa)) {
        inviteCoachSelect.value = prevCoa;
      }
    }

    if (athleteInviteFilter) {
      const prevFilterAth = athleteInviteFilter.value || "All";
      athleteInviteFilter.innerHTML =
        `<option value="All">All Athletes</option>` +
        athletes.map((a) => `<option value="${a.id}">${a.fullName}</option>`).join("");
      athleteInviteFilter.value =
        prevFilterAth === "All" || athletes.some((a) => a.id === prevFilterAth) ? prevFilterAth : "All";
    }
  }

  function updateActiveShortlistCounter() {
    if (!activeShortlistCount) return;
    const coachId = getActiveCoachId();
    const count = coachId ? shortlists.filter((s) => s.coachId === coachId).length : 0;
    activeShortlistCount.textContent = String(count);
  }

  function refreshAllViews() {
    updateDashboardStatistics();
    populateDynamicDropdowns();
    renderFeaturedAthletes();
    renderFeaturedSports();
    renderAllProfiles();
    renderDiscoverAthletes();
    renderCoachesDirectory();
    renderCoachDirectoryPage();
    renderShortlistedAthletes();
    renderCoachesList();
    renderOpportunities();
    renderTrialInvitations();
    renderStatisticsChart();
  }

  function getSportIconSvg(iconKey) {
    const icons = {
      cricket: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 4.5l5 5-9.5 9.5-5-5 9.5-9.5z"/><path d="M5 19l-2 2"/><circle cx="17" cy="17" r="3"/></svg>`,
      football: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polygon points="12,7 16,10 14.5,15 9.5,15 8,10"/><path d="M12 3v4M20.5 9.5L16 10M17.5 19l-3-4M6.5 19l3-4M3.5 9.5L8 10"/></svg>`,
      basketball: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3.2 3.2 3.2 9.6 0 12.8M18.4 5.6c-3.2 3.2-3.2 9.6 0 12.8"/></svg>`,
      volleyball: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 12V3M12 12l7.8 4.5M12 12L4.2 16.5"/><path d="M7 5.5c2 2.5 5 3.5 8.5 3.5"/></svg>`,
      badminton: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="14.5" cy="9.5" rx="4.5" ry="6" transform="rotate(45 14.5 9.5)"/><path d="M10 14l-6 6M3 21l2-2"/><circle cx="6" cy="7" r="1.5"/></svg>`,
      athletics: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="15" cy="5" r="2"/><path d="M9 11l3-2 3 2 3-1"/><path d="M12 9l-2 5 4 3-1 4"/><path d="M8 15l-4 3"/></svg>`,
      hockey: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 4l8 14a3 3 0 0 0 5-1"/><circle cx="18" cy="9" r="2"/></svg>`,
      kabaddi: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l7 4v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V7l7-4z"/><path d="M9 12l2 2 4-4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
      other: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    };
    return icons[iconKey] || icons.other;
  }

  // ========================================================================
  // 7. Card Renderers (Athletes, Discover, Coaches, Shortlists, Invites)
  // ========================================================================

  function createAthleteCard(athlete, mode = "manage") {
    const skillsList = Array.isArray(athlete.skills) ? athlete.skills : [athlete.playingPosition];
    const skillsHtml = skillsList
      .slice(0, 3)
      .map((skill) => `<span class="skill-tag">${skill}</span>`)
      .join("");

    const resolvedPhoto = getResolvedPhotoUrl(athlete);
    const avatarContent = resolvedPhoto
      ? `<img src="${resolvedPhoto}" alt="${athlete.fullName}" class="athlete-photo-img" />`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
           <circle cx="12" cy="8" r="4"/>
           <path d="M5 20a7 7 0 0 1 14 0"/>
         </svg>
         <span class="photo-initials">${athlete.initials || getInitials(athlete.fullName)}</span>`;

    const activeCoachId = getActiveCoachId();
    const isShortlisted = isAthleteShortlistedByCoach(activeCoachId, athlete.id);

    let footerButtons = "";
    if (mode === "discover") {
      footerButtons = `
        <button class="btn btn-primary btn-sm view-profile-btn" data-athlete-id="${athlete.id}" type="button">
          View Full Profile
        </button>
        <button class="btn btn-sm ${isShortlisted ? "btn-shortlisted" : "btn-secondary"} shortlist-btn" data-shortlist-athlete="${athlete.id}" type="button">
          ${isShortlisted ? "Shortlisted &#10003;" : "Shortlist"}
        </button>
      `;
    } else if (mode === "shortlist") {
      const selectedShortlistCoachId = shortlistCoachSelect ? shortlistCoachSelect.value : activeCoachId;
      footerButtons = `
        <button class="btn btn-primary btn-sm view-profile-btn" data-athlete-id="${athlete.id}" type="button">
          View Full Profile
        </button>
        <button class="btn btn-secondary btn-sm send-invite-shortcut-btn" data-invite-athlete="${athlete.id}" data-invite-coach="${selectedShortlistCoachId}" type="button">
          Invite
        </button>
        <button class="btn btn-outline-danger btn-sm remove-shortlist-btn" data-remove-shortlist-athlete="${athlete.id}" data-remove-shortlist-coach="${selectedShortlistCoachId}" type="button">
          Remove
        </button>
      `;
    } else {
      footerButtons = `
        <button class="btn btn-primary btn-sm view-profile-btn" data-athlete-id="${athlete.id}" type="button">
          View Profile
        </button>
        <button class="btn btn-secondary btn-sm edit-athlete-btn" data-edit-athlete="${athlete.id}" type="button">
          Edit
        </button>
        <button class="btn btn-outline-danger btn-sm delete-athlete-btn" data-delete-athlete="${athlete.id}" type="button">
          Delete
        </button>
      `;
    }

    return `
      <article class="athlete-card">
        <div class="athlete-photo-banner">
          <span class="sport-badge">${athlete.primarySport}</span>
          <span class="age-badge">Age ${athlete.age}</span>
          <div class="athlete-photo-placeholder" aria-label="${athlete.fullName} photograph">
            ${avatarContent}
          </div>
        </div>
        <div class="athlete-body">
          <h3 class="athlete-name">${athlete.fullName}</h3>
          <div class="athlete-location">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
              <circle cx="12" cy="10" r="3"/>
            </svg>
            <span>${athlete.location}</span>
          </div>

          <div class="athlete-specs-line">
            <span class="spec-pill">${athlete.gender}</span>
            <span class="spec-pill">${athlete.playingPosition}</span>
            <span class="spec-pill">${athlete.experienceYears} yrs exp</span>
          </div>

          <div class="athlete-meta-block">
            <div>
              <span class="meta-label">Skills &amp; Strengths</span>
              <div class="skill-tags">${skillsHtml}</div>
            </div>
            <div>
              <span class="meta-label">Achievements</span>
              <div class="achievement-box">${athlete.achievements}</div>
            </div>
          </div>

          <div class="athlete-footer card-action-row">
            ${footerButtons}
          </div>
        </div>
      </article>
    `;
  }

  function createCoachCard(coach, showManageButtons = true) {
    const resolvedPhoto = getResolvedPhotoUrl(coach);
    const avatarContent = resolvedPhoto
      ? `<img src="${resolvedPhoto}" alt="${coach.fullName}" />`
      : `<span>${coach.initials || getInitials(coach.fullName)}</span>`;

    const actionButtons = showManageButtons
      ? `
        <button class="btn btn-primary btn-sm view-coach-btn" data-coach-id="${coach.id}" type="button">View Coach Profile</button>
        <button class="btn btn-secondary btn-sm edit-coach-btn" data-edit-coach="${coach.id}" type="button">Edit</button>
        <button class="btn btn-outline-danger btn-sm delete-coach-btn" data-delete-coach="${coach.id}" type="button">Delete</button>
      `
      : `
        <button class="btn btn-primary btn-sm view-coach-btn" data-coach-id="${coach.id}" type="button" style="flex:1;">View Coach Profile</button>
      `;

    return `
      <article class="coach-card">
        <div class="coach-card-top">
          <div class="coach-avatar">${avatarContent}</div>
          <div class="coach-card-title">
            <h3>${coach.fullName}</h3>
            <span>${coach.primarySport} • ${coach.coachingLevel}</span>
          </div>
        </div>
        <div class="coach-meta-list">
          <div><strong>Coach ID:</strong> ${coach.id}</div>
          <div><strong>Sport Specialization:</strong> ${coach.primarySport}${coach.secondarySport ? `, ${coach.secondarySport}` : ""}</div>
          <div><strong>Coaching Experience:</strong> ${coach.experienceYears} Years</div>
          <div><strong>Certifications:</strong> ${coach.certification}</div>
          <div><strong>Academy / Organization:</strong> ${coach.currentAcademy}</div>
          <div><strong>Location:</strong> ${coach.city}, ${coach.state}</div>
        </div>
        <div class="card-action-row">
          ${actionButtons}
        </div>
      </article>
    `;
  }

  function renderFeaturedAthletes() {
    const featured = athletes.slice(0, 6);
    if (isLoadingData && !featured.length) {
      featuredAthletesGrid.innerHTML = `<div class="empty-state">Loading athlete profiles from the database...</div>`;
      return;
    }
    featuredAthletesGrid.innerHTML = featured.length
      ? featured.map((a) => createAthleteCard(a, "manage")).join("")
      : `<div class="empty-state">${
          hasLoadError
            ? "Could not load athletes from the backend server."
            : "No athletes registered yet. Use <strong>Register as an Athlete</strong> to add a profile."
        }</div>`;
  }

  function renderFeaturedSports() {
    featuredSportsGrid.innerHTML = SPORTS_CATEGORIES.map((sport) => {
      const count = getSportAthleteCount(sport.name);
      return `
        <button class="sport-card" data-sport-filter="${sport.name}" type="button">
          <div class="sport-icon-box" aria-hidden="true">
            ${getSportIconSvg(sport.icon)}
          </div>
          <div class="sport-info">
            <h3>${sport.name}</h3>
            <span>${count} ${count === 1 ? "Athlete" : "Athletes"}</span>
          </div>
        </button>
      `;
    }).join("");
  }

  function renderProfileTabs() {
    const tabs = [
      "All",
      "Cricket",
      "Athletics",
      "Football",
      "Kabaddi",
      "Hockey",
      "Badminton",
      "Basketball",
      "Volleyball",
      "Other Sports",
    ];
    profileSportTabs.innerHTML = tabs
      .map(
        (tab) =>
          `<button class="chip-btn ${activeProfileSport === tab ? "active" : ""}" data-profile-sport="${tab}" type="button">${tab}</button>`
      )
      .join("");
  }

  function renderAllProfiles() {
    const list =
      activeProfileSport === "All"
        ? athletes
        : athletes.filter((a) => a.primarySport === activeProfileSport);

    allProfilesGrid.innerHTML = list.length
      ? list.map((a) => createAthleteCard(a, "manage")).join("")
      : `<div class="empty-state">No athlete profiles found${activeProfileSport === "All" ? "" : ` for ${activeProfileSport}`}.</div>`;
  }

  // Discover Athletes Multi-Filter & Live Search
  function renderDiscoverAthletes() {
    const query = (discoverSearch.value || "").trim().toLowerCase();
    const sportVal = discoverSport.value || "All";
    const ageVal = discoverAge.value || "All";
    const genderVal = discoverGender ? discoverGender.value : "All";
    const stateVal = discoverState ? discoverState.value : "All";
    const cityVal = discoverCity ? discoverCity.value.trim().toLowerCase() : "";
    const expVal = discoverExperience ? discoverExperience.value : "All";
    const levelVal = discoverLevel ? discoverLevel.value : "All";

    const filtered = athletes.filter((athlete) => {
      const matchesSport =
        sportVal === "All" ||
        athlete.primarySport === sportVal ||
        athlete.secondarySport === sportVal;

      const matchesAge =
        ageVal === "All" ||
        (ageVal === "U17" && athlete.age < 17) ||
        (ageVal === "17-19" && athlete.age >= 17 && athlete.age <= 19) ||
        (ageVal === "20+" && athlete.age >= 20);

      const matchesGender = genderVal === "All" || athlete.gender === genderVal;
      const matchesState = stateVal === "All" || athlete.state === stateVal;
      const matchesCity = !cityVal || String(athlete.city || "").toLowerCase().includes(cityVal);

      const expNum = Number(athlete.experienceYears || 0);
      const matchesExp =
        expVal === "All" ||
        (expVal === "0-2" && expNum <= 2) ||
        (expVal === "3-5" && expNum >= 3 && expNum <= 5) ||
        (expVal === "6+" && expNum >= 6);

      const matchesLevel = levelVal === "All" || athlete.playingLevel === levelVal;

      const skillsStr = Array.isArray(athlete.skills) ? athlete.skills.join(" ") : "";
      const searchable = `${athlete.fullName} ${athlete.primarySport} ${athlete.secondarySport || ""} ${athlete.location} ${athlete.city} ${athlete.state} ${athlete.playingPosition} ${skillsStr}`.toLowerCase();
      const matchesQuery = !query || searchable.includes(query);

      return (
        matchesSport &&
        matchesAge &&
        matchesGender &&
        matchesState &&
        matchesCity &&
        matchesExp &&
        matchesLevel &&
        matchesQuery
      );
    });

    discoverCount.textContent = `Showing ${filtered.length} of ${athletes.length} athlete profiles`;
    discoverAthletesGrid.innerHTML = filtered.length
      ? filtered.map((a) => createAthleteCard(a, "discover")).join("")
      : `<div class="empty-state">No athletes match your current search and filters. Click <strong>Clear Filters</strong> to view all athletes.</div>`;
  }

  function renderCoachesDirectory() {
    if (!coachesDirectoryGrid) return;
    coachesDirectoryGrid.innerHTML = coaches.length
      ? coaches.map((c) => createCoachCard(c, true)).join("")
      : `<div class="empty-state">No coach profiles registered yet. Click <strong>+ Add Coach</strong> to register a coach.</div>`;
  }

  // Coach Directory View Search & Filters
  function renderCoachDirectoryPage() {
    if (!coachDirectoryCards) return;

    const query = (coachSearch ? coachSearch.value : "").trim().toLowerCase();
    const sportVal = coachFilterSport ? coachFilterSport.value : "All";
    const locVal = (coachFilterLocation ? coachFilterLocation.value : "").trim().toLowerCase();
    const expVal = coachFilterExp ? coachFilterExp.value : "All";
    const levelVal = coachFilterLevel ? coachFilterLevel.value : "All";

    const filtered = coaches.filter((coach) => {
      const matchesSport =
        sportVal === "All" ||
        coach.primarySport === sportVal ||
        coach.secondarySport === sportVal;

      const fullLocation = `${coach.city} ${coach.state} ${coach.preferredLocation || ""}`.toLowerCase();
      const matchesLocation = !locVal || fullLocation.includes(locVal);

      const expNum = Number(coach.experienceYears || 0);
      const matchesExp =
        expVal === "All" ||
        (expVal === "0-5" && expNum <= 5) ||
        (expVal === "6-10" && expNum >= 6 && expNum <= 10) ||
        (expVal === "11+" && expNum >= 11);

      const matchesLevel = levelVal === "All" || coach.coachingLevel === levelVal;

      const searchable = `${coach.fullName} ${coach.primarySport} ${coach.currentAcademy} ${coach.certification} ${coach.city} ${coach.state}`.toLowerCase();
      const matchesQuery = !query || searchable.includes(query);

      return matchesSport && matchesLocation && matchesExp && matchesLevel && matchesQuery;
    });

    if (coachDiscoverCount) {
      coachDiscoverCount.textContent = `Showing ${filtered.length} of ${coaches.length} registered coaches`;
    }

    coachDirectoryCards.innerHTML = filtered.length
      ? filtered.map((c) => createCoachCard(c, false)).join("")
      : `<div class="empty-state">No coaches match your search and filters. Click <strong>Clear Filters</strong> to reset.</div>`;
  }

  // Render Coach Shortlisted Athletes
  function renderShortlistedAthletes() {
    if (!shortlistedAthletesGrid) return;
    const coachId = shortlistCoachSelect ? shortlistCoachSelect.value : getActiveCoachId();
    if (!coachId) {
      shortlistedAthletesGrid.innerHTML = `<div class="empty-state">Register a coach first to manage shortlisted athletes.</div>`;
      return;
    }

    const coachShortlistEntries = shortlists.filter((s) => s.coachId === coachId);
    const shortlistedAthletes = coachShortlistEntries
      .map((entry) => athletes.find((a) => a.id === entry.athleteId))
      .filter(Boolean);

    shortlistedAthletesGrid.innerHTML = shortlistedAthletes.length
      ? shortlistedAthletes.map((a) => createAthleteCard(a, "shortlist")).join("")
      : `<div class="empty-state">This coach has no shortlisted athletes yet. Go to <strong>Discover Athletes</strong> and click <strong>Shortlist</strong> on promising talent.</div>`;
  }

  function renderCoachesList() {
    if (!coaches.length) {
      sampleCoachesList.innerHTML = `<p style="color:var(--text-muted);font-size:0.86rem;">No coaches currently saved in the database.</p>`;
      return;
    }
    sampleCoachesList.innerHTML = coaches
      .map(
        (coach) => `
      <div class="mini-coach-item">
        <strong>${coach.fullName}</strong>
        <span>${coach.primarySport} • ${coach.coachingLevel}</span>
        <p>${coach.currentAcademy}</p>
        <p>${coach.city}, ${coach.state} • ${coach.experienceYears} yrs exp • ID: ${coach.id}</p>
        <div class="mini-coach-actions">
          <button class="btn btn-secondary view-coach-btn" data-coach-id="${coach.id}" type="button">View</button>
          <button class="btn btn-secondary edit-coach-btn" data-edit-coach="${coach.id}" type="button">Edit</button>
          <button class="btn btn-outline-danger delete-coach-btn" data-delete-coach="${coach.id}" type="button">Delete</button>
        </div>
      </div>
    `
      )
      .join("");
  }

  function renderOpportunityTabs() {
    const categories = [
      "All",
      "Sports Academy Trials",
      "Cricket Team Selection",
      "Football Club Trials",
      "Local Sports Tournaments",
      "Talent Identification Camps",
      "Coaching Camps",
    ];
    opportunityTypeTabs.innerHTML = categories
      .map(
        (cat) =>
          `<button class="chip-btn ${activeOppCategory === cat ? "active" : ""}" data-opp-category="${cat}" type="button">${cat}</button>`
      )
      .join("");
  }

  function renderOpportunities() {
    const list =
      activeOppCategory === "All"
        ? SAMPLE_OPPORTUNITIES
        : SAMPLE_OPPORTUNITIES.filter((o) => o.category === activeOppCategory);

    opportunitiesGrid.innerHTML = list
      .map((opp) => {
        const isApplied = appliedOpportunityIds.has(opp.id);
        return `
        <article class="opportunity-card">
          <div class="opp-header">
            <span class="opp-type ${opp.typeBadge.toLowerCase()}">${opp.category}</span>
            <span class="opp-deadline">Date: ${opp.eventDate}</span>
          </div>
          <div>
            <h3 class="opp-title">${opp.title}</h3>
            <p class="opp-org">${opp.org}</p>
          </div>
          <div class="opp-details">
            <span class="opp-tag">${opp.sport}</span>
            <span class="opp-tag">${opp.location}</span>
            <span class="opp-tag">${opp.eligibility}</span>
          </div>
          <p class="opp-desc">${opp.desc}</p>
          <button class="btn ${isApplied ? "btn-shortlisted" : "btn-secondary"} opp-action-btn" data-opp-id="${opp.id}" type="button">
            ${isApplied ? "Applied (Simulated) — View Details" : "Apply / View Details"}
          </button>
        </article>
      `;
      })
      .join("");
  }

  function renderTrialInvitations() {
    if (!trialInvitationsGrid) return;

    const athleteFilter = athleteInviteFilter ? athleteInviteFilter.value : "All";
    const statusFilter = inviteStatusFilter ? inviteStatusFilter.value : "All";

    const filtered = trialInvitations.filter((inv) => {
      const athleteExists = athletes.some((a) => a.id === inv.athleteId);
      const coachExists = coaches.some((c) => c.id === inv.coachId);
      if (!athleteExists || !coachExists) return false;

      const matchesAthlete = athleteFilter === "All" || inv.athleteId === athleteFilter;
      const matchesStatus = statusFilter === "All" || inv.status === statusFilter;
      return matchesAthlete && matchesStatus;
    });

    trialInvitationsGrid.innerHTML = filtered.length
      ? filtered
          .map((inv) => {
            const athlete = athletes.find((a) => a.id === inv.athleteId);
            const coach = coaches.find((c) => c.id === inv.coachId);
            const statusClass = inv.status.toLowerCase();
            const responseActions =
              inv.status === "Pending"
                ? `
                  <div class="card-action-row">
                    <button class="btn btn-primary btn-sm accept-invite-btn" data-accept-invite="${inv.id}" type="button">Accept</button>
                    <button class="btn btn-outline-danger btn-sm reject-invite-btn" data-reject-invite="${inv.id}" type="button">Reject</button>
                  </div>
                `
                : `
                  <div class="discover-meta" style="margin-top:0;padding-top:8px;">
                    <span>Response recorded: <strong>${inv.status}</strong></span>
                    <span>ID: ${inv.id}</span>
                  </div>
                `;

            return `
              <article class="invitation-card">
                <div class="invitation-head">
                  <div>
                    <h3>${athlete.fullName}</h3>
                    <small style="color:var(--text-muted);">Invited by ${coach.fullName}</small>
                  </div>
                  <span class="status-badge ${statusClass}">${inv.status}</span>
                </div>
                <div class="invitation-meta">
                  <div><strong>Sport:</strong> ${inv.sport}</div>
                  <div><strong>Trial Date:</strong> ${inv.trialDate}</div>
                  <div><strong>Trial Location:</strong> ${inv.trialLocation}</div>
                </div>
                <p class="invitation-msg">${inv.message}</p>
                ${responseActions}
              </article>
            `;
          })
          .join("")
      : `<div class="empty-state">No trial invitations match your current filter. Coaches can send a trial invitation below.</div>`;
  }

  function renderStatisticsChart() {
    const counts = SPORTS_CATEGORIES.map((s) => ({
      name: s.name,
      count: getSportAthleteCount(s.name),
    }));
    const maxCount = Math.max(1, ...counts.map((c) => c.count));
    sportDistributionChart.innerHTML = counts
      .map((item) => {
        const pct = Math.round((item.count / maxCount) * 100);
        return `
        <div class="bar-row">
          <span class="bar-label">${item.name}</span>
          <div class="bar-track">
            <div class="bar-fill" style="width: ${pct}%"></div>
          </div>
          <span class="bar-count">${item.count}</span>
        </div>
      `;
      })
      .join("");
  }

  // ========================================================================
  // 8. Coach Shortlisting & Trial Invitation Logic (Flask REST API)
  // ========================================================================

  /**
   * Toggle an athlete in the active coach's shortlist and persist via Flask API.
   */
  async function toggleShortlistAthlete(athleteId, triggerBtn = null) {
    const coachId = getActiveCoachId();
    if (!coachId) {
      showToast("Please register at least one coach before shortlisting athletes.", "error");
      return false;
    }

    const athlete = athletes.find((a) => a.id === athleteId);
    const coach = coaches.find((c) => c.id === coachId);
    if (!athlete || !coach) return false;

    const alreadyShortlisted = isAthleteShortlistedByCoach(coachId, athleteId);
    if (triggerBtn) triggerBtn.disabled = true;

    try {
      if (alreadyShortlisted) {
        await apiRequest(
          `/api/shortlists?coachId=${encodeURIComponent(coachId)}&athleteId=${encodeURIComponent(athleteId)}`,
          { method: "DELETE" }
        );
        showToast(`Removed ${athlete.fullName} from ${coach.fullName}'s shortlist.`);
      } else {
        await apiRequest("/api/shortlists", {
          method: "POST",
          body: JSON.stringify({ coachId, athleteId }),
        });
        showToast(`${athlete.fullName} shortlisted by ${coach.fullName}!`);
      }

      const updatedShortlists = await apiRequest("/api/shortlists");
      shortlists = Array.isArray(updatedShortlists) ? updatedShortlists : [];
      updateActiveShortlistCounter();
      renderDiscoverAthletes();
      renderShortlistedAthletes();
      return true;
    } catch (error) {
      showToast(error.message, "error");
      return false;
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
    }
  }

  async function removeFromShortlist(coachId, athleteId, triggerBtn = null) {
    if (triggerBtn) triggerBtn.disabled = true;
    try {
      await apiRequest(
        `/api/shortlists?coachId=${encodeURIComponent(coachId)}&athleteId=${encodeURIComponent(athleteId)}`,
        { method: "DELETE" }
      );
      const updatedShortlists = await apiRequest("/api/shortlists");
      shortlists = Array.isArray(updatedShortlists) ? updatedShortlists : [];
      updateActiveShortlistCounter();
      renderDiscoverAthletes();
      renderShortlistedAthletes();
      showToast("Athlete removed from shortlist.");
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
    }
  }

  function openTrialInviteForPair(athleteId, coachId) {
    navigateTo("opportunities");
    if (inviteAthleteSelect && athleteId) {
      inviteAthleteSelect.value = athleteId;
    }
    if (inviteCoachSelect && coachId) {
      inviteCoachSelect.value = coachId;
    }
    const athlete = athletes.find((a) => a.id === athleteId);
    if (athlete && inviteSport) {
      inviteSport.value = athlete.primarySport || "";
    }
    if (trialInviteSection) {
      trialInviteSection.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function handleTrialInviteSubmit(event) {
    event.preventDefault();
    if (isSubmittingInvite) return;

    clearFormErrors(trialInviteForm);

    let firstInvalidEl = null;
    function fail(el, errId, msg) {
      setFieldError(el, errId, msg);
      if (!firstInvalidEl) firstInvalidEl = el;
    }

    if (!inviteAthleteSelect.value) {
      fail(inviteAthleteSelect, "err-inviteAthlete", "Please select an athlete.");
    }
    if (!inviteCoachSelect.value) {
      fail(inviteCoachSelect, "err-inviteCoach", "Please select a coach.");
    }
    if (!inviteSport.value) {
      fail(inviteSport, "err-inviteSport", "Please select the sport.");
    }
    if (!inviteDate.value) {
      fail(inviteDate, "err-inviteDate", "Please choose a trial date.");
    }
    if (!inviteLocation.value.trim()) {
      fail(inviteLocation, "err-inviteLocation", "Please enter the trial location.");
    }
    if (!inviteMessage.value.trim() || inviteMessage.value.trim().length < 5) {
      fail(inviteMessage, "err-inviteMessage", "Please enter an invitation message.");
    }

    if (firstInvalidEl) {
      firstInvalidEl.focus();
      showToast("Please complete all required trial invitation fields.", "error");
      return;
    }

    const invitePayload = {
      athleteId: inviteAthleteSelect.value,
      coachId: inviteCoachSelect.value,
      sport: inviteSport.value,
      trialDate: inviteDate.value,
      trialLocation: inviteLocation.value.trim(),
      message: inviteMessage.value.trim(),
      status: "Pending",
    };

    isSubmittingInvite = true;
    if (inviteSubmitBtn) {
      inviteSubmitBtn.disabled = true;
      inviteSubmitBtn.textContent = "Sending...";
    }

    try {
      const createdInvite = await apiRequest("/api/trial-invitations", {
        method: "POST",
        body: JSON.stringify(invitePayload),
      });

      const updatedInvites = await apiRequest("/api/trial-invitations");
      trialInvitations = Array.isArray(updatedInvites) ? updatedInvites : [];
      renderTrialInvitations();
      trialInviteForm.reset();

      const athlete = athletes.find((a) => a.id === createdInvite.athleteId);
      showToast(`Trial invitation (${createdInvite.id}) sent to ${athlete ? athlete.fullName : "athlete"}.`);
    } catch (error) {
      if (error.details) {
        const inviteErrMap = {
          athleteId: [inviteAthleteSelect, "err-inviteAthlete"],
          coachId: [inviteCoachSelect, "err-inviteCoach"],
          sport: [inviteSport, "err-inviteSport"],
          trialDate: [inviteDate, "err-inviteDate"],
          trialLocation: [inviteLocation, "err-inviteLocation"],
          message: [inviteMessage, "err-inviteMessage"],
        };
        Object.entries(error.details).forEach(([fieldKey, msg]) => {
          if (inviteErrMap[fieldKey]) {
            setFieldError(inviteErrMap[fieldKey][0], inviteErrMap[fieldKey][1], msg);
          }
        });
      }
      showToast(error.message, "error");
    } finally {
      isSubmittingInvite = false;
      if (inviteSubmitBtn) {
        inviteSubmitBtn.disabled = false;
        inviteSubmitBtn.textContent = "Send Trial Invitation";
      }
    }
  }

  async function updateInvitationStatus(invitationId, newStatus, triggerBtn = null) {
    if (triggerBtn) triggerBtn.disabled = true;
    try {
      await apiRequest(`/api/trial-invitations/${encodeURIComponent(invitationId)}`, {
        method: "PUT",
        body: JSON.stringify({ status: newStatus }),
      });
      const updatedInvites = await apiRequest("/api/trial-invitations");
      trialInvitations = Array.isArray(updatedInvites) ? updatedInvites : [];
      renderTrialInvitations();
      showToast(`Trial invitation ${invitationId} marked as ${newStatus}.`);
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
    }
  }

  // ========================================================================
  // 9. Profile & Opportunity Detail Modals
  // ========================================================================

  function openAthleteModal(athleteId) {
    const athlete = athletes.find((a) => a.id === athleteId);
    if (!athlete) return;

    const resolvedPhoto = getResolvedPhotoUrl(athlete);
    const modalAvatar = resolvedPhoto
      ? `<img src="${resolvedPhoto}" alt="${athlete.fullName}" class="athlete-photo-img" />`
      : `<span class="photo-initials" style="font-size:1.1rem;">${athlete.initials || getInitials(athlete.fullName)}</span>`;

    const activeVideoUrl = sessionVideoUrls[athlete.id] || "";
    let videoBlock = "";
    if (activeVideoUrl) {
      videoBlock = `
        <div>
          <span class="meta-label">Performance Video (${athlete.videoName || "Uploaded Clip"})</span>
          <video src="${activeVideoUrl}" controls style="width:100%;max-height:220px;border-radius:10px;background:#071120;"></video>
        </div>
      `;
    } else if (athlete.videoName) {
      videoBlock = `
        <div>
          <span class="meta-label">Performance Video</span>
          <div class="prototype-media-note">
            Selected file: <strong>${athlete.videoName}</strong> (${athlete.videoSizeKb || 0} KB).
            Video metadata is stored in the database; video files are previewed during the active browser session.
          </div>
        </div>
      `;
    }

    const skillsList = Array.isArray(athlete.skills) ? athlete.skills : [athlete.playingPosition];
    const activeCoachId = getActiveCoachId();
    const isShortlisted = isAthleteShortlistedByCoach(activeCoachId, athlete.id);

    athleteModalBody.innerHTML = `
      <div class="modal-hero">
        <div class="athlete-photo-placeholder" style="width:76px;height:76px;flex-shrink:0;">
          ${modalAvatar}
        </div>
        <div>
          <span class="sport-badge" style="position:static;display:inline-block;margin-bottom:6px;">
            ${athlete.primarySport}${athlete.secondarySport ? ` / ${athlete.secondarySport}` : ""} • ${athlete.playingPosition}
          </span>
          <h2 id="modalAthleteName" style="margin:0;font-size:1.35rem;">${athlete.fullName}</h2>
          <p style="margin:4px 0 0;color:#cbd5e1;font-size:0.86rem;">
            ID: ${athlete.id} • Age ${athlete.age} • ${athlete.gender} • ${athlete.location}
          </p>
        </div>
      </div>
      <div class="modal-body">
        <div class="modal-metrics">
          <div class="modal-metric-box">
            <span>Height / Weight</span>
            <strong>${athlete.height} / ${athlete.weight}</strong>
          </div>
          <div class="modal-metric-box">
            <span>Experience</span>
            <strong>${athlete.experienceYears} Years</strong>
          </div>
          <div class="modal-metric-box">
            <span>Level</span>
            <strong>${athlete.playingLevel}</strong>
          </div>
        </div>
        <div>
          <span class="meta-label">Personal Best &amp; Statistics</span>
          <p style="margin:0;font-size:0.88rem;color:#0f172a;font-weight:600;">${athlete.personalBest}</p>
        </div>
        <div>
          <span class="meta-label">Skills</span>
          <div class="skill-tags">
            ${skillsList.map((s) => `<span class="skill-tag">${s}</span>`).join("")}
          </div>
        </div>
        <div>
          <span class="meta-label">Achievements &amp; Awards</span>
          <div class="achievement-box">${athlete.achievements}</div>
        </div>
        <div>
          <span class="meta-label">Biography</span>
          <p style="margin:0;font-size:0.9rem;color:#334155;">${athlete.bio}</p>
        </div>
        ${videoBlock}
        <div class="card-action-row" style="margin-top:6px;flex-wrap:wrap;">
          <button id="modalShortlistBtn" class="btn ${isShortlisted ? "btn-shortlisted" : "btn-primary"} btn-sm" type="button">
            ${isShortlisted ? "Shortlisted &#10003;" : "Shortlist"}
          </button>
          <button id="modalSendInviteBtn" class="btn btn-accent btn-sm" type="button">Send Trial Invite</button>
          <button id="modalEditAthleteBtn" class="btn btn-secondary btn-sm" type="button">Edit Profile</button>
          <button id="modalDeleteAthleteBtn" class="btn btn-outline-danger btn-sm" type="button">Delete</button>
        </div>
      </div>
    `;

    athleteModal.hidden = false;

    const modalShortlistBtn = document.getElementById("modalShortlistBtn");
    modalShortlistBtn.addEventListener("click", async () => {
      const ok = await toggleShortlistAthlete(athlete.id, modalShortlistBtn);
      if (ok && !athleteModal.hidden) {
        openAthleteModal(athlete.id);
      }
    });
    document.getElementById("modalSendInviteBtn").addEventListener("click", () => {
      athleteModal.hidden = true;
      openTrialInviteForPair(athlete.id, activeCoachId);
    });
    document.getElementById("modalEditAthleteBtn").addEventListener("click", () => {
      athleteModal.hidden = true;
      startEditAthlete(athlete.id);
    });
    document.getElementById("modalDeleteAthleteBtn").addEventListener("click", () => {
      requestDeleteAthlete(athlete.id);
    });
  }

  function openCoachModal(coachId) {
    const coach = coaches.find((c) => c.id === coachId);
    if (!coach) return;

    const resolvedPhoto = getResolvedPhotoUrl(coach);
    const modalAvatar = resolvedPhoto
      ? `<img src="${resolvedPhoto}" alt="${coach.fullName}" class="athlete-photo-img" />`
      : `<span class="photo-initials" style="font-size:1.1rem;">${coach.initials || getInitials(coach.fullName)}</span>`;

    athleteModalBody.innerHTML = `
      <div class="modal-hero">
        <div class="athlete-photo-placeholder" style="width:76px;height:76px;flex-shrink:0;">
          ${modalAvatar}
        </div>
        <div>
          <span class="sport-badge" style="position:static;display:inline-block;margin-bottom:6px;">
            ${coach.primarySport}${coach.secondarySport ? ` / ${coach.secondarySport}` : ""} • ${coach.coachingLevel}
          </span>
          <h2 id="modalAthleteName" style="margin:0;font-size:1.35rem;">${coach.fullName}</h2>
          <p style="margin:4px 0 0;color:#cbd5e1;font-size:0.86rem;">
            Coach ID: ${coach.id} • ${coach.city}, ${coach.state}
          </p>
        </div>
      </div>
      <div class="modal-body">
        <div class="modal-metrics">
          <div class="modal-metric-box">
            <span>Experience</span>
            <strong>${coach.experienceYears} Years</strong>
          </div>
          <div class="modal-metric-box">
            <span>Coaching Level</span>
            <strong>${coach.coachingLevel}</strong>
          </div>
          <div class="modal-metric-box">
            <span>Age Group</span>
            <strong>${coach.preferredAgeGroup}</strong>
          </div>
        </div>
        <div>
          <span class="meta-label">Academy or Organization</span>
          <p style="margin:0;font-size:0.9rem;color:#0f172a;font-weight:600;">${coach.currentAcademy}</p>
        </div>
        <div>
          <span class="meta-label">Coaching Certifications</span>
          <p style="margin:0;font-size:0.88rem;color:#334155;">${coach.certification} (${coach.issuingOrg})</p>
        </div>
        <div>
          <span class="meta-label">Achievements</span>
          <div class="achievement-box">${coach.achievements}</div>
        </div>
        <div>
          <span class="meta-label">Professional Biography</span>
          <p style="margin:0;font-size:0.9rem;color:#334155;">${coach.bio}</p>
        </div>
        <div class="card-action-row" style="margin-top:6px;">
          <button id="modalViewShortlistBtn" class="btn btn-primary btn-sm" type="button">View Shortlist</button>
          <button id="modalEditCoachBtn" class="btn btn-secondary btn-sm" type="button">Edit Coach Profile</button>
          <button id="modalDeleteCoachBtn" class="btn btn-outline-danger btn-sm" type="button">Delete</button>
        </div>
      </div>
    `;

    athleteModal.hidden = false;

    document.getElementById("modalViewShortlistBtn").addEventListener("click", () => {
      athleteModal.hidden = true;
      if (shortlistCoachSelect) shortlistCoachSelect.value = coach.id;
      renderShortlistedAthletes();
      navigateTo("coach-directory");
      if (shortlistSection) shortlistSection.scrollIntoView({ behavior: "smooth" });
    });
    document.getElementById("modalEditCoachBtn").addEventListener("click", () => {
      athleteModal.hidden = true;
      startEditCoach(coach.id);
    });
    document.getElementById("modalDeleteCoachBtn").addEventListener("click", () => {
      requestDeleteCoach(coach.id);
    });
  }

  function openOpportunityModal(oppId) {
    const opp = SAMPLE_OPPORTUNITIES.find((o) => o.id === Number(oppId));
    if (!opp) return;
    const isApplied = appliedOpportunityIds.has(opp.id);

    athleteModalBody.innerHTML = `
      <div class="modal-hero">
        <div>
          <span class="sport-badge" style="position:static;display:inline-block;margin-bottom:6px;">${opp.category} • ${opp.sport}</span>
          <h2 id="modalAthleteName" style="margin:0;font-size:1.3rem;">${opp.title}</h2>
          <p style="margin:4px 0 0;color:#cbd5e1;font-size:0.86rem;">${opp.org}</p>
        </div>
      </div>
      <div class="modal-body">
        <div class="modal-metrics">
          <div class="modal-metric-box">
            <span>Sport</span>
            <strong>${opp.sport}</strong>
          </div>
          <div class="modal-metric-box">
            <span>Event Date</span>
            <strong>${opp.eventDate}</strong>
          </div>
          <div class="modal-metric-box">
            <span>Location</span>
            <strong>${opp.location}</strong>
          </div>
        </div>
        <div>
          <span class="meta-label">Eligibility</span>
          <p style="margin:0;font-size:0.9rem;color:#0f172a;font-weight:600;">${opp.eligibility}</p>
        </div>
        <div>
          <span class="meta-label">Description</span>
          <p style="margin:0;font-size:0.9rem;color:#334155;">${opp.desc}</p>
        </div>
        <div class="prototype-media-note">
          Simulated Academic Prototype: Applications submitted here demonstrate UI workflow only and are not sent to an external academy server.
        </div>
        <div class="card-action-row">
          <button id="modalApplyOppBtn" class="btn ${isApplied ? "btn-shortlisted" : "btn-primary"}" style="flex:1;" type="button">
            ${isApplied ? "Application Submitted (Simulated) ✓" : "Apply Now (Simulated)"}
          </button>
          <button id="modalCloseOppBtn" class="btn btn-secondary" type="button">Close</button>
        </div>
      </div>
    `;

    athleteModal.hidden = false;

    document.getElementById("modalApplyOppBtn").addEventListener("click", () => {
      appliedOpportunityIds.add(opp.id);
      renderOpportunities();
      showToast(`Simulated application recorded for "${opp.title}".`);
      openOpportunityModal(opp.id);
    });
    document.getElementById("modalCloseOppBtn").addEventListener("click", () => {
      athleteModal.hidden = true;
    });
  }

  // ========================================================================
  // 10. Delete Confirmation Flow (Maintains Shortlist & Invite Consistency)
  // ========================================================================

  function openConfirmDelete(title, message, onConfirm) {
    confirmModalTitle.textContent = title;
    confirmModalMessage.textContent = message;
    pendingDeleteAction = onConfirm;
    confirmModal.hidden = false;
  }

  function closeConfirmDelete() {
    confirmModal.hidden = true;
    pendingDeleteAction = null;
  }

  function requestDeleteAthlete(athleteId) {
    const athlete = athletes.find((a) => a.id === athleteId);
    if (!athlete) return;

    openConfirmDelete(
      "Delete Athlete Profile",
      `Are you sure you want to delete ${athlete.fullName} (${athlete.id})? This also removes them from shortlists and trial invitations.`,
      async () => {
        await apiRequest(`/api/athletes/${encodeURIComponent(athleteId)}`, {
          method: "DELETE",
        });

        delete sessionPhotoUrls[athleteId];
        if (sessionVideoUrls[athleteId]) {
          URL.revokeObjectURL(sessionVideoUrls[athleteId]);
          delete sessionVideoUrls[athleteId];
        }

        if (editingAthleteId === athleteId) {
          exitAthleteEditMode();
        }
        athleteModal.hidden = true;
        await loadAllDataFromBackend({ showLoader: false });
        showToast(`Deleted athlete profile ${athlete.fullName} (${athlete.id}).`);
      }
    );
  }

  function requestDeleteCoach(coachId) {
    const coach = coaches.find((c) => c.id === coachId);
    if (!coach) return;

    openConfirmDelete(
      "Delete Coach Profile",
      `Are you sure you want to delete ${coach.fullName} (${coach.id})? This also removes their shortlists and trial invitations.`,
      async () => {
        await apiRequest(`/api/coaches/${encodeURIComponent(coachId)}`, {
          method: "DELETE",
        });

        delete sessionPhotoUrls[coachId];

        if (editingCoachId === coachId) {
          exitCoachEditMode();
        }
        athleteModal.hidden = true;
        await loadAllDataFromBackend({ showLoader: false });
        showToast(`Deleted coach profile ${coach.fullName} (${coach.id}).`);
      }
    );
  }

  // ========================================================================
  // 11. Media Validation & Preview Handlers
  // ========================================================================

  function resetAthletePreviews() {
    pendingAthPhotoUrl = "";
    pendingAthPhotoSessionOnly = false;
    athPhotoPreviewWrap.innerHTML = "<span>Photo</span>";

    if (pendingAthVideoUrl && !Object.values(sessionVideoUrls).includes(pendingAthVideoUrl)) {
      URL.revokeObjectURL(pendingAthVideoUrl);
    }
    pendingAthVideoUrl = "";
    pendingAthVideoName = "";
    pendingAthVideoSizeKb = 0;

    athVideoPreview.removeAttribute("src");
    athVideoPreview.load();
    athVideoPreviewContainer.hidden = true;
    athVideoFileName.textContent = "";
    athAgeInput.value = "";
  }

  function resetCoachPreviews() {
    pendingCoachPhotoUrl = "";
    pendingCoachPhotoSessionOnly = false;
    coachPhotoPreviewWrap.innerHTML = "<span>Photo</span>";
    pendingCoachDocName = "";
    coachDocMeta.textContent = "Accepted formats: PDF, DOC, DOCX, JPG, PNG (max 5 MB; metadata saved to the SQLite database).";
  }

  function handleImageSelection(fileInput, errorId, previewWrap, onReady) {
    setFieldError(fileInput, errorId, "");
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      onReady("", false);
      previewWrap.innerHTML = "<span>Photo</span>";
      return;
    }

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setFieldError(fileInput, errorId, "Unsupported image format. Please choose JPG, PNG, WEBP, or GIF.");
      fileInput.value = "";
      onReady("", false);
      previewWrap.innerHTML = "<span>Photo</span>";
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setFieldError(fileInput, errorId, "Image exceeds 2 MB limit. Please select a smaller image file.");
      fileInput.value = "";
      onReady("", false);
      previewWrap.innerHTML = "<span>Photo</span>";
      return;
    }

    previewWrap.classList.add("is-loading");
    previewWrap.innerHTML = `<span class="loading-spinner" aria-label="Loading image"></span>`;

    const reader = new FileReader();
    reader.onload = function (event) {
      previewWrap.classList.remove("is-loading");
      const dataUrl = String(event.target.result || "");
      previewWrap.innerHTML = `<img src="${dataUrl}" alt="Uploaded preview" />`;
      onReady(dataUrl, false);
    };
    reader.onerror = function () {
      previewWrap.classList.remove("is-loading");
      previewWrap.innerHTML = "<span>Photo</span>";
      showToast("Could not read the selected image file.", "error");
    };
    reader.readAsDataURL(file);
  }

  // ========================================================================
  // 12. Edit Mode Setup & Exit Helpers
  // ========================================================================

  function exitAthleteEditMode() {
    editingAthleteId = null;
    athleteFormHeading.textContent = "Athlete Registration";
    athleteFormSubheading.innerHTML =
      'Complete your personal, sports, and performance details to create an athlete profile. Fields marked with <span class="req-mark">*</span> are required.';
    athleteEditBadge.hidden = true;
    athleteSubmitBtn.textContent = "Register Athlete";
  }

  function exitCoachEditMode() {
    editingCoachId = null;
    coachFormHeading.textContent = "Coach Registration";
    coachFormSubheading.innerHTML =
      'Register as a certified coach, scout, or academy mentor. Fields marked with <span class="req-mark">*</span> are required.';
    coachEditBadge.hidden = true;
    coachSubmitBtn.textContent = "Register Coach";
  }

  function startEditAthlete(athleteId) {
    const athlete = athletes.find((a) => a.id === athleteId);
    if (!athlete) return;

    editingAthleteId = athlete.id;
    clearFormErrors(athleteRegForm);
    athleteSuccessBanner.hidden = true;

    athleteFormHeading.textContent = "Edit Athlete Profile";
    athleteFormSubheading.textContent = "Modify athlete details below and click Save Changes to update the database.";
    athleteEditBadge.textContent = `Editing ${athlete.id}`;
    athleteEditBadge.hidden = false;
    athleteSubmitBtn.textContent = "Save Changes";

    document.getElementById("athName").value = athlete.fullName || "";
    document.getElementById("athDob").value = athlete.dob || "";
    document.getElementById("athAge").value = athlete.age != null ? String(athlete.age) : "";
    document.getElementById("athGender").value = athlete.gender || "";
    document.getElementById("athEmail").value = athlete.email || "";
    document.getElementById("athMobile").value = athlete.mobile || "";
    document.getElementById("athCity").value = athlete.city || "";
    document.getElementById("athState").value = athlete.state || "";
    document.getElementById("athPrimarySport").value = athlete.primarySport || "";
    document.getElementById("athSecondarySport").value = athlete.secondarySport || "";
    document.getElementById("athPosition").value = athlete.playingPosition || "";
    document.getElementById("athExperience").value = athlete.experienceYears != null ? String(athlete.experienceYears) : "";
    document.getElementById("athLevel").value = athlete.playingLevel || "";
    document.getElementById("athAcademy").value = athlete.academy === "Independent Athlete" ? "" : (athlete.academy || "");
    document.getElementById("athHeight").value = athlete.height || "";
    document.getElementById("athWeight").value = athlete.weight || "";
    document.getElementById("athPersonalBest").value = athlete.personalBest || "";
    document.getElementById("athAchievements").value = athlete.achievements || "";
    document.getElementById("athBio").value = athlete.bio || "";

    const existingPhoto = getResolvedPhotoUrl(athlete);
    pendingAthPhotoUrl = existingPhoto;
    pendingAthPhotoSessionOnly = Boolean(sessionPhotoUrls[athlete.id]);
    athPhotoPreviewWrap.innerHTML = existingPhoto
      ? `<img src="${existingPhoto}" alt="${athlete.fullName}" />`
      : "<span>Photo</span>";

    const existingVideo = sessionVideoUrls[athlete.id] || "";
    pendingAthVideoUrl = existingVideo;
    pendingAthVideoName = athlete.videoName || "";
    pendingAthVideoSizeKb = athlete.videoSizeKb || 0;
    if (existingVideo) {
      athVideoPreview.src = existingVideo;
      athVideoFileName.textContent = pendingAthVideoName || "Selected highlight clip";
      athVideoPreviewContainer.hidden = false;
    } else {
      athVideoPreview.removeAttribute("src");
      athVideoPreview.load();
      athVideoPreviewContainer.hidden = true;
      athVideoFileName.textContent = "";
    }

    navigateTo("athlete-registration");
  }

  function startEditCoach(coachId) {
    const coach = coaches.find((c) => c.id === coachId);
    if (!coach) return;

    editingCoachId = coach.id;
    clearFormErrors(coachRegForm);
    coachSuccessBanner.hidden = true;

    coachFormHeading.textContent = "Edit Coach Profile";
    coachFormSubheading.textContent = "Modify coach details below and click Save Changes to update the database.";
    coachEditBadge.textContent = `Editing ${coach.id}`;
    coachEditBadge.hidden = false;
    coachSubmitBtn.textContent = "Save Changes";

    document.getElementById("coachName").value = coach.fullName || "";
    document.getElementById("coachDob").value = coach.dob || "";
    document.getElementById("coachGender").value = coach.gender || "";
    document.getElementById("coachEmail").value = coach.email || "";
    document.getElementById("coachMobile").value = coach.mobile || "";
    document.getElementById("coachCity").value = coach.city || "";
    document.getElementById("coachState").value = coach.state || "";
    document.getElementById("coachPrimarySport").value = coach.primarySport || "";
    document.getElementById("coachSecondarySport").value = coach.secondarySport || "";
    document.getElementById("coachExp").value = coach.experienceYears != null ? String(coach.experienceYears) : "";
    document.getElementById("coachLevel").value = coach.coachingLevel || "";
    document.getElementById("coachCert").value = coach.certification || "";
    document.getElementById("coachCertOrg").value = coach.issuingOrg || "";
    document.getElementById("coachOrg").value = coach.currentAcademy || "";
    document.getElementById("coachPrevExp").value = coach.previousExperience || "";
    document.getElementById("coachBio").value = coach.bio || "";
    document.getElementById("coachAgeGroup").value = coach.preferredAgeGroup || "";
    document.getElementById("coachPrefLocation").value = coach.preferredLocation || "";
    document.getElementById("coachAchievements").value = coach.achievements || "";

    const existingPhoto = getResolvedPhotoUrl(coach);
    pendingCoachPhotoUrl = existingPhoto;
    pendingCoachPhotoSessionOnly = Boolean(sessionPhotoUrls[coach.id]);
    coachPhotoPreviewWrap.innerHTML = existingPhoto
      ? `<img src="${existingPhoto}" alt="${coach.fullName}" />`
      : "<span>Photo</span>";

    pendingCoachDocName = coach.documentName && coach.documentName !== "Not attached" ? coach.documentName : "";
    coachDocMeta.textContent = pendingCoachDocName
      ? `Current file on record: ${pendingCoachDocName}`
      : "Accepted formats: PDF, DOC, DOCX, JPG, PNG (max 5 MB; metadata saved to the SQLite database).";

    navigateTo("coach-registration");
  }

  // ========================================================================
  // 13. Athlete & Coach Registration Form Submission
  // ========================================================================

  async function handleAthleteRegistrationSubmit(event) {
    event.preventDefault();
    if (isSubmittingAthlete) return;

    clearFormErrors(athleteRegForm);
    athleteSuccessBanner.hidden = true;

    const fields = {
      name: document.getElementById("athName"),
      dob: document.getElementById("athDob"),
      age: document.getElementById("athAge"),
      gender: document.getElementById("athGender"),
      email: document.getElementById("athEmail"),
      mobile: document.getElementById("athMobile"),
      city: document.getElementById("athCity"),
      state: document.getElementById("athState"),
      primarySport: document.getElementById("athPrimarySport"),
      secondarySport: document.getElementById("athSecondarySport"),
      position: document.getElementById("athPosition"),
      experience: document.getElementById("athExperience"),
      level: document.getElementById("athLevel"),
      academy: document.getElementById("athAcademy"),
      height: document.getElementById("athHeight"),
      weight: document.getElementById("athWeight"),
      personalBest: document.getElementById("athPersonalBest"),
      achievements: document.getElementById("athAchievements"),
      bio: document.getElementById("athBio"),
    };

    let firstInvalidEl = null;
    function fail(el, errId, msg) {
      setFieldError(el, errId, msg);
      if (!firstInvalidEl) firstInvalidEl = el;
    }

    const calculatedAge = validatePersonalInfo({
      fields,
      errPrefix: "ath",
      minAge: 5,
      maxAge: 60,
      excludeId: editingAthleteId,
      roleLabel: "athlete",
      fail,
    });
    const emailVal = fields.email.value.trim();

    if (!fields.primarySport.value) {
      fail(fields.primarySport, "err-athPrimarySport", "Please select a primary sport.");
    }

    if (!fields.position.value.trim()) {
      fail(fields.position, "err-athPosition", "Playing position is required.");
    }

    const expNum = Number(fields.experience.value);
    if (fields.experience.value === "" || Number.isNaN(expNum) || expNum < 0 || expNum > 40) {
      fail(fields.experience, "err-athExperience", "Enter valid experience in years (0–40).");
    }

    if (!fields.level.value) {
      fail(fields.level, "err-athLevel", "Please select preferred playing level.");
    }

    if (!fields.height.value.trim()) {
      fail(fields.height, "err-athHeight", "Height is required.");
    }

    if (!fields.weight.value.trim()) {
      fail(fields.weight, "err-athWeight", "Weight is required.");
    }

    if (!fields.personalBest.value.trim()) {
      fail(fields.personalBest, "err-athPersonalBest", "Please enter personal best or performance stats.");
    }

    if (!fields.achievements.value.trim()) {
      fail(fields.achievements, "err-athAchievements", "Please list achievements and awards.");
    }

    if (!fields.bio.value.trim() || fields.bio.value.trim().length < 10) {
      fail(fields.bio, "err-athBio", "Please write a short biography (at least 10 characters).");
    }

    if (firstInvalidEl) {
      firstInvalidEl.focus();
      showToast("Please fix the highlighted validation errors before submitting.", "error");
      return;
    }

    const isEditing = Boolean(editingAthleteId);
    const athletePayload = {
      fullName: fields.name.value.trim(),
      initials: getInitials(fields.name.value),
      dob: fields.dob.value,
      age: Number(calculatedAge),
      gender: fields.gender.value,
      email: emailVal,
      mobile: fields.mobile.value.trim(),
      city: fields.city.value.trim(),
      state: fields.state.value.trim(),
      location: `${fields.city.value.trim()}, ${fields.state.value.trim()}`,
      primarySport: fields.primarySport.value,
      secondarySport: fields.secondarySport.value,
      playingPosition: fields.position.value.trim(),
      experienceYears: expNum,
      playingLevel: fields.level.value,
      academy: fields.academy.value.trim() || "Independent Athlete",
      height: fields.height.value.trim(),
      weight: fields.weight.value.trim(),
      personalBest: fields.personalBest.value.trim(),
      skills: [
        fields.position.value.trim(),
        fields.level.value,
        fields.personalBest.value.trim().slice(0, 26),
      ],
      achievements: fields.achievements.value.trim(),
      bio: fields.bio.value.trim(),
      photoUrl: pendingAthPhotoSessionOnly ? "" : pendingAthPhotoUrl,
      videoName: pendingAthVideoName,
      videoSizeKb: pendingAthVideoSizeKb,
      rating: isEditing ? "Updated Profile" : "New Talent",
      featured: true,
    };

    isSubmittingAthlete = true;
    athleteSubmitBtn.disabled = true;
    athleteSubmitBtn.textContent = isEditing ? "Saving Changes..." : "Registering...";

    try {
      const savedAthlete = isEditing
        ? await apiRequest(`/api/athletes/${encodeURIComponent(editingAthleteId)}`, {
            method: "PUT",
            body: JSON.stringify(athletePayload),
          })
        : await apiRequest("/api/athletes", {
            method: "POST",
            body: JSON.stringify(athletePayload),
          });

      if (pendingAthPhotoSessionOnly && pendingAthPhotoUrl) {
        sessionPhotoUrls[savedAthlete.id] = pendingAthPhotoUrl;
      } else {
        delete sessionPhotoUrls[savedAthlete.id];
      }

      if (pendingAthVideoUrl) {
        sessionVideoUrls[savedAthlete.id] = pendingAthVideoUrl;
      }

      const refreshedAthletes = await apiRequest("/api/athletes");
      athletes = Array.isArray(refreshedAthletes) ? refreshedAthletes : [];
      refreshAllViews();

      athleteSuccessText.textContent = isEditing
        ? `${savedAthlete.fullName} (${savedAthlete.id}) has been updated in the SQLite database.`
        : `${savedAthlete.fullName} has been registered with Unique ID ${savedAthlete.id} and saved to the SQLite database.`;
      athleteSuccessBanner.hidden = false;
      showToast(isEditing ? `Updated athlete ${savedAthlete.id}!` : `Athlete registered! ID: ${savedAthlete.id}`);

      exitAthleteEditMode();
      athleteRegForm.reset();
      resetAthletePreviews();
      athleteSuccessBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (error) {
      if (error.details) {
        const athErrorMap = {
          fullName: [fields.name, "err-athName"],
          dob: [fields.dob, "err-athDob"],
          gender: [fields.gender, "err-athGender"],
          email: [fields.email, "err-athEmail"],
          mobile: [fields.mobile, "err-athMobile"],
          city: [fields.city, "err-athCity"],
          state: [fields.state, "err-athState"],
          primarySport: [fields.primarySport, "err-athPrimarySport"],
          playingPosition: [fields.position, "err-athPosition"],
          experienceYears: [fields.experience, "err-athExperience"],
          playingLevel: [fields.level, "err-athLevel"],
          height: [fields.height, "err-athHeight"],
          weight: [fields.weight, "err-athWeight"],
          personalBest: [fields.personalBest, "err-athPersonalBest"],
          achievements: [fields.achievements, "err-athAchievements"],
          bio: [fields.bio, "err-athBio"],
        };
        Object.entries(error.details).forEach(([fieldKey, msg]) => {
          if (athErrorMap[fieldKey]) {
            setFieldError(athErrorMap[fieldKey][0], athErrorMap[fieldKey][1], msg);
          }
        });
      }
      showToast(error.message, "error");
    } finally {
      isSubmittingAthlete = false;
      athleteSubmitBtn.disabled = false;
      athleteSubmitBtn.textContent = editingAthleteId ? "Save Changes" : "Register Athlete";
    }
  }

  async function handleCoachRegistrationSubmit(event) {
    event.preventDefault();
    if (isSubmittingCoach) return;

    clearFormErrors(coachRegForm);
    coachSuccessBanner.hidden = true;

    const fields = {
      name: document.getElementById("coachName"),
      dob: document.getElementById("coachDob"),
      gender: document.getElementById("coachGender"),
      email: document.getElementById("coachEmail"),
      mobile: document.getElementById("coachMobile"),
      city: document.getElementById("coachCity"),
      state: document.getElementById("coachState"),
      primarySport: document.getElementById("coachPrimarySport"),
      secondarySport: document.getElementById("coachSecondarySport"),
      experience: document.getElementById("coachExp"),
      level: document.getElementById("coachLevel"),
      cert: document.getElementById("coachCert"),
      certOrg: document.getElementById("coachCertOrg"),
      org: document.getElementById("coachOrg"),
      prevExp: document.getElementById("coachPrevExp"),
      bio: document.getElementById("coachBio"),
      ageGroup: document.getElementById("coachAgeGroup"),
      prefLocation: document.getElementById("coachPrefLocation"),
      achievements: document.getElementById("coachAchievements"),
    };

    let firstInvalidEl = null;
    function fail(el, errId, msg) {
      setFieldError(el, errId, msg);
      if (!firstInvalidEl) firstInvalidEl = el;
    }

    validatePersonalInfo({
      fields,
      errPrefix: "coach",
      minAge: 18,
      maxAge: 85,
      excludeId: editingCoachId,
      roleLabel: "coach",
      fail,
    });
    const emailVal = fields.email.value.trim();

    if (!fields.primarySport.value) {
      fail(fields.primarySport, "err-coachPrimarySport", "Please select primary sport specialization.");
    }

    const expNum = Number(fields.experience.value);
    if (fields.experience.value === "" || Number.isNaN(expNum) || expNum < 0 || expNum > 60) {
      fail(fields.experience, "err-coachExp", "Enter valid coaching experience in years (0–60).");
    }

    if (!fields.level.value) {
      fail(fields.level, "err-coachLevel", "Please select coaching level.");
    }

    if (!fields.cert.value.trim()) {
      fail(fields.cert, "err-coachCert", "Coaching certification is required.");
    }

    if (!fields.certOrg.value.trim()) {
      fail(fields.certOrg, "err-coachCertOrg", "Certification issuing organization is required.");
    }

    if (!fields.org.value.trim()) {
      fail(fields.org, "err-coachOrg", "Current academy, club, or organization is required.");
    }

    if (!fields.prevExp.value.trim()) {
      fail(fields.prevExp, "err-coachPrevExp", "Please describe previous coaching experience.");
    }

    if (!fields.bio.value.trim() || fields.bio.value.trim().length < 10) {
      fail(fields.bio, "err-coachBio", "Please enter a short professional biography (at least 10 characters).");
    }

    if (!fields.ageGroup.value) {
      fail(fields.ageGroup, "err-coachAgeGroup", "Please select preferred athlete age group.");
    }

    if (!fields.prefLocation.value.trim()) {
      fail(fields.prefLocation, "err-coachPrefLocation", "Preferred coaching location is required.");
    }

    if (!fields.achievements.value.trim()) {
      fail(fields.achievements, "err-coachAchievements", "Please list coaching achievements.");
    }

    if (firstInvalidEl) {
      firstInvalidEl.focus();
      showToast("Please fix the highlighted validation errors before submitting.", "error");
      return;
    }

    const isEditing = Boolean(editingCoachId);
    const coachPayload = {
      fullName: fields.name.value.trim(),
      initials: getInitials(fields.name.value),
      dob: fields.dob.value,
      gender: fields.gender.value,
      email: emailVal,
      mobile: fields.mobile.value.trim(),
      city: fields.city.value.trim(),
      state: fields.state.value.trim(),
      primarySport: fields.primarySport.value,
      secondarySport: fields.secondarySport.value,
      experienceYears: expNum,
      certification: fields.cert.value.trim(),
      issuingOrg: fields.certOrg.value.trim(),
      currentAcademy: fields.org.value.trim(),
      previousExperience: fields.prevExp.value.trim(),
      coachingLevel: fields.level.value,
      bio: fields.bio.value.trim(),
      preferredAgeGroup: fields.ageGroup.value,
      preferredLocation: fields.prefLocation.value.trim(),
      achievements: fields.achievements.value.trim(),
      documentName: pendingCoachDocName || "Not attached",
      photoUrl: pendingCoachPhotoSessionOnly ? "" : pendingCoachPhotoUrl,
    };

    isSubmittingCoach = true;
    coachSubmitBtn.disabled = true;
    coachSubmitBtn.textContent = isEditing ? "Saving Changes..." : "Registering...";

    try {
      const savedCoach = isEditing
        ? await apiRequest(`/api/coaches/${encodeURIComponent(editingCoachId)}`, {
            method: "PUT",
            body: JSON.stringify(coachPayload),
          })
        : await apiRequest("/api/coaches", {
            method: "POST",
            body: JSON.stringify(coachPayload),
          });

      if (pendingCoachPhotoSessionOnly && pendingCoachPhotoUrl) {
        sessionPhotoUrls[savedCoach.id] = pendingCoachPhotoUrl;
      } else {
        delete sessionPhotoUrls[savedCoach.id];
      }

      const refreshedCoaches = await apiRequest("/api/coaches");
      coaches = Array.isArray(refreshedCoaches) ? refreshedCoaches : [];
      refreshAllViews();

      coachSuccessText.textContent = isEditing
        ? `${savedCoach.fullName} (${savedCoach.id}) has been updated in the SQLite database.`
        : `${savedCoach.fullName} has been registered with Unique ID ${savedCoach.id} and saved to the SQLite database.`;
      coachSuccessBanner.hidden = false;
      showToast(isEditing ? `Updated coach ${savedCoach.id}!` : `Coach registered! ID: ${savedCoach.id}`);

      exitCoachEditMode();
      coachRegForm.reset();
      resetCoachPreviews();
      coachSuccessBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (error) {
      if (error.details) {
        const coachErrorMap = {
          fullName: [fields.name, "err-coachName"],
          dob: [fields.dob, "err-coachDob"],
          gender: [fields.gender, "err-coachGender"],
          email: [fields.email, "err-coachEmail"],
          mobile: [fields.mobile, "err-coachMobile"],
          city: [fields.city, "err-coachCity"],
          state: [fields.state, "err-coachState"],
          primarySport: [fields.primarySport, "err-coachPrimarySport"],
          experienceYears: [fields.experience, "err-coachExp"],
          coachingLevel: [fields.level, "err-coachLevel"],
          certification: [fields.cert, "err-coachCert"],
          issuingOrg: [fields.certOrg, "err-coachCertOrg"],
          currentAcademy: [fields.org, "err-coachOrg"],
          previousExperience: [fields.prevExp, "err-coachPrevExp"],
          bio: [fields.bio, "err-coachBio"],
          preferredAgeGroup: [fields.ageGroup, "err-coachAgeGroup"],
          preferredLocation: [fields.prefLocation, "err-coachPrefLocation"],
          achievements: [fields.achievements, "err-coachAchievements"],
        };
        Object.entries(error.details).forEach(([fieldKey, msg]) => {
          if (coachErrorMap[fieldKey]) {
            setFieldError(coachErrorMap[fieldKey][0], coachErrorMap[fieldKey][1], msg);
          }
        });
      }
      showToast(error.message, "error");
    } finally {
      isSubmittingCoach = false;
      coachSubmitBtn.disabled = false;
      coachSubmitBtn.textContent = editingCoachId ? "Save Changes" : "Register Coach";
    }
  }

  // ========================================================================
  // 14. Event Listeners Initialization
  // ========================================================================

  function initEventListeners() {
    document.addEventListener("click", (e) => {
      const navTarget = e.target.closest("[data-view], [data-nav]");
      if (navTarget) {
        e.preventDefault();
        const targetView = navTarget.dataset.view || navTarget.dataset.nav;
        navigateTo(targetView);
        return;
      }

      const sportCard = e.target.closest("[data-sport-filter]");
      if (sportCard) {
        const chosenSport = sportCard.dataset.sportFilter;
        discoverSport.value = chosenSport;
        discoverSearch.value = "";
        discoverAge.value = "All";
        if (discoverGender) discoverGender.value = "All";
        if (discoverState) discoverState.value = "All";
        if (discoverCity) discoverCity.value = "";
        if (discoverExperience) discoverExperience.value = "All";
        if (discoverLevel) discoverLevel.value = "All";
        renderDiscoverAthletes();
        navigateTo("discover-athletes");
        showToast(`Showing ${chosenSport} athletes in Discover Athletes.`);
        return;
      }

      const viewAthleteBtn = e.target.closest(".view-profile-btn");
      if (viewAthleteBtn) {
        openAthleteModal(viewAthleteBtn.dataset.athleteId);
        return;
      }

      const shortlistBtn = e.target.closest("[data-shortlist-athlete]");
      if (shortlistBtn) {
        toggleShortlistAthlete(shortlistBtn.dataset.shortlistAthlete, shortlistBtn);
        return;
      }

      const removeShortlistBtn = e.target.closest("[data-remove-shortlist-athlete]");
      if (removeShortlistBtn) {
        removeFromShortlist(
          removeShortlistBtn.dataset.removeShortlistCoach,
          removeShortlistBtn.dataset.removeShortlistAthlete,
          removeShortlistBtn
        );
        return;
      }

      const inviteShortcutBtn = e.target.closest("[data-invite-athlete]");
      if (inviteShortcutBtn) {
        openTrialInviteForPair(
          inviteShortcutBtn.dataset.inviteAthlete,
          inviteShortcutBtn.dataset.inviteCoach
        );
        return;
      }

      const editAthleteBtn = e.target.closest("[data-edit-athlete]");
      if (editAthleteBtn) {
        startEditAthlete(editAthleteBtn.dataset.editAthlete);
        return;
      }

      const deleteAthleteBtn = e.target.closest("[data-delete-athlete]");
      if (deleteAthleteBtn) {
        requestDeleteAthlete(deleteAthleteBtn.dataset.deleteAthlete);
        return;
      }

      const viewCoachBtn = e.target.closest("[data-coach-id]");
      if (viewCoachBtn) {
        openCoachModal(viewCoachBtn.dataset.coachId);
        return;
      }

      const editCoachBtn = e.target.closest("[data-edit-coach]");
      if (editCoachBtn) {
        startEditCoach(editCoachBtn.dataset.editCoach);
        return;
      }

      const deleteCoachBtn = e.target.closest("[data-delete-coach]");
      if (deleteCoachBtn) {
        requestDeleteCoach(deleteCoachBtn.dataset.deleteCoach);
        return;
      }

      const profileChip = e.target.closest("[data-profile-sport]");
      if (profileChip) {
        activeProfileSport = profileChip.dataset.profileSport;
        renderProfileTabs();
        renderAllProfiles();
        return;
      }

      const oppChip = e.target.closest("[data-opp-category]");
      if (oppChip) {
        activeOppCategory = oppChip.dataset.oppCategory;
        renderOpportunityTabs();
        renderOpportunities();
        return;
      }

      const oppBtn = e.target.closest("[data-opp-id]");
      if (oppBtn) {
        openOpportunityModal(oppBtn.dataset.oppId);
        return;
      }

      const acceptInviteBtn = e.target.closest("[data-accept-invite]");
      if (acceptInviteBtn) {
        updateInvitationStatus(acceptInviteBtn.dataset.acceptInvite, "Accepted", acceptInviteBtn);
        return;
      }

      const rejectInviteBtn = e.target.closest("[data-reject-invite]");
      if (rejectInviteBtn) {
        updateInvitationStatus(rejectInviteBtn.dataset.rejectInvite, "Rejected", rejectInviteBtn);
        return;
      }

      if (!e.target.closest(".notification-wrapper")) {
        notificationDropdown.hidden = true;
        notificationBtn.setAttribute("aria-expanded", "false");
      }
    });

    if (retryApiBtn) {
      retryApiBtn.addEventListener("click", () => {
        loadAllDataFromBackend({ showLoader: true, silentSuccess: false });
      });
    }

    sidebarToggle.addEventListener("click", openMobileSidebar);
    sidebarClose.addEventListener("click", closeMobileSidebar);
    sidebarOverlay.addEventListener("click", closeMobileSidebar);

    notificationBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = notificationDropdown.hidden;
      notificationDropdown.hidden = !willOpen;
      notificationBtn.setAttribute("aria-expanded", String(willOpen));
    });

    clearNotificationsBtn.addEventListener("click", () => {
      document.querySelectorAll(".notification-item.unread").forEach((item) => {
        item.classList.remove("unread");
      });
      notificationCount.textContent = "0";
      notificationCount.style.display = "none";
      showToast("All notifications marked as read.");
    });

    // Discover Athletes Search & Multi-Filters
    [discoverSearch, discoverCity].forEach((el) => {
      if (el) el.addEventListener("input", renderDiscoverAthletes);
    });
    [discoverSport, discoverAge, discoverGender, discoverState, discoverExperience, discoverLevel].forEach((el) => {
      if (el) el.addEventListener("change", renderDiscoverAthletes);
    });

    resetDiscoverBtn.addEventListener("click", () => {
      discoverSearch.value = "";
      discoverSport.value = "All";
      discoverAge.value = "All";
      if (discoverGender) discoverGender.value = "All";
      if (discoverState) discoverState.value = "All";
      if (discoverCity) discoverCity.value = "";
      if (discoverExperience) discoverExperience.value = "All";
      if (discoverLevel) discoverLevel.value = "All";
      renderDiscoverAthletes();
    });

    // Active Coach Selector & Shortlist Shortcut
    if (activeCoachSelect) {
      activeCoachSelect.addEventListener("change", () => {
        updateActiveShortlistCounter();
        renderDiscoverAthletes();
      });
    }

    if (viewShortlistBtn) {
      viewShortlistBtn.addEventListener("click", () => {
        const activeId = getActiveCoachId();
        if (shortlistCoachSelect && activeId) {
          shortlistCoachSelect.value = activeId;
        }
        renderShortlistedAthletes();
        navigateTo("coach-directory");
        if (shortlistSection) {
          shortlistSection.scrollIntoView({ behavior: "smooth" });
        }
      });
    }

    // Coach Directory Search & Filters
    [coachSearch, coachFilterLocation].forEach((el) => {
      if (el) el.addEventListener("input", renderCoachDirectoryPage);
    });
    [coachFilterSport, coachFilterExp, coachFilterLevel].forEach((el) => {
      if (el) el.addEventListener("change", renderCoachDirectoryPage);
    });
    if (resetCoachFilterBtn) {
      resetCoachFilterBtn.addEventListener("click", () => {
        coachSearch.value = "";
        coachFilterSport.value = "All";
        coachFilterLocation.value = "";
        coachFilterExp.value = "All";
        coachFilterLevel.value = "All";
        renderCoachDirectoryPage();
      });
    }

    if (shortlistCoachSelect) {
      shortlistCoachSelect.addEventListener("change", renderShortlistedAthletes);
    }

    // Opportunities & Trial Invitations Listeners
    if (athleteInviteFilter) {
      athleteInviteFilter.addEventListener("change", renderTrialInvitations);
    }
    if (inviteStatusFilter) {
      inviteStatusFilter.addEventListener("change", renderTrialInvitations);
    }
    if (inviteAthleteSelect) {
      inviteAthleteSelect.addEventListener("change", () => {
        const ath = athletes.find((a) => a.id === inviteAthleteSelect.value);
        if (ath && inviteSport && !inviteSport.value) {
          inviteSport.value = ath.primarySport || "";
        }
      });
    }
    if (trialInviteForm) {
      trialInviteForm.addEventListener("submit", handleTrialInviteSubmit);
      trialInviteForm.addEventListener("reset", () => clearFormErrors(trialInviteForm));
    }

    // Auto-calculate Athlete Age from Date of Birth
    function syncAthleteAge() {
      const age = calculateAgeFromDob(athDobInput.value);
      athAgeInput.value = age !== "" && age >= 0 ? String(age) : "";
    }
    athDobInput.addEventListener("change", syncAthleteAge);
    athDobInput.addEventListener("input", syncAthleteAge);

    // Athlete Photo & Video Validation & Preview
    athPhotoInput.addEventListener("change", () => {
      handleImageSelection(athPhotoInput, "err-athPhoto", athPhotoPreviewWrap, (url, isSessionOnly) => {
        pendingAthPhotoUrl = url;
        pendingAthPhotoSessionOnly = isSessionOnly;
      });
    });

    athVideoInput.addEventListener("change", () => {
      setFieldError(athVideoInput, "err-athVideo", "");
      const file = athVideoInput.files && athVideoInput.files[0];
      if (!file) {
        if (pendingAthVideoUrl && !Object.values(sessionVideoUrls).includes(pendingAthVideoUrl)) {
          URL.revokeObjectURL(pendingAthVideoUrl);
        }
        pendingAthVideoUrl = "";
        pendingAthVideoName = "";
        pendingAthVideoSizeKb = 0;
        athVideoPreviewContainer.hidden = true;
        return;
      }

      if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
        setFieldError(athVideoInput, "err-athVideo", "Unsupported video format. Please use MP4, WebM, MOV, or OGG.");
        athVideoInput.value = "";
        return;
      }

      if (file.size > MAX_VIDEO_BYTES) {
        setFieldError(athVideoInput, "err-athVideo", "Video exceeds 25 MB limit. Please select a smaller clip.");
        athVideoInput.value = "";
        return;
      }

      if (pendingAthVideoUrl && !Object.values(sessionVideoUrls).includes(pendingAthVideoUrl)) {
        URL.revokeObjectURL(pendingAthVideoUrl);
      }
      pendingAthVideoUrl = URL.createObjectURL(file);
      pendingAthVideoName = file.name;
      pendingAthVideoSizeKb = Math.max(1, Math.round(file.size / 1024));
      athVideoPreview.src = pendingAthVideoUrl;
      athVideoFileName.textContent = `${file.name} (${pendingAthVideoSizeKb} KB)`;
      athVideoPreviewContainer.hidden = false;
    });

    clearAthVideoBtn.addEventListener("click", () => {
      athVideoInput.value = "";
      if (pendingAthVideoUrl && !Object.values(sessionVideoUrls).includes(pendingAthVideoUrl)) {
        URL.revokeObjectURL(pendingAthVideoUrl);
      }
      if (editingAthleteId && sessionVideoUrls[editingAthleteId]) {
        URL.revokeObjectURL(sessionVideoUrls[editingAthleteId]);
        delete sessionVideoUrls[editingAthleteId];
      }
      pendingAthVideoUrl = "";
      pendingAthVideoName = "";
      pendingAthVideoSizeKb = 0;
      athVideoPreview.removeAttribute("src");
      athVideoPreview.load();
      athVideoPreviewContainer.hidden = true;
      athVideoFileName.textContent = "";
    });

    // Coach Photo & Document Validation & Preview
    coachPhotoInput.addEventListener("change", () => {
      handleImageSelection(coachPhotoInput, "err-coachPhoto", coachPhotoPreviewWrap, (url, isSessionOnly) => {
        pendingCoachPhotoUrl = url;
        pendingCoachPhotoSessionOnly = isSessionOnly;
      });
    });

    coachDocInput.addEventListener("change", () => {
      setFieldError(coachDocInput, "err-coachDoc", "");
      const file = coachDocInput.files && coachDocInput.files[0];
      if (!file) {
        pendingCoachDocName = "";
        coachDocMeta.textContent = "Accepted formats: PDF, DOC, DOCX, JPG, PNG (max 5 MB; metadata saved to the SQLite database).";
        return;
      }

      const lowerName = file.name.toLowerCase();
      const hasValidExt = ALLOWED_DOC_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
      if (!hasValidExt) {
        setFieldError(coachDocInput, "err-coachDoc", "Unsupported document format. Allowed: PDF, DOC, DOCX, JPG, PNG.");
        coachDocInput.value = "";
        return;
      }

      if (file.size > MAX_DOC_BYTES) {
        setFieldError(coachDocInput, "err-coachDoc", "Document exceeds 5 MB limit.");
        coachDocInput.value = "";
        return;
      }

      pendingCoachDocName = file.name;
      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      coachDocMeta.textContent = `Selected: ${file.name} (${sizeKb} KB)`;
    });

    // Athlete & Coach Form Submit / Reset / Cancel
    athleteRegForm.addEventListener("submit", handleAthleteRegistrationSubmit);
    athleteRegForm.addEventListener("reset", () => {
      clearFormErrors(athleteRegForm);
      resetAthletePreviews();
    });
    cancelAthleteBtn.addEventListener("click", () => {
      exitAthleteEditMode();
      athleteRegForm.reset();
      clearFormErrors(athleteRegForm);
      resetAthletePreviews();
      athleteSuccessBanner.hidden = true;
      navigateTo("dashboard");
    });

    coachRegForm.addEventListener("submit", handleCoachRegistrationSubmit);
    coachRegForm.addEventListener("reset", () => {
      clearFormErrors(coachRegForm);
      resetCoachPreviews();
    });
    cancelCoachBtn.addEventListener("click", () => {
      exitCoachEditMode();
      coachRegForm.reset();
      clearFormErrors(coachRegForm);
      resetCoachPreviews();
      coachSuccessBanner.hidden = true;
      navigateTo("dashboard");
    });

    // Modals Closing
    closeAthleteModal.addEventListener("click", () => {
      athleteModal.hidden = true;
    });

    athleteModal.addEventListener("click", (e) => {
      if (e.target === athleteModal) {
        athleteModal.hidden = true;
      }
    });

    confirmCancelBtn.addEventListener("click", closeConfirmDelete);
    confirmDeleteBtn.addEventListener("click", async () => {
      if (isDeletingRecord || typeof pendingDeleteAction !== "function") {
        if (typeof pendingDeleteAction !== "function") closeConfirmDelete();
        return;
      }

      isDeletingRecord = true;
      confirmDeleteBtn.disabled = true;
      confirmCancelBtn.disabled = true;
      confirmDeleteBtn.textContent = "Deleting...";

      try {
        await pendingDeleteAction();
        closeConfirmDelete();
      } catch (error) {
        showToast(error.message, "error");
      } finally {
        isDeletingRecord = false;
        confirmDeleteBtn.disabled = false;
        confirmCancelBtn.disabled = false;
        confirmDeleteBtn.textContent = "Delete Profile";
      }
    });
    confirmModal.addEventListener("click", (e) => {
      if (e.target === confirmModal) {
        closeConfirmDelete();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!confirmModal.hidden) {
          closeConfirmDelete();
        } else if (!athleteModal.hidden) {
          athleteModal.hidden = true;
        }
      }
    });
  }

  // ========================================================================
  // 15. Initialize Application
  // ========================================================================

  async function init() {
    renderProfileTabs();
    renderOpportunityTabs();
    initEventListeners();
    await loadAllDataFromBackend({ showLoader: true, silentSuccess: true });
  }

  init();
})();
