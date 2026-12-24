# ROADMAP: Galmee Pharmacy

## M0: Foundation (shared pattern for all Galmee products)

- [x] Next.js App Router + TS + Tailwind + shadcn/ui scaffold; `npm run build` passes
- [x] PWA manifest, icons, offline shell; installs from Android Chrome
- [x] Supabase client (`@supabase/ssr`) with `.env.example` values; middleware session refresh
- [x] Auth: sign up, log in, log out; after first signup call `create_tenant` (vertical `pharmacy`)
- [x] next-intl with `am`, `om`, `en`; language switcher; Ethiopic-friendly font (Noto Sans Ethiopic)
- [x] Ethiopian calendar date display helper + tests
- [x] App shell: bottom navigation on mobile, sidebar on desktop, tenant name and logo
- [x] Staff management (owner only): invite staff, set role
- [x] Generated Supabase TypeScript types committed

## M1: Core screens

- [x] Customers: list, search by name/phone, detail with balance
- [x] Items and stock (if this product uses stock): list, add, receive stock
- [x] Payments and credit: record payment, credit statement
- [x] Reports: today / this week / this Ethiopian month; export CSV
- [x] Offline queue for the main money action with sync status indicator

## M2: Galmee Pharmacy features

- [x] POS sale screen with search and phone-camera barcode scan
- [x] Stock list with expiry colours (red < 30 days, amber < 90 days)
- [x] Receive-stock form (supplier, batch, expiry, cost) using `receive_stock`
- [x] Credit customers list and statement (uses `customer_balances`)
- [x] Remove expired stock from the stock list (owner and manager)
- [x] Daily closing report (cash vs Telebirr vs credit)
- [x] Migration: ph_suppliers
- [x] Migration: ph_purchase_orders
- [x] Migration: ph_purchase_lines
- [x] Sales go through core `record_sale` (already FEFO: earliest expiry leaves first)
- [x] Nightly report query: items expiring in 30/60/90 days and items below reorder level
- [x] Purchase order -> receive goods -> `receive_stock` per line

## M3: Notifications

- [x] Evening Telegram summary to owner: sales, cash vs Telebirr, expiring items, low stock (owners and managers connect their Telegram from the Telegram screen)
- [x] Edge Function reads `notifications` queue and sends (Telegram live; SMS switches on when AfroMessage credit is added)

## M4: Demo ready

- [x] Demo tenant "Galmee Pharmacy Demo" with data: 40 common Ethiopian pharmacy items (paracetamol, amoxicillin, ORS, etc.) with batches and expiries; 15 credit customers
- [x] Demo login documented in the decision log for Alpha (password set by Alpha, never committed)
- [x] 5-minute demo path works in airplane mode for the main action ([docs/DEMO.md](docs/DEMO.md)): the till opens cold from its kept copy, a sale waits on the phone and is recorded once when the internet is back (checked in a real browser at phone size with the network cut)
- [ ] Amharic and Afaan Oromo text reviewed by a native speaker (a sheet of every text in the three languages, new ones marked, is ready for corrections)

## M5: Client ready

- [x] Receipt printing (58/80 mm thermal) and Telegram receipt (see M-next)
- [x] Data import from Excel/CSV (see M-after)
- [x] Export all tenant data to Excel (see M-after)

## Later (after the first paying pharmacy)

- [x] Error monitoring hook (Sentry, DSN via env): server errors from pages, routes and actions
- [x] Screens that crash in the browser are reported too (signed-in users only, ids stripped from the path, rate-limited), and every logged-in screen has an error screen with a retry button
- [x] README: setup, env vars, deploy steps

## M-next: close out the essentials

