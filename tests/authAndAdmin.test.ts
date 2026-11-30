import { beforeEach, describe, expect, it } from "vitest";
import {
  buildAuthUser,
  isSuperAdminEmail,
  isValidEmail,
  SUPER_ADMIN_EMAIL,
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
});
