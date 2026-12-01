# App Store artwork

- `qwertycoin-wallet.jpg`: official Qwertycoin app icon, downloaded from the
  artwork URL returned by Apple's lookup API for app ID `6821097574` (2026-12-01).
- `download-*.svg`: unmodified black Download on the App Store badges from
  `https://toolbox.marketingtools.apple.com/api/v2/badges/download-on-the-app-store/black/{locale}`.
  Locales: en-us, de-de, zh-cn, nl-nl, fr-fr, it-it, ja-jp, pt-pt, ru-ru, es-es.
  Apple does not supply Esperanto or Lojban artwork; those pages explicitly use
  the official English badge with a localized accessible description.

Assets are served locally; no Apple embeds, tracking scripts or runtime artwork
requests are added. Badge links go directly to the user-provided App Store URL.
Preserve the supplied SVGs, aspect ratio and clear space when updating them.
See https://developer.apple.com/app-store/marketing/guidelines/.
