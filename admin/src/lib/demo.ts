import type { Booking, Employee } from "./types";

// Sample data for DEMO_MODE only (no database needed).
const people: [string, string, string | null, string | null, string | null, boolean][] = [
  ["Aarav Nair", "919847000001@s.whatsapp.net", "T10602", "17:30", "10:00", true],
  ["Meera Iyer", "919847000002@s.whatsapp.net", "T10615", "20:00", null, true],
  ["Rohan Das", "919847000003@s.whatsapp.net", "T10688", "21:30", "12:30", true],
  ["Sneha Menon", "919847000004@s.whatsapp.net", "T10701", null, null, true],
  ["Karthik R", "262779151904940@lid", "T10615", "18:00", null, true],
  ["Divya Pillai", "919847000006@s.whatsapp.net", "T10744", "17:30", "15:30", true],
  ["Test User", "262779151900001@lid", null, null, null, true],
  ["Imran Khan", "919847000008@s.whatsapp.net", "T10790", "19:15", null, true],
  ["Anjali Varma", "919847000009@s.whatsapp.net", "T10811", null, "12:30", false],
  ["Vishnu P", "919847000010@s.whatsapp.net", "T10822", "17:30", null, true],
];

const foods: [string, string, number][] = [
  ["Lunch", "Veg Meals", 60],
  ["Lunch", "Chicken Biryani", 110],
  ["Lunch", "Fish Curry Meals", 95],
  ["Dinner", "Chapati & Kurma", 55],
  ["Breakfast", "Idli Sambar", 35],
  ["Lunch", "Veg Meals + Payasam", 85],
];

export function demoData(): { employees: Employee[]; bookings: Booking[] } {
  const now = Date.now();
  const employees: Employee[] = people.map(([name, jid, user, lunch, dinner, active], i) => {
    return {
      id: i + 1,
      name,
      whatsappNumber: jid,
      dineEaseUsername: user,
      hasCredentials: !!user && i !== 7,
      isActive: active,
      lunchReminderTime: lunch,
      dinnerReminderTime: dinner,
      state: i === 2 ? "FIRST_CONFIRMATION_PENDING" : i === 1 ? "MENU_SENT" : "IDLE",
      stateUpdatedAt: new Date(now - (i + 1) * 900_000).toISOString(),
      dupe: user === "T10615",
    };
  });

  const bookings: Booking[] = [];
  let id = 1;
  for (let d = 0; d < 60; d++) {
    const perDay = d === 0 ? 4 : Math.max(1, 1 + ((d * 7) % 4) + (d < 30 ? 2 : 0));
    for (let k = 0; k < perDay; k++) {
      const e = employees[(d * 3 + k * 2) % employees.length];
      const [meal, food, total] = foods[(d + k) % foods.length];
      const failed = (d * 5 + k) % 9 === 0;
      const at = now - d * 86400_000 - k * 2_400_000 - 600_000;
      bookings.push({
        id: id++,
        employeeId: e.id,
        employeeName: e.name,
        dineEaseId: e.dineEaseUsername,
        date: new Date(at + 86400_000).toISOString(),
        meal,
        food,
        quantity: 1,
        total,
        referenceId: failed ? null : String(48200 + id),
        status: failed ? "FAILED" : "SUCCESS",
        createdAt: new Date(at).toISOString(),
      });
    }
  }
  return { employees, bookings };
}
