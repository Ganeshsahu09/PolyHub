type EmailAccount = { demoKey?: string | null; emailVerifiedAt: Date | null; emailVerificationRequired: boolean };

export function requiresEmailVerification(account: EmailAccount) {
  return !account.demoKey && !account.emailVerifiedAt && (account.emailVerificationRequired ||
    process.env.AUTH_REQUIRE_EXISTING_EMAIL_VERIFICATION === 'true' || process.env.NODE_ENV === 'production');
}
