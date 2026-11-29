const app = require('./app.json').expo;
const isProduction = process.env.EAS_BUILD_PROFILE === 'production';
module.exports = {
  ...app,
  android: {
    ...app.android,
    usesCleartextTraffic: !isProduction,
  },
};