- [x] Daily closing screen reading `ph_daily_closing` (cash/Telebirr/credit tiles + per-method list)
- [x] Credit limit at the till: owners and managers can go over it with a reason; each one is listed on the daily closing
- [x] Receipt layout component (58 mm CSS print) for one sale, EN/AM (also Afaan Oromo and 80 mm)
- [x] Print flow from sale success screen + reprint from sale detail (any day's sales on the daily closing)
- [x] Telegram receipt: queue `notifications` row with receipt text on sale ("Send to Telegram" on the receipt screen, up to 3 sends; one-time Telegram link and QR for customers not on Telegram yet)

## M-after: keep them paying, then grow

- [x] Offline queue: IndexedDB queue for `record_sale` with client_ref, and offline search of a saved medicine list
- [x] Sync status chip + retry on reconnect
- [x] Evening Telegram summary generator (SQL + notifications row)
- [x] Message times on the Telegram page: quiet hours (start 19:00-23:00, end 06:00-08:00) and the holidays the pharmacy keeps (Orthodox, Muslim, both or none); owners and managers change them, everyone else sees them
- [x] Reports screen: today / this week / Ethiopian month from existing views
- [x] CSV export of reports
- [x] Staff invite + role select: owner invites managers and staff, manager invites staff, one-time code with QR and share link, /join page, owner changes roles and deactivates
- [x] Per-staff sales column in daily closing
- [x] Excel import of items (template + parser): CSV sheet saved from Excel, preview with skipped rows, one save
- [x] Export-all to Excel: one workbook (medicines, batches, customers with balances, sales with receipt numbers, payments, credit ledger, suppliers, purchase orders, walk-outs), owner only

## M-stars: features no notebook can do

- [x] Walk-out log: one tap "asked for it, not in stock" at the till + weekly ranked restock list with missed sales, CSV download
- [x] Receipts that cannot be forged, part 1: each business gets its own signing key (private half kept in the database vault, owner can rotate or revoke); compact signed receipt code (CBOR, fits a QR) with offline check that catches altered amounts and forged codes
- [x] Receipts that cannot be forged, part 2: sign each sale receipt at issue and print the code as a captioned QR (checked before printing; any failure prints the receipt without it). Printing is switched on with `GALMEE_SIGNED_RECEIPTS=on` together with part 3
- [x] Receipts that cannot be forged, part 3: public `/verify` page that checks a scanned code on the phone (am/om/en): real, changed or fake, key withdrawn, unknown business; only the key id is looked up, and keys saved on the phone allow offline checks
- [x] Receipt key screen for the owner (Staff → Receipt signing key): the keys with their state, replace the key as a planned change, revoke a lost or leaked one (its receipts then check as withdrawn); both ask for the password again after 15 minutes
- [x] Weekly buy list: one printable page (A4 or 80 mm roll) for the wholesaler trip: the week's walk-outs ranked by asks, fast sellers that will not last another week, and stock expiring within 90 days, with a blank to write the quantity
- [x] Holidays ahead: the next feasts on the home screen (Ethiopian dates, moon note for Eid), and for the nearest one a "getting ready" card with the medicines that sold most around the same feast last year (owners and managers; says so plainly when last year has no records)
- [x] Holiday checklist on Telegram three weeks before each feast: owners get last year's top medicines around the same feast, in their language, every morning a feast is exactly three weeks away
- [ ] Credit notebook by camera: photograph each page, the lines are read on the server, the owner checks every line beside the photo and confirms the opening balances (screen, reading and confirm built; reading switches on once the reading key is set for the deployment)
- [x] Pages waiting: photographed credit pages not yet confirmed (Ethiopian date), to read, check the lines of, or remove (the photo is deleted too)
- [x] Dose stickers, part 1: the instruction sentence built from structured fields (how much, unit, times a day, food, days) with fixed am/om/en wording, never typed at the counter, and a 58 mm sticker (pharmacy, big instruction, patient, medicine, note, Ethiopian date) that prints alone like a receipt
- [x] Dose stickers, part 2: on the sale's receipt page, a Label button under each medicine opens the label form (patient from the sale's customer, one-tap common regimens, the five fields, note, language, live sticker preview) that saves and prints the sticker; saved labels show their instruction and can be reprinted or edited from the sale
- [x] Dose stickers, part 3: owners and managers keep the list of common regimens (add, change, hide, show again; same regimen twice refused), from Stock

## M-buying: ordering from suppliers, end to end

- [x] Start a supplier order from the weekly buy list: walk-outs and fast sellers become draft lines with suggested quantities (two weeks of sales or the reorder level, minus the shelf), each quantity editable before the order is placed
- [x] Suppliers screen: phone numbers (tap to call), notes, edit, and hide suppliers no longer used (they stay on old orders)
- [x] Send an order to the supplier as a message: on the order page, the order as text in the language the supplier reads (am/om/en), with copy, SMS to the saved mobile number and Telegram share; a part-delivered order lists only what is still to come
- [x] Supplier history: what was ordered, what arrived late or short, and money spent per supplier this month (suppliers screen, and a page per supplier with its orders)

