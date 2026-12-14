const CookieModel = require('../../../common/models/Cookie.class');
const flightDirectionOptions = require('../../../common/seeddata/egar_flight_direction.json');

module.exports = (req, res) => {
  const cookie = new CookieModel(req);
  res.render('app/garfile/flightdirection/index', {
    cookie,
    flightDirectionOptions,
  });
};
