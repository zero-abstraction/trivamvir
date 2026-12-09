import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  API_BASE,
  api,
  applyTheme,
  clearSession,
  getSavedTheme,
  getToken,
  profileNeedsOnboarding,
} from "../../api";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";
import { useAutoRefresh } from "../../utils/useAutoRefresh";
import { reverseGeocodeCity } from "../../services/geocoding";

const LocationPicker = lazy(() => import("../../components/LocationPicker"));
const VenueOwnerPortal = lazy(() => import("../VenuePortal/VenueOwnerPortal"));
const OrganizerPortal = lazy(() => import("../OrganizerPortal/OrganizerPortal"));
const GamesMap = lazy(() => import("../../components/GamesMap"));
import PlayerProfileModal from "../../components/PlayerProfileModal";
import PlayerRatingsSection from "../../components/PlayerRatingsSection";
import {
  ChatPanel,
  GameDetailsPanel,
  MyGamesPanel,
  VenuesPanel,
} from "./DashboardPanels";
import {
  AccountPanel,
  NotificationsPanel,
  OrganizerPanel,
  VenueOwnerPanel,
} from "./DashboardAccountPanels";
import {
  AccountSettingsPanel,
  HistoryPanel,
  PremiumPanel,
  RatingsPanel,
  VerificationPanel,
} from "./DashboardExtraPanels";
import "./index.css";

const APP_SCREEN_GROUPS = [
  {
    group: "Main tabs",
    items: [
      { key: "Discover", label: "Discover" },
      { key: "Create", label: "Create game" },
      { key: "MyGames", label: "My Games" },
      { key: "Chat", label: "Chat" },
      { key: "Profile", label: "Profile" },
    ],
  },
  {
    group: "Games",
    items: [
      { key: "Search", label: "Search & filter" },
      { key: "GameDetails", label: "Game details" },
      { key: "Participants", label: "Participants" },
      { key: "EditGame", label: "Edit / cancel game" },
      { key: "Rating", label: "Post-game rating" },
      { key: "History", label: "Game history" },
    ],
  },
  {
    group: "Account",
    items: [
      { key: "Notifications", label: "Notifications" },
      { key: "Settings", label: "Settings & safety" },
      { key: "AccountSettings", label: "Account settings" },
      { key: "EditSports", label: "Sports & skill" },
      { key: "Verification", label: "Verification" },
      { key: "Premium", label: "Premium" },
      { key: "Help", label: "Help & support" },
      { key: "Report", label: "Report & block" },
    ],
  },
  {
    group: "Web portals",
    items: [
      { key: "VenueLogin", label: "Venue owner" },
      { key: "OrgLogin", label: "Organizer" },
      { key: "AdminLogin", label: "Admin" },
    ],
  },
];