## M-counter: less arithmetic at the till

- [x] Course calculator on each sale line: each time, times a day and days give the quantity to sell (half tablets allowed); medicines sold by the strip or pack round up to whole strips and show the tablets left over; capped at the stock on hand
- [x] Shelf price labels from the receipt printer: pick medicines (or all shown by a search) and print labels with name (English name under a local one), price per unit and code on the 58 or 80 mm roll, in the language chosen for the labels; medicines without a price are left out and counted

- [x] Stock list says when an item runs out at the current pace ("Runs out in 4 days (Friday)") with the figures behind it; with 8 weeks of sales the busy weekdays are counted, so a Friday rush moves the day earlier
- [x] Buy list puts the fast sellers that will run out before the next delivery on top, soonest first, with the runs-out day on the line
- [x] Dose sticker starts from the course worked out at the till for that sale (how much each time, times a day, days), remembered on the phone for a day; a saved sticker opens as saved
- [x] Common regimens can be moved up and down, so the ones used most sit first on the dose-label form
- [x] Printed buy list shows the suggested quantity above each blank (two weeks of sales or the reorder level, minus the shelf; what was asked for on walk-outs), the same figure the order screen starts from
- [ ] Spoken sales: hold the mic on the sell screen and say "ሁለት ፓራሲታሞል በዱቤ"; the medicine is looked up, the quantity and payment are filled in, and the sale is only recorded after the usual tap. Spoken Amharic numbers understood; a daily voice allowance per pharmacy; off until switched on for the deployment (screen and speech reading built; waits for the allowance in the database and a speech key)

- [x] The sale on the till survives leaving the screen, closing the browser or a dead battery (kept per login on the phone for half a day); a sale that got no answer comes back unchanged under the same number, so it is never rung up twice
- [x] Put a sale aside for the next customer (up to eight, each with its time, medicines and total) and open it again with the prices and stock of now; what sold out meanwhile is taken off and named
- [x] Change at the till: what the customer hands over (the likely sums are one tap) and what to give back, or what is missing; nothing of it is recorded
- [x] Part of a sale paid now and the rest on credit, in one sale: the receipt shows both and the credit limit counts only the credit part

## M-repeat: customers who come back

- [x] Refills due (Customers → Refills due): customers who bought the same medicine three times or more at a steady pace (every 2 weeks to 3 months) and are due from a week before to two weeks after, overdue first, with a call button; worked out from the pharmacy's own named sales, nothing is sent
- [x] Customer page lists the medicines that customer buys regularly, how often, when last and when next
- [x] Refill reminder by Telegram or SMS, only for customers who said yes, through the notification queue (on the refills list: record the yes or the stop, preview, one reminder per medicine a week)

## Q: Quality and security baseline (do these inside M0 and M1, not after)

- [x] `docs/DESIGN.md` written per the frontend guidelines (palette, type with Ethiopic support, layout wireframes, reviewed against generic defaults)
- [x] Tailwind theme tokens and `next/font` fonts from DESIGN.md
- [x] `server-only` Data Access Layer in `src/server/dal/`; every Server Action validates with zod and re-checks auth + role
- [x] Security headers and CSP with nonce (the security guidelines section 5)
- [x] Cross-tenant RLS test extended to this product's tables and passing
- [x] Playwright screenshot script for 360 px and 1280 px
- [x] `npm audit` clean, Dependabot active
- [x] Self-audit (the security guidelines section 9) recorded in the dev log
- [x] Sign out all devices: the owner ends every session of a staff member (lost phone, someone who left) and anyone can end their own; old sign-ins lose access at once
- [x] Password asked again for sensitive changes when it was last typed more than 15 minutes ago: staff roles, deactivating, signing someone else out, and the full-data download (checked on the server from the sign-in time in the session token)
- [x] Public "Your data and Galmee" page (`/trust`, am/om/en): whose data it is, who sees it, history that cannot be edited, offline selling, leaving with your data, how to report a problem; each sentence is shown only when the feature behind it has shipped (claims checklist checked by tests). `/.well-known/security.txt` with a contact and an expiry that never runs out; link on the login, sign-up and receipt-check pages

## M-polish: shop-floor details

