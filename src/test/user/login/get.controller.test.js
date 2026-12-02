const { generateKeyPairSync } = require('crypto');
const sinon = require('sinon');
const { expect } = require('chai');
const chai = require('chai');
const sinonChai = require('sinon-chai');
const config = require('../../../common/config/index');
const oneLoginUtils = require('../../../common/utils/oneLoginAuth');
const oneLoginApi = require('../../../common/services/oneLoginApi');
const { userManageApi, organisationApi } = require('../../../common/services/dataAccessApi');
const { verificationApi } = require('../../../common/services/dataAccessApi');

const emailService = require('../../../common/services/sendEmail');

require('../../global.test');

const controller = require('../../../app/user/login/get.controller');

// Generated at runtime so no private key is stored in the repo
const testPrivateKey = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
}).privateKey;

describe('User Login Get Controller', () => {
  let req;
  let res;
  let oneLoginUrlStub;
  let oneLoginJwtVerifyStub;
  let sendOneLoginTokenRequestStub;
  let getUserInfoFromOneLogin;
  let userSearchStub;
  let updateEmailOrOneLoginSidStub;
  let getDetailsStub;
  let getSetInviteTokenStub;

  beforeEach(() => {
    chai.use(sinonChai);

    req = {
      headers: {},
      get: sinon.stub().callsFake((headerName) => req.headers[headerName.toLowerCase()]),
      session: {
        reload: sinon.spy(),
        save: sinon.spy(),
        regenerate: sinon.stub().callsFake((cb) => cb && cb(null)),
      },
    };

    res = {
      redirect: sinon.spy(),
      render: sinon.spy(),
      cookie: sinon.spy(),
      clearCookie: sinon.spy(),
      set: sinon.spy(),
    };

    getSetInviteTokenStub = sinon.stub(verificationApi, 'getUserInviteToken').resolves({ tokenId: '123' });

    oneLoginUrlStub = sinon
      .stub(oneLoginUtils, 'getOneLoginAuthUrl')
      .returns('https://onelogin_url?code=123&state=valid_state');

    // Add the stub for sendOneLoginTokenRequest
    sendOneLoginTokenRequestStub = sinon.stub(oneLoginApi, 'sendOneLoginTokenRequest').resolves({
      access_token: 'mock_access_token',
      id_token: 'mock_id_token',
    });

    getUserInfoFromOneLogin = sinon.stub(oneLoginApi, 'getUserInfoFromOneLogin').resolves({
      email_verified: true,
      email: 'user@email.com',
      sub: 'onelogin_sid',
    });

    userSearchStub = sinon.stub(userManageApi, 'userSearch');
    updateEmailOrOneLoginSidStub = sinon.stub(userManageApi, 'updateEmailOrOneLoginSid');
    getDetailsStub = sinon.stub(userManageApi, 'getDetails');
    oneLoginJwtVerifyStub = sinon.stub(oneLoginUtils, 'verifyJwt').callsFake((idToken, nonce, callback) => {
      callback(true); // Simulate successful JWT verification
    });

    config.ONE_LOGIN_PRIVATE_KEY = testPrivateKey;
    config.ONE_LOGIN_CLIENT_ID = 'test_client_id';
    config.ONE_LOGIN_INTEGRATION_URL = 'www.test_one_login.com';
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('invitation checks before registration', () => {
    beforeEach(() => {
      req.query = { code: '123', state: 'valid_state' };
      req.cookies = { state: 'valid_state', nonce: 'valid_nonce' };
      userSearchStub.resolves({ message: 'No results found' });
    });

    [
      ['expired', 'http_error', 400, 'Token expired', 'invite-expired'],
      ['used', 'http_error', 400, 'Token already used', 'invite-expired'],
      ['invalid', 'http_error', 400, 'Invalid token', 'login-error'],
      ['unavailable', 'http_error', 503, 'Token expired', 'login-error'],
      ['offline', 'network_error', undefined, undefined, 'login-error'],
    ].forEach(([scenario, type, status, message, errorPage]) => {
      it(`logs out with ${errorPage} when the invitation is ${scenario}`, async () => {
        getSetInviteTokenStub.rejects(
          Object.assign(new Error('Request failed'), {
            type,
            ...(type === 'http_error' ? { status, body: { message } } : {}),
          })
        );

        await controller(req, res);

        expect(getSetInviteTokenStub).to.have.been.calledOnceWithExactly('user@email.com');
        expect(res.cookie).to.have.been.calledWith('errorPage', errorPage);
        const query = new URLSearchParams({
          id_token_hint: 'mock_id_token',
          post_logout_redirect_uri: config.ONE_LOGIN_LOGOUT_URL,
          state: 'valid_state',
        });
        expect(res.redirect).to.have.been.calledOnceWithExactly(`www.test_one_login.com/logout?${query}`);
        expect(req.session).not.to.have.property('id_token');
        expect(req.session).not.to.have.property('access_token');
      });
    });

    it('allows individual registration when no invitation exists', async () => {
      getSetInviteTokenStub.resolves({ message: 'Individual user registration request' });

      await controller(req, res);

      expect(res.redirect).to.have.been.calledOnceWithExactly('/onelogin/register');
      expect(req.session.access_token).to.equal('mock_access_token');
    });
  });

  describe('data-access failures during authentication', () => {
    beforeEach(() => {
      req.query = { code: '123', state: 'valid_state' };
      req.cookies = { state: 'valid_state', nonce: 'valid_nonce' };
      userSearchStub.resolves({
        userId: 'user-1',
        state: 'verified',
        oneLoginSid: 'onelogin_sid',
        email: 'user@email.com',
        firstName: 'Test',
        lastName: 'User',
        role: { name: 'Individual' },
      });
      getDetailsStub.resolves({});
      updateEmailOrOneLoginSidStub.resolves({});
    });

    [
      ['search', 'http_error'],
      ['details', 'http_error'],
      ['email update', 'http_error'],
      ['SID update', 'http_error'],
      ['SID update', 'network_error'],
    ].forEach(([operation, type]) => {
      it(`clears authentication and logs out on a ${operation} ${type}`, async () => {
        if (operation === 'email update') {
          userSearchStub.resolves({
            userId: 'user-1',
            state: 'verified',
            oneLoginSid: 'onelogin_sid',
            email: 'old@example.com',
          });
        } else if (operation === 'SID update') {
          userSearchStub.resolves({
            userId: 'user-1',
            state: 'verified',
            oneLoginSid: null,
            email: 'user@email.com',
          });
        }
        const failingStub =
          operation === 'search'
            ? userSearchStub
            : operation === 'details'
              ? getDetailsStub
              : updateEmailOrOneLoginSidStub;
        failingStub.rejects(
          Object.assign(new Error('Request failed'), {
            type,
            status: 400,
            body: { message: 'User not registered' },
          })
        );

        await controller(req, res);

        expect(failingStub).to.have.been.calledOnce;
        if (operation !== 'details') expect(getDetailsStub).not.to.have.been.called;
        expect(req.session.u?.dbId).not.to.exist;
        expect(req.session).not.to.have.property('id_token');
        expect(req.session).not.to.have.property('access_token');
        expect(res.cookie).to.have.been.calledWith('errorPage', 'service-error');
        const logoutQuery = new URLSearchParams({
          id_token_hint: 'mock_id_token',
          post_logout_redirect_uri: config.ONE_LOGIN_LOGOUT_URL,
          state: 'valid_state',
        });
        expect(res.redirect).to.have.been.calledOnceWithExactly(`www.test_one_login.com/logout?${logoutQuery}`);
      });
    });
  });

  describe('notifying organisation admins when the One Login email changes', () => {
    let adminsStub;
    let emailStub;

    beforeEach(() => {
      req.query = { code: '123', state: 'valid_state' };
      req.cookies = { state: 'valid_state', nonce: 'valid_nonce' };
      userSearchStub.resolves({
        userId: 'user-1',
        state: 'verified',
        oneLoginSid: 'onelogin_sid',
        email: 'old@example.com',
        firstName: 'Test',
        lastName: 'User',
        role: { name: 'User' },
        organisation: { organisationId: 'org-1', organisationName: 'Test organisation' },
      });
      updateEmailOrOneLoginSidStub.resolves({});
      getDetailsStub.resolves({ organisation: { organisationId: 'org-1', organisationName: 'Test organisation' } });
      adminsStub = sinon.stub(organisationApi, 'getListOfOrgUsers').resolves({
        items: [{ email: 'admin@example.com', firstName: 'Test', lastName: 'Admin' }],
      });
      emailStub = sinon.stub(emailService, 'send').resolves();
    });

    it('uses the object response to notify admins and completes login', async () => {
      await controller(req, res);

      expect(adminsStub).to.have.been.calledOnceWithExactly('org-1', 'Admin');
      expect(emailStub).to.have.been.calledOnce;
      expect(emailStub.firstCall.args[1]).to.equal('admin@example.com');
      expect(emailStub.firstCall.args[2]).to.include({
        firstName: 'Test',
        lastName: 'User',
        adminFirstName: 'Test',
        adminLastName: 'Admin',
        organisationName: 'Test organisation',
      });
      expect(updateEmailOrOneLoginSidStub).to.have.been.calledOnceWithExactly('old@example.com', {
        email: 'user@email.com',
      });
      expect(emailStub).to.have.been.calledWith(config.NOTIFY_ADMIN_ABOUT_USER_EMAIL_CHANGE_TEMPLATE_ID);
      expect(res.redirect).to.have.been.calledOnceWithExactly('/home');
    });

    ['http_error', 'network_error', 'timeout_error'].forEach((type) => {
      it(`finishes through the login failure path instead of hanging on an admin lookup ${type}`, async () => {
        adminsStub.rejects(Object.assign(new Error('Request failed'), { type, status: 503 }));

        await controller(req, res);

        expect(emailStub).not.to.have.been.called;
        expect(getDetailsStub).not.to.have.been.called;
        const logoutQuery = new URLSearchParams({
          id_token_hint: 'mock_id_token',
          post_logout_redirect_uri: config.ONE_LOGIN_LOGOUT_URL,
          state: 'valid_state',
        });
        expect(res.redirect).to.have.been.calledOnceWithExactly(`www.test_one_login.com/logout?${logoutQuery}`);
        expect(res.cookie).to.have.been.calledWith('errorPage', 'service-error');
        expect(req.session).not.to.have.property('id_token');
        expect(req.session).not.to.have.property('access_token');
      });
    });
  });

  it('should render if referer but no user object in session', async () => {
    req.headers.referer = '/example';
    req.query = {};
    req.cookies = {};

    await controller(req, res);

    expect(res.redirect).to.not.have.been.called;

    // Verify that the render method was called with the correct arguments
    expect(res.render).to.have.been.calledOnceWith(
      'app/user/login/index',
      sinon.match({
        oneLoginAuthUrl: 'https://onelogin_url?code=123&state=valid_state',
      })
    );
  });

  it('should redirect to /home when user details are complete in session', async () => {
    // Setup request with referer and complete user session
    req.headers.referer = '/example';
    req.session.u = {
      dbId: 'USER_ID',
      vr: true, // verified
      rl: 'User', // role
    };

    // Execute controller
    await controller(req, res);

    // Verified user is redirected to /home
    expect(res.redirect).to.have.been.calledOnceWith('/home');
    expect(res.render).to.not.have.been.called;
  });

  it('should update user details with OneLogin SID and redirect to home', async () => {
    // Setup
    req.query = {
      code: '123',
      state: 'valid_state',
    };

    req.cookies = {
      state: 'valid_state',
      nonce: 'valid_nonce',
    };

    getSetInviteTokenStub.resolves({ tokenId: '123' });

    // Mock user info from OneLogin
    getUserInfoFromOneLogin.resolves({
      email_verified: true,
      email: 'test@example.com',
      sub: 'onelogin_sid',
    });

    // Mock user search response with a verified user who doesn't have a OneLogin SID yet
    userSearchStub.resolves({
      userId: 'test_user_id',
      state: 'verified',
      oneLoginSid: null, // This will trigger the SID update call
      email: 'test@example.com',
      firstName: 'Test',
      lastName: 'User',
      role: { name: 'Individual' },
    });

    // Mock getDetails to return a valid organization
    getDetailsStub.resolves({
      organisation: { organisationId: 'org123', organisationName: 'Org 1' },
      firstName: 'Test',
      lastName: 'User',
      email: 'test@example.com',
      state: 'verified',
      role: { name: 'Individual' },
    });

    updateEmailOrOneLoginSidStub.resolves({});

    // Execute
    await controller(req, res);

    expect(updateEmailOrOneLoginSidStub).to.have.been.calledWith('test@example.com', { oneLoginSid: 'onelogin_sid' });

    expect(res.redirect).to.have.been.calledOnceWith('/home');
    expect(res.render).to.not.have.been.called;
  });

  it('should render error page if user email not verified', async () => {
    req.headers.referer = '/example';

    req.session.u = {
      dbId: 'ALREADY_LOGGED_IN_ID',
      vr: false,
      rl: 'User',
    };

    req.query = {
      state: 'valid_state',
      code: '123',
    };

    req.cookies = {
      state: 'valid_state', // Matching state
      nonce: 'valid_nonce',
    };

    userSearchStub.resolves({
      userId: 'test_user_id',
      email: 'user@email.com',
      state: 'unverified',
      role: 'Admin',
    });

    // const cookie = new CookieModel(req);
    await controller(req, res);

    expect(sendOneLoginTokenRequestStub).to.have.been.calledOnce;
    expect(sendOneLoginTokenRequestStub.firstCall.args[1]).to.equal('123');

    expect(res.redirect).to.have.been.calledOnce;
    expect(res.redirect.firstCall.args[0]).to.contain('/logout');
  });

  it('should redirect if there is a referrer and dbId, role and verified set in the cookie', async () => {
    req.headers.referer = '/example';
    req.session.u = {
      dbId: 'ALREADY_LOGGED_IN_ID',
      rl: 'User',
      vr: true,
    };

    await controller(req, res);

    expect(res.redirect).to.have.been.calledOnceWith('/home');
    expect(res.render).to.not.have.been.called;
  });

  it('should include a valid one login url', async () => {
    req.query = {};

    await controller(req, res);

    // Verify that oneLoginUtils.getOneLoginAuthUrl was called with req + res
    expect(oneLoginUrlStub).to.have.been.calledOnceWith(req, res);

    // Verify that the render method was called with the correct arguments
    expect(res.render).to.have.been.calledOnceWith(
      'app/user/login/index',
      sinon.match({
        oneLoginAuthUrl: 'https://onelogin_url?code=123&state=valid_state',
      })
    );
  });

  it('should redirect to error page if state in query does not match state in cookies', async () => {
    // Setup
    req.query = {
      code: '123',
      state: 'invalid_state', // Different from cookie state
    };

    req.cookies = {
      state: 'valid_state',
      nonce: 'valid_nonce',
    };

    // Execute controller
    await controller(req, res);

    // State mismatch happens before token exchange, so there is no id_token for One Login logout.
    expect(res.redirect).to.have.been.calledOnce;
    expect(res.redirect.firstCall.args[0]).to.equal('/error/404');
    expect(res.render).to.not.have.been.called;
  });

  it('should render login page if JWT verification fails', async () => {
    // Setup
    req.query = {
      code: '123',
      state: 'valid_state',
    };

    req.cookies = {
      state: 'valid_state',
      nonce: 'valid_nonce',
    };

    oneLoginJwtVerifyStub.callsFake((idToken, nonce, callback) => {
      callback(false);
    });

    oneLoginUrlStub.returns('https://onelogin_url?code=123&state=valid_state');

    sendOneLoginTokenRequestStub.resolves({
      access_token: 'mock_access_token',
      id_token: 'mock_id_token',
    });

    // Execute controller
    await controller(req, res);

    expect(res.redirect).to.have.been.called;
    expect(res.redirect.firstCall.args[0]).to.contain('/logout');
  });

  it('should render login page if user email is not verified in OneLogin', async () => {
    // Setup
    req.query = {
      code: '123',
      state: 'valid_state',
    };

    req.cookies = {
      state: 'valid_state',
      nonce: 'valid_nonce',
    };

    // Restore the original stubs
    sinon.restore();

    // Create stubs for the test
    sinon.stub(oneLoginUtils, 'verifyJwt').callsFake((idToken, nonce, callback) => {
      callback(true); // Simulate successful JWT verification
    });

    oneLoginUrlStub = sinon
      .stub(oneLoginUtils, 'getOneLoginAuthUrl')
      .returns('https://onelogin_url?code=123&state=valid_state');

    sendOneLoginTokenRequestStub = sinon.stub(oneLoginApi, 'sendOneLoginTokenRequest').resolves({
      access_token: 'mock_access_token',
      id_token: 'mock_id_token',
    });

    // Mock user info from OneLogin with email_verified set to false
    getUserInfoFromOneLogin = sinon.stub(oneLoginApi, 'getUserInfoFromOneLogin').resolves({
      email_verified: false, // Email not verified
      email: 'test@example.com',
      sub: 'onelogin_sid',
    });

    // Execute controller
    await controller(req, res);

    // Verify that the login page is rendered
    expect(res.redirect).to.have.been.called;
    expect(res.redirect.firstCall.args[0]).to.contain('/logout');
  });

  it('should redirect to /onelogin/register if user cannot be found from userManageApi.userSearch', async () => {
    // Setup
    req.query = {
      code: '123',
      state: 'valid_state',
    };

    req.cookies = {
      state: 'valid_state',
      nonce: 'valid_nonce',
    };

    // Restore the original stubs
    sinon.restore();

    // Create stubs for the test
    sinon.stub(oneLoginUtils, 'verifyJwt').callsFake((idToken, nonce, callback) => {
      callback(true); // Simulate successful JWT verification
    });

    oneLoginUrlStub = sinon
      .stub(oneLoginUtils, 'getOneLoginAuthUrl')
      .returns('https://onelogin_url?code=123&state=valid_state');

    sendOneLoginTokenRequestStub = sinon.stub(oneLoginApi, 'sendOneLoginTokenRequest').resolves({
      access_token: 'mock_access_token',
      id_token: 'mock_id_token',
    });
    getSetInviteTokenStub = sinon.stub(verificationApi, 'getUserInviteToken').resolves({ tokenId: '123' });

    // Mock user info from OneLogin with email_verified set to true
    getUserInfoFromOneLogin = sinon.stub(oneLoginApi, 'getUserInfoFromOneLogin').resolves({
      email_verified: true,
      email: 'test@example.com',
      sub: 'onelogin_sid',
    });

    // Mock userManageApi.userSearch to return a result indicating no user was found
    userSearchStub = sinon.stub(userManageApi, 'userSearch').resolves({
      userId: null, // No user ID indicates user not found
      state: null,
      oneLoginSid: null,
      email: null,
      firstName: null,
      lastName: null,
      role: null,
    });

    // Execute controller
    await controller(req, res);

    // Verify that the controller redirects to /user/register
    expect(res.redirect).to.have.been.calledOnceWith('/onelogin/register');
    expect(res.render).to.not.have.been.called;
  });
});
