const logger = require('../../../common/utils/logger')(__filename);
const ValidationRule = require('../../../common/models/ValidationRule.class');
const validator = require('../../../common/utils/validator');
const CookieModel = require('../../../common/models/Cookie.class');
const flightDirectionOptions = require('../../../common/seeddata/egar_flight_direction.json');
const { garApi } = require('../../../common/services/dataAccessApi');
const { getApiErrorBody } = require('../../../common/utils/apiError');

module.exports = (req, res) => {
  const cookie = new CookieModel(req);

  const errorMessageHandler = [
    new ValidationRule(
      validator.notEmpty,
      'flightDirectionOptions',
      req.body.flightDirectionOptions,
      'Select how you are flying to or from the UK'
    ),
  ];

  return validator
    .validateChains([errorMessageHandler])
    .then(() => {
      if (req.body.flightDirectionOptions === '0') {
        cookie.setIsInbound(true);
      } else {
        cookie.setIsInbound(false);
      }
      return garApi
        .patch(res.locals.gar.garId, cookie.getGarStatus(), {
          isInbound: cookie.getIsInbound(),
        })
        .then((apiResponse) => {
          if (Object.prototype.hasOwnProperty.call(apiResponse, 'message')) {
            // API returned error
            res.render('app/garfile/flightdirection/index', {
              cookie,
              flightDirectionOptions,
              errors: [apiResponse],
            });
            return;
          }

          req.session.save(() => {
            res.redirect('/garfile/departure');
          });
        })
        .catch((err) => {
          logger.error('Failed to patch direction of flight', {
            userId: cookie.getUserDbId(),
            errorMessage: err?.message,
            stack: err?.stack,
          });
          res.render('app/garfile/flightdirection/index', {
            cookie,
            flightDirectionOptions,
            errors: [getApiErrorBody(err) || { message: 'Unable to update flight direction. Try again' }],
          });
        });
    })
    .catch((err) => {
      logger.warn('Validation failed: select bound type option', { userId: cookie.getUserDbId() });
      res.render('app/garfile/flightdirection/index', {
        cookie,
        flightDirectionOptions,
        errors: err,
      });
    });
};
