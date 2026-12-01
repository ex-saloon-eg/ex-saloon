// =====================================================================
//  eX SALOON  -  CONFIG FILE  (the only file you need to edit)
// =====================================================================
// You can also set these as environment variables instead (better for hosting).

module.exports = {
  // ---- Server ----
  PORT: process.env.PORT || 3000,

  // ---- Admin panel (/admin) ----
  // CHANGE THIS before you publish the site. You can also change it later
  // from inside the admin panel (Settings > Change password).
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '', // REQUIRED in production - no default; admin login stays disabled until set

  // ---- Public website address (used for the payment return link) ----
  // Example: https://heima-barber.com
  PUBLIC_URL: process.env.PUBLIC_URL || 'http://localhost:3000',

  // ---- ONLINE CARD PAYMENT (Paymob)  -------------------------------
  // Leave these empty and the card option stays HIDDEN on the website
  // (clients pay on arrival, or send a deposit by InstaPay / Vodafone Cash,
  // and you confirm it in the admin panel).
  // To switch on card payment: open a Paymob Accept account, then paste:
  PAYMOB: {
    SECRET_KEY: process.env.PAYMOB_SECRET_KEY || '',        // egy_sk_live_...
    PUBLIC_KEY: process.env.PAYMOB_PUBLIC_KEY || '',        // egy_pk_live_...
    INTEGRATION_ID: process.env.PAYMOB_INTEGRATION_ID || '',// card integration id (number)
    HMAC_SECRET: process.env.PAYMOB_HMAC_SECRET || '',      // from Paymob dashboard > Settings
    CURRENCY: 'EGP',
  },
};
