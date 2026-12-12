/**
 * @file Daily limits on AI features for guests. Signed-in users are not limited.
 *
 * Two counters per IP: "messages" are what a person sends (a chat message, an image detection),
 * "requests" are every AI call including the agent's tool-loop steps and the vision calls tools
 * make. Only messages are shown to users; the request cap stops a client from looping freely.
 */

import { Response, NextFunction, Request } from "express";
import { AuthRequest } from "./auth";

export const GUEST_DAILY_MESSAGES = 3;
const GUEST_DAILY_REQUESTS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

interface Usage {
  messages: number;
  requests: number;
  resetTime: number;
}

const usageByIp = new Map<string, Usage>();

setInterval(
  () => {
    const now = Date.now();
    for (const [ip, usage] of usageByIp) {
      if (usage.resetTime <= now) usageByIp.delete(ip);
    }
  },
  60 * 60 * 1000
).unref();

function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function currentUsage(ip: string): Usage {
  const now = Date.now();
  let usage = usageByIp.get(ip);
  if (!usage || usage.resetTime <= now) {
    usage = { messages: 0, requests: 0, resetTime: now + DAY_MS };
    usageByIp.set(ip, usage);
  }
  return usage;
}

function limitReached(res: Response, usage: Usage) {
  const hours = Math.max(1, Math.ceil((usage.resetTime - Date.now()) / (60 * 60 * 1000)));
  return res.status(429).json({
    error: "Daily limit reached",
    message: `Guests can send ${GUEST_DAILY_MESSAGES} AI messages per day. Create a free account for unlimited use, or try again in ${hours} hour(s).`,
    resetTime: new Date(usage.resetTime).toISOString(),
  });
}

/**
 * Rate-limit an AI route for guests. `countsAsMessage` decides whether this request is something
 * the person sent (counted against the visible daily allowance) or a follow-up step.
 */
export function aiRateLimit(countsAsMessage: (req: Request) => boolean = () => true) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.user) return next();

    const usage = currentUsage(clientIp(req));
    const isMessage = countsAsMessage(req);

    if (usage.requests >= GUEST_DAILY_REQUESTS) return limitReached(res, usage);
    if (isMessage && usage.messages >= GUEST_DAILY_MESSAGES) return limitReached(res, usage);

    usage.requests += 1;
    if (isMessage) usage.messages += 1;

    res.setHeader("X-RateLimit-Limit", String(GUEST_DAILY_MESSAGES));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(0, GUEST_DAILY_MESSAGES - usage.messages))
    );
    res.setHeader("X-RateLimit-Reset", new Date(usage.resetTime).toISOString());
    next();
  };
}

export const getRateLimitStatus = (ip: string) => {
  const usage = usageByIp.get(ip);
  const active = usage && usage.resetTime > Date.now();
  const count = active ? usage.messages : 0;
  return {
    count,
    limit: GUEST_DAILY_MESSAGES,
    remaining: Math.max(0, GUEST_DAILY_MESSAGES - count),
    resetTime: active ? new Date(usage.resetTime).toISOString() : null,
  };
};
