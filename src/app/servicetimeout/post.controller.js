const logger = require('../../common/utils/logger')(__filename);

module.exports = (req, res) => {
  const { serviceTimeoutPageError } = req.body;

  if (serviceTimeoutPageError) {
    logger.error('Service timeout page error reported by client');
  }

  res.status(500).render('app/error/500');
};
