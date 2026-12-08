const { expect } = require('chai');
const { maskPii } = require('../../../common/utils/maskPii');

describe('maskPii', () => {
  it('masks emails and filenames', () => {
    expect(maskPii('failed for jane.doe@example.com on John Smith passport.pdf')).to.equal(
      'failed for [email] on John Smith [filename]'
    );
  });

  it('passes through null/undefined', () => {
    expect(maskPii(undefined)).to.equal(undefined);
  });
});
