import {
  HttpException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { RedisService } from '../../redis/redis.service';
import { ExternalConfig } from './external.config';
import { ExternalOtpDeliveryProvider } from './communication.service';
const VERIFY = `
local value = redis.call('GET', KEYS[1])
if not value then return 0 end
local challenge = cjson.decode(value)
if challenge.hash == ARGV[1] then redis.call('DEL', KEYS[1]); return 1 end
challenge.attempts = challenge.attempts + 1
local ttl = redis.call('PTTL', KEYS[1])
if challenge.attempts >= 5 or ttl <= 0 then redis.call('DEL', KEYS[1])
else redis.call('SET', KEYS[1], cjson.encode(challenge), 'PX', ttl) end
return 0
`;
/** Email verification extension; does not issue sessions or change authentication. */
@Injectable()
export class EmailOtpService {
  constructor(
    private readonly redis: RedisService,
    private readonly config: ExternalConfig,
    private readonly delivery: ExternalOtpDeliveryProvider,
  ) {}
  private digest(value: string) {
    return createHmac('sha256', this.config.get('OTP_PEPPER'))
      .update(value)
      .digest('hex');
  }
  private normalize(email: string) {
    const normalized = email.trim().toLowerCase();
    if (
      normalized.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
    )
      throw new UnauthorizedException('Invalid email challenge');
    return normalized;
  }
  async request(email: string) {
    const address = this.normalize(email);
    const cooldown = `external:email-otp:cooldown:${this.digest(address)}`;
    if ((await this.redis.set(cooldown, '1', 'EX', 60, 'NX')) !== 'OK')
      throw new HttpException('OTP request cooldown is active', 429);
    const challengeId = randomUUID();
    const code = randomInt(0, 1000000).toString().padStart(6, '0');
    const key = `external:email-otp:${challengeId}`;
    try {
      await this.redis.set(
        key,
        JSON.stringify({
          hash: this.digest(`${address}:${challengeId}:${code}`),
          attempts: 0,
        }),
        'EX',
        300,
      );
      await this.delivery.sendEmail(address, code);
    } catch (error) {
      await this.redis.del(key);
      // Retain cooldown on provider failure to prevent repeated delivery attempts.
      throw error;
    }
    return { challengeId };
  }
  async verify(
    email: string,
    challengeId: string,
    code: string,
  ): Promise<void> {
    if (!/^[a-f0-9-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code))
      throw new UnauthorizedException('Invalid or expired OTP');
    const hash = this.digest(`${this.normalize(email)}:${challengeId}:${code}`);
    if (
      Number(
        await this.redis.eval(
          VERIFY,
          1,
          `external:email-otp:${challengeId}`,
          hash,
        ),
      ) !== 1
    )
      throw new UnauthorizedException('Invalid or expired OTP');
  }
}
