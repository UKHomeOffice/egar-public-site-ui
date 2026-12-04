const CookieModel = require('../../../common/models/Cookie.class');
const logger = require('../../../common/utils/logger')(__filename);
const persontype = require('../../../common/seeddata/egar_type_of_saved_person');
const documenttype = require('../../../common/seeddata/egar_saved_people_travel_document_type.json');
const genderchoice = require('../../../common/seeddata/egar_gender_choice.json');
const { personApi } = require('../../../common/services/dataAccessApi');
const { Manifest } = require('../../../common/models/Manifest.class');
const validations = require('../validations');
const validator = require('../../../common/utils/validator');

module.exports = async (req, res) => {
  const cookie = new CookieModel(req);

  const id = req.session.editPersonId;

  if (id === undefined) {
    res.redirect('/people');
    return;
  }

  return personApi
    .getDetails(cookie.getUserDbId(), id)
    .then((parsedResponse) => {
      if (Object.prototype.hasOwnProperty.call(parsedResponse, 'message')) {
        return res.render('app/people/edit/index', {
          cookie,
          persontype,
          documenttype,
          genderchoice,
          errors: [{ message: 'Failed to get person information' }],
        });
      }

      const requestToValidate = Manifest.turnPersonToRequest(parsedResponse);
      cookie.setEditPerson(parsedResponse);

      return validator
        .validateChains(validations.validations(requestToValidate))
        .then(() => {
          return res.render('app/people/edit/index', {
            cookie,
            persontype,
            documenttype,
            genderchoice,
            person: parsedResponse,
          });
        })
        .catch((err) => {
          logger.error('Failed to get person details', {
            garId: cookie.getGarId(),
            errorMessage: err?.message,
            stack: err?.stack,
          });
          return res.render('app/people/edit/index', {
            req,
            cookie,
            person: parsedResponse,
            persontype,
            documenttype,
            genderchoice,
            errors: err,
          });
        });
    })
    .catch((err) => {
      logger.error('Failed to get saved person details', { errorMessage: err?.message, stack: err?.stack });
      if (err?.type === 'http_error') {
        return res.render('app/people/edit/index', {
          cookie,
          persontype,
          documenttype,
          genderchoice,
          errors: [{ message: 'Failed to get person information' }],
        });
      }
      res.redirect('/people');
    });
};
