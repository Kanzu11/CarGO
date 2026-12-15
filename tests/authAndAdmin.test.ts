import { beforeEach, describe, expect, it } from "vitest";
import {
  buildAuthUser,
  canSimulateTraffic,
  canSwitchAppMode,
  isSuperAdminEmail,
  isValidEmail,
  resolveAppModeForUser,
  SUPER_ADMIN_EMAIL,
  validateDriverSignup,
} from "@/lib/auth";
import { CITIES } from "@/lib/cities";
import { lockedFare, quoteAllTiers } from "@/lib/fare";
import { FleetSimulator } from "@/lib/fleetSimulator";
import { useFleetStore } from "@/store/useFleetStore";

describe("Auth, Google/Email login, Super Admin (kanzedinakmel0@gmail.com) & Tariff Multiplier", () => {
  beforeEach(() => {
    const memory = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => memory.get(k) ?? null,
        setItem: (k: string, v: string) => memory.set(k, v),
        removeItem: (k: string) => memory.delete(k),
        clear: () => memory.clear(),
      },
    });
    useFleetStore.setState({
      cityId: "addis",
      mode: "rider",
      riderStep: "tier",
      pickup: CITIES.addis.landmarks[0]!,
      destination: CITIES.addis.landmarks[1]!,
      selectedTier: "bajaj",
      paymentMethod: "telebirr",
      activeRiderTripId: null,
      persistedRiderTrip: null,
      authUser: null,
      authModalOpen: false,
      pendingRideOrderAfterAuth: false,
      adminModalOpen: false,
      fareMultiplier: 1,
      systemAnnouncement: null,
    });
  });

  it("grants super_admin exclusively to kanzedinakmel0@gmail.com", () => {
    expect(SUPER_ADMIN_EMAIL).toBe("kanzedinakmel0@gmail.com");
    expect(isSuperAdminEmail("kanzedinakmel0@gmail.com")).toBe(true);
    expect(isSuperAdminEmail("  KanzedinAkmel0@GMAIL.COM  ")).toBe(true);
    expect(isSuperAdminEmail("other.admin@gmail.com")).toBe(false);
    expect(isSuperAdminEmail(null)).toBe(false);

    expect(isValidEmail("user@example.com")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);

    const admin = buildAuthUser("kanzedinakmel0@gmail.com", "google");
    expect(admin.role).toBe("super_admin");
    expect(admin.provider).toBe("google");

    const rider = buildAuthUser("rider@gmail.com", "email", "Selam Tesfaye");
    expect(rider.role).toBe("rider");
    expect(rider.initials).toBe("ST");
  });

  it("prompts auth on ride order and automatically dispatches the pending ride after Email or Google login", () => {
    const sim = new FleetSimulator("addis");
    useFleetStore.getState().bindTransportSend((msg) => sim.handleClientMessage(msg, 1_700_000_000_000));
    const unsub = sim.subscribe((msg) => useFleetStore.getState().applyServerMessage(msg));

    useFleetStore.getState().openAuthModal(true);
    expect(useFleetStore.getState().authModalOpen).toBe(true);
    expect(useFleetStore.getState().pendingRideOrderAfterAuth).toBe(true);

    const signedIn = useFleetStore.getState().signInWithGoogle("abebe@gmail.com", "Abebe Bikila");
    expect(signedIn.role).toBe("rider");
    expect(useFleetStore.getState().authModalOpen).toBe(false);
    expect(useFleetStore.getState().pendingRideOrderAfterAuth).toBe(false);
    expect(useFleetStore.getState().riderStep).toBe("trip");
    expect(useFleetStore.getState().activeRiderTripId).toBeTruthy();

    useFleetStore.getState().signOut();
    expect(useFleetStore.getState().authUser).toBeNull();
    unsub();
  });

  it("blocks Super Admin operations for regular riders and executes them for kanzedinakmel0@gmail.com", () => {
    const sim = new FleetSimulator("addis");
    useFleetStore.getState().bindTransportSend((msg) => sim.handleClientMessage(msg, 1_700_000_000_000));
    const unsub = sim.subscribe((msg) => useFleetStore.getState().applyServerMessage(msg));

    // Regular email login cannot execute admin controls
    useFleetStore.getState().signInWithEmail("rider@example.com");
    expect(useFleetStore.getState().adminSetFareMultiplier(1.5)).toBe(false);
    expect(useFleetStore.getState().adminSetAnnouncement("Blocked")).toBe(false);
    expect(useFleetStore.getState().adminSpawnVehicle("bajaj")).toBe(false);
    expect(useFleetStore.getState().adminClearAllAlerts()).toBe(false);
    useFleetStore.getState().setAdminModalOpen(true);
    expect(useFleetStore.getState().adminModalOpen).toBe(false);

    // Super Admin login unlocks full fleet & fare controls
    const adminUser = useFleetStore.getState().signInWithEmail("kanzedinakmel0@gmail.com");
    expect(adminUser.role).toBe("super_admin");
    useFleetStore.getState().setAdminModalOpen(true);
    expect(useFleetStore.getState().adminModalOpen).toBe(true);

    expect(useFleetStore.getState().adminSetFareMultiplier(1.25)).toBe(true);
    expect(useFleetStore.getState().fareMultiplier).toBe(1.25);

    expect(useFleetStore.getState().adminSetAnnouncement("Zero surge in Bole today")).toBe(true);
    expect(useFleetStore.getState().systemAnnouncement).toBe("Zero surge in Bole today");

    const beforeCount = sim.getSnapshot().vehicles.length;
    expect(useFleetStore.getState().adminSpawnVehicle("cargo")).toBe(true);
    expect(sim.getSnapshot().vehicles.length).toBe(beforeCount + 1);

    const targetUnit = sim.getSnapshot().vehicles[0]!;
    sim.handleClientMessage({ type: "ops.flag", vehicleId: targetUnit.id, flagged: true });
    expect(sim.getSnapshot().vehicles.some((v) => v.status === "alert")).toBe(true);

    expect(useFleetStore.getState().adminClearAllAlerts()).toBe(true);
    expect(sim.getSnapshot().vehicles.some((v) => v.status === "alert")).toBe(false);

    unsub();
  });

  it("scales locked fares cleanly with admin tariff multipliers", () => {
    const base = lockedFare("economy", 4.5, 1);
    const surge = lockedFare("economy", 4.5, 1.5);
    const promo = lockedFare("economy", 4.5, 0.8);
    expect(surge).toBeGreaterThan(base);
    expect(promo).toBeLessThan(base);

    const quotes = quoteAllTiers(4.5, 1.25);
    expect(quotes.bajaj.fareEtb).toBeGreaterThanOrEqual(lockedFare("bajaj", 4.5, 1));
  });

  it("enforces Super-Admin-only traffic/view switching and separate Rider vs Driver vehicle signup", () => {
    const sim = new FleetSimulator("addis");
    useFleetStore.getState().bindTransportSend((msg) => sim.handleClientMessage(msg, 1_700_000_000_000));
    const unsub = sim.subscribe((msg) => useFleetStore.getState().applyServerMessage(msg));

    // Guests cannot toggle driver mode or pause traffic simulation
    useFleetStore.getState().setMode("driver");
    expect(useFleetStore.getState().mode).toBe("rider");
    useFleetStore.getState().setTrafficEnabled(false);
    expect(useFleetStore.getState().trafficEnabled).toBe(true);
    expect(canSwitchAppMode(null)).toBe(false);
    expect(canSimulateTraffic(null)).toBe(false);

    // Driver signup validates car & license info and locks driver view + fleet unit
    expect(
      validateDriverSignup(
        {
          tier: "economy",
          model: "Toyota Corolla",
          year: 2018,
          color: "Blue & White",
          plate: "abc",
          licenseNumber: "AA-DL-1234",
        },
        "0911223344",
      ),
    ).toBe("plate");

    const driverUser = useFleetStore.getState().signInWithEmail("bekele@cargo.et", "Bekele Tadesse", {
      role: "driver",
      phone: "0911223344",
      vehicle: {
        tier: "minivan",
        model: "Toyota HiAce",
        year: 2019,
        color: "Blue & White",
        plate: "3-A 55219",
        licenseNumber: "OR-DL-55219",
      },
    });

    expect(driverUser.role).toBe("driver");
    expect(driverUser.vehicle?.plate).toBe("3-A 55219");
    expect(useFleetStore.getState().mode).toBe("driver");
    // Drivers cannot switch into rider booking or pause traffic
    useFleetStore.getState().setMode("rider");
    expect(useFleetStore.getState().mode).toBe("driver");
    useFleetStore.getState().setTrafficEnabled(false);
    expect(useFleetStore.getState().trafficEnabled).toBe(true);

    const playerUnit = sim.getSnapshot().vehicles.find((v) => v.isPlayerDriver);
    expect(playerUnit?.tier).toBe("minivan");
    expect(playerUnit?.plate).toBe("3-A 55219");
    expect(playerUnit?.driver.name).toBe("Bekele Tadesse");
    expect(playerUnit?.vehicleLabel).toBe("Toyota HiAce · 2019 · Blue & White");

    // Sign out resets mode & vehicle, and signing back in restores Driver registration automatically
    useFleetStore.getState().signOut();
    expect(useFleetStore.getState().mode).toBe("rider");
    const returningDriver = useFleetStore.getState().signInWithEmail("bekele@cargo.et");
    expect(returningDriver.role).toBe("driver");
    expect(useFleetStore.getState().mode).toBe("driver");

    // Super Admin exclusively unlocks view switching + traffic toggle
    const adminUser = useFleetStore.getState().signInWithGoogle(SUPER_ADMIN_EMAIL);
    expect(canSwitchAppMode(adminUser)).toBe(true);
    expect(canSimulateTraffic(adminUser)).toBe(true);
    expect(resolveAppModeForUser(adminUser, "driver")).toBe("driver");
    useFleetStore.getState().setMode("driver");
    expect(useFleetStore.getState().mode).toBe("driver");
    useFleetStore.getState().setMode("rider");
    expect(useFleetStore.getState().mode).toBe("rider");
    useFleetStore.getState().setTrafficEnabled(false);
    expect(useFleetStore.getState().trafficEnabled).toBe(false);

    unsub();
  });
});