- [x] The till fits a 360 px phone in Afaan Oromo too (the long Clear / Record sale labels wrap instead of widening the page); sell, stock, supplier, receiving, repayment and public pages checked at 360 px in am/om/en
- [x] Barcode scanners that type (USB or Bluetooth) work at the till: the code and Enter put the medicine with exactly that code into the cart; Enter on a search with one sellable result takes it; an unknown code says so; offline it uses the phone's copy of the list
- [x] The same scanners work when receiving stock: the code and Enter pick the drug with exactly that code (or the only match) and the cursor moves to the quantity
- [x] Phone camera barcode scan on the stock list (finds the box by its code) and when receiving stock (picks the drug, then the quantity), as on the till
- [x] Adding a new medicine: scan its barcode into the code field with the camera or a typing scanner; the scanner's Enter moves on to the price instead of sending a half-filled form
- [x] Share a credit customer's statement from the phone's share menu (Telegram, WhatsApp, SMS, or copy): balance and the last 5 entries with Ethiopian dates
- [x] Screen theme: Light, Dark or follow the phone (at the end of home on a phone, in the side bar on wide screens); the choice is kept per browser and painted by the server, so there is no flash; dark colours pass WCAG AA (checked by the contrast test and by axe in the screenshots script in both themes)
- [x] The phone's address bar follows the chosen screen theme (the header colour in light and in dark, both with media queries when following the phone)

## M-returns: putting a sale right

- [x] Money out of the drawer: expenses by kind, what the owner took, what went to the bank and change put in, written down by whoever it happens to; the daily closing says what should be in the drawer, and the month's expenses add up per kind
- [x] Take a sale back from its receipt (owner and managers), all of it or some lines, with a reason: what the customer still owes from it comes off the debt first, the rest is given back by cash, Telebirr or bank; the boxes go back to the batches they came from, or not when they cannot be sold again. The sale and its receipt stay as they were
- [x] Returns in the daily closing (money given back is off the drawer), week, month, CSV, Excel, earnings, customer statement and medicine history
- [x] What came back is not counted as used: the buy list, the run-out days, the feast history and the refill pattern take it off the day it was sold
- [x] Take back a payment on credit written down by mistake (owner and managers), with a reason: the customer owes it again, the credit book shows both lines struck through, and the reports of that day no longer count it
- [x] A record that does not exist shows the "not found" page inside the app, with the menu around it

## M-offline: a phone that opens anywhere, and a phone that is shared

- [x] Every screen a person opened by tapping also opens without a network, with its scripts; the till and home are kept even before they are opened. Until now only a screen loaded whole (the first one, or after a reload) was kept, so the till could answer "no internet" in the middle of a power cut
- [x] A payment on credit without a network: it waits on the phone behind the sales, the customer's page keeps saying so and counts it off, and it is recorded once when the internet is back; the first twelve customers of the credit list open without having been opened before
- [x] Log out removes the kept screens from the phone, also those of anyone who was logged in before; until now the next person could open the last one's customers and takings in airplane mode
- [x] Log out waits until sales recorded without a network are sent, so they never go out under the next person's name
- [x] A broken connection never throws away what was typed in a form: the text stays, and the screen says whether it was sent or may already be saved

## M-receipt: somebody comes back with a paper, or without one

- [x] Find a sale (from the till and the daily closing): the receipt number however it is typed (PS-000123, 123) opens the sale to reprint it or take it back; without the paper, a medicine or a customer's name lists the sales of the last 90 days, newest first
- [x] Print the closing on the receipt roll (from the daily closing, any day): money by method, credit given, money given back, what should be in the drawer, what was counted and the difference, each seller, and two lines to sign

## M-customers: the credit book stays right

- [x] Edit a customer (owner and managers): name, phone, credit limit and a note only the staff see; until now a wrong phone or an old limit could not be changed
- [x] The credit limit and what is left of it on the customer's page
- [x] The same phone twice is refused, however it is written, with a link to the customer who has it

## M-shelf: every medicine has its own page

