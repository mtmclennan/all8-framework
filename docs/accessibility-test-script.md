# Manual screen-reader test script

Automated checks (axe-core, scripted keyboard, reflow and zoom checks) pass on the key templates. They **do not establish WCAG conformance**. This script is the manual pass: about 60–90 minutes on a desktop, 30 minutes on a phone. Run it on the deployed preview (docs/live-validation.md) or locally (`npm run worker:dev`, then http://localhost:8787).

## Setup (record in the results table)
- **Desktop:** Windows + **NVDA** (free, nvaccess.org) + Chrome or Firefox. If NVDA isn't available, use **Narrator** (Win+Ctrl+Enter) + Edge.
- **Mobile:** iPhone **VoiceOver** + Safari, *or* Android **TalkBack** + Chrome.
- Start each page from a fresh tab. Don't look at the screen for the "listen" checks if you can help it.
- NVDA basics: `H` / `Shift+H` next/previous heading, `D` landmark, `F` form field, `B` button, `K` link, `Insert+F7` elements list, `Tab` focusable elements, `Insert+Space` toggles browse/focus mode.

## Tasks and expected results

**1. Homepage**
- Load the page. The privacy notice is announced, or reachable as a region named "Privacy notice". Its three buttons are named "Accept all", "Reject all" and "Choose".
- First `Tab`: "Skip to main content". Activating it lands in the main content.
- `Insert+F7` → Headings: exactly one H1 that says what the business does and where, with logical H2s below.
- `D` landmarks: banner, navigation, main, contentinfo. Nothing important sits outside a landmark.
- Links make sense out of context. "Learn more" alone is a failure; "Learn more about boiler replacement" passes.

**2. Mobile navigation** (desktop browser narrowed below 1024 px, or the phone)
- The menu button is announced as a button named "Menu" with expanded/collapsed state.
- Opening it moves through the links in order. Escape or the button closes it, and focus is not lost.

**3. Service page** (`/services/boiler-replacement`)
- The first paragraph after the H1 is a plain-language answer.
- The FAQ questions can be expanded and are announced with expanded/collapsed state.
- Any sticky call/quote button at the bottom of the phone screen is reachable and named. It does not hide focused content.

**4. Campaign landing page** (`/lp/boiler-replacement-property-managers`)
- Minimal navigation is still announced as a landmark. The single form is reachable.
- The footer has "Privacy choices", and it opens the dialog (task 6).

**5. Quote form** (`/request-a-quote`)
- Every field announces its label, required state and any hint ("optional", format help).
- Submit **empty**: focus moves to an error summary, which is announced, and each error links to its field. On each field the error text is read with the label. Errors are not conveyed by colour alone.
- Fix the errors and submit. You arrive at the thank-you page, and its heading is announced and confirms the request was received. (On local/preview without email, delivery is simulated; that is fine.)
- If uploads are enabled: the file picker is named, and each attached or rejected file's status is announced (live region).

**6. Privacy preferences dialog** (footer → "Privacy choices")
- Opening it announces a dialog with its name. Focus moves inside, and `Tab` stays inside while it is open.
- Each category switch announces its name, state and description. Under GPC, advertising and attribution are announced as unavailable/off.
- Save or Escape closes it, and focus returns to the "Privacy choices" button.

**7. Confirmation and status messages**
- Saving privacy choices, upload status and form errors are announced without moving focus unexpectedly. The exception is the error summary, which takes focus on purpose.

**8. Zoom and reflow (no screen reader)**
- Browser zoom 200 % and 400 % at 1280 px wide: no horizontal scrolling. Content and functions are still available.
- Windows *Settings → Accessibility → Text size* at 200 %: readable, nothing clipped.

## Results

| Field | Value |
|---|---|
| Date / tester | |
| Desktop: OS, browser + version, AT + version | |
| Mobile: device, OS, browser, AT | |
| URL tested (preview / local) and framework version | |

| Task | Desktop | Mobile | Notes (what was announced, what went wrong) |
|---|---|---|---|
| 1 Homepage | | | |
| 2 Mobile navigation | | | |
| 3 Service page | | | |
| 4 Landing page | | | |
| 5 Quote form: errors, success | | | |
| 6 Privacy dialog | | | |
| 7 Status messages | | | |
| 8 Zoom / reflow | | | |

Report issues with the page, task, steps to reproduce, what was announced and what was expected. Claude fixes them in the framework. The results go into VERIFICATION.md as "manual screen-reader review: <scope>, <AT/browser>". Do not describe them as a conformance claim.
