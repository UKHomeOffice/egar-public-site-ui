const logger = require('../../../common/utils/logger')(__filename);
const CookieModel = require('../../../common/models/Cookie.class');
const { garApi } = require('../../../common/services/dataAccessApi');
const config = require('../../../common/config/index');

module.exports = (req, res) => {
  const cookie = new CookieModel(req);
  const max_num_files = config.MAX_NUM_FILES;
  const max_size = config.SUPPORTING_DOCS_MAX_SIZE / 1024 ** 2;
  return garApi
    .getSupportingDocs(res.locals.gar.garId)
    .then((apiResponse) => {
      const response = apiResponse.statusCode >= 400 ? apiResponse.body : apiResponse;
      if (typeof response?.message === 'string') {
        const error = [{ message: response.message }];
        res.render('app/garfile/supportingdocuments/index', {
          cookie,
          max_num_files,
          max_size,
          errors: error,
        });
        return;
      }
      // No error, check the query.query parameter
      if (apiResponse.statusCode >= 400) {
        throw new Error('Failed to retrieve supporting documents');
      }
      const supportingDoc = apiResponse;

      // Bare minimum to send with the render call
      const context = { cookie, supportingDoc, max_num_files, max_size };
      let error = null;

      switch (req.query.query) {
        case 'e': // Error returned
          error = [req.session.errMsg];
          delete req.session.errMsg;
          break;
        case 'v': // Virus detected
          error = [{ message: 'File cannot be uploaded. The file has a virus', identifier: 'file' }];
          break;
        case '0': // No file
          error = [{ identifier: 'file', message: 'No file selected for upload' }];
          break;
        case 'limit':
          error = [
            {
              message: `The total file size of all uploaded documents must be less than ${max_size}MB`,
              identifier: 'file',
            },
          ];
          break;
        case 'number':
          error = [
            { message: `${max_num_files} is the maximum number of documents that can be uploaded`, identifier: 'file' },
          ];
          break;
        case 'deletefailed':
          error = [{ message: 'Failed to delete document. Try again' }];
          break;
        case 'invalid':
          error = [{ message: 'Invalid file type selected', identifier: 'file' }];
          break;
        case 'unauthorized':
          error = [{ message: 'You are not authorized to manage supporting documents for this GAR' }];
          break;
        default:
        // No need to set an error
      }
      if (error !== null) {
        // Add to the errors to be passed to the render call
        context.errors = error;
      }
      res.render('app/garfile/supportingdocuments/index', context);
    })
    .catch((err) => {
      logger.error('Failed to get GAR supporting documents', {
        garId: cookie.getGarId(),
        errorMessage: err?.message,
        stack: err?.stack,
      });
      res.render('app/garfile/supportingdocuments/index', {
        cookie,
        max_num_files,
        max_size,
        errors: [{ message: 'There was a problem getting GAR supporting documents information' }],
      });
    });
};
