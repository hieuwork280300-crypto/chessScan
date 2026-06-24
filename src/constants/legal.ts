// In-app legal copy (Terms of Service + Privacy Policy), rendered by components/LegalDoc on the
// /legal/terms and /legal/privacy screens. Kept here as English-only content blocks (legal text is a
// document, not UI chrome — the screen title/back use i18n; the body stays in one authoritative
// language for v1, US-first). Mirror of legal/terms.html & legal/privacy.html, which are hosted for
// the App Store Connect "Privacy Policy URL" field (that URL is mandatory even with in-app screens).
//
// TODO(owner): replace [Your Legal Name / Company] and [your jurisdiction]; have a lawyer review.

export type LegalBlock = { h: string } | { p: string } | { ul: string[] };

export const TERMS_DOC: LegalBlock[] = [
  { p: 'Last updated: 24 June 2026' },
  { p: 'These Terms govern your use of the ChessCopilot mobile app ("the App"), provided by [Your Legal Name / Company] ("we", "us"). By downloading or using the App, you agree to these Terms. If you do not agree, do not use the App.' },

  { h: '1. What the App does' },
  { p: 'ChessCopilot scans a chess position or a paper score sheet from a photo, reads it using artificial intelligence, and returns the engine’s analysis (best move, evaluation, game review). The App is an analysis aid for personal, non-commercial use.' },

  { h: '2. Subscriptions, free trial & billing' },
  { ul: [
    'The App offers auto-renewable subscriptions (Casual, Pro, Pro Yearly), each with a stated daily scan allowance, sold through the Apple App Store / Google Play.',
    'Where offered, a 3-day free trial converts automatically into a paid subscription at the displayed price when the trial ends, unless you cancel at least 24 hours before the trial ends.',
    'Subscriptions renew automatically for the same period and price unless cancelled at least 24 hours before the end of the current period. Payment is charged to your Apple ID / Google account at confirmation of purchase and at each renewal.',
    'You can manage or cancel your subscription anytime in your App Store / Google Play account settings. Deleting the App does not cancel a subscription.',
  ] },

  { h: '3. No refunds' },
  { p: 'All charges are final and non-refundable, including charges that occur because you forgot to cancel before a free trial or renewal. We do not provide refunds or credits for partial periods or unused scan allowance. Refunds, if any, are handled solely by Apple or Google under their own policies and at their sole discretion; we have no control over and are not responsible for those decisions. Nothing here limits rights you may have under mandatory consumer law in your jurisdiction.' },

  { h: '4. Acceptable use' },
  { p: 'You agree not to misuse the App, including: using it to cheat in over-the-board or online games where engine assistance is prohibited; reverse-engineering the App; or using it in violation of any tournament rules or applicable law. You are solely responsible for how you use the analysis.' },

  { h: '5. Accuracy disclaimer' },
  { p: 'Image recognition and engine analysis are provided "as is" and may be inaccurate or incomplete. The App may misread a position or score sheet. Do not rely on it as authoritative. We make no warranty that results are correct, complete, or fit for any particular purpose.' },

  { h: '6. Limitation of liability' },
  { p: 'To the maximum extent permitted by law, we are not liable for any indirect, incidental, or consequential damages arising from your use of the App. Our total liability for any claim is limited to the amount you paid us in the 12 months before the claim.' },

  { h: '7. Changes' },
  { p: 'We may update these Terms. Continued use after changes take effect constitutes acceptance.' },

  { h: '8. Contact' },
  { p: 'Questions: support@chesscopilot.app. Governing law: [your jurisdiction].' },
];

export const PRIVACY_DOC: LegalBlock[] = [
  { p: 'Last updated: 24 June 2026' },
  { p: 'This policy explains how the ChessCopilot app ("the App"), provided by [Your Legal Name / Company], handles your information.' },

  { h: '1. No account' },
  { p: 'The App has no login or user account. We do not ask for your name, email, or identity to use it.' },

  { h: '2. Photos & images you scan' },
  { p: 'When you scan a chess position or score sheet, the image (or a processed version of it) is sent to Google’s Gemini API to recognize the board/moves. The image is used only to return that recognition result. We do not use your photos to identify you and we do not sell them. Google’s handling of the data is governed by Google’s terms and privacy policy. We do not store your scanned images on our own servers (the App has no backend).' },

  { h: '3. Data stored on your device' },
  { p: 'Your scans, saved games, settings, language, and subscription/usage state are stored locally on your device. They stay on the device and are removed if you delete the App. We do not have access to them.' },

  { h: '4. Purchases' },
  { p: 'Subscriptions are processed by Apple / Google. We use RevenueCat to manage subscription status. These providers process purchase data (e.g. a transaction/subscription identifier) under their own privacy policies. We never receive your full payment card details.' },

  { h: '5. Diagnostics' },
  { p: 'The App may keep a local crash log on your device to help diagnose problems. It is not sent off your device unless you choose to share it.' },

  { h: '6. Children' },
  { p: 'The App is not directed to children under 13 and we do not knowingly collect their data.' },

  { h: '7. Your choices' },
  { p: 'You can stop all image processing by not scanning, clear local data by deleting the App, and manage subscriptions in your App Store / Google Play account.' },

  { h: '8. Third parties' },
  { ul: [
    'Google (Gemini API) — image recognition.',
    'Apple / Google Play — purchases and subscription management.',
    'RevenueCat — subscription status management.',
  ] },

  { h: '9. Changes & contact' },
  { p: 'We may update this policy. Questions: support@chesscopilot.app' },
];
