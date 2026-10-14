# 🎨 DineEase WhatsApp Bot – Complete Flowchart Guide for Excalidraw

This document contains the entire architectural, state-machine, and conversational flow of the **DineEase WhatsApp Bot** (`WhtsappBot`). It is specifically formatted and structured so you can easily draw or auto-import it into **[Excalidraw](https://excalidraw.com)**.

---

## ⚡ Quick Start: 1-Click Import into Excalidraw

> [!TIP]
> **Excalidraw has a built-in Mermaid importer!**
> 1. Open [Excalidraw](https://excalidraw.com).
> 2. Click the **`...` (More tools)** button in the top toolbar (or press `Cmd/Ctrl + P` to open the command palette).
> 3. Select **"Mermaid to Excalidraw"**.
> 4. Copy and paste either of the Mermaid code blocks below (Section 1 or Section 2), and click **Insert**!
> 5. Excalidraw will automatically generate the editable hand-drawn boxes, diamonds, and connecting arrows on your canvas!

---

## 1. Master System Flowchart (Mermaid for Excalidraw)

Copy the block below into Excalidraw's **Mermaid to Excalidraw** tool:

```mermaid
flowchart TD
    %% Global Nodes & Start
    START(["👤 User sends WhatsApp Message"]) --> GATEWAY["📱 Baileys WA Socket\n(messages.upsert)"]
    GATEWAY --> FILTER{"Ignore Group / Broadcast\nor Empty?"}
    FILTER -- Yes --> DROP["🚫 Ignore Message"]
    FILTER -- No --> GET_STATE["🔍 getOrCreateState()\n(Lookup / Auto-create Employee)"]

    %% Global Command Router
    GET_STATE --> CMD_CHECK{"Global Command\nIntercept?"}

    %% Global Commands Branch
    CMD_CHECK -- "HELP" --> RESP_HELP["🤖 Send Bot Commands List"] --> IDLE_STATE
    CMD_CHECK -- "RESET CREDENTIALS" --> RESP_RESET_CRED["🗑️ Clear Username/Password\nPrompt to send 'HI'"] --> IDLE_STATE
    CMD_CHECK -- "RESET DATE" --> RESP_RESET_DATE["🧪 Reset reminder dates\nto 2000-01-01"] --> IDLE_STATE
    CMD_CHECK -- "TRIGGER LUNCH" --> RESP_TRIGGER["🧪 Test WA JID Routing"] --> IDLE_STATE
    CMD_CHECK -- "SETTIME" --> FLOW_SETTIME["⚙️ Daily Reminder Setup Flow\n(State: TIMESET_MEAL_SELECTION)"]
    CMD_CHECK -- "STOP / OFF / TURNOFF" --> FLOW_STOP["🛑 Stop Reminders Menu\n(State: TURNOFF_REMINDER_SELECTION)"]
    CMD_CHECK -- "STOP LUNCH / STOP DINNER / STOP ALL" --> DIRECT_STOP["🛑 Immediately clear reminder\ntime in Database"] --> IDLE_STATE

    %% HI / Start Branch
    CMD_CHECK -- "HI / HELLO / START" --> CHECK_CREDS{"Credentials exist in DB?"}
    
    CHECK_CREDS -- "No (First Time)" --> PROMPT_USER["💬 'Enter your DineEase Username:'\nState: AWAITING_USERNAME"]
    PROMPT_USER --> RCV_USER["👤 Sends Username"] --> SAVE_USER["💾 Save Username in DB\nPrompt: 'Enter Password:'\nState: AWAITING_PASSWORD"]
    SAVE_USER --> RCV_PASS["👤 Sends Password"] --> VERIFY_PASS{"Verify Login &\nCheck Next Screen Content"}
    VERIFY_PASS -- "Failed" --> PASS_ERR["❌ 'Login Failed! Try again'\nState: AWAITING_PASSWORD"]
    VERIFY_PASS -- "Success" --> SAVE_PASS["💾 Save Password in DB\nShow Meal Menu"] --> MENU_SENT_STATE

    CHECK_CREDS -- "Yes" --> PROMPT_MEAL["💬 'Choose your meal:\nA. Breakfast\nB. Lunch\nC. Dinner'\nState: MENU_SENT"]
    PROMPT_MEAL --> MENU_SENT_STATE["State: MENU_SENT"]

    %% Ordering Sub-flow
    CMD_CHECK -- "State-Based Message" --> SWITCH_STATE{"Current State?"}

    SWITCH_STATE -- "MENU_SENT" --> CHOOSE_MEAL{"User Selection\nA / B / C"}
    CHOOSE_MEAL -- "Invalid" --> ERR_MEAL["⚠️ Invalid choice. Reply A, B, or C"]
    CHOOSE_MEAL -- "A, B, or C" --> SCRAPE["🌐 Scrape DineEase Portal\n(Cheerio Session Fetch)"]
    SCRAPE --> HAS_FOOD{"Food Items\nAvailable?"}
    HAS_FOOD -- "No" --> NO_FOOD["❌ 'No food options found'\nReset to IDLE"] --> IDLE_STATE
    HAS_FOOD -- "Yes" --> CACHE_FOOD["💾 Cache Options & Booking Info\nFormat Menu with Prices & Countdown\nState: FOOD_SELECTION_PENDING"]
    
    CACHE_FOOD --> USER_PICK["👤 User picks Item Letter (e.g. 'A')"]
    USER_PICK --> ADD_PLATE["🍽️ addToPlateAndVerify()\n(Fetch addLink -> verify plate)"]
    ADD_PLATE --> ADD_OK{"Success?"}
    ADD_OK -- "Failed" --> ADD_ERR["❌ 'Failed to add to plate'\nReset to IDLE"] --> IDLE_STATE
    ADD_OK -- "Success" --> REVIEW_MSG["⚠️ Send Order Review Card:\n- Date, Meal, Item, Price\n- Reply 'P' (Proceed) or 'C' (Cancel)\nState: FIRST_CONFIRMATION_PENDING"]

    REVIEW_MSG --> CONFIRM_DECISION{"User Reply\nP or C?"}
    CONFIRM_DECISION -- "C / CANCEL" --> ORDER_CANCEL["🛑 Order Cancelled\nReset to IDLE"] --> IDLE_STATE
    CONFIRM_DECISION -- "P / PROCEED" --> PROCESS_ORDER["🚀 processFinalOrder()\n(Pay in Store Link -> Place Order)"]
    
    PROCESS_ORDER --> ORDER_RESULT{"Order Success?"}
    ORDER_RESULT -- "Yes" --> SAVE_BOOKING_OK["✅ Save Booking (SUCCESS)\nSend Order Summary + Ref ID"] --> IDLE_STATE
    ORDER_RESULT -- "No / Duplicate" --> SAVE_BOOKING_FAIL["❌ Save Booking (FAILED)\nSend Error Reason"] --> IDLE_STATE

    %% Reminder Scheduling Sub-flow
    FLOW_SETTIME --> TIME_MENU["💬 Show Current Times\nA. Set Lunch\nB. Set Dinner\nC. Turn off reminders"]
    TIME_MENU --> TIME_CHOICE{"Choice A / B / C?"}
    TIME_CHOICE -- "A (Lunch)" --> LUNCH_PRESETS["💬 Lunch Times:\nA. 05:30 PM\nB. 08:00 PM\nC. 09:30 PM\nD. Custom\nState: TIMESET_LUNCH_POLL"]
    TIME_CHOICE -- "B (Dinner)" --> DINNER_PRESETS["💬 Dinner Times:\nA. 10:00 AM\nB. 12:30 PM\nC. 03:30 PM\nD. Custom\nState: TIMESET_DINNER_POLL"]
    TIME_CHOICE -- "C (Turn off)" --> FLOW_STOP

    LUNCH_PRESETS --> PICK_LUNCH{"Pick A / B / C / D"}
    PICK_LUNCH -- "A, B, C (Preset)" --> DB_SET_LUNCH["💾 Update employee.lunchReminderTime\nSend Confirmation"] --> IDLE_STATE
    PICK_LUNCH -- "D (Custom)" --> WAIT_CUSTOM_L["💬 'Enter HH:MM AM/PM (before 10:00 PM)'\nState: TIMESET_CUSTOM_LUNCH_TIME"]
    WAIT_CUSTOM_L --> PARSE_CUSTOM_L{"Valid time < 22:00?"}
    PARSE_CUSTOM_L -- "Yes" --> DB_SET_LUNCH
    PARSE_CUSTOM_L -- "No" --> ERR_CUSTOM_L["⚠️ Invalid time. Try again"]

    DINNER_PRESETS --> PICK_DINNER{"Pick A / B / C / D"}
    PICK_DINNER -- "A, B, C (Preset)" --> DB_SET_DINNER["💾 Update employee.dinnerReminderTime\nSend Confirmation"] --> IDLE_STATE
    PICK_DINNER -- "D (Custom)" --> WAIT_CUSTOM_D["💬 'Enter HH:MM AM/PM (before 05:00 PM)'\nState: TIMESET_CUSTOM_DINNER_TIME"]
    WAIT_CUSTOM_D --> PARSE_CUSTOM_D{"Valid time < 17:00?"}
    PARSE_CUSTOM_D -- "Yes" --> DB_SET_DINNER
    PARSE_CUSTOM_D -- "No" --> ERR_CUSTOM_D["⚠️ Invalid time. Try again"]

    %% Stop Sub-flow
    FLOW_STOP --> STOP_MENU["💬 Select to turn off:\nA. Lunch\nB. Dinner\nC. All"]
    STOP_MENU --> STOP_ACTION{"Choice A / B / C"}
    STOP_ACTION -- "A" --> STOP_L["💾 Set lunchReminderTime = null"] --> IDLE_STATE
    STOP_ACTION -- "B" --> STOP_D["💾 Set dinnerReminderTime = null"] --> IDLE_STATE
    STOP_ACTION -- "C" --> STOP_ALL["💾 Set both reminder times = null"] --> IDLE_STATE

    %% Background Workers
    subgraph BACKGROUND_CRONS ["⏰ Background Workers (Cron every minute)"]
        CRON_SCHED["⏱️ dailyScheduler (* * * * *)\nMatches currentTime vs Lunch/Dinner time\nChecks lastLunchReminderDate != today"]
        CRON_SCHED --> DISPATCH_ALERT["📢 Sends WA Alert: 'Time to order meal!'\nSets state = MENU_SENT\nUpdates last...ReminderDate"]

        CRON_TIMEOUT["⏱️ timeoutSweeper (* * * * *)\nFinds sessions in PENDING state\nwith lastUpdatedAt > 10 mins ago"]
        CRON_TIMEOUT --> TIMEOUT_ALERT["⌛ Sends: 'Booking confirmation expired'\nResets state to IDLE"]
    end

    IDLE_STATE(["State: IDLE / Session Closed"])
```

---

## 2. Sequence Swimlane Flow (Mermaid for Excalidraw)

You can also paste this sequence diagram into Excalidraw for an actor-by-actor swimlane view:

```mermaid
sequenceDiagram
    autonumber
    actor User as 👤 User (WhatsApp)
    participant WA as 📱 Baileys Client
    participant Bot as 🤖 State Machine & Handlers
    participant DB as 🗄️ PostgreSQL (Prisma)
    participant DineEase as 🌐 DineEase Portal (Cheerio)
    participant Cron as ⏰ Node Cron Sweeper

    Note over User, DineEase: 1. Onboarding / Start Flow
    User->>WA: "HI"
    WA->>Bot: messages.upsert
    Bot->>DB: getOrCreateState(phone)
    DB-->>Bot: employee { dineEaseUsername: null }
    Bot->>DB: updateState(AWAITING_USERNAME)
    Bot-->>WA: "Enter your DineEase Username:"
    WA-->>User: Message
    User->>WA: "john_doe"
    WA->>Bot: handleIncomingMessage
    Bot->>DB: save username, state = AWAITING_PASSWORD
    Bot-->>WA: "Enter your DineEase Password:"
    WA-->>User: Message
    User->>WA: "secret123"
    WA->>Bot: handleIncomingMessage
    Bot->>DB: save password, state = MENU_SENT
    Bot-->>WA: "Choose meal: A. Breakfast | B. Lunch | C. Dinner"
    WA-->>User: Message

    Note over User, DineEase: 2. Food Scraping & Plate Verification
    User->>WA: "B" (Lunch)
    WA->>Bot: handleIncomingMessage
    Bot->>DB: updateState(MEAL_SELECTED)
    Bot-->>WA: "Searching DineEase menu for Lunch..."
    Bot->>DineEase: login(credentials) -> scrapeAvailableFood('Lunch')
    DineEase-->>Bot: { foodOptions, bookingInfo: { pickUpDate, cutoffTime, timeLeft } }
    Bot->>Bot: cache in pendingOptionsCache
    Bot->>DB: updateState(FOOD_SELECTION_PENDING)
    Bot-->>WA: "🍛 Lunch Options:\nA. Biryani - ₹120\nB. Fried Rice - ₹90"
    WA-->>User: Message
    User->>WA: "A"
    WA->>Bot: handleIncomingMessage
    Bot-->>WA: "Adding Biryani to the plate... Please wait."
    Bot->>DineEase: addToPlateAndVerify()
    DineEase-->>Bot: { success: true }
    Bot->>DB: updateState(FIRST_CONFIRMATION_PENDING, selectedFood, cartTotal)
    Bot-->>WA: "⚠️ REVIEW YOUR ORDER\nDate: Tomorrow\nFood: Biryani\nTotal: ₹120\nReply P to Proceed, C to Cancel"
    WA-->>User: Message

    Note over User, DineEase: 3. Order Finalization
    User->>WA: "P" (Proceed)
    WA->>Bot: handleIncomingMessage
    Bot-->>WA: "Finalizing your order... Please wait."
    Bot->>DB: check duplicate booking for date & meal
    Bot->>DineEase: processFinalOrder() (Pay in store -> fetch order details)
    DineEase-->>Bot: { success: true, referenceId: "REF123456", orderDetails }
    Bot->>DB: Booking.create({ status: "SUCCESS", referenceId: "REF123456" })
    Bot->>DB: resetState(IDLE)
    Bot-->>WA: "✅ Order Confirmed!\nReference ID: REF123456\nMeal booked for tomorrow."
    WA-->>User: Message

    Note over Cron, DB: 4. Background Automations
    loop Every 1 Minute
        Cron->>DB: dailyScheduler: Check employee reminder times
        Cron->>DB: timeoutSweeper: Check sessions idle > 10m
    end
```

---

## 3. Excalidraw Visual Architecture Map (Canvas Lanes)

If you are laying out the diagram manually on an Excalidraw whiteboard, use **5 Vertical Swimlanes / Columns**:

```
+-----------------------------------------------------------------------------------------------------------------+
|                                          DINEEASE WHATSAPP BOT ARCHITECTURE                                     |
+-------------------+--------------------+--------------------+--------------------+--------------------------+
|  LANE 1: USER     |  LANE 2: GATEWAY   |  LANE 3: BOT CORE  |  LANE 4: DATABASE  |  LANE 5: AUTOMATION      |
|  (WhatsApp App)   |  (Baileys Socket)  |  (State Machine)   |  (PostgreSQL)      |  (DineEase HTTP/Cheerio) |
+-------------------+--------------------+--------------------+--------------------+--------------------------+
|                   |                    |                    |                    |                          |
|  [User Messages]  |  [Socket Events]   |  [Command Router]  |  [Employee]        |  [DineEase Session]      |
|  - "HI"           |  - messages.upsert |  - SETTIME         |  - whatsappNumber  |  - Cookie Jar            |
|  - "SETTIME"      |  - sendMessage     |  - STOP / OFF      |  - credentials     |  - login(user, pass)     |
|  - "A" / "B"      |  - QR Code (/qr)   |  - RESET...        |  - reminderTimes   |                          |
|  - "P" / "C"      |                    |                    |                    |                          |
|                   |                    |  [Bot States]      |  [Conversation]    |  [Scraper & Orders]      |
|                   |                    |  - IDLE            |  - state           |  - scrapeAvailableFood() |
|                   |                    |  - AWAITING_USER   |  - selectedMeal    |  - addToPlateAndVerify() |
|                   |                    |  - MENU_SENT       |  - selectedFood    |  - processFinalOrder()   |
|                   |                    |  - FOOD_PENDING    |  - lastUpdatedAt   |                          |
|                   |                    |  - CONFIRM_PENDING |                    |                          |
|                   |                    |                    |  [Booking]         |                          |
|                   |                    |  [In-Memory Cache] |  - referenceId     |                          |
|                   |                    |  - pendingOptions  |  - total, status   |                          |
|                   |                    |  - bookingInfo     |                    |                          |
|                   |                    |                    |  [BaileysAuth]     |                          |
|                   |                    |  [Node-Cron]       |  - credentials     |                          |
|                   |                    |  - dailyScheduler  |                    |                          |
|                   |                    |  - timeoutSweeper  |                    |                          |
+-------------------+--------------------+--------------------+--------------------+--------------------------+
```

---

## 4. Complete Card Text Inventory for Excalidraw

Copy-paste these exact text blocks directly into Excalidraw rectangles, diamonds, and notes:

### 🎨 Recommended Color Palette for Excalidraw
| Element Type | Excalidraw Stroke / Fill | Purpose |
| :--- | :--- | :--- |
| **User Inputs** | Blue (`#1971c2` / light blue fill) | Messages sent by user (`HI`, `A`, `P`, `SETTIME`) |
| **Bot Responses** | Teal (`#099268` / light teal fill) | WhatsApp reply cards shown to user |
| **Decision Diamonds** | Orange (`#e8590c` / light orange fill) | Conditions (`Creds exist?`, `A/B/C?`, `Success?`) |
| **Database / State** | Violet (`#6741d9` / light violet fill) | Prisma DB updates & State enum transitions |
| **Automation / Portal** | Yellow / Amber (`#d9480f` / light yellow fill) | Cheerio HTTP requests to `dineeas.com` |
| **Errors & Cancels** | Red (`#c92a2a` / light red fill) | Timeouts, cancellations, failed scraping |

---

### Card Text Blocks (Copy & Paste)

#### 🟩 User Entry & Routing Cards
```text
[Card: User Input]
👤 User sends message
(e.g., "HI", "SETTIME", "STOP")
```

```text
[Card: Gateway Filter]
📱 Baileys Event: messages.upsert
• Check: !fromMe && body != null
• Filter out: @g.us (groups) & broadcast
• Extract remoteJid (WhatsApp ID)
```

```text
[Decision Diamond]
Credentials exist in DB?
• dineEaseUsername != null
• dineEasePassword != null
```

---

#### 🟪 State Machine States (`BotState`)
```text
[Card: State IDLE]
⚪ State: IDLE
User is not currently in an active order
or reminder setup session.
```

```text
[Card: State AWAITING_USERNAME]
🟡 State: AWAITING_USERNAME
Bot prompted: "Enter your DineEase Username:"
Waiting for text reply.
```

```text
[Card: State AWAITING_PASSWORD]
🟡 State: AWAITING_PASSWORD
Bot prompted: "Enter your DineEase Password:"
Waiting for text reply.
```

```text
[Card: State MENU_SENT]
🔵 State: MENU_SENT
Bot sent:
"Please choose your meal:
A. Breakfast
B. Lunch
C. Dinner"
```

```text
[Card: State MEAL_SELECTED]
🟣 State: MEAL_SELECTED
Bot searching DineEase menu...
Executing scrapeAvailableFood(meal).
```

```text
[Card: State FOOD_SELECTION_PENDING]
🔵 State: FOOD_SELECTION_PENDING
Bot displayed food items (A, B, C...)
with prices, description & cutoff countdown.
Waiting for user's letter selection.
```

```text
[Card: State FIRST_CONFIRMATION_PENDING]
🟠 State: FIRST_CONFIRMATION_PENDING
Food added to plate! Review sent:
• Date, Meal, Food, Total
Waiting for "P" (Proceed) or "C" (Cancel).
```

---

#### 🌐 DineEase Automation Cards
```text
[Card: Scrape Menu]
🌐 scrapeAvailableFood(employee, meal)
1. GET dineeas.com/order?category=...
2. Cheerio extracts:
   - Order pickup date
   - Cutoff time & countdown timer
   - Item name, description, price, addLink
3. Saves to pendingOptionsCache
```

```text
[Card: Add to Plate]
🍽️ addToPlateAndVerify(employee, state)
1. GET targetAddLink from menu
2. Verify item in cart modal
3. Return { success: true }
```

```text
[Card: Finalize Order]
🚀 processFinalOrder(employee, state)
1. Check duplicate booking in DB
2. GET payInStoreLink from cartModal
3. Follow 302 redirect to success page
4. Parse Reference ID & Order table
5. Create Prisma Booking (SUCCESS)
```

---

#### ⏰ Reminders & Cron Cards
```text
[Card: Daily Scheduler Cron]
⏰ dailyScheduler (* * * * *)
Runs every 60 seconds:
1. currentTime = HH:MM
2. Matches employee.lunchReminderTime
   or employee.dinnerReminderTime
3. Checks last...ReminderDate != today
4. Sends proactive WhatsApp alert
5. Sets state = MENU_SENT
```

```text
[Card: Timeout Sweeper]
⌛ timeoutSweeper (* * * * *)
Runs every 60 seconds:
1. Finds sessions in:
   FOOD_SELECTION_PENDING
   FIRST_CONFIRMATION_PENDING
2. Where lastUpdatedAt < now - 10 minutes
3. Sends: "⌛ Booking confirmation expired"
4. Calls resetState(employee.id) -> IDLE
```

---

#### ⚙️ Reminder Setup (`SETTIME`) Cards
```text
[Card: Reminder Setup Menu]
⚙️ Command: "SETTIME"
Shows:
• Lunch: 08:00 PM ✅
• Dinner: Turned Off ❌

Options:
A. Set Lunch reminder
B. Set Dinner reminder
C. Turn off reminders
State: TIMESET_MEAL_SELECTION
```

```text
[Card: Preset Times]
State: TIMESET_LUNCH_POLL / TIMESET_DINNER_POLL
Presets:
• A. 05:30 PM (Lunch) / 10:00 AM (Dinner)
• B. 08:00 PM (Lunch) / 12:30 PM (Dinner)
• C. 09:30 PM (Lunch) / 03:30 PM (Dinner)
• D. Custom time (regex HH:MM AM/PM)
```

```text
[Card: Turn Off Reminders]
🛑 Command: "STOP" / "OFF" / "TURNOFF"
Options:
A. Turn off Lunch reminder
B. Turn off Dinner reminder
C. Turn off All reminders
Sets employee reminder times to null in DB.
```

---

#### 🧪 Admin & Diagnostic Commands
```text
[Card: Admin Commands]
• "HELP" -> Prints all commands list
• "RESET CREDENTIALS" -> Clears saved username/password
• "RESET DATE" -> Sets reminder dates to 2000-01-01
• "TRIGGER LUNCH" -> Tests Baileys message routing
• GET /qr -> Serves QR code web page for WhatsApp login
```

---

## 5. Step-by-Step Drawing Checklist for Excalidraw

When drawing in Excalidraw, follow this sequence:
1. **Draw 5 Frames / Containers** for each swimlane (User, Gateway, Bot Core, DB, DineEase).
2. **Add the Start Node** at top left: `User sends WhatsApp Message`.
3. **Add the Command Router**: Branch into `HI`, `SETTIME`, `STOP`, and `HELP`.
4. **Draw Onboarding Loop**: `AWAITING_USERNAME` ➔ `AWAITING_PASSWORD` ➔ `MENU_SENT`.
5. **Draw Core Food Ordering Flow**: `MENU_SENT` ➔ `MEAL_SELECTED` ➔ `FOOD_SELECTION_PENDING` ➔ `FIRST_CONFIRMATION_PENDING` ➔ `IDLE`.
6. **Draw the Automation Boxes**: Connect Bot Core to DineEase Cheerio calls (`scrapeAvailableFood`, `addToPlate`, `processOrder`).
7. **Draw the Database Cylinder**: Connect lines for `Employee`, `ConversationState`, and `Booking`.
8. **Add Background Crons**: Place `dailyScheduler` and `timeoutSweeper` in a dashed-border box at the bottom.
9. **Color Code**: Use the color table from Section 4 to make the diagram visually clear and presentation-ready!
