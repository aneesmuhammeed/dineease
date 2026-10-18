# 🚀 Game Changer Architecture: Unified Lunch & Specials Ordering

---

## 📌 Executive Summary & Problem Statement

Currently, when an employee selects **Option B (Lunch)**, the bot only queries `category=2` on DineEase, presents only standard lunch dishes, and allows ordering only one single dish. If an employee also wants to order a Special (which in DineEase is `category=2&subcategory=39`), they are forced to go through a completely separate flow—or cannot order both together if the DineEase portal only allows one order reference per day.

### The Objective
When an employee selects **Lunch (B)**:
1. Fetch and display both **Regular Lunch options** AND a dedicated section for **Today's Specials**.
2. Allow employees to order **just Lunch**, **just a Special**, or **BOTH together in one single stretch** with a single checkout confirmation.

---

## 🔍 How DineEase Handles Lunch & Specials Behind the Scenes

### 1. DineEase URL Hierarchy
* **Standard Lunch:** `https://dineeas.com/order?category=2`
* **Specials:** `https://dineeas.com/order?category=2&subcategory=39`

Notice that in DineEase's database structure, **Specials (`subcategory=39`) is actually a subcategory of Category 2 (Lunch)**! 
* They share the exact same meal category and pickup date.
* Both are available during the lunch window.

### 2. DineEase Cart & Multi-Item Capabilities
* The DineEase website runs on a standard PHP session cart.
* When you call `https://dineeas.com/home/addToCart/40`, it appends item 40 to the session cart array.
* If you then call `https://dineeas.com/home/addToCart/55`, **both items are retained in the session cart simultaneously**.
* When you click **Pay In Store** (`https://dineeas.com/home/placeorder/[REF]?paymentmethod=1&nextday=[DATE]`), DineEase executes a single checkout transaction containing **all items** in that cart!
* **Conclusion:** DineEase *already natively supports* ordering Lunch and Specials together in one single checkout. The limitation was purely inside our bot's conversation flow!

---

## 🎨 3 UX & Architecture Implementation Options

We evaluated three distinct ways to design this in WhatsApp.

---

### Option 1: Unified Menu with Combo / Multi-Select Input (Fastest for Power Users)
Present both Lunch and Specials in one single WhatsApp message, with distinct letter ranges:

```text
🍛 Lunch & Specials for 19 Oct 2026
(Order before 10:00 PM | ⏳ 05:20:10 left)

--- 🍱 REGULAR LUNCH ---
A. Veg Lunch - Red Rice (₹0)
B. Veg Lunch - White Rice (₹0)
C. Chapathi Lunch (₹0)

--- ⭐ TODAY'S SPECIALS ---
D. Chicken Biryani Special (₹80)
E. Fish Fry Addon (₹50)
F. Gulab Jamun Dessert (₹30)

------------------------------------------
Reply with:
• Single letter (e.g., A or D)
• Combo (e.g., A + D or B, E) to order both!
```

#### How it Works:
* If user sends `A`: Adds only Veg Lunch.
* If user sends `D`: Adds only Chicken Biryani Special.
* If user sends `A + D` (or `A, D` or `A D`):
  1. The bot parses both letters (`['A', 'D']`).
  2. Resolves `A` to Lunch item and `D` to Special item.
  3. Sequentially calls `addToCart` for both items.
  4. Shows Review Order with both items and combined total:
     ```text
     ⚠️ REVIEW YOUR COMBO ORDER
     1. Veg Lunch - Red Rice (₹0)
     2. Chicken Biryani Special (₹80)
     Total: ₹80
     
     P - PROCEED  |  C - CANCEL
     ```

#### Pros:
* **Zero extra message hops:** Everything happens in 1 screen.
* Employees love speed: typing `A+D` takes 2 seconds.

#### Cons:
* Some users might type weird formats (`A and D`, `A with D`), requiring smart regex parsing.

---

### Option 2: 2-Step Conversational Pipeline (Recommended & Most Foolproof)
Guide the user through a natural conversational question:

1. **Step 1:** User chooses **B (Lunch)**.
2. Bot displays standard lunch items:
   ```text
   🍛 Choose your Lunch:
   A. Veg Lunch - Red Rice
   B. Veg Lunch - White Rice
   C. Chapathi Lunch
   ```
3. User selects `A`.
4. **Step 2 (The Hook):** Bot checks if Specials are available today on DineEase.
   * If Specials exist, bot replies:
     ```text
     ✅ Added: *Veg Lunch - Red Rice*
     
     ⭐ Would you like to add a Special to your lunch?
     
     A. Chicken Biryani (₹80)
     B. Fish Fry (₹50)
     C. Gulab Jamun (₹30)
     
     Reply with the letter (A, B, C) to add, or reply *N* / *SKIP* for lunch only.
     ```
