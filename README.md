# Sub-Receipt Forge

Turn one group restaurant receipt into separate, expense-ready PDF sub-receipts, one per person.

**Live demo:** _add your Vercel URL here_

<!-- Add a screenshot or GIF: ![Demo](docs/demo.gif) -->

## The problem
After a team dinner, one person pays and everyone needs their own itemized receipt for expenses. Policies usually exclude alcohol, and tax and tip have to be split fairly. Doing this by hand in a spreadsheet is slow and error-prone.

## Features
- **Sample receipt** for instant testing, or **photo upload** parsed by a vision model with an editable fallback table
- **Item assignment:** give an item to one person or split it evenly across several
- **Alcohol / non-reimbursable flag**, auto-detected from keywords and overridable per item
- **Proportional tax and tip** per person, with a live **to-the-cent reconciliation** against the master total
- **PDF export** per person, or one combined PDF, with itemized lines ("1/3 Nachos"), flagged alcohol, totals, the reimbursable amount, and an audit footer (master total and payment reference)

## Design decisions
- **Integer cents everywhere.** Floats are never used for money, which avoids drift like 0.1 + 0.2.
- **Largest-remainder allocation** (`alloc()` in `src/math.js`). Rounding each share independently can leave the totals a cent off. This method guarantees the parts always sum exactly to the whole, and ties break deterministically so results are reproducible. It is used for item splits, tax and tip.
- **Alcohol's share of tax and tip** is also marked non-reimbursable, since that is how most expense policies treat it.
- **API key stays server-side.** The browser sends the image to `/api/parse-receipt`, a serverless function that calls the vision model. Swapping providers means editing one file.
- **Pure math module** (`src/math.js`) with no DOM dependencies, so it is fully unit-tested.

## Tech
Vite, vanilla JavaScript (ES modules), jsPDF, Vitest, Vercel serverless function.

## Run locally
```bash
npm install
npm run dev        # UI only; sample receipt and PDFs work, photo upload needs the API route
npm test           # unit tests for the money math
```
To test photo upload locally, use the Vercel CLI so the `/api` route runs:
```bash
cp .env.example .env     # add your ANTHROPIC_API_KEY
npx vercel dev
```

## Deploy
Import the repo in Vercel (framework preset: Vite), add the `ANTHROPIC_API_KEY` environment variable, deploy.

## Project structure
```
api/parse-receipt.js   serverless vision proxy (holds the API key)
src/math.js            cents allocation, per-person totals, reconciliation
src/math.test.js       unit tests
src/pdf.js             PDF generation (jsPDF)
src/vision.js          image preprocessing + client for the vision endpoint
src/main.js            UI and state
```

## Roadmap
- Unequal splits (percentages or custom amounts)
- Multiple currencies and per-diem caps
- CSV export for expense systems
- Persist sessions in localStorage
- Rate limiting on the vision endpoint
