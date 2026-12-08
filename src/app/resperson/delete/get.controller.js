const CookieModel = require('../../../common/models/Cookie.class');
const logger = require('../../../common/utils/logger')(__filename);
const resPersonApi = require('../../../common/services/resPersonApi');
const { maskPii } = require('../../../common/utils/maskPii');

module.exports = (req, res) => {
  const cookie = new CookieModel(req);
  const errMsg = { message: 'Failed to delete responsible person. Try again' };
  const responsiblePersonId = req.query.deleteResponsiblePerson;

  if (responsiblePersonId === undefined) {
    res.redirect('/resperson');
    return;
  }

  resPersonApi
    .deleteResponsiblePerson(cookie.getUserDbId(), responsiblePersonId)
    .then((apiResponse) => {
      const parsedResponse = JSON.parse(apiResponse);

      if (Object.prototype.hasOwnProperty.call(parsedResponse, 'message')) {
        logger.error('Failed to delete the responsible persons', { errorMessage: maskPii(parsedResponse.message) });
        req.session.errMsg = errMsg;
        return req.session.save(() => res.redirect('/resperson'));
      }
      req.session.successHeader = 'Success';
      req.session.successMsg = 'Responsible is person deleted';
      return req.session.save(() => res.redirect('/resperson'));
    })
    .catch((err) => {
      logger.error('Failed to delete responsible person', {
        responsiblePersonId,
        errorMessage: maskPii(err?.message),
        stack: err?.stack,
      });
      req.session.errMsg = errMsg;
      return req.session.save(() => res.redirect('/resperson'));
    });
};
