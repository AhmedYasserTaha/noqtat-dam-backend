import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequestsService } from '../../src/modules/requests/requests.service';
import { createRequestsRepository } from '../../src/modules/requests/requests.repository';
import { createEvents } from '../../src/events';
import { ForbiddenError, NotFoundError } from '../../src/errors';
import type { UserRow } from '../../src/modules/users/users.types';
import type { RequestRow } from '../../src/modules/requests/requests.types';
const user: UserRow = {
  id: 1,
  name: 'test',
  phone: '01012345678',
  password_hash: '',
  token_version: 0,
  blood_type: 'O+',
  governorate_id: null,
  district_id: null,
  is_available: true,
  notifications_enabled: true,
  last_donation_at: null,
  donations_count: 0,
  fcm_token: null,
  created_at: new Date()
};
const row: RequestRow = {
  id: 1,
  author_id: 2,
  author_name: 'other',
  type: 'blood_request',
  blood_type: 'O+',
  bags_needed: 2,
  bags_collected: 0,
  hospital_name: 'hospital',
  hospital_id: null,
  governorate_id: 'EG13',
  district_id: 'EG1301',
  urgency: 'critical',
  deadline: null,
  contact_phone: '01012345678',
  notes: null,
  status: 'open',
  is_verified: false,
  created_at: new Date()
};
const unexpected = async (): Promise<never> => {
  throw Error('unexpected database access');
};
function setup(found: RequestRow | null) {
  return createRequestsService({
    repository: {
      ...createRequestsRepository(unexpected),
      find: async () => found
    },
    users: {
      byIds: async () => [],
      notificationRecipients: async () => [],
      matchingIds: async () => []
    },
    hospitals: { byIds: async () => [], find: async () => null },
    events: createEvents(),
    transaction: unexpected,
    hiddenIds: async () => [],
    removeReports: unexpected,
    removeNotifications: unexpected
  });
}
test('requests service rejects an unknown request without a database write', async () => {
  await assert.rejects(setup(null).get('1', user), NotFoundError);
});
test('requests service rejects editing another author request', async () => {
  await assert.rejects(setup(row).update('1', {}, user), ForbiddenError);
});
test('requests service prevents self pledges', async () => {
  await assert.rejects(
    setup({ ...row, author_id: user.id }).pledge('1', user),
    ForbiddenError
  );
});
test('events catch listener failures and settle without rejecting the publisher', async () => {
  const events = createEvents();
  events.on('request.created', async () => {
    throw Error('expected listener failure');
  });
  events.emit('request.created', {
    id: 1,
    authorId: 1,
    actorId: 1,
    actorName: 'test',
    bloodType: 'O+',
    bagsNeeded: 1,
    hospitalName: 'hospital',
    governorateId: 'EG13'
  });
  await events.settle();
});

import { createPostsService } from '../../src/modules/posts/posts.service';
import { createPostsRepository } from '../../src/modules/posts/posts.repository';
test('posts service prevents deleting another author post', async () => {
  const service = createPostsService({
    repository: {
      ...createPostsRepository(unexpected),
      find: async () => ({
        id: 1,
        author_id: 2,
        author_name: 'other',
        text: 'hello',
        created_at: new Date()
      })
    },
    users: {
      byIds: async () => [],
      notificationRecipients: async () => [],
      matchingIds: async () => []
    },
    transaction: unexpected,
    hiddenIds: async () => [],
    removeReports: unexpected
  });
  await assert.rejects(service.remove('1', user), ForbiddenError);
});

import { createNotificationsService } from '../../src/modules/notifications/notifications.service';
import { createNotificationsRepository } from '../../src/modules/notifications/notifications.repository';
test('notifications service stores inbox messages when push is disabled', async () => {
  const recipients: number[] = [];
  const service = createNotificationsService(
    {
      ...createNotificationsRepository(unexpected),
      insert: async (id) => {
        recipients.push(id);
      }
    },
    { tokens: async () => [], clearToken: async () => {} },
    null
  );
  await service.notify([1, 2], {
    type: 'new_request',
    postId: 1,
    title: 'test',
    body: 'test'
  });
  assert.deepEqual(recipients, [1, 2]);
});

import { createUsersService } from '../../src/modules/users/users.service';
import { createUsersRepository } from '../../src/modules/users/users.repository';
import { ValidationError } from '../../src/errors';
test('users service rejects an empty profile update before writing', async () => {
  const service = createUsersService(createUsersRepository(unexpected), {
    transaction: unexpected,
    invalidateResets: unexpected,
    cleanup: unexpected,
    donations: unexpected
  });
  await assert.rejects(service.update({}, user), ValidationError);
});

import { createAdminService } from '../../src/modules/admin/admin.service';
test('admin service rejects a non-admin account', () => {
  const service = createAdminService(
    {
      users: async () => [],
      requests: async () => [],
      posts: async () => [],
      usersAdminCount: async () => 0,
      requestsAdminCount: async () => 0,
      postsAdminCount: async () => 0,
      userCount: async () => 0,
      requestCount: async () => 0,
      postCount: async () => 0
    },
    { byPhone: async () => null }
  );
  const previous = process.env.ADMIN_USER_IDS;
  process.env.ADMIN_USER_IDS = '999';
  try {
    assert.throws(() => service.authorize(user), ForbiddenError);
  } finally {
    if (previous === undefined) delete process.env.ADMIN_USER_IDS;
    else process.env.ADMIN_USER_IDS = previous;
  }
});

import { ConflictError } from '../../src/errors';
test('requests service rejects pledges after the deadline', async () => {
  await assert.rejects(
    setup({ ...row, deadline: new Date(Date.now() - 60000) }).pledge('1', user),
    ConflictError
  );
});
test('requests service rejects editing a closed request', async () => {
  await assert.rejects(
    setup({ ...row, author_id: user.id, status: 'fulfilled' }).update(
      '1',
      { notes: 'change' },
      user
    ),
    ConflictError
  );
});
test('requests service rejects collecting more bags than requested', async () => {
  await assert.rejects(
    setup({ ...row, author_id: user.id }).update(
      '1',
      { bagsCollected: 3 },
      user
    ),
    ValidationError
  );
});
