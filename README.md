# 🍽️ DineEase WhatsApp Bot

> An intelligent, automated WhatsApp bot that lets employees browse menus, order meals, add daily specials, and manage meal reminders on [DineEase](https://dineeas.com) directly from WhatsApp.

---

## 📑 Table of Contents

- [✨ Features](#-features)
- [🏗️ Architecture & Tech Stack](#️-architecture--tech-stack)
- [🔄 End-to-End System Workflow & Architecture](#-end-to-end-system-workflow--architecture)
  - [1. High-Level Concept](#1-high-level-concept)
  - [2. Database Schema Blueprint](#2-database-schema-blueprint)
  - [3. End-to-End User Workflows](#3-end-to-end-user-workflows)
  - [4. DineEase HTTP Automation Engine](#4-dineease-http-automation-engine)
  - [5. Project Directory Map](#5-project-directory-map)
- [📋 Prerequisites](#-prerequisites)
- [🚀 Quick Start & Installation](#-quick-start--installation)
- [📱 Linking Your WhatsApp Account](#-linking-your-whatsapp-account)
- [💬 Complete User Guide & Commands](#-complete-user-guide--commands)
  - [1. First-Time Setup & Login](#1-first-time-setup--login)
  - [2. Ordering Food](#2-ordering-food)
  - [3. Lunch & Specials Combo Flow (Game Changer)](#3-lunch--specials-combo-flow)
  - [4. Daily Reminder Scheduling](#4-daily-reminder-scheduling)
  - [5. Account & Security Commands](#5-account--security-commands)
- [🌐 Web Dashboard & QR Management](#-web-dashboard--qr-management)
- [☁️ Production Deployment (Render)](#️-production-deployment-render)
- [🛠️ Troubleshooting & FAQs](#️-troubleshooting--faqs)

---

## ✨ Features

- **⚡ Fast & Lightweight**: Powered by direct HTTP requests & Cheerio HTML scraping—zero heavy headless browser (Playwright/Puppeteer) overhead.
- **🍱 Unified Lunch & Specials Flow**: Order standard lunch, add today's specials, or directly book lunch with a single tap (`N` / `SKIP`).
- **⏰ Smart Daily Meal Reminders**: Set automated lunch and dinner reminders with presets or custom time slots.
- **🔒 Persistent Database Session**: WhatsApp authentication credentials are saved in PostgreSQL via Prisma, persisting across restarts and deployments.
- **📱 Clean Web QR Interface**: Scan the WhatsApp login QR code via terminal or web browser (`/qr`) with auto-refresh.
- **🔄 Auto Cart Recovery**: If a user session expires or restarts mid-order, the bot automatically re-populates the DineEase plate before checkout.

---

## 🏗️ Architecture & Tech Stack

| Layer | Technology | File Reference | Purpose |
| :--- | :--- | :--- | :--- |
| **Language** | [TypeScript](https://www.typescriptlang.org/) / Node.js 18+ | [`package.json`](file:///c:/Users/anees/WhtsappBot/package.json) | Type-safe backend application logic |
| **WhatsApp Client** | [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys) | [`src/bot/client.ts`](file:///c:/Users/anees/WhtsappBot/src/bot/client.ts) | WhatsApp Multi-Device Web API socket |
| **Database & ORM** | [Prisma](https://www.prisma.io/) + [PostgreSQL](https://www.postgresql.org/) (Supabase) | [`prisma/schema.prisma`](file:///c:/Users/anees/WhtsappBot/prisma/schema.prisma) | Stores employee data, states, auth sessions & bookings |
| **DineEase Automation** | [Cheerio](https://cheerio.js.org/) + Native `fetch` | [`src/automation/dineEase.ts`](file:///c:/Users/anees/WhtsappBot/src/automation/dineEase.ts) | Session cookies, menu scraping, plate adding & checkout |
| **Scheduler** | [node-cron](https://github.com/node-cron/node-cron) | [`src/scheduler/daily.ts`](file:///c:/Users/anees/WhtsappBot/src/scheduler/daily.ts) | Minute-by-minute reminders and 10-minute order timeout sweeper |
| **Web Server** | [Express](https://expressjs.com/) | [`src/index.ts`](file:///c:/Users/anees/WhtsappBot/src/index.ts) | Web dashboard, health checks, and browser QR scanner |

---

## 🔄 End-to-End System Workflow & Architecture

### 1. High-Level Concept

```
  ┌────────────────┐         ┌────────────────────────┐         ┌─────────────────────┐
  │                │ WhatsApp│  WhatsApp Bot Engine   │  HTTP   │   DineEase Portal   │
  │    Employee    │◄───────►│ (Baileys + State Mach) │◄───────►│  (dineeas.com/login)│
  │ (WhatsApp App) │ Messages│                        │ Cheerio │                     │
  └────────────────┘         └───────────┬────────────┘         └─────────────────────┘
                                         │
                                         ▼
                             ┌────────────────────────┐
                             │  PostgreSQL (Supabase) │
                             │  via Prisma ORM        │
                             └────────────────────────┘
```

The system automates employee daily food ordering on the [DineEase](https://dineeas.com) cafeteria portal directly via WhatsApp.
Instead of running heavy headless browsers like Puppeteer or Selenium (which consume 500MB+ RAM and crash on small servers), this bot uses **direct HTTP requests with Cheerio HTML scraping** and session cookies. It runs ultra-fast with minimal RAM on Render.

---

### 2. Database Schema Blueprint

```mermaid
erDiagram
    Employee ||--|| ConversationState : "has one"
    Employee ||--o{ Booking : "places many"
    
    Employee {
        int id PK
        string name
        string whatsappNumber UK
        string dineEaseUsername
        string dineEasePassword
        string lunchReminderTime
        string dinnerReminderTime
    }
    
    ConversationState {
        int id PK
        int employeeId FK
        string state
        string selectedMeal
        string selectedFood
        float cartTotal
        datetime lastUpdatedAt
    }
    
    Booking {
        int id PK
        int employeeId FK
        datetime date
        string meal
        string food
        int quantity
        float total
        string referenceId
        string status
    }

    BaileysAuth {
        string id PK
        string data
    }
```

- **`Employee`**: Holds user identity, encrypted credentials, and reminder preferences.
- **`ConversationState`**: Stores the employee's current state (e.g., `FOOD_SELECTION_PENDING`) so multi-turn chats know what the user is replying to.
- **`Booking`**: Full audit log of all successful or failed orders with DineEase Reference IDs.
- **`BaileysAuth`**: WhatsApp connection session stored in PostgreSQL so server restarts don't require scanning QR codes again.

---

### 3. End-to-End User Workflows

#### Flow A: First-Time User Onboarding & Login

```mermaid
sequenceDiagram
    autonumber
    actor User as Employee (WhatsApp)
    participant Bot as Handlers (handlers.ts)
    participant DB as Prisma / Postgres
    participant Web as DineEase (dineEase.ts)

    User->>Bot: "HI" / "START"
    Bot->>DB: Check Employee record
    alt Credentials missing
        Bot-->>User: "Welcome! Enter your DineEase Username:"
        User->>Bot: "T10602"
        Bot->>DB: Save username -> State: AWAITING_PASSWORD
        Bot-->>User: "Enter your DineEase Password:"
        User->>Bot: "SecretPass@123"
        Bot->>Web: verifyAndSaveSession()
        Web-->>Bot: Login verified
        Bot->>DB: Save password -> State: IDLE
        Bot-->>User: "✅ Credentials verified! Ready to order."
    end
```

---

#### Flow B: Ordering Food (With Lunch + Specials Combo)

This is the primary flow implemented across [`handlers.ts`](file:///c:/Users/anees/WhtsappBot/src/bot/handlers.ts) and [`dineEase.ts`](file:///c:/Users/anees/WhtsappBot/src/automation/dineEase.ts):

```mermaid
sequenceDiagram
    autonumber
    actor User as Employee
    participant Bot as Bot Engine
    participant DE as DineEase Portal

    User->>Bot: "HI" / "MENU"
    Bot-->>User: 🍱 Choose meal: A. Breakfast | B. Lunch | C. Dinner
    
    User->>Bot: "B" (Lunch)
    Bot->>DE: scrapeAvailableFood(Lunch) + scrapeSpecials()
    DE-->>Bot: Returns dishes + cutoff time + live specials
    Bot-->>User: 🍛 Lunch Options: A. Veg Lunch - Red Rice (₹0) | B. White Rice (₹0)...
    
    User->>Bot: "A"
    Bot->>DE: addToPlateAndVerify(Lunch item)
    DE-->>Bot: Item added to DineEase cart
    
    alt Specials available on DineEase
        Bot-->>User: ⭐ Would you like to add a Special?<br/>A. Chicken Biryani (₹80)<br/>Reply letter or N / SKIP
        alt User picks Special "A"
            User->>Bot: "A"
            Bot->>DE: addSpecialToPlateAndVerify(Chicken Biryani)
            Bot-->>User: ⚠️ REVIEW COMBO ORDER<br/>• Lunch: Veg Red Rice (₹0)<br/>• Special: Chicken Biryani (₹80)<br/>Total: ₹80<br/>P - PROCEED | C - CANCEL
        else User Skips Special
            User->>Bot: "N"
            Bot-->>User: ⚠️ REVIEW ORDER<br/>Lunch: Veg Red Rice<br/>Total: ₹0<br/>P - PROCEED | C - CANCEL
        end
    end
    
    User->>Bot: "P" (Proceed)
    Bot->>DE: processFinalOrder() -> Clicks "Pay in Store"
    DE-->>Bot: Order confirmed with Reference ID: 2862382756
    Bot-->>User: ✅ Order Confirmed!<br/>Reference ID: 2862382756<br/>Meal booked for tomorrow.
```

---

#### Flow C: Smart Daily Reminders & Background Automation

The bot proactively reminds users so they never miss lunch/dinner order deadlines.

1. **Every Minute Cron ([`daily.ts`](file:///c:/Users/anees/WhtsappBot/src/scheduler/daily.ts))**:
   - `node-cron` fires every 60 seconds (`* * * * *`).
   - Checks if current time (HH:MM in Asia/Kolkata) matches any employee's `lunchReminderTime` or `dinnerReminderTime`.
2. **Duplicate Prevention**:
   - Before messaging, it queries both the local database and the DineEase portal (`hasOrderedMealOnWebsite`).
   - If the employee has **already booked**, it skips them silently (no spam).
3. **Interactive WhatsApp Poll**:
   - If not yet booked, it sends a WhatsApp Poll:
     - *“⏰ It's time to book your Lunch!”*
     - Options: `Yes, order lunch` | `No, skip today`
   - Voting `Yes` automatically triggers the menu display and initiates the ordering session.

---

#### Flow D: Session Inactivity Sweeper ([`timeouts.ts`](file:///c:/Users/anees/WhtsappBot/src/bot/timeouts.ts))

To avoid users being permanently stuck in states like `FOOD_SELECTION_PENDING` if they abandon a chat:
- A sweeper runs every 60 seconds.
- Any active conversation inactive for more than **10 minutes** is automatically cleared back to `IDLE`.
- Sends: *“⏳ Your order session timed out. Reply with HI to start over.”*

---

### 4. DineEase HTTP Automation Engine ([dineEase.ts`](file:///c:/Users/anees/WhtsappBot/src/automation/dineEase.ts))

The entire automation uses **HTTP session cookies** without opening a browser window:

1. **Login Session**:
   - Sends a POST request to `https://dineeas.com/login` with employee username and password.
   - Extracts the `Set-Cookie` header (`ci_session`) and saves it in an in-memory session cache.
2. **HTML Parsing with Cheerio**:
   - Loads category pages: `https://dineeas.com/order?category=2`
   - Uses CSS selectors to extract:
     - Cutoff time countdown timer (`#countdown`).
     - Food items, descriptions, prices, and the direct `add-to-plate` URL links.
3. **Cart Checkout**:
   - Fetches the cart modal `#cartModal`.
   - Locates the checkout link: `a[href*="placeorder"]` (Pay in Store).
   - Hits the URL to finalize the booking without credit card steps.
   - Parses the resulting HTML page for `.ord-addr-info` and the `Reference ID`.
4. **Auto-Cart Recovery**:
   - If a worker restarts mid-checkout or a cookie expires, the bot detects an empty cart, re-adds the lunch and special items to the plate automatically, and retries checkout seamlessly.

---

### 5. Project Directory Map

```
c:\Users\anees\WhtsappBot\
├── prisma/
│   └── schema.prisma         # PostgreSQL schema (Employee, Booking, State, BaileysAuth)
├── src/
│   ├── index.ts              # Server startup, Express endpoints (/qr, /status), KeepAlive
│   ├── bot/
│   │   ├── client.ts         # WhatsApp Baileys socket, QR generation & DB session
│   │   ├── handlers.ts       # Central message router & conversational state machine
│   │   ├── stateMachine.ts   # Bot state transitions & DB updates
│   │   ├── timeouts.ts       # 10-minute inactivity session sweeper
│   │   └── prismaAuth.ts     # Baileys WhatsApp credentials stored in Prisma
│   ├── automation/
│   │   └── dineEase.ts       # Direct HTTP scraper, cart manager & checkout logic
│   └── scheduler/
│       └── daily.ts          # node-cron minute-by-minute reminder engine
├── package.json              # Dependencies and build scripts
└── tsconfig.json             # TypeScript compiler settings
```

---

## 📋 Prerequisites

Before setting up, ensure you have:

1. **Node.js** (v18.0.0 or higher) & **npm** installed.
2. A **PostgreSQL Database** (e.g., free tier from [Supabase](https://supabase.com), Neon, or local PostgreSQL).
3. A **WhatsApp account** (phone number) dedicated to running the bot.
4. A **DineEase Employee Account** (Employee ID and password).

---

## 🚀 Quick Start & Installation

### 1. Clone the Repository
```bash
git clone https://github.com/aneesmuhammeed/dineease.git
cd dineease
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Create a `.env` file in the project root:
```env
# PostgreSQL connection string (Supabase transaction pooler or direct connection)
DATABASE_URL="postgresql://postgres.[YOUR_PROJECT]:[YOUR_PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"

# Web dashboard port
PORT=3000

# DineEase portal base URL
DINE_EASE_URL="https://dineeas.com/login"
```

### 4. Push Database Schema
Sync your Prisma schema to your PostgreSQL database:
```bash
npx prisma db push
```

### 5. Build and Start the Bot
```bash
# Compile TypeScript to JavaScript
npm run build

# Start the bot
npm start
```

For development with live reloading:
```bash
npx tsx src/index.ts
```

---

## 📱 Linking Your WhatsApp Account

Once the bot starts, it needs to link to a WhatsApp account:

1. **Terminal Scan**: A QR code will display directly in your terminal.
2. **Browser Scan**: Open your web browser and navigate to:
   ```text
   http://localhost:3000/qr
   ```
3. Open **WhatsApp** on your phone:
   - Tap **Settings** (or the three dots `⋮` on Android).
   - Select **Linked Devices** > **Link a Device**.
   - Point your camera at the QR code on your screen.
4. Once linked, the status on the web dashboard will change to `CONNECTED 🟢`, and the bot is live!

---

## 💬 Complete User Guide & Commands

> 💡 **Quick Tip**: At **any time** and in **any screen**, you can simply reply with **`HI`** (or `MENU`, `START`, `RESTART`) to immediately cancel whatever you are doing and return to the main menu!

### 1. First-Time Setup & Login
When an employee messages the bot for the first time:

```text
User: Hi
Bot:  👋 Welcome to DineEase Bot!
      To automate your DineEase meal orders, I need your login credentials.
      Please enter your DineEase *Employee ID*:

User: T10602
Bot:  Great! Now please enter your DineEase *Password*:

User: ••••••••••••
Bot:  ⏳ Verifying your credentials with DineEase, please wait a moment...
      ✅ Login verified successfully!
```

> **Note**: Credentials are encrypted and verified against DineEase immediately. You can safely delete your password message in WhatsApp after verification.

---

### 2. Ordering Food

Send any greeting (`Hi`, `Menu`, `Start`, `Food`, `Order`) to begin (or simply say `HI` to return to the main menu at any point):

```text
User: Menu
Bot:  Please choose your meal:

      A. Breakfast
      B. Lunch
      C. Dinner
      D. Specials

User: C
Bot:  Searching DineEase menu for Dinner...
      
      🍛 Dinner for 2026-10-20
      (Order before 05:00 PM | ⏳ Time left: 02:45:10)

      A. *Veg Thali* - ₹0
         _Rice, Sambar, Sabzi, Curd_

      B. *Chapathi Set* - ₹0
         _3 Chapathis with Dal and Curry_

User: A
Bot:  Adding *Veg Thali* to the plate... Please wait.

      ⚠️ REVIEW YOUR ORDER
      Date: 2026-10-20
      Meal: Dinner
      Food: Veg Thali
      Quantity: 1
      Total: ₹0

      Are you sure you want to proceed?
      Reply:
      P - PROCEED
      or
      C - CANCEL

User: P
Bot:  Finalizing your order... Please wait.
      
      ✅ Order Confirmed!
      *Reference ID*: 58492
      Your meal has been booked on 2026-10-20.
```

---

### 3. Lunch & Specials Combo Flow

When you choose **Option B (Lunch)**, the bot features a smart 2-step upsell flow:

```text
User: B
Bot:  🍛 Lunch for 2026-10-20
      
      A. *Veg Lunch - Red Rice* - ₹0
      B. *Veg Lunch - White Rice* - ₹0
      C. *Chapathi Lunch* - ₹0

User: A
Bot:  Adding *Veg Lunch - Red Rice* to the plate... Please wait.

      ✅ Added: *Veg Lunch - Red Rice*

      ⭐ Would you like to add a Special to your lunch?

      A. *Chicken Biryani* - ₹80
      B. *Fish Fry* - ₹50
      C. *Gulab Jamun* - ₹30

      Reply with the letter (A, B, C...) to add, or reply *N* / *SKIP* for lunch directly book it.
```

#### Flow A: Lunch Only (Direct Instant Booking)
If you don't want a special, reply `N` or `SKIP`:
```text
User: N
Bot:  Finalizing your lunch order... Please wait.
      
      ✅ Order Confirmed!
      *Reference ID*: 58493
      Your lunch has been booked on 2026-10-20.
```
*(No extra confirmation step needed! It books your lunch immediately).*

#### Flow B: Combo Order (Lunch + Special)
If you want to add a special, reply with its letter:
```text
User: A
Bot:  Adding *Chicken Biryani* to your plate... Please wait.

      ⚠️ REVIEW YOUR COMBO ORDER
      Date: 2026-10-20
      • Lunch: Veg Lunch - Red Rice (₹0)
      • Special: Chicken Biryani (₹80)
      Total: ₹80

      Are you sure you want to proceed?
      Reply:
      P - PROCEED  |  C - CANCEL

User: P
Bot:  Finalizing your order... Please wait.

      ✅ Order Confirmed!
      *Reference ID*: 58494
      *Item*: Veg Lunch - Red Rice + Chicken Biryani
      *Total*: ₹80
      Your meal has been booked on 2026-10-20.
```

---

### 4. Daily Reminder Scheduling

Configure the bot to automatically alert you before daily cutoff times:

| Action | Command | Description |
| :--- | :--- | :--- |
| **Configure Times** | `SETTIME` or `TIME` | Interactive prompt to configure Lunch or Dinner times |
| **Turn Off All** | `STOP ALL` or `OFF ALL` | Disables both Lunch and Dinner daily reminders |
| **Turn Off Lunch** | `STOP LUNCH` | Disables only lunch reminder |
| **Turn Off Dinner** | `STOP DINNER` | Disables only dinner reminder |
| **Interactive Menu** | `STOP` or `OFF` | Choose which reminder to disable |

#### Preset & Custom Slots:
- **Lunch Presets**: `05:30 PM`, `08:00 PM`, `09:30 PM`, or enter custom `HH:MM AM/PM` (must be before 10:00 PM).
- **Dinner Presets**: `10:00 AM`, `12:30 PM`, `03:30 PM`, or enter custom `HH:MM AM/PM` (must be before 05:00 PM).

---

### 5. Account & Security Commands

| Command | Action |
| :--- | :--- |
| `HI` / `MENU` / `START` | **Return to Main Menu**: Simply reply `HI` at any point to cancel whatever you're doing and reopen the main meal menu |
| `C` / `CANCEL` | Cancels any ongoing order or time configuration and returns to IDLE |
| `RESET CREDENTIALS` / `LOGOUT` | Erases your stored DineEase Employee ID and password from the database |
| `HELP` / `COMMANDS` | Displays the full help guide and list of available commands |

---

## 🌐 Web Dashboard & QR Management

The bot runs a built-in Express server accessible at port `3000` (or your assigned cloud port):

- **Dashboard (`/`)**: Shows live bot status, connection badge, and session controls.
- **Health Check (`/status`)**: Returns JSON status for uptime monitoring:
  ```json
  {
    "connected": true,
    "hasQR": false,
    "uptime": 86400,
    "timestamp": "2026-10-20T00:00:00.000Z"
  }
  ```
- **QR Code Scanner (`/qr`)**: Shows the live QR code with auto-refresh every 8 seconds.
- **Session Reset (`/reset`)**: Disconnects the socket and generates a fresh session QR.

---

## ☁️ Production Deployment (Render)

This bot is production-ready for deployment as a **Web Service** on [Render](https://render.com):

1. Connect your GitHub repository to Render.
2. Select **Web Service**.
3. Configure the service settings:
   - **Environment**: `Node`
   - **Build Command**:
     ```bash
     npm install && npx prisma generate && npm run build
     ```
   - **Start Command**:
     ```bash
     npm start
     ```
4. Add the following **Environment Variables**:
   - `DATABASE_URL`: Your Supabase/PostgreSQL connection string.
   - `PORT`: `3000`
   - `DINE_EASE_URL`: `https://dineeas.com/login`
   - `RENDER_EXTERNAL_URL`: `https://your-service-name.onrender.com` *(enables built-in keep-alive ping)*
5. Once deployed, open `https://your-service-name.onrender.com/qr` to link your WhatsApp account.

---

## 🛠️ Troubleshooting & FAQs

### Q: Why did the bot say "Session expired"?
Confirmations have a **10-minute inactivity timeout**. If you don't reply within 10 minutes, the session resets to prevent accidental stale orders. Simply reply with `HI` to start again.

### Q: How do I change my DineEase password?
Reply with `RESET CREDENTIALS`. The bot will erase your stored login and ask you to enter your Employee ID and new password on the next message.

### Q: Does the bot store my WhatsApp messages?
No. The bot only reads direct 1-on-1 text messages sent to it. Messages in group chats (`@g.us`) and status updates are completely ignored.

---

## 📄 License
ISC License. Built with ❤️ for seamless meal ordering on DineEase.



