// The Terms, Privacy and Refund pages. Plain-language starting points written for this app;
// have them checked before taking payments, since they aren't legal advice.

/** Where people write to about their account, privacy or a refund. Set in .env. */
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || null;

export const LEGAL_UPDATED = 'October 19, 2026';

export type LegalPage = 'terms' | 'privacy' | 'refunds';

export type LegalSection = { heading: string; paragraphs: string[] };

const contact = () => (SUPPORT_EMAIL ? `email ${SUPPORT_EMAIL}` : 'use the contact address on our website');

export const LEGAL_TITLES: Record<LegalPage, string> = {
  terms: 'Terms of Service',
  privacy: 'Privacy Policy',
  refunds: 'Refund Policy',
};

export function legalSections(page: LegalPage): LegalSection[] {
  switch (page) {
    case 'terms':
      return [
        {
          heading: 'Using Bookish Problem',
          paragraphs: [
            'Bookish Problem lets you keep track of the books you own, want and read, and share that with friends you choose. By creating an account you agree to these terms.',
            'You need to be at least 13 years old to use it. Keep your password to yourself; you are responsible for what happens on your account.',
          ],
        },
        {
          heading: 'Your content',
          paragraphs: [
            'Your library, notes, ratings, tags, club posts and profile stay yours. You let us store them and show them to the people you share them with, which is what the app is for.',
            'Don’t post anything unlawful, hateful or that you don’t have the right to share, and don’t use the app to harass anyone. We may remove such content or close accounts that do.',
            'Books you add with their details go into a shared catalog that other people can add from too.',
          ],
        },
        {
          heading: 'Plus',
          paragraphs: [
            'Plus is an optional subscription, billed monthly or yearly through Lemon Squeezy, our reseller and merchant of record. Prices include or add sales tax as shown at checkout.',
            'Subscriptions renew automatically until you cancel. You can cancel any time from Settings > Plus > Manage subscription; Plus stays on until the end of the period you paid for.',
            'The free trial lasts 14 days, needs no card, and can be taken once per person. If Plus ends, you keep everything you made with it, but can’t add more beyond the free plan’s limits.',
          ],
        },
        {
          heading: 'Book information and shop links',
          paragraphs: [
            'Book details and covers come from Open Library and the people who add books. We can’t promise they are complete or correct.',
            'Buy links go to Bookshop.org or Amazon. We may earn a commission if you buy through them, at no extra cost to you.',
          ],
        },
        {
          heading: 'Changes and ending',
          paragraphs: [
            'The app is provided as it is. We may change or stop features, and will give notice of changes that affect paying subscribers.',
            'You can delete your account at any time from Settings. We may suspend accounts that break these terms.',
            `Questions? ${SUPPORT_EMAIL ? `Email ${SUPPORT_EMAIL}` : 'Use the contact address on our website'}.`,
          ],
        },
      ];
    case 'privacy':
      return [
        {
          heading: 'What we keep',
          paragraphs: [
            'Your email address, username, display name and profile picture; the books on your shelves with their status, ratings, tags, notes, dates and loans; your friends, clubs, posts, votes and check-ins; and your settings.',
            'If you subscribe, Lemon Squeezy handles your payment details. We only receive whether your subscription is active, its plan and renewal date, and a link for managing it.',
          ],
        },
        {
          heading: 'Who sees it',
          paragraphs: [
            'Friends you accept see your library, wishlist and reading activity (you can turn activity off in Settings). Club members see what you post in that club. Everyone signed in can see your username, display name and picture so they can find you.',
            'Who you lend a book to is only ever visible to you.',
            'We don’t sell your information or show ads.',
          ],
        },
        {
          heading: 'Services we use',
          paragraphs: [
            'Supabase stores the app’s data. Open Library answers book searches and barcode lookups, so the ISBNs and search words you look up are sent to it. Lemon Squeezy handles payments. Our web host serves the app.',
          ],
        },
        {
          heading: 'Your choices',
          paragraphs: [
            'You can download everything on your shelves as a CSV file from Settings, change your details on your profile, and delete your account from Settings, which removes your data straight away. Copies kept in backups expire on their normal schedule.',
            `For anything else, including access or correction requests, ${contact()}.`,
          ],
        },
      ];
    case 'refunds':
      return [
        {
          heading: 'Trying Plus first',
          paragraphs: ['The 14-day free trial needs no card, so you can try everything in Plus before paying anything.'],
        },
        {
          heading: 'Refunds',
          paragraphs: [
            'If you’re charged and didn’t mean to be, ask within 14 days of the charge and we’ll refund it in full. That includes a yearly renewal you forgot to cancel.',
            'After 14 days, cancelling stops future charges and Plus stays on until the end of the period you paid for, but that period isn’t refunded.',
            `To ask for a refund, ${contact()} with the email address you subscribed with. Refunds go back to the card you paid with through Lemon Squeezy.`,
          ],
        },
      ];
  }
}
