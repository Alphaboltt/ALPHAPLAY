import { ipKeyGenerator, rateLimit } from 'express-rate-limit'

export function createClientIpRateLimiter(options) {
  return rateLimit({
    ...options,
    keyGenerator: request => ipKeyGenerator(request.ip),
  })
}
