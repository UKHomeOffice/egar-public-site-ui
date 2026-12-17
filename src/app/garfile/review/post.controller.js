const logger = require('../../../common/utils/logger')(__filename);
const { garApi } = require('../../../common/services/dataAccessApi');
const CookieModel = require('../../../common/models/Cookie.class');
const manifestFields = require('../../../common/seeddata/gar_manifest_fields.json');
const { Manifest } = require('../../../common/models/Manifest.class');
const ValidationRule = require('../../../common/models/ValidationRule.class');
const validator = require('../../../common/utils/validator');
const airportValidation = require('../../../common/utils/airportValidation');
const validationList = require('./validations');
const { getApiErrorBody } = require('../../../common/utils/apiError');
const { hasGARSubmittedForPassengerChecks } = require('../../../common/utils/utils');

const performAPICall = async (garId, cookie, req, res) => {
  try {
    const apiResponse = await garApi.patch(garId, 'Submitted', {});
    logger.debug('Received response from API');
    if (Object.prototype.hasOwnProperty.call(apiResponse, 'message')) {
      // API has returned an error so return a message for the user
      const submitError = {
        message: 'An error has occurred. Try again later',
        identifier: '',
      };
      req.session.submiterrormessage.push(submitError);
      logger.error('API returned an unexpected response');
      req.session.save(() => res.redirect('/garfile/review'));
      return;
    }

    logger.info('Submitted GAR');

    cookie.setGarStatus('Submitted');

    return res.render('app/garfile/submit/success/index', {
      cookie,
    });
  } catch (err) {
    logger.error('Failed to update GAR', { garId, errorMessage: err?.message, stack: err?.stack });
    if (getApiErrorBody(err)) {
      req.session.submiterrormessage.push({
        message: 'An error has occurred. Try again later',
        identifier: '',
      });
      return req.session.save(() => res.redirect('/garfile/review'));
    }
    res.render('app/garfile/submit/failure/index', {
      cookie,
    });
  }
};

const buildValidations = async (garfile, garpeople, manifest) => {
  const validations = validationList.validations(garfile, garpeople);
  const departureDateParts = garfile.departureDate ? garfile.departureDate.split('-') : [];
  const departDateObj = {
    d: departureDateParts[2],
    m: departureDateParts[1],
    y: departureDateParts[0],
  };

  validations.push(
    [
      new ValidationRule(
        validator.realDate,
        'departureDate',
        departDateObj,
        __('field_departure_real_date_validation')
      ),
    ],
    [
      new ValidationRule(
        validator.currentOrPastDate,
        'departureDate',
        departDateObj,
        __('field_departure_date_should_not_be_in_the_past')
      ),
    ]
  );

  // Manifest specific validations does not using generic mechanism, so wrapped in
  // an uninformative message for now
  const isManifestValid = await manifest.validate();

  if (!isManifestValid) {
    const validateFailMsg = 'Resolve manifest errors before submitting';
    validations.push([new ValidationRule(validator.valuetrue, 'manifest', '', validateFailMsg)]);
  }

  if (!garfile.isMilitaryFlight && !manifest.validateCaptainCrew()) {
    const validateCaptainCrewMsg = __('has_no_crew_or_captains');
    validations.push([new ValidationRule(validator.valuetrue, 'manifest', '', validateCaptainCrewMsg)]);
  }

  return validations;
};

