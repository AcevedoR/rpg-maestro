import http from 'node:http';
import { AddressInfo } from 'node:net';
import { requestOriginFromHeaders, UserCreatedEvent, UserEventsConsumer, userEventsConfigFromEnv } from './user-events';
import { UserEventsPublisher } from './user-events.publisher';
import { NotifyAdminConsumer } from './notify-admin.consumer';

const AN_EVENT: UserCreatedEvent = {
  type: 'user.created',
  userId: 'jane.doe@example.com',
  origin: { country: 'FR', userAgent: 'Mozilla/5.0 test' },
};

function recordingConsumer(received: UserCreatedEvent[]): UserEventsConsumer {
  return {
    name: 'recording',
    onUserCreated: async (event: UserCreatedEvent): Promise<void> => {
      received.push(event);
    },
  };
}

describe('userEventsConfigFromEnv', () => {
  it('is disabled with an empty url by default', () => {
    expect(userEventsConfigFromEnv({})).toEqual({ enabled: false, notifyAdminUrl: '' });
  });
  it('is enabled only by an explicit true', () => {
    expect(userEventsConfigFromEnv({ FEATURE_USER_EVENTS_ENABLED: 'TRUE ' }).enabled).toBe(true);
    expect(userEventsConfigFromEnv({ FEATURE_USER_EVENTS_ENABLED: '1' }).enabled).toBe(false);
    expect(userEventsConfigFromEnv({ FEATURE_USER_EVENTS_ENABLED: 'yes' }).enabled).toBe(false);
  });
  it('reads the notify admin url', () => {
    expect(userEventsConfigFromEnv({ NOTIFY_ADMIN_WEBHOOK_URL: ' https://hook.example/x ' }).notifyAdminUrl).toBe(
      'https://hook.example/x'
    );
  });
});

describe('requestOriginFromHeaders', () => {
  it('reads the Cloudflare country and the user agent', () => {
    expect(requestOriginFromHeaders({ 'cf-ipcountry': 'fr', 'user-agent': 'Mozilla/5.0 test' })).toEqual({
      country: 'FR',
      userAgent: 'Mozilla/5.0 test',
    });
  });
  it('gives nulls when the headers are missing or blank', () => {
    expect(requestOriginFromHeaders({ 'cf-ipcountry': '  ' })).toEqual({ country: null, userAgent: null });
  });
  it('truncates an oversized user agent', () => {
    expect(requestOriginFromHeaders({ 'user-agent': 'a'.repeat(5000) }).userAgent).toHaveLength(512);
  });
});

describe('UserEventsPublisher', () => {
  it('pushes nothing when the feature is disabled', async () => {
    const received: UserCreatedEvent[] = [];
    const publisher = new UserEventsPublisher({ enabled: false, notifyAdminUrl: '' }, [recordingConsumer(received)]);

    await publisher.publishUserCreated(AN_EVENT.userId, AN_EVENT.origin);

    expect(received).toEqual([]);
  });
  it('pushes to every consumer, even when one of them fails', async () => {
    const received: UserCreatedEvent[] = [];
    const failing: UserEventsConsumer = {
      name: 'failing',
      onUserCreated: async (): Promise<void> => {
        throw new Error('boom');
      },
    };
    const publisher = new UserEventsPublisher({ enabled: true, notifyAdminUrl: '' }, [
      failing,
      recordingConsumer(received),
    ]);

    await expect(publisher.publishUserCreated(AN_EVENT.userId, AN_EVENT.origin)).resolves.toBeUndefined();

    expect(received).toEqual([AN_EVENT]);
  });
});

describe('NotifyAdminConsumer', () => {
  let server: http.Server;
  let url: string;
  let requests: { method: string; contentType: string; body: unknown }[];
  let responseStatus: number;

  beforeEach(async () => {
    requests = [];
    responseStatus = 200;
    server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        requests.push({ method: req.method, contentType: req.headers['content-type'], body: JSON.parse(raw) });
        res.writeHead(responseStatus).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  });
  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('POSTs only the event type, country and user agent, never the user id', async () => {
    await new NotifyAdminConsumer({ enabled: true, notifyAdminUrl: url }).onUserCreated(AN_EVENT);

    expect(requests).toEqual([
      {
        method: 'POST',
        contentType: 'application/json',
        body: {
          event: 'user.created',
          country: 'FR',
          userAgent: 'Mozilla/5.0 test',
        },
      },
    ]);
    expect(JSON.stringify(requests[0].body)).not.toContain('jane.doe');
    expect(requests[0].body).not.toHaveProperty('userId');
  });
  it('sends nothing when no url is configured', async () => {
    await new NotifyAdminConsumer({ enabled: true, notifyAdminUrl: '' }).onUserCreated(AN_EVENT);

    expect(requests).toEqual([]);
  });
  it('fails when the webhook answers an error', async () => {
    responseStatus = 500;

    await expect(new NotifyAdminConsumer({ enabled: true, notifyAdminUrl: url }).onUserCreated(AN_EVENT)).rejects.toThrow(
      '500'
    );
  });
});
