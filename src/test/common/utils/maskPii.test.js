const { expect } = require('chai');
const { maskPii } = require('../../../common/utils/maskPii');

describe('maskPii', () => {
  it('masks emails', () => {
    expect(maskPii('failed for jane.doe@example.com')).to.equal('failed for [email]');
  });

  ['John Smith passport.pdf', "JohnO'Connor.pdf", 'JaneDoe.gif'].forEach((name) => {
    it(`omits messages containing filename ${name}`, () => {
      expect(maskPii(`failed on ${name}`)).to.equal('[message omitted: may contain filename]');
    });
  });

  it('passes through null/undefined', () => {
    expect(maskPii(undefined)).to.equal(undefined);
  });
});