module.exports = async (req, res) => {
  const cookie = new CookieModel(req);
  const garId = res.locals.gar.garId;
  const resubmit = req.body.resubmitFor0T;

  const resubmit0TLink = req.body.resubmitFor0TLink ? req.body.resubmitFor0TLink : 'no';
  const initialSubmit = req.body.initialSubmit ? '&initialSubmit=yes' : '';

  // Validate GAR to be submitted
  let validations;
  let statuscheck;
  let renderObj;
  let garfile;
  let garpeople;
  let resubmittedGars;

  try {
    const responseValues = await Promise.all([
      garApi.get(garId),
      garApi.getPeople(garId),
      garApi.getSupportingDocs(garId),
    ]);

    if (responseValues.some((response) => response?.statusCode >= 400)) {
      throw new Error('GAR review lookup failed');
    }
    garfile = responseValues[0];
    validator.handleResponseError(garfile);

    garpeople = responseValues[1];

    const manifest = new Manifest(responseValues[1]);
    validator.handleResponseError(garpeople);
    statuscheck = Boolean(req.body.statuscheck);

    const garsupportingdocs = responseValues[2];
    validator.handleResponseError(garsupportingdocs);

    validations = await buildValidations(garfile, garpeople, manifest);
    if (garfile.status.name.toLowerCase() === 'submitted' && resubmit !== 'resubmit0TOnSummaryPage') {
      const submitError = {
        message: 'This GAR has already been submitted',
        identifier: '',
      };
      req.session.submiterrormessage.push(submitError);
      logger.warn('GAR already submitted');
      req.session.save(() => res.redirect('/garfile/review'));
      return;
    }
    cookie.setIsInbound(garfile.isInbound);

    renderObj = {
      cookie,
      manifestFields,
      garfile,
      garpeople,
      garsupportingdocs,
      showChangeLinks: true,
      isJourneyUKInboundWithPassengerChecks: garfile.isInbound && hasGARSubmittedForPassengerChecks(garpeople),
    };
  } catch (err) {
    logger.error('Failed to retrieve GAR for review', { garId, errorMessage: err?.message, stack: err?.stack });
    return res.render('app/garfile/review/index', {
      cookie,
      errors: [{ message: 'There was an error retrieving the GAR. Try again later' }],
    });
  }

  try {
    await validator.validateChains(validations);
  } catch (err) {
    logger.warn('GAR validation failed', { garId });
    renderObj.errors = err;
    return res.render('app/garfile/review/index', renderObj);
  }

  /*
        when we reach this point, if it is a journey coming into the UK we send them to AMG/UPT, otherwise we submit the GAR.
        when the UPT process is complete it sends them back here with status=StatusCheckComplete and at that stage we allow them to submit the GAR.
        - Journey is not coming into UK from outside: Submit GAR
        - Journey is coming into UK but no status check: Send to AMG/UPT
        - Journey is coming into UK and status check: Submit GAR
      */
  const isRequiresPassengerCheck =
    airportValidation.isJourneyUKInbound(garfile.departurePort, garfile.arrivalPort) && !statuscheck;

  const isAnAllMilitaryFlight = garfile.isMilitaryFlight && garpeople.items.length === 0;

  // The final "Submit GAR" after the AMG check-in page (statuscheck) must only submit to CBP.
  try {
    if (!statuscheck) {
      await garApi.submitGARForCheckin(garId);
    }
  } catch (err) {
    logger.error('Failed to submit GAR people for AMG check-in', {
      garId,
      errorMessage: err?.message,
      stack: err?.stack,
    });
    return res.render('app/garfile/review/index.njk', {
      cookie,
    });
  }

  if (resubmit === 'resubmit0TOnSummaryPage') {
    const garsFromSavedSession = cookie.getResubmitFor0T();
    resubmittedGars = garsFromSavedSession;
    if (!garsFromSavedSession.includes(garId)) {
      resubmittedGars.push(garId);
    }
    cookie.setResubmitFor0T(resubmittedGars);

    res.redirect(`/garfile/view?resubmitted=${resubmit0TLink}`);
  } else {
    if (isRequiresPassengerCheck && !isAnAllMilitaryFlight) {
      logger.info('Submitted GAR people to AMG check-in', { garId });
      res.redirect(`/garfile/amg/checkin?resubmitted=${resubmit0TLink}${initialSubmit}`);
    } else {
      return performAPICall(garId, cookie, req, res);
    }
  }
};