- [x] Medicine page (tap a name in the stock list): batches on the shelf in the order they are sold with expiry, batch number and received date, the last 30 stock changes with who and when (a sale opens its receipt), and for owners and managers the cost, what each one sold earns, and past price changes
- [x] Edit a medicine: names, code, selling price, cost, reorder level; says before saving when the price is below the cost; the unit is fixed while there is stock; a refused save keeps what was typed (also when adding a medicine)
- [x] Correct the count of a batch with a reason (counted, damaged, lost, returned to the supplier); refused when a sale changed the stock meanwhile
- [x] Hide a medicine no longer sold (only at zero stock) and show it again from "Hidden drugs"
- [x] Price check (Stock → Lists, orders and tools): medicines without a price, sold below the last delivery's cost, or earning under 10%, worst first; a suggested price from the pharmacy's own usual markup in one tap, saved on the spot
- [x] Count the shelf: search or scan a medicine and type what is there for each batch (the book's number stays hidden until the end); differences listed with their money before anything is saved; the count survives closing the page for three days; a batch sold from meanwhile is refused and asked again
- [x] Not selling: medicines on the shelf with no sale for 60, 90 or 180 days, most money first, with the total sitting in them; new deliveries are not counted
- [x] Stock screen opens on the money and the search: the nine lists and tools moved into one drawer
- [x] When to restock (Stock → Lists, orders and tools): the low-stock level worked out from the last 8 weeks of sales for 7, 14 or 30 days between deliveries; medicines without a level, or far from what they sell, are listed with a suggestion to keep, change or leave out, and saved in one tap. Without a level the low-stock warning, the evening message and the buy list stay silent
- [x] Expired medicines (Stock → Lists, orders and tools): what is past its date and still counted, with one tap to take it off; what expires within 3 months grouped by supplier, most money first, with a ready message asking to exchange or return it; and per Ethiopian month a printable sheet of what was removed (batch, date, quantity, what was paid, who) with lines for the pharmacist and a witness
- [x] Find a batch (Stock → Lists, orders and tools, or tap a batch number): for a recall, or a question about a box: what is left of it, the supplier, how much was sold, and who still has it with the phone number to call and the receipts; what was brought back is left out
- [x] The till's offline list holds every medicine (it stopped at 500), a day's sales are listed completely (stopped at 200), and a long credit book can be opened further back (stopped at the last 100 lines without saying so)
- [x] Long lists are read completely: the run-out forecast, buy list, holiday history, refills and item lists now read past the first 1000 rows (a busy pharmacy's forecast used only part of its sales)
- [x] What the sales earned (Reports → week or month, owners and managers): sales minus what those exact batches cost, sales without a known cost kept apart, stock lost by reason (expired, damaged, lost, count), medicines sold at a loss and the ten that earned the most
- [x] Profit on the monthly Excel download, so the owner's accountant gets the same figures: a summary, each day and each medicine, for the week or any Ethiopian month
- [x] Demo pharmacy reset to its starting state from the staff page (owner of the demo only)
- [x] The pharmacy's own subscription page (owner and manager): plan, state, price and payments sent; a note on every screen in the last week of the trial and when a payment is due
- [ ] Payment steps and the "I have paid" form on that page (shown once the number to pay to is set)
- [x] An unpaid pharmacy becomes read-only after the grace days, on the server and in the offline till: the till says why, sales already waiting on the phone are held (not refused) and go by themselves once it is paid
- [x] After receiving a delivery (or an order), the medicines whose price no longer covers what was just paid are shown right there, each with the suggested price and a field to change it

## M-reach: customers hear from the pharmacy

- [x] Reminders to everyone who owes, from the pharmacy's own phone: longest first, the amount and since when in the reader's language, one tap opens the SMS app with the words filled in, and the list remembers who was written to this week
- [x] Regular customers who said yes to reminders and have no Telegram get one too; it never names a medicine
- [x] The sale as a text message or shared: number, total, what is on credit and what is owed in all, without what was bought
- [x] Proforma (Credit → Proforma): the price offer a clinic, office or NGO asks for before it buys, with the pharmacy's own medicines found by typing, VAT, how long it is valid, in the three languages, on A4 or as a text
- [x] What is printed is only the paper: a receipt, dose label or shelf label no longer takes the menu, the title and the buttons of its page along
- [x] Shelf labels by scanning along the shelf, with the camera or a scanner; "/" jumps to the search on the sell screen
- [x] Amounts with a comma are read the way they were meant (1,250 and 12,5) in every form

## M-suppliers: what the pharmacy owes

- [x] A book per supplier (owner and managers): goods taken on credit with the day to pay by, money paid, what is owed now, whom to pay first and what is late; the debt of a delivery is offered right after receiving it; a wrong line is struck out with a reason; also in the Excel export
- [x] Cash paid to suppliers that day is named beside the drawer on the daily closing, so a count that is short by it is understood
