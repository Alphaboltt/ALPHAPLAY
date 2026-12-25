import React from 'react'
import styles from './LegalPage.module.css'

const LAST_UPDATED = '25 December 2026'

export const LEGAL_PAGES = {
  privacy: {
    eyebrow: 'Privacy',
    title: 'Privacy Policy',
    intro:
      'ALPHAPLAY is a discovery experience for movies, TV shows and anime. This page explains, in plain terms, what information we store when you use it and why.',
    sections: [
      {
        heading: 'What ALPHAPLAY is',
        body: [
          'ALPHAPLAY helps you browse and discover titles, keep a watchlist, and pick up where you left off. Catalogue information such as titles, artwork, ratings and descriptions comes from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.',
          'Playback is provided by third-party services, not by ALPHAPLAY itself. When you press play, the third-party provider delivers the video and handles that session under its own privacy policy.',
        ],
      },
      {
        heading: 'Account data we store',
        body: [
          'If you create an account, we store the email address you sign up with, the profile details you choose to provide, your watchlist (My List), and recent activity such as titles you have viewed or started watching. We store this so your list and recent activity are there when you come back, on any device you sign in on.',
          'If you browse without an account, we do not store a watchlist or recent activity for you on our servers.',
        ],
      },
      {
        heading: 'Cookies',
        body: [
          'We use cookies and similar browser storage to keep you signed in and to remember basic preferences. Without the sign-in cookie, you would have to log in again on every visit.',
          'Third-party playback providers may set their own cookies when a video plays. Those cookies are controlled by the provider, not by ALPHAPLAY, and are covered by that provider\u2019s own policy.',
        ],
      },
      {
        heading: 'How we use your data',
        body: [
          'We use your account data to run your account: signing you in, showing your watchlist and recent activity, and keeping the service secure. Our policy is not to sell your personal data.',
          'We share data only where it is needed to operate the service, for example with the providers that host ALPHAPLAY and store its database, or where the law requires it.',
        ],
      },
      {
        heading: 'Your choices',
        body: [
          'You can update your profile details, remove titles from your watchlist, and clear your recent activity from within your account. If you want your account and its data deleted, contact us through the contact route provided on this site, using the email address associated with your account so we can identify it.',
        ],
      },
      {
        heading: 'Changes to this policy',
        body: [
          'If we change how we handle your data, we will update this page and the date below. Continuing to use ALPHAPLAY after a change means the updated policy applies to you.',
        ],
      },
    ],
  },
  terms: {
    eyebrow: 'Terms',
    title: 'Terms of Use',
    intro:
      'These terms apply when you use ALPHAPLAY. By using the site, you agree to them. If you do not agree, please do not use ALPHAPLAY.',
    sections: [
      {
        heading: 'What ALPHAPLAY provides',
        body: [
          'ALPHAPLAY is a discovery experience for movies, TV shows and anime. It helps you browse titles, search the catalogue, and keep a watchlist. Catalogue information such as titles, artwork, ratings and descriptions comes from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.',
          'Playback is provided by third-party services. ALPHAPLAY does not host the videos you watch, and we do not claim ownership of the titles, artwork or other material shown in the catalogue. Those rights belong to their respective owners.',
        ],
      },
      {
        heading: 'Catalogue information',
        body: [
          'Catalogue details can be incomplete, out of date, or wrong, and availability can change without notice. We do our best to keep listings accurate, but we cannot guarantee that every title, rating, description or playback option will be correct or available at all times.',
        ],
      },
      {
        heading: 'Your account',
        body: [
          'You are responsible for keeping your sign-in details secure and for activity that happens under your account. Use an email address you control, and let us know through the contact route provided on this site if you believe someone else is using your account.',
        ],
      },
      {
        heading: 'Acceptable use',
        body: [
          'Do not use ALPHAPLAY to break the law, infringe anyone\u2019s rights, interfere with the service, attempt to access other people\u2019s accounts, or abuse the site in a way that harms it or other users. We may suspend or close accounts that misuse the service.',
        ],
      },
      {
        heading: 'Third-party services',
        body: [
          'When you press play, a third-party provider delivers the video. Your use of that playback is subject to that provider\u2019s own terms and policies. ALPHAPLAY is not responsible for third-party content, availability, or practices.',
        ],
      },
      {
        heading: 'No warranty',
        body: [
          'ALPHAPLAY is provided as it is, without warranties of any kind. To the extent the law allows, we are not liable for losses arising from your use of the site, including interruptions, catalogue errors, or third-party playback problems.',
        ],
      },
      {
        heading: 'Changes to these terms',
        body: [
          'We may update these terms from time to time. When we do, we will update this page and the date below. Continuing to use ALPHAPLAY after a change means you accept the updated terms.',
        ],
      },
    ],
  },
  dmca: {
    eyebrow: 'Copyright',
    title: 'DMCA Policy',
    intro:
      'ALPHAPLAY respects the rights of copyright owners. Catalogue information comes from TMDB and playback is provided by third-party services, but if you believe material accessible through ALPHAPLAY infringes your copyright, you can send us a notice and we will review it.',
    sections: [
      {
        heading: 'Sending a copyright notice',
        body: [
          'Send your notice through the contact route provided on this site. If you have an ALPHAPLAY account, writing from the email address associated with your account helps us identify the relevant listing. A complete notice includes:',
        ],
        list: [
          'Identification of the copyrighted work you believe has been infringed.',
          'The exact page or listing on ALPHAPLAY where the material appears, so we can find it.',
          'Your name and contact details, including an email address we can reply to.',
          'A statement that you have a good-faith belief the use is not authorised by the copyright owner, its agent, or the law.',
          'A statement that the information in your notice is accurate and, under penalty of perjury, that you are the copyright owner or are authorised to act on their behalf.',
          'Your physical or electronic signature.',
        ],
      },
      {
        heading: 'What happens next',
        body: [
          'We review complete notices and, where appropriate, remove or disable access to the listing in question. Because playback is provided by third parties, removing a listing from ALPHAPLAY removes access through this site; it does not remove material held by the third-party provider.',
          'Our policy is to close the accounts of users who repeatedly infringe the rights of others.',
        ],
      },
      {
        heading: 'Counter-notices',
        body: [
          'If you believe material was removed or disabled by mistake or misidentification, you can send a counter-notice through the same contact route, identifying the material, explaining why you believe the removal was a mistake, and providing your contact details and signature.',
        ],
      },
      {
        heading: 'Catalogue data',
        body: [
          'Titles, artwork, ratings and descriptions shown on ALPHAPLAY come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. If your concern is about catalogue data itself, telling us the exact listing helps us direct the issue correctly.',
        ],
      },
    ],
  },
  about: {
    eyebrow: 'About',
    title: 'About ALPHAPLAY',
    intro: 'Every Story. One Destination.',
    sections: [
      {
        heading: 'What ALPHAPLAY is',
        body: [
          'ALPHAPLAY is a discovery experience for movies, TV shows and anime. Browse what is trending, search for a specific title, save things to your watchlist, and come back to your recent activity whenever you sign in.',
        ],
      },
      {
        heading: 'Where the catalogue comes from',
        body: [
          'Titles, artwork, ratings and descriptions come from TMDB, a community-built movie and TV database. This product uses the TMDB API but is not endorsed or certified by TMDB.',
        ],
      },
      {
        heading: 'How playback works',
        body: [
          'Playback is provided by third-party services. When you press play on a title, a third-party provider delivers the video. ALPHAPLAY focuses on helping you find what to watch and keeping your list organised.',
        ],
      },
      {
        heading: 'Your account',
        body: [
          'An account stores your email, profile details, watchlist and recent activity so they follow you between visits and devices. You can read more in our Privacy Policy, and the rules for using the site are in our Terms of Use.',
        ],
      },
    ],
  },
}

export function LegalPage({ kind = 'about', onBrowse }) {
  const page = LEGAL_PAGES[kind] || LEGAL_PAGES.about

  return (
    <section className={styles.page} aria-label={page.title}>
      <article className={styles.card}>
        <p className={styles.eyebrow}>{page.eyebrow}</p>
        <h1>{page.title}</h1>
        <p className={styles.updated}>Last updated {LAST_UPDATED}</p>
        <p className={styles.intro}>{page.intro}</p>

        {page.sections.map((section) => (
          <div key={section.heading} className={styles.section}>
            <h2>{section.heading}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {section.list ? (
              <ul>
                {section.list.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ))}

        {onBrowse ? (
          <button type="button" className={styles.cta} onClick={onBrowse}>
            Back to Home
          </button>
        ) : (
          <a className={styles.cta} href="/">
            Back to Home
          </a>
        )}
      </article>
    </section>
  )
}

export default LegalPage
