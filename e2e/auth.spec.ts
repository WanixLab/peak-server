import { expect, test } from '@playwright/test';

// Example end-to-end flow against the running API.
// Assumes the seed user exists (npm run db:seed).
test('login returns access & refresh tokens', async ({ request }) => {
  const res = await request.post('/api/auth/login', {
    data: { email: 'admin@example.com', password: 'P@ssw0rd!' },
  });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  expect(body).toHaveProperty('accessToken');
  expect(body).toHaveProperty('refreshToken');
});

test('rejects invalid credentials', async ({ request }) => {
  const res = await request.post('/api/auth/login', {
    data: { email: 'admin@example.com', password: 'wrong-password' },
  });
  expect(res.status()).toBe(401);
});
