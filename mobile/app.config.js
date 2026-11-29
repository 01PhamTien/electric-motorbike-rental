const app = require('./app.json').expo;
const googleMaps = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
const isProduction = process.env.EAS_BUILD_PROFILE === 'production';
module.exports = {
  ...app,
  android: {
    ...app.android,
    // Local HTTP is permitted in development/preview only. Production builds
    // require HTTPS for the API endpoint.
    usesCleartextTraffic: !isProduction,
    ...(googleMaps ? { config: { ...(app.android && app.android.config ? app.android.config : {}), googleMaps: { apiKey: googleMaps } } } : {}),
  },
};
