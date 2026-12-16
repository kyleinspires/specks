// The one place to change the app's name and web address.
// After editing, push to GitHub. The site rebuilds itself with the new values.
export const CONFIG = {
  APP_NAME: 'Specks',
  SITE_URL: 'https://kyleinspires.github.io/specks/',
  TAGLINE: 'A living petri dish in your pocket.',
  DESCRIPTION: 'Touch a dish of glowing specks that come alive. Every dish is a new species you can name, save, and send to a friend.',
  CONTACT_EMAIL: 'kyleinspires@proton.me',
  COMPANY: 'KYLE INSPIRES LLC',
};

// The address without "https://", for small print on clips and images.
export const SHORT_URL = CONFIG.SITE_URL.replace(/^https?:\/\//, '').replace(/\/$/, '');
