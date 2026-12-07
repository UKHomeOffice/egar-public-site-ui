const fs = require('fs');
const sinon = require('sinon');
const { expect } = require('chai');
const chai = require('chai');
const sinonChai = require('sinon-chai');

require('../../global.test');
const CookieModel = require('../../../common/models/Cookie.class');
const oneLoginApi = require('../../../common/services/oneLoginApi');
const { userManageApi } = require('../../../common/services/dataAccessApi');
const emailService = require('../../../common/services/sendEmail');
const validator = require('../../../common/utils/validator');
const {
  PHASE_GIVEN_NAME,
  PHASE_CONFIRM_NAME,
  PHASE_REGISTRATION_COMPLETE,
} = require('../../../app/user/onelogin/constants');

// Import controller
const postController = require('../../../app/user/onelogin/post.controller');
const { verificationApi } = require('../../../common/services/dataAccessApi');

describe('User OneLogin Post Controller', () => {
  let req;
  let res;
  let validateChainsStub;
  let getUserInfoStub;
  let createUserStub;
  let getUserInviteTokenStub;

  beforeEach(() => {
    chai.use(sinonChai);

    req = {
      session: {
        save: sinon.spy(),
        regenerate: sinon.stub().callsFake((cb) => cb && cb(null)),
        step: PHASE_GIVEN_NAME,
        step_data: {},
        access_token: 'mock_access_token',
      },
      body: {},
      cookies: {},
    };

    res = {
      redirect: sinon.spy(),
      render: sinon.spy(),
      clearCookie: sinon.spy(),
    };

    validateChainsStub = sinon.stub(validator, 'validateChains');
    getUserInfoStub = sinon.stub(oneLoginApi, 'getUserInfoFromOneLogin');
    createUserStub = sinon.stub(userManageApi, 'createUser');
    getUserInviteTokenStub = sinon.stub(verificationApi, 'getUserInviteToken');
    sinon.stub(emailService, 'send').resolves({});
  });

  afterEach(() => {
    sinon.restore();
  });

  it('should redirect to 404 if step is not set in session', async () => {
    getUserInviteTokenStub.resolves({ tokenId: '123' });
    delete req.session.step;

    await postController(req, res);

    expect(res.redirect).to.have.been.calledWith('error/404');
    expect(res.render).to.not.have.been.called;
  });

  it('should redirect to 404 if step is not in workflow steps', async () => {
    req.session.step = 'invalid_step';

    await postController(req, res);

    expect(res.redirect).to.have.been.calledWith('error/404');
    expect(res.render).to.not.have.been.called;
  });

  describe('PHASE_GIVEN_NAME step', () => {
    beforeEach(() => {
      req.session.step = PHASE_GIVEN_NAME;
      req.body = {
        userFname: 'John',
        userLname: 'Doe',
      };
    });

    it('should validate input and proceed to next step on success', async () => {
      validateChainsStub.resolves();
      getUserInfoStub.resolves({
        email: 'john.doe@example.com',
        sub: 'onelogin_sub_id',
      });

      await postController(req, res);

      expect(validateChainsStub).to.have.been.called;
      expect(getUserInfoStub).to.have.been.calledWith('mock_access_token');
      expect(req.session.step).to.equal(PHASE_CONFIRM_NAME);
      expect(req.session.step_data).to.deep.include({
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        sub: 'onelogin_sub_id',
      });
      expect(req.session.save).to.have.been.called;
      expect(res.redirect).to.have.been.calledWith('/onelogin/register');
    });

    it('should render with validation errors if validation fails', async () => {
      const validationErrors = [{ identifier: 'userFname', message: 'Please enter your given names' }];
      validateChainsStub.rejects(validationErrors);

      await postController(req, res);

      expect(validateChainsStub).to.have.been.called;
      expect(req.session.step).to.equal(PHASE_GIVEN_NAME);
      expect(res.render).to.have.been.calledWith('app/user/onelogin/index', {
        step: `app/user/onelogin/partials/${PHASE_GIVEN_NAME}.njk`,
        firstName: 'John',
        lastName: 'Doe',
        errors: validationErrors,
      });
    });

    it('should handle errors during API calls', async () => {
      validateChainsStub.resolves();
      getUserInfoStub.rejects(new Error('API error'));

      await postController(req, res);

      expect(validateChainsStub).to.have.been.called;
      expect(getUserInfoStub).to.have.been.calledWith('mock_access_token');
      expect(req.session.step).to.equal(PHASE_GIVEN_NAME);
      expect(res.redirect).to.be.calledWith('error/404');
    });
  });

  describe('PHASE_CONFIRM_NAME step', () => {
    beforeEach(() => {
      req.session.step = PHASE_CONFIRM_NAME;
      req.session.step_data = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        sub: 'onelogin_sub_id',
      };
      req.body = {
        nameConfirmDeclaration: 'on',
      };
      getUserInviteTokenStub.resolves({ tokenId: '123' });
    });

    it('should create user and proceed to next step on success', async () => {
      createUserStub.resolves({
        userId: 'user_id',
        state: 'verified',
        firstName: 'dummy',
        lastName: 'dummy',
        role: { name: 'Individual' },
      });

      await postController(req, res);

      expect(createUserStub).to.have.been.calledWith(
        'john.doe@example.com',
        'John',
        'Doe',
        'onelogin_sub_id',
        'verified'
      );
      expect(req.session.step).to.equal(PHASE_REGISTRATION_COMPLETE);
      expect(req.session.save).to.have.been.called;
      expect(res.redirect).to.have.been.calledWith('/onelogin/register');
    });

    it('should handle error if user creation fails', async () => {
      validateChainsStub.resolves();
      createUserStub.resolves({
        message: 'Error creating user',
      });

      await postController(req, res);

      expect(createUserStub).to.have.been.called;
      expect(req.session.step).to.equal(PHASE_CONFIRM_NAME);
      expect(res.redirect).to.have.been.calledWith('error/404');
    });

    it('masks an email in the create-user failure message when logging', async () => {
      const writeSpy = sinon.spy(fs, 'writeSync');
      const asyncWriteSpy = sinon.spy(fs, 'write');
      createUserStub.resolves({ message: 'User john.doe@example.com already exists' });

      await postController(req, res);
      await new Promise((resolve) => setImmediate(resolve));

      const output = [...writeSpy.args, ...asyncWriteSpy.args].map(([, chunk]) => String(chunk)).join('');
      expect(output).to.include('Failed to create user');
      expect(output).to.include('j***e@example.com');
      expect(output).not.to.include('john.doe@example.com');
    });

    ['http_error', 'network_error'].forEach((type) => {
      it(`does not authenticate, notify or advance registration on a create-user ${type}`, async () => {
        createUserStub.rejects(
          Object.assign(new Error('Request failed'), {
            type,
            status: 400,
            body: { message: 'User already registered' },
          })
        );

        await postController(req, res);

        expect(createUserStub).to.have.been.calledOnceWithExactly(
          'john.doe@example.com',
          'John',
          'Doe',
          'onelogin_sub_id',
          'verified',
          '123'
        );
        expect(req.session.regenerate).not.to.have.been.called;
        expect(req.session.save).not.to.have.been.called;
        expect(req.session.u?.dbId).not.to.exist;
        expect(req.session.step).to.equal(PHASE_CONFIRM_NAME);
        expect(emailService.send).not.to.have.been.called;
        expect(res.redirect).to.have.been.calledOnceWithExactly('error/404');
      });
    });

    it('does not create or authenticate a user when invitation verification rejects', async () => {
      getUserInviteTokenStub.rejects(
        Object.assign(new Error('Bad Request'), {
          type: 'http_error',
          status: 400,
          body: { message: 'Token expired' },
        })
      );

      await postController(req, res);

      expect(getUserInviteTokenStub).to.have.been.calledOnceWithExactly('john.doe@example.com');
      expect(createUserStub).not.to.have.been.called;
      expect(emailService.send).not.to.have.been.called;
      expect(req.session.regenerate).not.to.have.been.called;
      expect(req.session.save).not.to.have.been.called;
      expect(req.session.step).to.equal(PHASE_CONFIRM_NAME);
      expect(res.redirect).to.have.been.calledOnceWithExactly('error/404');
    });

    it('retains the created user in the session but does not advance registration when the welcome email rejects', async () => {
      createUserStub.resolves({
        userId: 'created-user',
        state: 'verified',
        role: { name: 'Individual' },
      });
      emailService.send.rejects(new Error('Notify returned 403'));

      await postController(req, res);

      expect(createUserStub).to.have.been.calledOnceWithExactly(
        'john.doe@example.com',
        'John',
        'Doe',
        'onelogin_sub_id',
        'verified',
        '123'
      );
      expect(emailService.send).to.have.been.calledOnce;
      sinon.assert.callOrder(createUserStub, req.session.regenerate, emailService.send, res.redirect);
      expect(req.session.u.dbId).to.equal('created-user');
      expect(req.session.u.vr).to.equal(true);
      expect(req.session.step).to.equal(PHASE_CONFIRM_NAME);
      expect(req.session.save).not.to.have.been.called;
      expect(res.render).not.to.have.been.called;
      expect(res.redirect).to.have.been.calledOnceWithExactly('error/404');
    });

    it('should handle error if nameConfirmDeclaration is not checked', async () => {
      req.body.nameConfirmDeclaration = undefined;

      await postController(req, res);

      expect(createUserStub).to.not.have.been.called;
      expect(req.session.step).to.equal(PHASE_CONFIRM_NAME);
      expect(res.redirect).to.have.been.calledWith('/onelogin/register');
    });
  });

  describe('PHASE_REGISTRATION_COMPLETE step', () => {
    beforeEach(() => {
      req.session.step = PHASE_REGISTRATION_COMPLETE;
    });

    it('should clean up session and redirect to home', async () => {
      req.session.access_token = 'access_token';
      req.session.step_data = { data: 'value' };

      await postController(req, res);

      expect(req.session.access_token).to.be.undefined;
      expect(req.session.step).to.be.undefined;
      expect(req.session.step_data).to.be.undefined;
      expect(req.session.save).to.have.been.called;
      expect(res.redirect).to.have.been.calledWith('/home');
    });
  });

  describe('Cookie handling', () => {
    beforeEach(() => {
      req.session.step = PHASE_CONFIRM_NAME;
      req.session.step_data = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        sub: 'onelogin_sub_id',
      };
      req.body = {
        nameConfirmDeclaration: 'on',
      };
    });

    it('should set user cookies when creating user successfully', async () => {
      getUserInviteTokenStub.resolves({ tokenId: '123' });

      const cookieSetSpy = {
        setUserEmail: sinon.spy(),
        setUserFirstName: sinon.spy(),
        setUserLastName: sinon.spy(),
        setUserDbId: sinon.spy(),
        setUserVerified: sinon.spy(),
        setUserRole: sinon.spy(),
        session: { save: sinon.spy() },
      };

      req.session.step_data = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
      };

      sinon.stub(CookieModel.prototype, 'setUserEmail').callsFake(cookieSetSpy.setUserEmail);
      sinon.stub(CookieModel.prototype, 'setUserFirstName').callsFake(cookieSetSpy.setUserFirstName);
      sinon.stub(CookieModel.prototype, 'setUserLastName').callsFake(cookieSetSpy.setUserLastName);
      sinon.stub(CookieModel.prototype, 'setUserDbId').callsFake(cookieSetSpy.setUserDbId);
      sinon.stub(CookieModel.prototype, 'setUserVerified').callsFake(cookieSetSpy.setUserVerified);
      sinon.stub(CookieModel.prototype, 'setUserRole').callsFake(cookieSetSpy.setUserRole);

      createUserStub.resolves({
        userId: 'user_id',
        state: 'verified',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        role: { name: 'Individual' },
      });

      await postController(req, res);

      expect(cookieSetSpy.setUserEmail).to.have.been.calledWith('john.doe@example.com');
      expect(cookieSetSpy.setUserFirstName).to.have.been.calledWith('John');
      expect(cookieSetSpy.setUserLastName).to.have.been.calledWith('Doe');
      expect(cookieSetSpy.setUserDbId).to.have.been.calledWith('user_id');
      expect(cookieSetSpy.setUserVerified).to.have.been.calledWith(true);
      expect(cookieSetSpy.setUserRole).to.have.been.calledWith('Individual');
    });
  });
});