const formatLabel = (value, fallback = "Not set") => {
  if (!value) return fallback;
  return String(value)
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const listFrom = (data) => (
  Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : []
);

const formatGameTime = (value) => (
  value ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Time not set"
);

const getDefaultGameDateTime = () => {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const year = tomorrow.getFullYear();
  const month = String(tomorrow.getMonth() + 1).padStart(2, "0");
  const day = String(tomorrow.getDate()).padStart(2, "0");
  return { date: `${year}-${month}-${day}`, time: "18:00" };
};

const getDateAfterDays = (date, days) => {
  const [year, month, day] = date.split("-").map(Number);
  const result = new Date(year, month - 1, day + days);
  return [
    result.getFullYear(),
    String(result.getMonth() + 1).padStart(2, "0"),
    String(result.getDate()).padStart(2, "0"),
  ].join("-");
};

const createInitialNewGame = () => {
  const { date, time } = getDefaultGameDateTime();
  return {
    title: "",
    sport: "badminton",
    venue_name: "",
    address: "",
    latitude: null,
    longitude: null,
    date,
    time,
    max_players: 4,
    skill_level: "any",
    females_only: false,
    repeat_weekly: false,
    repeat_days: [],
    repeat_until: getDateAfterDays(date, 28),
  };
};

function Dashboard({ initialTab = "discover" }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [games, setGames] = useState([]);
  const [myHostedGames, setMyHostedGames] = useState([]);
  const [recommendedGames, setRecommendedGames] = useState([]);
  const [femalesOnlyGames, setFemalesOnlyGames] = useState([]);
  const [userCoords, setUserCoords] = useState({ lat: 28.6139, lng: 77.209 });
  const [venues, setVenues] = useState([]);
  const [sports, setSports] = useState([]);
  const [currentSubscription, setCurrentSubscription] = useState(null);
  const [participations, setParticipations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState("");
  const [dataSuccess, setDataSuccess] = useState("");
  const [createError, setCreateError] = useState("");
  const [pinError, setPinError] = useState("");
  const [createFieldErrors, setCreateFieldErrors] = useState({});
  const [joiningGameId, setJoiningGameId] = useState(null);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [selectedGameId, setSelectedGameId] = useState(null);
  const [chatGameId, setChatGameId] = useState("");
  const [chatResetTick, setChatResetTick] = useState(0);
  const [selectedSport, setSelectedSport] = useState("All");
  const [premiumFilters, setPremiumFilters] = useState({
    skillLevel: "any",
    timeSlots: [],
    distanceRange: "any",
    sports: [],
    groupType: "all",
    groupSize: "any",
  });
  const [genderFilter, setGenderFilter] = useState("all");
  const [viewMode, setViewMode] = useState("list");

  useEffect(() => {
    setDataSuccess("");
  }, [activeTab, selectedGameId]);

  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchActive, setIsSearchActive] = useState(false);
  const searchWrapRef = useRef(null);
  const searchInputRef = useRef(null);
  const [city, setCity] = useState("Delhi");
  const [currentLocation, setCurrentLocation] = useState("");
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [inspectingHost, setInspectingHost] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showScreensMenu, setShowScreensMenu] = useState(false);
  const [theme, setTheme] = useState(getSavedTheme);
  const [newGame, setNewGame] = useState(createInitialNewGame);
  const isPlus = Boolean(currentSubscription?.is_active);

  const toggleTheme = () => {
    setTheme((current) => applyTheme(current === "light" ? "dark" : "light"));
  };

  useEffect(() => {
    if (!getToken()) {
      navigate("/login", { replace: true });
      return;
    }

    let cancelled = false;
    Promise.all([
      api("/api/users/me/"),
      api("/api/profiles/me/"),
      api("/api/games/"),
      api("/api/games/my/").catch(() => []),
      api("/api/venues/"),
      api("/api/participation/my/"),
      api("/api/sports/").catch(() => []),
      api("/api/subscriptions/current/"),
    ])
      .then(([account, profileData, gamesData, hostedData, venuesData, participationsData, sportsData, subscriptionData]) => {
        if (cancelled) return;
        if (profileNeedsOnboarding(profileData)) {
          navigate("/onboarding", { replace: true });
          return;
        }
        setUser(account);
        setProfile(profileData);
        setGames(listFrom(gamesData));
        setMyHostedGames(listFrom(hostedData));
        setVenues(listFrom(venuesData));
        setParticipations(listFrom(participationsData));
        setSports(listFrom(sportsData));
        setCurrentSubscription(listFrom(subscriptionData)[0] || null);
        if (profileData?.city) setCity(profileData.city);
        if (initialTab === "admin" && !account.is_staff) {
          navigate("/dashboard", { replace: true });
        }
      })
      .catch((error) => {
        if (cancelled) return;
        if (error.status === 401) {
          clearSession();
          navigate("/login", { replace: true });
          return;
        }
        setDataError(error.message || "Could not load your dashboard.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialTab, navigate]);

  useEffect(() => {
    if (!isSearchActive) return;
    const handlePointerDown = (event) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target)) {
        setIsSearchActive(false);
        searchInputRef.current?.blur();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [isSearchActive]);

  const handleLogout = () => {
    clearSession();
    navigate("/login", { replace: true });
  };

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    let cancelled = false;
    const controller = new AbortController();

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (cancelled) return;
        setUserCoords({ lat, lng });

        reverseGeocodeCity(lat, lng, { signal: controller.signal })
          .then((place) => {
            if (!cancelled && place) {
              setCurrentLocation(place);
            }
          })
          .catch(() => {
            // Keep profile/default city when reverse geocoding is unavailable
          });
      },
      () => {
        // Keep default coordinates when geolocation is denied/unavailable
      },
      { timeout: 5000 }
    );

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    Promise.all([
      api(`/api/games/recommended/?lat=${userCoords.lat}&lng=${userCoords.lng}`),
      api(`/api/games/recommended/?lat=${userCoords.lat}&lng=${userCoords.lng}&females_only=true`),
    ])
      .then(([recData, femalesData]) => {
        if (!cancelled) {
          setRecommendedGames(listFrom(recData));
          setFemalesOnlyGames(listFrom(femalesData));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRecommendedGames([]);
          setFemalesOnlyGames([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [userCoords, games]);

  useEffect(() => {
    if (!getToken()) return;
    if (activeTab !== "profile" && !showProfileModal) return;
    let cancelled = false;
    api("/api/profiles/me/")
      .then((profileData) => {
        if (!cancelled) setProfile(profileData);
      })
      .catch(() => {
        // Keep existing profile data on transient fetch failure
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, showProfileModal]);

  const refreshLists = async () => {
    const [gamesData, hostedData, participationData, venuesData] = await Promise.all([
      api("/api/games/"),
      api("/api/games/my/").catch(() => []),
      api("/api/participation/my/"),
      api("/api/venues/"),
    ]);
    setGames(listFrom(gamesData));
    setMyHostedGames(listFrom(hostedData));
    setParticipations(listFrom(participationData));
    setVenues(listFrom(venuesData));
  };

  useAutoRefresh(
    async () => {
      await refreshLists();
      if (activeTab === "profile" || showProfileModal) {
        const profileData = await api("/api/profiles/me/");
        setProfile(profileData);
      }
    },
    { enabled: Boolean(getToken()) && !loading }
  );

  useEffect(() => {
    if (!currentSubscription?.end_date) return undefined;
    const expiresAt = new Date(currentSubscription.end_date).getTime();
    if (Number.isNaN(expiresAt)) return undefined;

    const timeoutId = window.setTimeout(async () => {
      try {
        const subscriptionData = await api("/api/subscriptions/current/");
        const activeSubscription = listFrom(subscriptionData)[0] || null;
        setCurrentSubscription(activeSubscription);
        if (!activeSubscription) {
          setDataSuccess("Your Plus plan has expired. You are now on the Free plan.");
        }
      } catch (error) {
        setDataError(error.message || "Could not refresh your plan status.");
      }
    }, Math.max(0, expiresAt - Date.now()) + 1000);

    return () => window.clearTimeout(timeoutId);
  }, [currentSubscription?.end_date]);

  const handleJoinGame = async (gameId) => {
    setDataError("");
    setDataSuccess("");
    setJoiningGameId(gameId);
    try {
      const created = await api(`/api/participation/${gameId}/join/`, { method: "POST" });
      await refreshLists();
      if (created?.status === "pending") {
        setDataSuccess("Join request sent! Waiting for the game creator's approval.");
      }
    } catch (error) {
      setDataError(error.message);
    } finally {
      setJoiningGameId(null);
    }
  };

  const openGameFromNotification = async (gameId) => {
    if (!gameId) return;
    setDataError("");
    if (allGames.some((g) => g.id === gameId)) {
      setSelectedGameId(gameId);
      return;
    }
    try {
      const fetchedGame = await api(`/api/games/${gameId}/`);
      setGames((current) => (
        current.some((g) => g.id === fetchedGame.id) ? current : [fetchedGame, ...current]
      ));
      setSelectedGameId(fetchedGame.id);
    } catch (error) {
      setDataError(error.message || "Could not open the requested game.");
    }
  };

  const handleLeaveGame = async (gameId) => {
    setDataError("");
    try {
      await api(`/api/participation/${gameId}/leave/`, { method: "POST" });
      await refreshLists();
    } catch (error) {
      setDataError(error.message);
    }
  };

  const closeCreateModal = () => {
    setShowCreateModal(false);
    setCreateError("");
    setPinError("");
    setActiveTab("discover");
  };

  const selectBottomTab = (tab) => {
    setSelectedGameId(null);
    if (tab === "chat") {
      setChatGameId("");
      setChatResetTick((t) => t + 1);
    }
    setActiveTab(tab);
  };

  const handleCreateGame = async (e) => {
    e.preventDefault();
    setDataError("");
    setCreateError("");
    setPinError("");

    const fieldErrors = validateMandatoryFields({
      title: newGame.title,
      venue_name: newGame.venue_name,
      address: newGame.address,
      date: newGame.date,
      time: newGame.time,
      max_players: newGame.max_players,
    });
    if (Object.keys(fieldErrors).length > 0) {
      setCreateFieldErrors(fieldErrors);
      return;
    }
    setCreateFieldErrors({});

    if (newGame.latitude === null || newGame.longitude === null) {
      setPinError("Please pin the match location on the map before creating.");
      setCreateError("Please pin the match location on the map.");
      return;
    }

    if (!newGame.date || !newGame.time) {
      setCreateError("Please select both a valid date and time.");
      return;
    }

    const [year, month, day] = newGame.date.split("-").map(Number);
    const [hours, minutes] = newGame.time.split(":").map(Number);
    const localDateTime = new Date(year, month - 1, day, hours, minutes, 0, 0);

    if (
      Number.isNaN(localDateTime.getTime()) ||
      localDateTime.getFullYear() !== year ||
      localDateTime.getMonth() !== month - 1 ||
      localDateTime.getDate() !== day
    ) {
      setCreateError("Please enter a valid date and time.");
      return;
    }

    if (localDateTime.getTime() <= Date.now()) {
      setCreateError("Game date and time must be in the future.");
      return;
    }

    if (newGame.repeat_weekly) {
      if (!currentSubscription?.is_active) {
        setCreateError("Recurring game schedules are a Plus feature.");
        return;
      }
      if (newGame.repeat_days.length === 0) {
        setCreateError("Choose at least one weekday for your recurring schedule.");
        return;
      }
      if (newGame.repeat_until < newGame.date) {
        setCreateError("The schedule end date must be on or after the first game.");
        return;
      }
      const scheduleDays = (
        Date.parse(`${newGame.repeat_until}T00:00:00Z`)
        - Date.parse(`${newGame.date}T00:00:00Z`)
      ) / (24 * 60 * 60 * 1000);
      if (scheduleDays > 365) {
        setCreateError("Recurring schedules can cover up to one year.");
        return;
      }
    }

    try {
      const gamePayload = {
        title: newGame.title.trim(),
        sport: newGame.sport,
        venue_name: newGame.venue_name.trim(),
        address: newGame.address.trim(),
        address_text: newGame.address.trim(),
        latitude: newGame.latitude,
        longitude: newGame.longitude,
        date_time: localDateTime.toISOString(),
        max_players: Number(newGame.max_players),
        skill_level: newGame.skill_level,
        females_only: Boolean(newGame.females_only),
      };
      const response = newGame.repeat_weekly
        ? await api("/api/games/recurring/", {
          method: "POST",
          body: {
            ...gamePayload,
            repeat_days: newGame.repeat_days,
            repeat_until: newGame.repeat_until,
            time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          },
        })
        : await api("/api/games/", { method: "POST", body: gamePayload });
      const createdGames = Array.isArray(response) ? response : [response];
      setGames((current) => [...createdGames, ...current]);
      setMyHostedGames((current) => [...createdGames, ...current]);
      setDataSuccess(newGame.repeat_weekly
        ? `Scheduled ${createdGames.length} recurring games.`
        : "Your game is live.");
      setShowCreateModal(false);
      setActiveTab("discover");
      setNewGame(createInitialNewGame());
    } catch (error) {
      setCreateError(error.message);
    }
  };

  const sportsList = ["All", "Badminton", "Football", "Cricket", "Tennis"];

  const sourceGames = genderFilter === "females_only" ? femalesOnlyGames : games;
  const filteredGames = sourceGames.filter((game) => {
    const isOpen = game.status === "open";
    const matchesSport = selectedSport === "All" || game.sport === selectedSport.toLowerCase();
    const matchesSearch =
      !searchQuery ||
      game.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      game.venue_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      game.sport.toLowerCase().includes(searchQuery.toLowerCase());
    if (!isPlus) return isOpen && matchesSport && matchesSearch;

    const matchesSkill = premiumFilters.skillLevel === "any"
      || game.skill_level === premiumFilters.skillLevel
      || game.skill_level === "any";
    const gameHour = new Date(game.date_time).getHours();
    const gameTimeSlot = gameHour < 12 ? "morning" : gameHour < 17 ? "afternoon" : "evening";
    const matchesTime = premiumFilters.timeSlots.length === 0
      || premiumFilters.timeSlots.includes(gameTimeSlot);
    const distance = game.distance_km != null
      ? Number(game.distance_km)
      : game.latitude != null && game.longitude != null
        ? (() => {
          const toRadians = (degrees) => (degrees * Math.PI) / 180;
          const dLat = toRadians(Number(game.latitude) - userCoords.lat);
          const dLng = toRadians(Number(game.longitude) - userCoords.lng);
          const a = Math.sin(dLat / 2) ** 2
            + Math.cos(toRadians(userCoords.lat))
            * Math.cos(toRadians(Number(game.latitude)))
            * Math.sin(dLng / 2) ** 2;
          return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        })()
        : null;
    const [minimumDistance, maximumDistance] = premiumFilters.distanceRange === "any"
      ? [0, Infinity]
      : premiumFilters.distanceRange.split("-").map(Number);
    const matchesDistance = premiumFilters.distanceRange === "any"
      || (distance != null && distance >= minimumDistance && distance <= maximumDistance);
    const matchesPreferredSports = premiumFilters.sports.length === 0
      || premiumFilters.sports.includes(game.sport);
    const matchesGroup = premiumFilters.groupType === "all"
      || (premiumFilters.groupType === "women" && game.females_only)
      || (premiumFilters.groupType === "mixed" && !game.females_only);
    const matchesGroupSize = premiumFilters.groupSize === "any"
      || (premiumFilters.groupSize === "small" && game.max_players <= 4)
      || (premiumFilters.groupSize === "large" && game.max_players >= 5);
    return isOpen && matchesSport && matchesSearch && matchesSkill
      && matchesTime && matchesDistance && matchesPreferredSports
      && matchesGroup && matchesGroupSize;
  });
  const nowMs = Date.now();
  const startingSoonCutoffMs = nowMs + 48 * 60 * 60 * 1000;
  const startingSoonGames = games
    .filter((game) => {
      if (game.status !== "open" || !game.date_time) return false;
      const startMs = new Date(game.date_time).getTime();
      return !Number.isNaN(startMs) && startMs >= nowMs && startMs <= startingSoonCutoffMs;
    })
    .sort((a, b) => new Date(a.date_time).getTime() - new Date(b.date_time).getTime());

  const allGames = [
    ...games,
    ...myHostedGames.filter((game) => game && !games.some((item) => item.id === game.id)),
    ...participations
      .map((participation) => participation.game_details)
      .filter(
        (game) =>
          game &&
          !games.some((item) => item.id === game.id) &&
          !myHostedGames.some((item) => item.id === game.id)
      ),
  ];
  const selectedGame = allGames.find((game) => game.id === selectedGameId);

  const displayName = profile?.full_name?.split(" ")[0] || user?.username || "Aarav";
  const avatarLetter = displayName.charAt(0).toUpperCase();
  const preferredSportsNames = (profile?.preferred_sports || [])
    .map((sport) => {
      if (sport && typeof sport === "object") return sport.name;
      return sports.find((item) => item.id === sport)?.name || null;
    })
    .filter(Boolean);

  const handleScreenSelect = (screenKey) => {
    setShowScreensMenu(false);
    setDataError("");

    switch (screenKey) {
      case "EditSports":
        navigate("/edit-profile?section=sports");
        return;
      case "Discover":
      case "Search":
        setSelectedGameId(null);
        setActiveTab("discover");
        return;
      case "Create":
        setSelectedGameId(null);
        setActiveTab("create");
        setShowCreateModal(true);
        return;
      case "MyGames":
        setSelectedGameId(null);
        setActiveTab("mygames");
        return;
      case "Chat":
        setSelectedGameId(null);
        setChatGameId("");
        setChatResetTick((t) => t + 1);
        setActiveTab("chat");
        return;
      case "Profile":
        setSelectedGameId(null);
        setActiveTab("profile");
        return;
      case "GameDetails":
      case "Participants": {
        setActiveTab("discover");
        const target = allGames[0];
        if (target) {
          setSelectedGameId(target.id);
        } else {
          setDataError("Create or join a game first to view game details.");
        }
        return;
      }
      case "EditGame": {
        setActiveTab("discover");
        const hosted = allGames.find((g) => g.host === user?.id) || allGames[0];
        if (hosted) {
          setSelectedGameId(hosted.id);
        } else {
          setDataError("No games available to edit yet. Create a game first.");
        }
        return;
      }
      case "Rating":
        setSelectedGameId(null);
        setActiveTab("ratings");
        return;
      case "History":
        setSelectedGameId(null);
        setActiveTab("history");
        return;
      case "Notifications":
        setSelectedGameId(null);
        setActiveTab("notifications");
        return;
      case "Settings":
      case "Help":
      case "Report":
        setSelectedGameId(null);
        setActiveTab("account");
        return;
      case "AccountSettings":
        setSelectedGameId(null);
        setActiveTab("account-settings");
        return;
      case "Verification":
        setSelectedGameId(null);
        setActiveTab("verification");
        return;
      case "Premium":
        setSelectedGameId(null);
        setActiveTab("premium");
        return;
      case "VenueLogin":
        setSelectedGameId(null);
        setActiveTab("venue-owner");
        return;
      case "OrgLogin":
        setSelectedGameId(null);
        setActiveTab("organizer");
        return;
      case "AdminLogin":
        setSelectedGameId(null);
        setActiveTab("admin");
        return;
      default:
        setSelectedGameId(null);
        setActiveTab("discover");
    }
  };

  if (!selectedGame && activeTab === "venue-owner" && !loading) {
    return (
      <Suspense fallback={<p className="panel-empty">Loading venue owner portal...</p>}>
        <VenueOwnerPortal
          user={user}
          onBack={() => setActiveTab("discover")}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  if (!selectedGame && activeTab === "organizer" && !loading) {
    return (
      <Suspense fallback={<p className="panel-empty">Loading organizer portal...</p>}>
        <OrganizerPortal
          user={user}
          onBack={() => setActiveTab("discover")}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  return (
    <div className="app-viewport discover-screen">
      {/* Scrollable Main Area */}
      <div className="discover-scroll">
        {/* Top Header */}
        <div className={`discover-header ${isSearchActive ? "search-dimmed" : ""}`}>
          <div className="header-left">
            <div className="header-top-left">
              <button
                type="button"
                className="menu-drawer-btn"
                onClick={() => setShowScreensMenu(true)}
                aria-label="Open all app tabs"
              >
                ☰
              </button>
              <span className="location-badge">
                📍 {currentLocation || city}
              </span>
            </div>
            <h1 className="discover-greeting">Hi, {displayName}</h1>
          </div>

          <div className="header-actions">
            <button
              className="alert-pill"
              onClick={() => selectBottomTab("notifications")}
            >
              Alerts
            </button>
            <button
              className="profile-avatar-btn"
              onClick={() => setShowProfileModal(true)}
              aria-label="Profile"
            >
              {avatarLetter}
            </button>
          </div>
        </div>

        {dataError && <p className="panel-error" role="alert">{dataError}</p>}
        {dataSuccess && <p className="panel-success" role="status">{dataSuccess}</p>}
        {loading && <p className="panel-empty">Loading your account and nearby games...</p>}

        {selectedGame && !loading && (
          <GameDetailsPanel
            game={selectedGame}
            currentUserId={user?.id}
            canOpenChat={
              selectedGame.host === user?.id ||
              participations.some(
                (p) => p.game === selectedGame.id && p.status === "confirmed"
              )
            }
            onOpenChat={(targetGameId) => {
              setChatGameId(String(targetGameId));
              setSelectedGameId(null);
              setActiveTab("chat");
            }}
            onJoin={handleJoinGame}
            onLeave={handleLeaveGame}
            onBack={() => setSelectedGameId(null)}
            onMembershipChanged={refreshLists}
            onChanged={(updated) => {
              setGames((current) => current.map((game) => (
                game.id === updated.id ? updated : game
              )));
              setMyHostedGames((current) => current.map((game) => (
                game.id === updated.id ? updated : game
              )));
              setParticipations((current) => current.map((participation) => (
                participation.game === updated.id
                  ? { ...participation, game_details: updated }
                  : participation
              )));
              if (updated.status === "cancelled" && updated.cancellation_message) {
                setDataSuccess(updated.cancellation_message);
              }
            }}
          />
        )}

        {!selectedGame && (activeTab === "discover" || activeTab === "create") && !loading && (
          <>
            <div
              ref={searchWrapRef}
              className={`search-wrap ${isSearchActive ? "search-active" : ""}`}
            >
              <span className="search-icon" aria-hidden="true">🔍</span>
              <input
                ref={searchInputRef}
                type="text"
                className="search-input"
                placeholder="Search sport, venue or area..."
                value={searchQuery}
                onFocus={() => setIsSearchActive(true)}
                onClick={() => setIsSearchActive(true)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setIsSearchActive(false);
                    searchInputRef.current?.blur();
                  }
                }}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear-btn"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                >
                  ✕
                </button>
              )}
            </div>

            <div className={`discover-dimmable ${isSearchActive ? "dimmed" : ""}`}>
              <div className="chips-scroller">
                {sportsList.map((sport) => (
                  <button
                    key={sport}
                    className={`filter-chip ${selectedSport === sport ? "active" : ""}`}
                    onClick={() => setSelectedSport(sport)}
                  >
                    {sport}
                  </button>
                ))}
              </div>

              <div className="section-title">Recommended within 7 km</div>
              <div className="soon-scroller">
                {recommendedGames.map((game) => (
                  <div
                    key={`rec-${game.id}`}
                    className="soon-card"
                    style={{ cursor: "pointer" }}
                    onClick={() => setSelectedGameId(game.id)}
                  >
                    <span className="soon-badge">
                      {game.distance_km !== null && game.distance_km !== undefined
                        ? `${Number(game.distance_km).toFixed(1)} km`
                        : formatGameTime(game.date_time)}
                    </span>
                    <div className="soon-title">{game.title}</div>
                    <div className="soon-venue">
                      {game.venue_name}
                      {game.females_only ? " · Females only" : ""}
                    </div>
                  </div>
                ))}
                {recommendedGames.length === 0 && (
                  <p className="panel-empty">No games within 7 km yet.</p>
                )}
              </div>

              <div className="section-title">Starting soon (next 48 hrs)</div>
              <div className="soon-scroller">
                {startingSoonGames.map((game) => (
                  <button
                    type="button"
                    key={game.id}
                    className="soon-card"
                    style={{ cursor: "pointer", textAlign: "left" }}
                    onClick={() => setSelectedGameId(game.id)}
                  >
                    <span className="soon-badge">{formatGameTime(game.date_time)}</span>
                    <div className="soon-title">{game.title}</div>
                    <div className="soon-venue">{game.venue_name}</div>
                  </button>
                ))}
                {startingSoonGames.length === 0 && (
                  <p className="panel-empty">No matches starting within the next 48 hours.</p>
                )}
              </div>
            </div>

            {isPlus ? (
              <section className="premium-filter-panel">
                <div className="premium-filter-heading">
                  <div>
                    <span className="premium-plan-label">PLUS DISCOVERY</span>
                    <h3>Fine-tune your search</h3>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setPremiumFilters({
                      skillLevel: "any",
                      timeSlots: [],
                      distanceRange: "any",
                      sports: [],
                      groupType: "all",
                      groupSize: "any",
                    })}
                  >
                    Clear filters
                  </button>
                </div>
                <div className="premium-filter-grid">
                  <label className="premium-filter-field">
                    Skill level
                    <select
                      className="auth-input"
                      value={premiumFilters.skillLevel}
                      onChange={(event) => setPremiumFilters({ ...premiumFilters, skillLevel: event.target.value })}
                    >
                      {["any", "beginner", "intermediate", "advanced"].map((level) => (
                        <option key={level} value={level}>{formatLabel(level)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="premium-filter-field">
                    Distance range
                    <select
                      className="auth-input"
                      value={premiumFilters.distanceRange}
                      onChange={(event) => setPremiumFilters({ ...premiumFilters, distanceRange: event.target.value })}
                    >
                      <option value="any">Any distance</option>
                      <option value="0-5">0–5 km</option>
                      <option value="5-10">5–10 km</option>
                      <option value="10-25">10–25 km</option>
                      <option value="25-50">25–50 km</option>
                    </select>
                  </label>
                  <label className="premium-filter-field">
                    Group type
                    <select
                      className="auth-input"
                      value={premiumFilters.groupType}
                      onChange={(event) => setPremiumFilters({ ...premiumFilters, groupType: event.target.value })}
                    >
                      <option value="all">Any group</option>
                      <option value="mixed">Mixed groups</option>
                      <option value="women">Women-only groups</option>
                    </select>
                  </label>
                  <label className="premium-filter-field">
                    Group size
                    <select
                      className="auth-input"
                      value={premiumFilters.groupSize}
                      onChange={(event) => setPremiumFilters({ ...premiumFilters, groupSize: event.target.value })}
                    >
                      <option value="any">Any size</option>
                      <option value="small">Small (up to 4 players)</option>
                      <option value="large">Large (5+ players)</option>
                    </select>
                  </label>
                </div>
                <div className="premium-filter-options">
                  <span className="panel-label">Preferred time slots</span>
                  {["morning", "afternoon", "evening"].map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className={`filter-chip ${premiumFilters.timeSlots.includes(slot) ? "active" : ""}`}
                      aria-pressed={premiumFilters.timeSlots.includes(slot)}
                      onClick={() => setPremiumFilters({
                        ...premiumFilters,
                        timeSlots: premiumFilters.timeSlots.includes(slot)
                          ? premiumFilters.timeSlots.filter((selected) => selected !== slot)
                          : [...premiumFilters.timeSlots, slot],
                      })}
                    >
                      {formatLabel(slot)}
                    </button>
                  ))}
                </div>
                <div className="premium-filter-options">
                  <span className="panel-label">Preferred sports</span>
                  {sports.map((sport) => {
                    const value = sport.name.toLowerCase().replace(/ /g, "_");
                    return (
                      <button
                        key={sport.id}
                        type="button"
                        className={`filter-chip ${premiumFilters.sports.includes(value) ? "active" : ""}`}
                        aria-pressed={premiumFilters.sports.includes(value)}
                        onClick={() => setPremiumFilters({
                          ...premiumFilters,
                          sports: premiumFilters.sports.includes(value)
                            ? premiumFilters.sports.filter((selected) => selected !== value)
                            : [...premiumFilters.sports, value],
                        })}
                      >
                        {sport.name}
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : (
              <button
                type="button"
                className="premium-filter-upsell"
                onClick={() => setActiveTab("premium")}
              >
                <span>✨</span>
                <span><strong>Want smarter game discovery?</strong><small>Unlock skill, time, distance, sport and group filters with Plus.</small></span>
                <span aria-hidden="true">→</span>
              </button>
            )}

            <div className={`discover-dimmable ${isSearchActive && !searchQuery.trim() ? "dimmed" : ""}`}>
              <div className="games-head">
              <div className="section-title">All games</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <div className="view-toggle" role="group" aria-label="Game audience filter">
                  <button
                    type="button"
                    className={`toggle-btn ${genderFilter === "all" ? "active" : ""}`}
                    onClick={() => setGenderFilter("all")}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    className={`toggle-btn ${genderFilter === "females_only" ? "active" : ""}`}
                    onClick={() => setGenderFilter("females_only")}
                  >
                    Females only
                  </button>
                </div>
                <div className="view-toggle">
                  <button
                    type="button"
                    className={`toggle-btn ${viewMode === "list" ? "active" : ""}`}
                    onClick={() => setViewMode("list")}
                  >
                    List
                  </button>
                  <button
                    type="button"
                    className={`toggle-btn ${viewMode === "map" ? "active" : ""}`}
                    onClick={() => setViewMode("map")}
                  >
                    Map
                  </button>
                </div>
              </div>
            </div>

            {viewMode === "map" ? (
              <Suspense fallback={<div className="games-map-loading">Loading map...</div>}>
                <GamesMap
                  games={filteredGames}
                  city={city}
                  currentUserId={user?.id ?? null}
                  joiningGameId={joiningGameId}
                  onSelectGame={(gameId) => setSelectedGameId(gameId)}
                  onJoinGame={handleJoinGame}
                />
              </Suspense>
            ) : (
              <div className="games-list">
                {filteredGames.length === 0 ? (
                  <div className="no-games">No games found for this filter. Create one below!</div>
                ) : filteredGames.map((game) => (
                  <div key={game.id} className="game-card">
                    <div className="game-card-top">
                      <span className="sport-tag">{game.sport}</span>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        {game.females_only && (
                          <span className="level-badge" style={{ color: "#FF6500", borderColor: "#FF6500" }}>
                            Females only
                          </span>
                        )}
                        <span className="rating-tag">{game.status}</span>
                      </div>
                    </div>

                    <h3 className="game-card-title">{game.title}</h3>

                    <div className="game-card-details">
                      <div>🕒 {formatGameTime(game.date_time)}</div>
                      <div>📍 {game.venue_name} · {game.address}</div>
                      {game.host_summary && (
                        <button
                          type="button"
                          className="host-preview-btn"
                          onClick={() => setInspectingHost({ ...game.host_summary, role: "host" })}
                        >
                          👤 Host: {game.host_summary.full_name || game.host_summary.username}
                          {game.host_summary.average_rating !== null && game.host_summary.average_rating !== undefined
                            ? ` · ★ ${Number(game.host_summary.average_rating).toFixed(1)} (${game.host_summary.ratings_count})`
                            : " · New host"}
                        </button>
                      )}
                    </div>

                    <div className="game-card-footer">
                      <div className="game-meta">
                        <span className="players-count">
                          👥 {game.confirmed_players || 1}/{game.max_players}
                        </span>
                        <span className="level-badge">{game.skill_level}</span>
                      </div>

                      <button
                        className={`join-btn ${game.is_joined ? "joined" : game.join_status === "pending" ? "pending" : ""}`}
                        onClick={() => handleJoinGame(game.id)}
                        disabled={game.is_joined || game.join_status === "pending" || joiningGameId === game.id}
                      >
                        {game.host === user?.id
                          ? "Hosting"
                          : game.is_joined
                            ? "Joined"
                            : game.join_status === "pending"
                              ? "Pending"
                              : joiningGameId === game.id
                                ? "Requesting..."
                                : "Request to Join"}
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ marginTop: 10, width: "100%" }}
                      onClick={() => setSelectedGameId(game.id)}
                    >
                      View players & ratings ({game.confirmed_players || 1})
                    </button>
                  </div>
                ))}
              </div>
            )}
            </div>
          </>
        )}

        {!selectedGame && activeTab === "mygames" && !loading && (
          <MyGamesPanel
            hostedGames={myHostedGames}
            participations={participations}
            currentUserId={user?.id}
            onLeave={handleLeaveGame}
            onSelect={(game) => setSelectedGameId(game.id)}
          />
        )}
        {!selectedGame && activeTab === "chat" && !loading && (
          <ChatPanel
            games={allGames.filter(
              (game) =>
                String(game.host) === String(user?.id) ||
                participations.some(
                  (p) => String(p.game) === String(game.id) && p.status === "confirmed"
                )
            )}
            currentUserId={user?.id}
            initialGameId={chatGameId}
            resetSignal={chatResetTick}
            onClearInitialGame={() => setChatGameId("")}
          />
        )}
        {!selectedGame && activeTab === "venues" && !loading && <VenuesPanel venues={venues} />}
        {!selectedGame && activeTab === "profile" && !loading && (
          <section className={`dashboard-panel player-profile-theme ${isPlus ? profile?.profile_theme || "default" : "default"}`}>
            <div className="profile-hero">
              <div className="profile-banner-box">
                {profile?.profile_banner && (
                  <img
                    src={profile.profile_banner}
                    alt="Profile banner"
                    className="profile-banner-img"
                  />
                )}
              </div>
              <div className="profile-hero-avatar">
                {profile?.profile_picture ? (
                  <img
                    src={profile.profile_picture}
                    alt={profile?.full_name || user?.username || "Profile"}
                    className="profile-hero-avatar-img"
                  />
                ) : (
                  <span>{avatarLetter}</span>
                )}
              </div>
            </div>
            <div className="profile-identity-header">
              <div>
                <h2 className="section-title" style={{ marginBottom: 2 }}>
                  {profile?.full_name || [user?.first_name, user?.last_name].filter(Boolean).join(" ") || user?.username}
                </h2>
                <p className="panel-copy" style={{ margin: 0 }}>
                  @{user?.username} · {profile?.city || city}
                </p>
              </div>
              <span className={`level-badge ${user?.is_verified ? "verified-badge" : ""}`}>
                {user?.is_verified ? "Verified" : "Unverified"}
              </span>
            </div>
            {isPlus && profile?.custom_badges?.length > 0 && (
              <div className="custom-profile-badges" aria-label="Community badges">
                <span className="panel-label">Community badges</span>
                {profile.custom_badges.map((badge) => (
                  <span key={badge} className="custom-profile-badge">{badge}</span>
                ))}
              </div>
            )}
            {profile?.bio && (
              <p className="profile-bio-box">{profile.bio}</p>
            )}
            {isPlus && profile?.custom_sections?.map((section, index) => (
              <article className="custom-profile-section" key={`${section.title}-${index}`}>
                <h3>{section.title}</h3>
                <p>{section.content}</p>
              </article>
            ))}

            <div className="modal-info">
              <div className="info-row">
                <span>Full Name</span>
                <strong>{profile?.full_name || [user?.first_name, user?.last_name].filter(Boolean).join(" ") || "Not set"}</strong>
              </div>
              <div className="info-row">
                <span>Username</span>
                <strong>{user?.username ? `@${user.username}` : "Not set"}</strong>
              </div>
              <div className="info-row">
                <span>Email</span>
                <strong>{user?.email || "Not set"}</strong>
              </div>
              <div className="info-row">
                <span>Phone</span>
                <strong>{user?.phone_number || "Not set"}</strong>
              </div>
              <div className="info-row">
                <span>Date of Birth</span>
                <strong>
                  {profile?.date_of_birth
                    ? new Date(profile.date_of_birth).toLocaleDateString([], { dateStyle: "medium" })
                    : "Not set"}
                </strong>
              </div>
              <div className="info-row">
                <span>Gender</span>
                <strong>{formatLabel(profile?.gender)}</strong>
              </div>
            </div>

            <div className="modal-info">
              <div className="info-row">
                <span>City</span>
                <strong>{profile?.city || city || "Not set"}</strong>
              </div>
              <div className="info-row">
                <span>Pinned Location</span>
                <strong>
                  {profile?.latitude != null && profile?.longitude != null
                    ? `${Number(profile.latitude).toFixed(4)}, ${Number(profile.longitude).toFixed(4)}`
                    : "Not pinned"}
                </strong>
              </div>
              <div className="info-row">
                <span>Skill Level</span>
                <strong>{formatLabel(profile?.skill_level)}</strong>
              </div>
              <div className="info-row">
                <span>Preferred Sports</span>
                <strong>{preferredSportsNames.length > 0 ? preferredSportsNames.join(", ") : "Not set"}</strong>
              </div>
              {isPlus && profile?.featured_sports?.length > 0 && (
                <div className="info-row">
                  <span>Featured interests</span>
                  <strong>
                    {profile.featured_sports.map((sportId) => (
                      sports.find((sport) => String(sport.id) === String(sportId))?.name || sportId
                    )).join(", ")}
                  </strong>
                </div>
              )}
              <div className="info-row">
                <span>Profile Visibility</span>
                <strong>{profile?.is_profile_public === false ? "Private" : "Public"}</strong>
              </div>
              <div className="info-row">
                <span>Games Played</span>
                <strong>{profile?.games_played ?? 0}</strong>
              </div>
              <div className="info-row">
                <span>Member Since</span>
                <strong>
                  {user?.date_joined
                    ? new Date(user.date_joined).toLocaleDateString([], { dateStyle: "medium" })
                    : "Not set"}
                </strong>
              </div>
            </div>

            <PlayerRatingsSection
              title="Ratings from Other Players"
              subjectName="you"
              averageRating={profile?.average_rating}
              ratingsCount={profile?.ratings_count}
              ratingBreakdown={profile?.rating_breakdown}
              ratings={profile?.ratings}
              emptyMessage="No other players have rated you yet. Ratings from teammates and opponents after completed games will appear here."
            />

            <div className="profile-actions">
              <button className="btn-primary" onClick={() => navigate("/edit-profile")}>Edit profile</button>
              <button className="btn-secondary" onClick={() => setActiveTab("account-settings")}>Account settings</button>
              <button className="btn-secondary" onClick={() => setActiveTab("notifications")}>Notifications</button>
              <button className="btn-secondary" onClick={() => setActiveTab("account")}>Account & safety</button>
              <button className="btn-secondary" onClick={() => setActiveTab("venue-owner")}>Venue owner portal</button>
              <button className="btn-secondary" onClick={() => setActiveTab("organizer")}>Organizer portal</button>
              {user?.is_staff && <button className="btn-secondary" onClick={() => setActiveTab("admin")}>Admin portal</button>}
              <button className="btn-logout" onClick={handleLogout}>Log out</button>
            </div>
          </section>
        )}
        {!selectedGame && activeTab === "notifications" && !loading && (
          <NotificationsPanel
            currentUserId={user?.id}
            onBack={() => setActiveTab("discover")}
            onOpenGame={openGameFromNotification}
          />
        )}
        {!selectedGame && activeTab === "account" && !loading && (
          <AccountPanel
            onBack={() => setActiveTab("discover")}
            onSafetyChanged={refreshLists}
          />
        )}
        {!selectedGame && activeTab === "venue-owner" && !loading && (
          <VenueOwnerPanel onBack={() => setActiveTab("discover")} />
        )}
        {!selectedGame && activeTab === "organizer" && !loading && (
          <OrganizerPanel onBack={() => setActiveTab("discover")} />
        )}
        {!selectedGame && activeTab === "ratings" && !loading && (
          <RatingsPanel games={allGames} onBack={() => setActiveTab("discover")} />
        )}
        {!selectedGame && activeTab === "history" && !loading && (
          <HistoryPanel
            participations={participations}
            games={games}
            onSelect={(game) => setSelectedGameId(game.id)}
            onBack={() => setActiveTab("discover")}
          />
        )}
        {!selectedGame && activeTab === "account-settings" && !loading && (
          <AccountSettingsPanel
            user={user}
            profile={profile}
            onUpdated={(updatedUser, updatedProfile) => {
              setUser(updatedUser);
              setProfile(updatedProfile);
              if (updatedProfile?.city) setCity(updatedProfile.city);
            }}
            onBack={() => setActiveTab("discover")}
          />
        )}
        {!selectedGame && activeTab === "verification" && !loading && (
          <VerificationPanel onBack={() => setActiveTab("discover")} />
        )}
        {!selectedGame && activeTab === "premium" && !loading && (
          <PremiumPanel
            onBack={() => setActiveTab("discover")}
            profile={profile}
            sports={sports}
            onProfileUpdated={setProfile}
            onSubscriptionChanged={setCurrentSubscription}
          />
        )}
        {!selectedGame && activeTab === "admin" && !loading && (
          <section className="dashboard-panel">
            <button type="button" className="btn-secondary panel-back" onClick={() => setActiveTab("discover")}>
              ← Back to Discover
            </button>
            <h2 className="section-title">Admin portal</h2>
            {user?.is_staff ? (
              <>
                <p className="panel-copy">Manage users, venues, organizers, reports, support requests, and platform data.</p>
                <a className="btn-primary" href={`${API_BASE}/admin/`} target="_blank" rel="noreferrer">Open Django admin</a>
              </>
            ) : (
              <p className="panel-error">Admin portal requires a staff account. Sign in with an admin account to access Django Admin.</p>
            )}
          </section>
        )}
      </div>

      {selectedGame &&
        !loading &&
        selectedGame.host !== user?.id &&
        selectedGame.status === "open" &&
        !selectedGame.is_joined &&
        selectedGame.join_status !== "pending" && (
          <button
            type="button"
            className="btn-primary floating-join-btn"
            disabled={joiningGameId === selectedGame.id}
            onClick={() => handleJoinGame(selectedGame.id)}
          >
            {joiningGameId === selectedGame.id ? "Sending..." : "Request to Join"}
          </button>
        )}

      {/* Bottom Navigation Tab Bar */}
      <nav className="tab-bar">
        <button
          className={`tab-item ${!selectedGame && activeTab === "discover" ? "active" : ""}`}
          onClick={() => selectBottomTab("discover")}
        >
          <span className="tab-icon">⚡</span>
          Discover
        </button>
        <button
          className={`tab-item ${!selectedGame && activeTab === "create" ? "active" : ""}`}
          onClick={() => {
            selectBottomTab("create");
            setShowCreateModal(true);
          }}
        >
          <span className="tab-icon">➕</span>
          Create
        </button>
        <button
          className={`tab-item ${!selectedGame && activeTab === "venues" ? "active" : ""}`}
          onClick={() => selectBottomTab("venues")}
        >
          <span className="tab-icon">📍</span>
          Venues
        </button>
        <button
          className={`tab-item ${!selectedGame && activeTab === "mygames" ? "active" : ""}`}
          onClick={() => selectBottomTab("mygames")}
        >
          <span className="tab-icon">🏆</span>
          My Games
        </button>
        <button
          className={`tab-item ${!selectedGame && activeTab === "chat" ? "active" : ""}`}
          onClick={() => selectBottomTab("chat")}
        >
          <span className="tab-icon">💬</span>
          Chat
        </button>
        <button
          className={`tab-item ${!selectedGame && activeTab === "profile" ? "active" : ""}`}
          onClick={() => selectBottomTab("profile")}
        >
          <span className="tab-icon">👤</span>
          Profile
        </button>
      </nav>

      {/* All Tabs Slide-over Drawer (from App_Style.html) */}
      {showScreensMenu && (
        <div className="drawer-overlay" onClick={() => setShowScreensMenu(false)}>
          <aside className="screens-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <h2 className="drawer-title">TRIVAMVIR</h2>
                <p className="drawer-sub">All app screens & portals</p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={theme === "light"}
                  aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
                  className={`theme-flip-btn ${theme === "light" ? "light" : ""}`}
                  onClick={toggleTheme}
                  title={theme === "light" ? "Light mode on" : "Dark mode on"}
                >
                  <span className="theme-flip-track">
                    <span className="theme-flip-thumb" />
                  </span>
                  <span className="theme-flip-label">{theme === "light" ? "☀️" : "🌙"}</span>
                </button>
                <button
                  type="button"
                  className="drawer-close"
                  onClick={() => setShowScreensMenu(false)}
                  aria-label="Close menu"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="drawer-body">
              {APP_SCREEN_GROUPS.map((section) => (
                <div key={section.group} className="drawer-group">
                  <div className="drawer-group-title">{section.group}</div>
                  {section.items.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className="drawer-item"
                      onClick={() => handleScreenSelect(item.key)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Profile Modal */}
      {showProfileModal && (
        <div className="modal-overlay" onClick={() => setShowProfileModal(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="avatar-circle-lg">{avatarLetter}</div>
              <h2>{profile?.full_name || displayName}</h2>
              <p className="modal-sub">@{user?.username} · {city}</p>
            </div>

            <div className="modal-info">
              <div className="info-row">
                <span>Player Rating</span>
                <strong>
                  {profile?.average_rating !== null && profile?.average_rating !== undefined
                    ? `★ ${Number(profile.average_rating).toFixed(1)} (${profile.ratings_count || 0})`
                    : "No ratings yet"}
                </strong>
              </div>
              <div className="info-row">
                <span>Skill Level</span>
                <strong>{profile?.skill_level || "Intermediate"}</strong>
              </div>
              <div className="info-row">
                <span>Phone</span>
                <strong>+91 {user?.phone_number || "98765 43210"}</strong>
              </div>
              <div className="info-row">
                <span>Email</span>
                <strong>{user?.email || "player@trivamvir.com"}</strong>
              </div>
            </div>

            <div className="modal-buttons">
              <button
                className="btn-primary"
                onClick={() => {
                  setShowProfileModal(false);
                  setSelectedGameId(null);
                  setActiveTab("profile");
                }}
              >
                View Full Profile
              </button>
              <button
                className="btn-secondary"
                onClick={() => {
                  setShowProfileModal(false);
                  navigate("/onboarding");
                }}
              >
                Edit Sports & Profile
              </button>
              <button
                className="btn-logout"
                onClick={handleLogout}
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Game Modal */}
      {showCreateModal && (
        <div className="modal-overlay" onClick={closeCreateModal}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-top-bar">
              <button
                type="button"
                className="btn-secondary panel-back"
                onClick={closeCreateModal}
              >
                ← Back
              </button>
            </div>

            <div className="modal-header">
              <h2>Host a Game</h2>
              <p className="modal-sub">Create an open match in {city}</p>
            </div>

            <form onSubmit={handleCreateGame} className="create-game-form" noValidate>
              <label>Match Title</label>
              <input
                type="text"
                className="auth-input"
                placeholder="e.g. Doubles practice - need 2"
                value={newGame.title}
                onChange={(e) => {
                  setNewGame({ ...newGame, title: e.target.value });
                  if (createFieldErrors.title) {
                    setCreateFieldErrors((prev) => ({ ...prev, title: "" }));
                  }
                }}
              />
              <FieldError message={createFieldErrors.title} />

              <label>Sport</label>
              <select
                className="auth-input"
                value={newGame.sport}
                onChange={(e) => setNewGame({ ...newGame, sport: e.target.value })}
              >
                {["badminton", "football", "cricket", "basketball", "tennis", "volleyball", "table_tennis", "running", "other"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              <label>Venue Name</label>
              <input
                type="text"
                className="auth-input"
                placeholder="e.g. Decathlon Arena"
                value={newGame.venue_name}
                onChange={(e) => {
                  setNewGame({ ...newGame, venue_name: e.target.value });
                  if (createFieldErrors.venue_name) {
                    setCreateFieldErrors((prev) => ({ ...prev, venue_name: "" }));
                  }
                }}
              />
              <FieldError message={createFieldErrors.venue_name} />

              <label>Address</label>
              <input
                type="text"
                className="auth-input"
                placeholder="Venue address"
                value={newGame.address}
                onChange={(e) => {
                  setNewGame({ ...newGame, address: e.target.value });
                  if (createFieldErrors.address) {
                    setCreateFieldErrors((prev) => ({ ...prev, address: "" }));
                  }
                }}
              />
              <FieldError message={createFieldErrors.address} />

              <label>Pin Location on Map</label>
              <Suspense fallback={<p className="panel-hint">Loading map...</p>}>
                <LocationPicker
                  addressText={newGame.address}
                  onAddressTextChange={(addr) => {
                    setNewGame((current) => ({ ...current, address: addr }));
                    if (createFieldErrors.address) {
                      setCreateFieldErrors((prev) => ({ ...prev, address: "" }));
                    }
                  }}
                  latitude={newGame.latitude}
                  longitude={newGame.longitude}
                  onLocationChange={({ latitude, longitude }) => {
                    setPinError("");
                    setNewGame((current) => ({ ...current, latitude, longitude }));
                  }}
                  error={pinError}
                />
              </Suspense>

              <div className="panel-time-row">
                <div>
                  <label>Date</label>
                  <input
                    type="date"
                    className="auth-input datetime-input"
                    value={newGame.date}
                    onChange={(e) => {
                      setNewGame({ ...newGame, date: e.target.value });
                      if (createFieldErrors.date) {
                        setCreateFieldErrors((prev) => ({ ...prev, date: "" }));
                      }
                    }}
                  />
                  <FieldError message={createFieldErrors.date} />
                </div>
                <div>
                  <label>Time</label>
                  <input
                    type="time"
                    className="auth-input datetime-input"
                    value={newGame.time}
                    onChange={(e) => {
                      setNewGame({ ...newGame, time: e.target.value });
                      if (createFieldErrors.time) {
                        setCreateFieldErrors((prev) => ({ ...prev, time: "" }));
                      }
                    }}
                  />
                  <FieldError message={createFieldErrors.time} />
                </div>
              </div>

              <div className="recurrence-option">
                <label className="premium-choice">
                  <input
                    type="checkbox"
                    checked={newGame.repeat_weekly}
                    disabled={!isPlus}
                    onChange={(event) => setNewGame({
                      ...newGame,
                      repeat_weekly: event.target.checked,
                      repeat_until: newGame.repeat_until < newGame.date
                        ? getDateAfterDays(newGame.date, 28)
                        : newGame.repeat_until,
                    })}
                  />
                  Repeat weekly
                </label>
                {!isPlus && (
                  <button
                    type="button"
                    className="premium-inline-link"
                    onClick={() => {
                      setShowCreateModal(false);
                      setActiveTab("premium");
                    }}
                  >
                    Unlock recurring games with Plus
                  </button>
                )}
              </div>
              {newGame.repeat_weekly && isPlus && (
                <div className="recurrence-fields">
                  <span className="panel-label">Repeat on</span>
                  <div className="recurrence-days">
                    {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, weekday) => (
                      <button
                        key={label}
                        type="button"
                        className={`filter-chip ${newGame.repeat_days.includes(weekday) ? "active" : ""}`}
                        aria-pressed={newGame.repeat_days.includes(weekday)}
                        onClick={() => setNewGame({
                          ...newGame,
                          repeat_days: newGame.repeat_days.includes(weekday)
                            ? newGame.repeat_days.filter((day) => day !== weekday)
                            : [...newGame.repeat_days, weekday],
                        })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="panel-label" htmlFor="recurrence-until">Schedule through</label>
                  <input
                    id="recurrence-until"
                    type="date"
                    className="auth-input datetime-input"
                    min={newGame.date}
                    max={getDateAfterDays(newGame.date, 365)}
                    value={newGame.repeat_until}
                    onChange={(event) => setNewGame({ ...newGame, repeat_until: event.target.value })}
                  />
                  <p className="panel-hint">Creates one game for each selected weekday, up to one year ahead.</p>
                </div>
              )}

              <label>Maximum players</label>
              <input
                type="number"
                min="2"
                max="100"
                className="auth-input"
                value={newGame.max_players}
                onChange={(e) => {
                  setNewGame({ ...newGame, max_players: e.target.value });
                  if (createFieldErrors.max_players) {
                    setCreateFieldErrors((prev) => ({ ...prev, max_players: "" }));
                  }
                }}
              />
              <FieldError message={createFieldErrors.max_players} />

              <label>Skill level</label>
              <select
                className="auth-input"
                value={newGame.skill_level}
                onChange={(e) => setNewGame({ ...newGame, skill_level: e.target.value })}
              >
                {["any", "beginner", "intermediate", "advanced"].map((level) => (
                  <option key={level} value={level}>{level}</option>
                ))}
              </select>

              <label>Matchmaking preference</label>
              <button
                type="button"
                className={`filter-chip ${newGame.females_only ? "active" : ""}`}
                aria-pressed={newGame.females_only}
                style={{ alignSelf: "flex-start", marginBottom: 12 }}
                onClick={() =>
                  setNewGame((current) => ({
                    ...current,
                    females_only: !current.females_only,
                  }))
                }
              >
                {newGame.females_only ? "✓ Females only" : "Females only"}
              </button>

              {createError && <p className="panel-error" role="alert">{createError}</p>}

              <div className="panel-actions" style={{ marginTop: 16 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={closeCreateModal}
                >
                  Back
                </button>
                <button type="submit" className="btn-primary">
                  Publish Game
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {inspectingHost && (
        <PlayerProfileModal
          player={inspectingHost}
          onClose={() => setInspectingHost(null)}
        />
      )}
    </div>
  );
}

export default Dashboard;
