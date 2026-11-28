const app = require('./app.json').expo;
const googleMaps = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
module.exports = {
  ...app,
  android: {
    ...app.android,
    ...(googleMaps ? { config: { ...(app.android && app.android.config ? app.android.config : {}), googleMaps: { apiKey: googleMaps } } } : {}),
  },
};
