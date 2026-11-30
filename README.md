# Moneywise — Personal Money Manager

A private, responsive personal finance app that runs in your browser. Income, expenses, categories, savings goals, and backups are stored in the browser's LocalStorage; there is no account, backend, or database.

## Run it

Serve the project over HTTP before opening it in Chrome. The app uses JavaScript modules, which browsers may block when `index.html` is opened directly from `file://`.

From this project folder, run:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000` in Chrome. Alternatively, open the folder in VS Code and use the Live Server extension. Stop the Python server with `Ctrl+C` when you are finished. Bootstrap, Bootstrap Icons, Chart.js, SweetAlert2, and the optional web fonts are loaded from CDNs, so those presentation and interaction libraries require an internet connection. Financial records remain in this browser and are not sent to those providers.

## Install on a phone

Publish the app on an HTTPS address, then open that address in Chrome on Android. Use Chrome’s **Install app** or **Add to Home screen** menu item to add it; the installed shortcut uses the Shihab Finance app icon. The app does not currently work offline.

## Use it

- Add, edit, or delete income and expenses with a date, category, amount, description, and payment method.
- Review the dashboard, change its month, filter/search transaction history, and browse monthly and yearly reports.
- Set monthly savings targets, create custom savings goals, and manage income and expense categories.
- Export a complete JSON backup, restore a validated backup, export transactions as CSV, or clear this browser's app data.
- Toggle dark appearance from the sidebar.

The opening balance for a month is the net of all transactions dated before that month. Closing balance is opening balance plus that month's income less expenses. Savings are calculated from income minus expenses; they are not added as a separate transaction.

## Data and backups

Data is saved automatically under the `moneywise.data.v1` LocalStorage key for the current browser and origin. Clearing browser/site data can remove it, so export a JSON backup regularly. Restoring replaces the current Moneywise data after confirmation. A malformed or incompatible backup is rejected before the existing data is changed.

For private browser storage on `file://`, use the same browser and device to reopen the same `index.html` file. Browser privacy settings, private browsing, or moving the file may affect storage availability. The app does not synchronize or encrypt data; protect your device and exported backups accordingly.

## Tests

Run the calculation, storage persistence, duplicate-ID, backup-validation, and invalid-date tests with Node.js:

```sh
node --experimental-default-type=module --test tests/app.test.mjs
```

## Project layout

```text
index.html
assets/
  css/styles.css
  js/app.js
  js/calculations.js
  js/storage.js
tests/
  app.test.mjs
```
# money_management
