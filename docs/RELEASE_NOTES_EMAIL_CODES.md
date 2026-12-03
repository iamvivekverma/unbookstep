# Release notes: email codes, sign-in clean-up and bug fixes

## What you asked for

| Problem | What was wrong | Fix |
| --- | --- | --- |
| Confusing sign-in dialog | Asked people to pick "Student" or "Technical Mentor" to sign in, plus an "Apply as a mentor" link. Your role belongs to your account, so the choice did nothing (the "Mentor" row just opened the public mentor list after signing in). | One clear form. No role choice. Applying as a mentor stays on the Mentors page. |
| "Sign in with a verified Google account", but no Google button | The text was always shown, the button only when Google is set up on the server. A stray "or" line was shown with nothing above it. A few screens sent people straight to Google even when it is not set up, ending on a raw JSON error. | Google is mentioned and shown only when it really works. Nothing else changes. No screen forces Google any more. |
| No OTP when creating an account | Sign-up saved the account first and verified later, so bots could fill the `users` collection with fake emails. | Email code first. **Nothing is saved until the 6-digit code is entered.** |
| No OTP when applying as a mentor | Anyone could submit an application for any email address, unlimited. Approving it promotes whoever owns that address. | Same: the application is saved only after the emailed code. Admin sees an "Email verified / not verified" badge. |
| Video notice keeps coming back | The player was rebuilt on every lesson and forgot your answer. | Asked once, remembered on the device, resettable on the Privacy page. It is kept (not deleted) because the Privacy Policy promises videos load only when you choose. |

## Bugs found while testing against a real database

* **Email verification and password-reset links never worked** (always answered "not found"). Cause: the database setting `sanitizeFilter` was breaking every query that uses `$in`, `$gt`, `$ne` and similar. The same cause broke **account data export, the community profile, "Continue learning" once you had progress, the Study Assistant usage counter and account deletion**. Fixed with one small helper, `op()`, and a test that fails the build if one is ever forgotten.
* A password-reset link requested before an account was suspended could switch the account back on. Fixed.
* The sign-in dialog could pull focus out of the box you were typing in. Fixed.
* The Google button could stay hidden after one failed request until a full page reload. Fixed.
* Unreadable text in the video notice in light mode, and buttons cut off on phones. Fixed.

## How the bot protection works

1. No user or application row exists before the code is entered. The only thing stored is a hash of the code, which deletes itself within about 70 minutes.
2. One record per email address and purpose, so one address cannot grow the collection.
3. 60 seconds between codes, 5 codes per address per hour, 5 wrong guesses per code, codes work 10 minutes and once.
4. Per-IP limits (generous, because a college shares one IP), a hidden honeypot field, and a block list of throw-away mailbox providers.
5. Sign-up never reveals whether an email already has an account.
6. Left-over unverified accounts from the old flow are deleted automatically after 7 days.

Details: `docs/API.md` ("Email codes"), `docs/ARCHITECTURE.md`, `docs/DATA_LIFECYCLE.md`.

## Before you deploy

* **Set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` in `server/.env`.** Without them nobody can receive a code. Production refuses to start without them. (In development the code is printed in the API terminal.)
* Old applications show "Email not verified". Email the applicant before approving one.
* If you still want a CAPTCHA on top (for example Cloudflare Turnstile), add it only if you see real abuse. The email code already stops database pollution.
