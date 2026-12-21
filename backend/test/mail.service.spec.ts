import { ServiceUnavailableException } from '@nestjs/common';
import { MailService, parseFrom } from '../../controllers/services/mail.service';

const make = (env: Record<string, string>) => new MailService({ get: (k: string) => env[k] } as any);
const realFetch = global.fetch;
afterEach(() => { global.fetch = realFetch; delete process.env.NODE_ENV_TEST; });

describe('parseFrom', () => {
  it('splits a name and an address', () => {
    expect(parseFrom('Meetly <meetly@gmail.com>')).toEqual({ name: 'Meetly', email: 'meetly@gmail.com' });
    expect(parseFrom('"Meetly Team" <a@b.com>')).toEqual({ name: 'Meetly Team', email: 'a@b.com' });
    expect(parseFrom('a@b.com')).toEqual({ email: 'a@b.com' });
  });
});

describe('MailService with the Brevo web API', () => {
  it('posts the admin code to Brevo with the key in a header', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true });
    global.fetch = fetchMock as any;
    await make({ BREVO_API_KEY: 'key-123', MAIL_FROM: 'Meetly <meetly@gmail.com>', SMTP_HOST: 'smtp.example.com' })
      .sendAdminCode('admin@g.bracu.ac.bd', '123456', 10);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect(init.headers['api-key']).toBe('key-123');
    const body = JSON.parse(init.body);
    expect(body.sender).toEqual({ name: 'Meetly', email: 'meetly@gmail.com' });
    expect(body.to).toEqual([{ email: 'admin@g.bracu.ac.bd' }]);
    expect(body.textContent).toContain('123456');
    expect(JSON.stringify(body)).not.toContain('key-123'); // the key never goes into the email
  });

  it('says it could not send when Brevo refuses (503)', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401, text: async () => 'unauthorized' }) as any;
    await expect(make({ BREVO_API_KEY: 'k', MAIL_FROM: 'a@b.com' }).sendAdminCode('x@y.z', '111111', 10))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('says it could not send when the network fails (503)', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as any;
    await expect(make({ BREVO_API_KEY: 'k', MAIL_FROM: 'a@b.com' }).sendAdminCode('x@y.z', '111111', 10))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('refuses when MAIL_FROM is missing', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as any;
    await expect(make({ BREVO_API_KEY: 'k' }).sendAdminCode('x@y.z', '111111', 10))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('MailService without any provider', () => {
  it('does not call out while developing', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as any;
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    await expect(make({}).sendAdminCode('x@y.z', '111111', 10)).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    process.env.NODE_ENV = before;
  });

  it('refuses in production, so a code is never printed in live logs', async () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    await expect(make({}).sendAdminCode('x@y.z', '111111', 10)).rejects.toBeInstanceOf(ServiceUnavailableException);
    process.env.NODE_ENV = before;
  });
});
