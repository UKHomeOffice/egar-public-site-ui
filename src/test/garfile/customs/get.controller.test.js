const sinon = require('sinon');
const { expect } = require('chai');
const chai = require('chai');
const sinonChai = require('sinon-chai');

require('../../global.test');
const CookieModel = require('../../../common/models/Cookie.class');
const { garApi } = require('../../../common/services/dataAccessApi');
const prohibitedGoodsOptions = require('../../../common/seeddata/egar_prohibited_goods_options');
const reasonForVisitOptions = require('../../../common/seeddata/egar_visit_reason_options.json');
const freeCirculationOptions = require('../../../common/seeddata/egar_craft_eu_free_circulation_options.json');
const baggageOptions = require('../../../common/seeddata/egar_baggage_options.json');
const intentionValueOptions = require('../../../common/seeddata/egar_intention_value_options.json');
const continentalShelfOptions = require('../../../common/seeddata/egar_continental_shelf_options.json');

const controller = require('../../../app/garfile/customs/get.controller');

describe('GAR Customs Get Controller', () => {
  let req;
  let res;

  beforeEach(() => {
    chai.use(sinonChai);

    // Example request and response objects with appropriate spies
    req = {
      query: {},
      session: {
        gar: { id: 'ABC123' },
      },
    };
    res = {
      render: sinon.spy(),
      locals: { gar: { garId: 'ABC123' } },
    };
  });

  afterEach(() => {
    sinon.restore();
  });

  it('should render with an error message if api rejects', async () => {
    sinon.stub(garApi, 'get').rejects('garApi.get Example Reject');
    const cookie = new CookieModel(req);

    await controller(req, res);
    expect(garApi.get).to.have.been.calledOnceWithExactly('ABC123');
    expect(res.render).to.have.been.calledOnceWithExactly('app/garfile/customs/index', {
      cookie,
      freeCirculationOptions,
      reasonForVisitOptions,
      prohibitedGoodsOptions,
      baggageOptions,
      intentionValueOptions,
      continentalShelfOptions,
      errors: [{ message: 'Problems retrieving GAR' }],
    });
  });

  it('should render the appropriate page', async () => {
    sinon.stub(garApi, 'get').resolves({ garId: 'ABC123', prohibitedGoods: 'Yes', goodsDeclaration: 'Duty Free' });
    const cookie = new CookieModel(req);

    await controller(req, res);

    expect(garApi.get).to.have.been.calledOnceWithExactly('ABC123');
    expect(res.render).to.have.been.calledOnceWithExactly('app/garfile/customs/index', {
      cookie,
      freeCirculationOptions,
      reasonForVisitOptions,
      prohibitedGoodsOptions,
      baggageOptions,
      intentionValueOptions,
      continentalShelfOptions,
      gar: {
        garId: 'ABC123',
        prohibitedGoods: 'Yes',
        goodsDeclaration: 'Duty Free',
      },
    });
  });
});
