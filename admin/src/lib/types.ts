export type Employee = {
  id: number;
  name: string;
  whatsappNumber: string;
  dineEaseUsername: string | null;
  hasCredentials: boolean;
  isActive: boolean;
  lunchReminderTime: string | null;
  dinnerReminderTime: string | null;
  state: string;
  stateUpdatedAt: string | null;
  dupe: boolean;
};

export type Booking = {
  id: number;
  employeeId: number;
  employeeName: string;
  dineEaseId: string | null;
  date: string;
  meal: string;
  food: string;
  quantity: number;
  total: number;
  referenceId: string | null;
  status: string;
  createdAt: string;
};

export type BotStatus = {
  connected: boolean;
  hasQR?: boolean;
  uptime?: number;
  unreachable?: boolean;
} | null;

export type ActionResult = { ok: true } | { ok: false; error: string };
