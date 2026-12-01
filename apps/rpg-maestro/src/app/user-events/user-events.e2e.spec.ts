import http from 'node:http';
import path from 'node:path';
import { AddressInfo } from 'node:net';
import express, { Express } from 'express';
import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { TestUsersFixture } from '@rpg-maestro/test-utils';

const staticServerPort = 3020;

describe('User events API e2e', () => {
  let app: INestApplication;
  let staticServer: http.Server;
  let webhook: http.Server;
  let webhookUrl: string;
  let webhookCalls: unknown[];
  let notifyWebhookCalled: () => void;
  // resolves on the first webhook call: the push is fire-and-forget, so it lands after the HTTP response
  let webhookCalled: Promise<void>;

  beforeAll(async () => {
    process.env.DATABASE = 'in-memory';
    process.env.DEFAULT_AUDIO_FILE_UPLOADER_API_URL = 'http://localhost:8098/not-used-in-this-test';
    process.env.DEFAULT_FRONTEND_DOMAIN = 'http://localhost:4300/not-used-in-this-test';
    process.env.AUTH_JWT_AUDIENCE = 'http://localhost:3019';
    process.env.AUTH_ISSUER = 'http://localhost:3019/test-utils/fake-idp';
    process.env.AUDIO_FILE_UPLOADER_SERVICE_TOKEN = 'unit-tests-service-token';
    process.env.PORT = '3019';
    process.env.NODE_ENV = 'unit-tests';
    process.env.CONFIGURATION_ENV = 'unit-tests';
    process.env.LOG_LEVEL = 'WARN';

    const staticServerApp: Express = express();
    staticServerApp.use('/public', express.static(path.join(__dirname, '../../assets')));
    staticServer = staticServerApp.listen(staticServerPort);

    webhook = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        webhookCalls.push(JSON.parse(raw));
        res.writeHead(204).end();
        notifyWebhookCalled();
      });
    });
    await new Promise<void>((resolve) => webhook.listen(0, '127.0.0.1', resolve));
    webhookUrl = `http://127.0.0.1:${(webhook.address() as AddressInfo).port}/new-user`;
  });

  beforeEach(() => {
    webhookCalls = [];
    webhookCalled = new Promise<void>((resolve) => (notifyWebhookCalled = resolve));
  });

  async function startAppAndOnboardANewUser(): Promise<void> {
    const { bootstrap } = await import('../../app-bootstrap');
    app = await bootstrap();
    const users = (await request(app.getHttpServer()).post('/test-utils/create-test-users-fixtures').expect(201))
      .body as TestUsersFixture;
    await request(app.getHttpServer())
      .post('/maestro/onboard')
      .set('Authorization', `Bearer ${users.a_new_user.token}`)
      .set('cf-ipcountry', 'FR')
      .set('User-Agent', 'Mozilla/5.0 e2e')
      .expect(201);
  }

  it('notifies the admin webhook when a new user onboards and the feature is enabled', async () => {
    process.env.FEATURE_USER_EVENTS_ENABLED = 'true';
    process.env.NOTIFY_ADMIN_WEBHOOK_URL = webhookUrl;

    await startAppAndOnboardANewUser();
    await webhookCalled;

    expect(webhookCalls).toEqual([
      { event: 'user.created', country: 'FR', userAgent: 'Mozilla/5.0 e2e' },
    ]);
  }, 10000);

  afterEach(async () => {
    delete process.env.FEATURE_USER_EVENTS_ENABLED;
    delete process.env.NOTIFY_ADMIN_WEBHOOK_URL;
    await app?.close();
  });
  afterAll(async () => {
    staticServer.close();
    await new Promise<void>((resolve) => webhook.close(() => resolve()));
  });
});

