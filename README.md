## Introduction
Due to Mint.com closing, I transitioned to Lunchmoney.app for tracking my spending and managing budgets. One feature I missed from Mint was seeing *how I was tracking compared to the previous month*. As Lunchmoney has a shared [API](lunchmoney.dev), I built this dashboard around that comparison.

## The dashboard

A dark, dense, keyboard-driven spending dashboard: month-to-date pace, budget tracking and cash-flow history, built around **"where was I at this point last month?"**

```bash
npm install
npm run dev      # Vite on :5173, API proxy on :3001
npm run build    # → dist/
npm start        # production: serves dist/ + API on :3001
npm run demo     # the whole thing on invented data, no API key needed
```

<img width="900" alt="The dashboard running on invented data" src="assets/dashboard.png">

**What it shows**

Every section opens with a sentence saying what the chart below it means this month, so the page can be read from those alone.

* **Overview:** the headline, then spend to date, the same period last month, the projected month end and the projected savings rate.
* **Pace:** this month's running total against last month's with the gap shaded, and up to eleven earlier months in grey behind for context.
* **Spend calendar:** a GitHub-style contribution grid. Each square's shade is a quantile of *your* daily spending. The margins show a typical day per weekday (median) and the total per week.
* **Savings:** where this month's income is going (spent, still to spend, left to save), then the projected rate against the last twelve months and their average.
* **What changed:** a bridge from last month's total to this month's, category by category, above the full sortable table.
* **Budget:** every line as a bullet bar, with ticks for an even pace and for last month. Overspending runs past the end of the budget.
* **Trend:** up to 36 months of earned against spent. The space between the lines is what was saved.
* **Net worth:** exact current balances, history reconstructed from monthly cash flow, breakdown by account type.
* **Transactions:** every item, searchable and sortable.
* **Command palette** (Cmd/Ctrl+K), keyboard navigation (`1`–`9`, `r`, `t`, `f`, `/`), a comparison-basis switch (same period vs. full month), and shareable URLs (`?date=2026-06-15`, `?theme=light`).

**Performance**

The dashboard renders in two phases. Phase one fetches only the month you're looking at (plus the month before) and paints the KPIs, pace, budget, categories and transactions in well under a second. Phase two pulls the deep history that feeds the calendar, savings, trend and net-worth charts and the grey context behind the pace chart; it is anchored on *today*, so its URL never changes as you step through months and it is a cache hit after the first visit.

Beyond that: the proxy paginates and caches responses server-side (deep history goes from ~3.6 s cold to ~30 ms warm), the browser caches in memory and `sessionStorage` (20 min TTL, LRU), charts are plain SVG with no chart library to download, and the transactions table renders in pages.

**A note on the Lunchmoney API**

