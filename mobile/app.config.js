const app = require('./app.json').expo;
module.exports = {
  ...app,
  android: {
    ...app.android,
    config: {
      ...(app.android && app.android.config ? app.android.config : {}),
      googleMaps: { apiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY || '' },
    },
  },
};
