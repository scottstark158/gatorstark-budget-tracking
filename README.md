# Spending

A small shared spending tracker for two phones. It is a static site, so GitHub Pages can serve it as is. Sign-in and data live in Firebase.

No budget figures, purchases, names or email addresses belong in this repository. They stay in Firestore, behind sign-in.

## Set up

1. In the Firebase console, create a project on the free Spark plan.
2. Authentication: turn on Email/Password, then add one user per person under Users. Under Settings, User actions, turn off account creation.
3. Firestore Database: create a database in production mode. In Rules, allow only those email addresses (see below), then publish.
4. Project settings, Your apps: add a web app and copy its values into `config.js`.
5. In this repository: Settings, Pages, deploy from the `main` branch, root folder.
6. On each iPhone, open the site in Safari, tap Share, then Add to Home Screen. Open it from the new icon and sign in.

## Rules

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null
        && request.auth.token.email in ['first@example.com', 'second@example.com'];
    }
  }
}
```

Write the addresses in lowercase, and add both users before publishing the rules. Keep the real addresses in Firebase only.

## Files

- `app.js`: screens and budget math
- The payday plan (dates and amounts) is stored in Firestore too, and loaded from a file like the budget.
- `store.js`: everything that talks to Firebase
- `firebase.js`: the parts of the Firebase SDK this uses, bundled from npm (13.5.1)
- `sw.js`: lets the app open offline
- `font.woff2`: Schibsted Grotesk (SIL Open Font License)
