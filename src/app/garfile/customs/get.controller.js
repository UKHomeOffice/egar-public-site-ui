const CookieModel = require('../../../common/models/Cookie.class');
const logger = require('../../../common/utils/logger')(__filename);
const { garApi } = require('../../../common/services/dataAccessApi');
const prohibitedGoodsOptions = require('../../../common/seeddata/egar_prohibited_goods_options.json');
const baggageOptions = require('../../../common/seeddata/egar_baggage_options.json');
const reasonForVisitOptions = require('../../../common/seeddata/egar_visit_reason_options.json');
const freeCirculationOptions = require('../../../common/seeddata/egar_craft_eu_free_circulation_options.json');
const intentionValueOptions = require('../../../common/seeddata/egar_intention_value_options.json');
const continentalShelfOptions = require('../../../common/seeddata/egar_continental_shelf_options.json');

module.exports = (req, res) => {
  const cookie = new CookieModel(req);

  if (req.query.fromReview === 'true') {
    cookie.setIsEditingFromReview(true);
  }

  const garId = res.locals.gar.garId;

  const context = {
    freeCirculationOptions,
    reasonForVisitOptions,
    prohibitedGoodsOptions,
    baggageOptions,
    intentionValueOptions,
    continentalShelfOptions,
    cookie,
  };

  return garApi
    .get(garId)
    .then((apiResponse) => {
      context.gar = apiResponse;
      res.render('app/garfile/customs/index', context);
    })
    .catch(() => {
      logger.error('API failed to retrieve GAR');
      context.errors = [{ message: 'Problems retrieving GAR' }];
      res.render('app/garfile/customs/index', context);
    });
};