5. If user picks `A`, bot adds the special and shows the final Review screen with both items. If user replies `N` or `SKIP`, it proceeds with just the lunch.

#### Pros:
* **100% Mobile & Thumb Friendly:** Users only tap single letters (`A`, then `A`, then `P`). Zero formatting confusion.
* **Graceful Degradation:** If DineEase has no specials that day, Step 2 is completely skipped automatically.
* Higher upsell / discovery: Users actually see the specials clearly instead of skimming past a wall of text.

#### Cons:
* 1 additional message exchange (takes ~5 extra seconds).

---

### Option 3: Two Distinct Categories with Cart Persistence
Instead of combining them inside Lunch:
* Keep Menu as:
  ```text
  A. Breakfast
  B. Lunch
  C. Dinner
  D. Specials
  ```
* When an item is selected from Lunch or Specials, the bot keeps the cart open and asks:
  ```text
  Added to plate! Would you like to:
  1. Add more items (Back to menu)
  2. Checkout now
  ```

#### Analysis:
* Over-complicated for a WhatsApp bot. Creates too many menu loops and cart state tracking. Not recommended.

---

## 🏗️ Technical Architecture & Implementation Blueprint

### 1. Scraping Layer (`src/automation/dineEase.ts`)
Currently, `scrapeAvailableFood(employee, 'Lunch')` only queries `category=2`.

#### Implementation:
We can make `scrapeAvailableFood` run parallel fetches for Lunch:
```typescript
// Conceptual design:
const [lunchRes, specialsRes] = await Promise.all([
    session.request(getCategoryUrl('lunch')),       // category=2
    session.request(getCategoryUrl('specials'))     // category=2&subcategory=39
]);
```
* Parse lunch items into `lunchOptions[]`.
* Parse special items into `specialOptions[]`.
* Return both arrays grouped under `{ regularOptions, specialOptions, bookingInfo }`.

### 2. Multi-Item Cart Addition
In `addToPlateAndVerify`:
Instead of adding only one item, accept an array of items: `selectedFoods: string[]`:
```typescript
for (const foodName of selectedFoods) {
    // 1. Locate add link
    // 2. Call addToCart
    // 3. Follow redirect
}
```
Because DineEase preserves cookies in `DineEaseSession`, both items land in the same server-side cart.

### 3. Database Layer (`prisma/schema.prisma`)
Currently, the `Booking` model represents a single item:
```prisma
model Booking {
  meal        String
  food        String
  quantity    Int
  total       Float
  referenceId String?
  status      String
}
```

#### How to handle Combo Bookings without breaking migrations:
Two clean approaches:
* **Approach A (Composite Record - No Schema Migration Needed):**
  * `meal`: `"Lunch + Special"`
  * `food`: `"Veg Lunch - Red Rice + Chicken Biryani"`
  * `total`: `80.0`
  * `referenceId`: Same DineEase Reference ID.
  * *Advantage:* Zero database migrations required. Existing reports and queries continue to work seamlessly.
* **Approach B (Multi-Row / Itemized Bookings):**
  * Create 2 rows in `Booking` with the same `referenceId` (Row 1: Lunch, Row 2: Special).
  * *Advantage:* Granular tracking per dish.

### 4. Edge Cases & Gotchas to Anticipate

| Edge Case | Scenario | Mitigation Strategy |
| :--- | :--- | :--- |
| **No Specials Today** | DineEase has 0 items under `subcategory=39` on certain days. | Bot checks if `specialOptions.length === 0`. If none, skips the special section/step completely without error. |
| **Cutoff Time Mismatch** | Does Specials cutoff before Lunch? | Check cutoff headers on both category pages. If specials are closed, only show lunch. |
| **One Item Fails to Add** | Special is sold out at the exact moment of adding. | Bot catches error: *"Special is out of stock. Would you like to proceed with Lunch only?"* |
| **User Cancels Mid-Way** | User types `C` at confirmation. | Call DineEase cart clear endpoint (`/?dlcart=...` or reset session) so the abandoned item isn't left in the portal cart. |

---

## 🏆 Final Recommendation

**Go with Option 2 (Conversational 2-Step Flow) with an optional fast-track:**
1. When user selects **B (Lunch)**, show the Lunch items.
2. Once they pick their lunch, check if Specials exist today.
3. If yes, immediately ask: *"⭐ Want to add a Special to your plate today?"* and list them with a clear *"N - Skip"* option.
4. Then show a unified single review screen:
   ```text
   ⚠️ REVIEW YOUR ORDER
   • Lunch: Veg Lunch - Red Rice (₹0)
   • Special: Chicken Biryani (₹80)
   Total: ₹80
   
   P - PROCEED  |  C - CANCEL
   ```
5. When they hit **P**, both are booked on DineEase in one shot with one Reference ID!

This provides the best user experience on WhatsApp: no typing syntax errors (`A+D`), zero cognitive overload, and full visibility into both Lunch and Specials!
