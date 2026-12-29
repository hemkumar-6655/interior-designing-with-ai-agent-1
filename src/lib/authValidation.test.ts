import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessAdminArea,
  canCustomerEditDesignRequest,
  evaluateSimulatedRuleWrite,
  validateDesignRequestInput,
  validatePassword,
  validateRegistrationInput,
} from './authValidation';

test('validatePassword enforces length, mixed case, number, and special character', () => {
  assert.equal(validatePassword('short').valid, false);
  assert.equal(validatePassword('lowercase1!').valid, false);
  assert.equal(validatePassword('NoNumbers!').valid, false);
  assert.equal(validatePassword('NoSymbols123').valid, false);
  const ok = validatePassword('Studio@2026');
  assert.equal(ok.valid, true);
  assert.equal(ok.score, 4);
});

test('validateRegistrationInput catches mismatched passwords, bad phone, missing terms', () => {
  const errs = validateRegistrationInput({
    fullName: 'A',
    email: 'invalid-email',
    phone: '12',
    password: 'weak',
    confirmPassword: 'different',
    acceptedTerms: false,
  });
  assert.ok(errs.fullName);
  assert.ok(errs.email);
  assert.ok(errs.phone);
  assert.ok(errs.password);
  assert.ok(errs.confirmPassword);
  assert.ok(errs.acceptedTerms);

  const validErrs = validateRegistrationInput({
    fullName: 'Ananya Rao',
    email: 'ananya@gruhabuddy.example',
    phone: '+91 98765 43210',
    password: 'Strong@Password1',
    confirmPassword: 'Strong@Password1',
    acceptedTerms: true,
  });
  assert.deepEqual(validErrs, {});
});

test('RBAC helpers require verified active ADMIN role', () => {
  assert.equal(canAccessAdminArea(null), false);
  assert.equal(canAccessAdminArea({ role: 'CUSTOMER', emailVerified: true, accountStatus: 'ACTIVE' }), false);
  assert.equal(canAccessAdminArea({ role: 'ADMIN', emailVerified: false, accountStatus: 'ACTIVE' }), false);
  assert.equal(canAccessAdminArea({ role: 'ADMIN', emailVerified: true, accountStatus: 'SUSPENDED' }), false);
  assert.equal(canAccessAdminArea({ role: 'ADMIN', emailVerified: true, accountStatus: 'ACTIVE' }), true);
});

test('design request input validation and terminal state locking', () => {
  const bad = validateDesignRequestInput({
    projectTitle: 'Hi',
    description: 'short',
    roomType: 'dungeon',
    budgetUsd: -50,
  });
  assert.ok(bad.projectTitle);
  assert.ok(bad.description);
  assert.ok(bad.roomType);
  assert.ok(bad.budgetUsd);

  assert.equal(canCustomerEditDesignRequest('pending'), true);
  assert.equal(canCustomerEditDesignRequest('in_review'), true);
  assert.equal(canCustomerEditDesignRequest('approved'), false);
  assert.equal(canCustomerEditDesignRequest('completed'), false);
  assert.equal(canCustomerEditDesignRequest('cancelled'), false);
});

test('simulated security rules block all core escalation and spoofing payloads', () => {
  const baseUser = {
    uid: 'u1',
    fullName: 'Rohan Mehta',
    email: 'rohan@example.com',
    phone: '+91 99999 00000',
    role: 'CUSTOMER',
    profileImage: '',
    accountStatus: 'ACTIVE',
    emailVerified: true,
    createdAt: 't',
    updatedAt: 't',
  };

  // 1. Valid customer registration
  assert.equal(
    evaluateSimulatedRuleWrite({
      collection: 'users',
      op: 'create',
      authUid: 'u1',
      authEmail: 'rohan@example.com',
      emailVerified: true,
      isAdmin: false,
      incoming: baseUser,
      docId: 'u1',
    }),
    true
  );

  // 2. Self-assigned ADMIN role denied
  assert.equal(
    evaluateSimulatedRuleWrite({
      collection: 'users',
      op: 'create',
      authUid: 'u1',
      authEmail: 'rohan@example.com',
      emailVerified: true,
      isAdmin: false,
      incoming: { ...baseUser, role: 'ADMIN' },
      docId: 'u1',
    }),
    false
  );

  // 3. Shadow field injection denied
  assert.equal(
    evaluateSimulatedRuleWrite({
      collection: 'users',
      op: 'create',
      authUid: 'u1',
      authEmail: 'rohan@example.com',
      emailVerified: true,
      isAdmin: false,
      incoming: { ...baseUser, ghostField: true },
      docId: 'u1',
    }),
    false
  );

  // 4. Role escalation on update denied
  assert.equal(
    evaluateSimulatedRuleWrite({
      collection: 'users',
      op: 'update',
      authUid: 'u1',
      authEmail: 'rohan@example.com',
      emailVerified: true,
      isAdmin: false,
      existing: baseUser,
      incoming: { ...baseUser, role: 'ADMIN' },
      docId: 'u1',
    }),
    false
  );

  // 5. Customer setting approved status on request create denied
  assert.equal(
    evaluateSimulatedRuleWrite({
      collection: 'designRequests',
      op: 'create',
      authUid: 'u1',
      authEmail: 'rohan@example.com',
      emailVerified: true,
      isAdmin: false,
      incoming: {
        requestId: 'req_1',
        customerId: 'u1',
        customerName: 'Rohan Mehta',
        projectTitle: 'Minimalist Living Room',
        description: 'Warm oak flooring with limewash plaster walls.',
        roomType: 'living',
        budgetUsd: 12000,
        projectStatus: 'approved',
        adminNotes: '',
        createdAt: 't',
        updatedAt: 't',
      },
      docId: 'req_1',
    }),
    false
  );

  // 6. Forged actorUid in activityLogs denied
  assert.equal(
    evaluateSimulatedRuleWrite({
      collection: 'activityLogs',
      op: 'create',
      authUid: 'u1',
      authEmail: 'rohan@example.com',
      emailVerified: true,
      isAdmin: false,
      incoming: { actorUid: 'u2', actorEmail: 'other@example.com' },
      docId: 'log_1',
    }),
    false
  );

  // 7. Poisoned doc ID denied
  assert.equal(
    evaluateSimulatedRuleWrite({
      collection: 'designRequests',
      op: 'create',
      authUid: 'u1',
      authEmail: 'rohan@example.com',
      emailVerified: true,
      isAdmin: false,
      incoming: {},
      docId: 'bad/id with spaces',
    }),
    false
  );
});

test('URL guard and Firebase Auth error mapper handle common failure scenarios', async () => {
  const { isSafeHttpsUrl, mapFirebaseAuthError } = await import('./authValidation');

  assert.equal(isSafeHttpsUrl(''), true);
  assert.equal(isSafeHttpsUrl('https://example.com/avatar.png'), true);
  assert.equal(isSafeHttpsUrl('http://example.com/avatar.png'), false);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);

  assert.match(mapFirebaseAuthError({ code: 'auth/invalid-credential' }), /invalid email or password/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/email-already-in-use' }), /already exists/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }), /Email\/Password/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/unauthorized-domain' }), /Authorized domains/i);
});
