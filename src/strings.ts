// Every user-facing string lives here, so a translation can be added later. English only for v1.
export const strings = {
  appName: 'Zalivalko',
  signIn: {
    title: 'Sign in',
    emailIntro: "Enter your email and we'll send you a 6-digit sign-in code.",
    emailLabel: 'Email',
    emailPlaceholder: 'you@example.com',
    sendCode: 'Send code',
    codeIntro: (email: string) => `We sent a 6-digit code to ${email}. Enter it below.`,
    codeLabel: 'Code',
    codePlaceholder: '123456',
    verifyCode: 'Sign in',
    useDifferentEmail: 'Use a different email',
    invalidEmail: 'Enter a valid email address.',
    invalidCode: 'Enter the 6-digit code from the email.',
    sendFailed: "Couldn't send the code. Check your connection and try again.",
    wrongCode: "That code didn't work. Check it, or ask for a new one.",
  },
  noHousehold: {
    title: "You're not in a Household yet",
    body: 'A Household is the group of people who share plants and their watering. Soon you will be able to create one or join one with an invite code.',
    signedInAs: (email: string) => `Signed in as ${email}`,
    signOut: 'Sign out',
  },
} as const;