`GET /v1/transactions` defaults to a 1000-row page and **silently truncates** longer ranges — a 12-month request came back with only the newest 1000 transactions, quietly mangling the oldest months of the trend and net worth (in testing, a month showed a rounding error's worth of spending instead of its real total). The proxy now walks the pages, projects out the ~20 response fields the dashboard doesn't use (≈8× smaller payloads), caches them, and backs off on the 100-request rate limit. See `server.js`.

### Testing

`npm test` covers the analytics and chart geometry. `npm run test:ui` boots the real bundle in jsdom against a running proxy and exercises rendering, sorting, filtering, month stepping, the palette, keyboard shortcuts and the charts. It needs `npm run dev` or `npm run demo` running.

### Architecture

```
index.html          app shell: rail, topbar, status strip, sections, palette
src/style.css       design system — dark-first tokens, light override
src/lib/api.js      cached fetch layer over the Express proxy
src/lib/compute.js  all analytics: pacing, MoM, savings, bridge, budget, net worth
src/lib/charts.js   hand-drawn SVG charts, redraw on resize, hover and key readouts
src/lib/format.js   money / percent formatting with semantic tone
src/ui/state.js     tiny observable store driving panel re-renders
src/ui/dom.js       DOM helpers, one shared rAF ticker
src/ui/story.js     the sentence above each chart
src/ui/tip.js       the one tooltip
src/ui/palette.js   command palette
src/ui/panels/*     one module per section (overview, pace, calendar, savings,
                      categories, budget, trend, networth, transactions)
server.js           Express proxy to the Lunchmoney API (LM_API_KEY / LM_HOSTNAME)
```

### Set-up
Create a file called `.env` in the root folder of this project. The variables included should be:
```
LM_API_KEY="xyzxyzxyzxyzxyzxyzxyzxyzxyzxyzxyz"
LM_HOSTNAME="https://dev.lunchmoney.app"
```
You can get an API key [from lunchmoney](https://my.lunchmoney.app/developers).

#### Installing dependencies

This project uses [uv](https://docs.astral.sh/uv/) for dependency management. To install dependencies:

```bash
uv sync
```

To also install development dependencies:

```bash
uv sync --group dev
```

#### Running the code
You can run the code using:
```bash
uv run python comparison.py
```

The script also accepts an optional date argument to specify the reference date for the comparison. If omitted, it defaults to the current date.

*   `--date` or `-d`: Specify a date in YYYY-MM-DD format.

Example:
```bash
uv run python comparison.py --date 2023-11-15
```

Alternatively, you can activate the virtual environment first and run normally:
```bash
source .venv/bin/activate
python comparison.py
```

This will generate a comparison as of November 15, 2023, comparing spending up to that day against the equivalent period in October 2023.

## How it Works

### Dashboard

The dashboard fetches transactions for the current month (month-to-date), the full previous month, and a rolling 36-month window (`HISTORY_MONTHS` in `src/lib/util.js`) for the trend, calendar and net-worth history, then derives everything in `src/lib/compute.js`.

The reference day in the previous month is chosen proportionally — day 15 of a 30-day month maps to day 16 of a 31-day month — so the comparison is always like-for-like. That single `equivalentDay` value drives the KPI benchmark, the category deltas, the budget comparison and the day-normalised pace curve.

The benchmark KPI is deliberately explicit about whose number it is showing: the large figure is labelled *spent last month · same period*, badged with the exact date (`by Jun 16`), and a block underneath spells out `you spent $1,234.56` → `that is less by $987.65 (−44.4%)`.

Correctness notes:

* Amounts are aggregated from `to_base` (falling back to `amount`) so multi-currency accounts stay comparable, and income is taken as an absolute value so the API's sign convention for it does not matter.
* Budget spend-to-date is computed from those same transactions rather than the API's `spending_to_base`, which reports the whole month for any month already in the past. One source of truth means the budget meter always agrees with the headline numbers.
* The month-end projection is what you have spent so far plus the recurring bills Lunchmoney has not matched to a payment yet. It includes no everyday spending, so it is what the month costs if you buy nothing more. It depends on your bills being set up as recurring items in Lunchmoney.
* Refunds reduce spending, as they do in `comparison.py`.
* The projected savings rate does *not* use that figure, because leaving out everyday spending would make it far too high early in the month. It uses a *typical finish*: spent so far plus the median of what the last twelve months went on to spend from the same point. Income is the median of the last three full months, or what has already arrived if that is more.

### Script

`comparison.py` remains the standalone script. It fetches your transactions for two periods:
1.  The "current" period: This starts from the first day of the month of the reference date (either the date provided via `--date` or today's date if no argument is given) and includes all transactions up to and including the reference date.
2.  The "previous" period: This covers the entire month immediately preceding the reference date's month.

It then calculates cumulative spending for both periods and plots them. The comparison text ("X more/less than last month") is determined by comparing the total spending up to the reference day in the "current" period against a proportionally equivalent day in the "previous" period.

## Result
The final graph provides a visual comparison of cumulative spending. An example is shown below (note: your specific output will vary).

<img width="500" alt="lunchmoney_compare_example" src="assets/lunchmoney_compare_example.png">

**Note on the plot:**
*   The solid green line shows your spending in the current reference month up to the specified (or current) date.
*   The dashed blue line shows your spending throughout the entire previous month.
*   A dotted green line may also appear, showing "Projected Spending" for the remainder of the current reference month. This projection is based on transactions already made within that month that occur after the reference date.

**Potential Improvements:**
* [ ] Further refinement of x-axis alignment and labeling for clarity, especially when comparing months of different lengths.
