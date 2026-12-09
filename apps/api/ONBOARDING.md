# PolyHub account email and rollout

New Buyer, Designer and Printer Owner registrations require mailbox verification before the API grants access or refresh tokens. The verification session token is limited to the email flow. Signing in again after entering the account password gives a fresh verification session if the previous one expired. Verified marketplace accounts can add eligible roles from **Workspaces** and change roles from **Switch Workspace**. Admin credentials belong to a separate account.

## Configure Gmail SMTP

1. Sign in to the Gmail account that will send PolyHub's messages. In Google Account **Security**, turn on **2-Step Verification**. Open [Google App Passwords](https://myaccount.google.com/apppasswords), enter **PolyHub SMTP** as the app name, and select **Create**. Use the generated 16-character App Password as `SMTP_PASS`, with any display spaces removed. App Password availability depends on the account's security policy. [Google App Password instructions](https://support.google.com/accounts/answer/185833)
2. In the private backend `apps/api/.env`, use `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER` set to the full sender Gmail address, and `SMTP_FROM` set to the same address. Paste the generated App Password in `SMTP_PASS`. On port 587, PolyHub requires STARTTLS before authenticating. The sender address is separate from each PolyHub account's registered recipient address. [Gmail SMTP settings](https://developers.google.com/gmail/imap/imap-smtp)
3. Keep the independent random `AUTH_OTP_SECRET` of at least 32 bytes separate from `JWT_SECRET`. Leave `AUTH_REQUIRE_EXISTING_EMAIL_VERIFICATION=false` while verifying the existing Admin mailbox. Restart only the PolyHub API after saving the file. Sign in with the existing PolyHub account you intend to verify and request a code for the address shown on that account. Check inbox and spam, then confirm that an incorrect code fails and the delivered code verifies the account.

PolyHub reports provider refusal or unavailable configuration in the signed-in enrollment and registration verification flows. Password-reset requests use the same generic response for all addresses to protect account privacy. If a reset message does not arrive, check the provider configuration or request another code after the cooldown. Gmail acceptance and mailbox placement are different events and should be checked separately.

## Verify existing accounts before enforcement

1. Leave `AUTH_REQUIRE_EXISTING_EMAIL_VERIFICATION=false` in local development during the rollout. Accounts created before the migration can sign in with their existing credentials. Newly registered genuine accounts still need to complete verification first.
2. Sign in to your existing Admin account, select **Verify email** in the header, and request and enter its code. Verify that the Admin dashboard remains accessible. Do the same for existing genuine accounts or tell those users to verify at their next sign-in.
3. After confirming the mail provider and Admin mailbox work, set `AUTH_REQUIRE_EXISTING_EMAIL_VERIFICATION=true` on the backend. Unverified genuine accounts will receive a verification-only session after password sign-in. Production mode enforces verification for all genuine accounts. Take a verified backup before changing local enrolment or production policy.

The six-digit code expires after 10 minutes. Each challenge allows five failed attempts. Resends have a one-minute cooldown for the current challenge and the API applies per-IP limits. The database stores a keyed digest. A successful verification or reset consumes the code and increments the account session version, revoking prior tokens across every workspace. A reset uses a separate challenge and requires a password of at least 12 characters.

## Configure and verify a Printer Owner

1. Sign in with your verified marketplace account. Choose **Workspaces**, enable **Printer Owner**, and open that workspace.
2. Under **Printer Profile & Specifications**, enter the actual printer model, build dimensions, materials and service location. Set a service radius, an active-job limit and a realistic turnaround. Save the profile.
3. Under **Printer verification**, explain what the evidence shows and upload a PNG, JPEG or PDF up to 3 MB. In the separate Admin account, open **Verification requests**, review the saved specifications and document the decision. The owner can select **Refresh verification** to see the result.
4. In the Printer Owner workspace, enter INR rates for supported materials and add reviewed measurements or slicer estimates for the exact model, scale, material, infill and layer height. The Designer sets each listing’s royalty separately and can enter zero. A Buyer with a different account can then compare eligible printers at a delivery location. Checkout shows **Quote Required** while inputs are missing.

## Create an additional Administrator

From the PolyHub repository root, open a private interactive terminal and run:

```powershell
npm run admin:create --workspace apps/api
```

Enter the display name, an unused email address you control and a unique password of at least 12 characters. The command hides both password entries. It creates a separate Admin account and an audit entry in one transaction. If the email already belongs to another account, use a different address. `admin:bootstrap` remains the command for the first Admin.

Sign in with the new credentials at `http://localhost:5174/login`, select **Send verification code**, enter the code privately and then open `/admin`. The additional Admin requires genuine email verification even while existing-account enforcement is staged.

## Migration and smoke test

- `20261206145000_email_onboarding_and_model_provenance` adds two user verification fields, the `email_challenges` table and nullable `provenance` on catalogue models. Existing accounts, orders and listings carry forward. The provenance field can record the Phase 7 asset creator, CC0 license and source hash independently of the listing owner.
- Before deploying the migration, verify a PostgreSQL backup in a separate database. Use `npm exec --workspace apps/api -- prisma migrate status`, `npm exec --workspace apps/api -- prisma migrate deploy` for the intended DB and `npm run prisma:generate --workspace apps/api` for the current schema. The SMTP secret and provider variables are only required for issuing or consuming account codes.
- Register a new test account for each public role in an isolated environment. Confirm access is blocked until verification, test resend and expired or exhausted codes, and test recovery and old-session revocation. Test Admin enrollment on an isolated legacy Admin before changing enforcement on an existing installation.
- `20261207170000_preserve_transferred_order_attribution` preserves the original sellers for orders whose listings changed ownership. The approved Phase 10 cutover kept model IDs and file keys and archived tagged demo records outside the marketplace. Keep the PostgreSQL and RustFS recovery backups private.
