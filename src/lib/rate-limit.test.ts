import { describe, expect, it } from "vitest";
import {
  SlidingWindowLimiter,
  clientIpFromHeaders,
  consumeAll,
  ipBucket,
  namedLimiter,
  resetRateLimits,
  tooManyRequests,
  waitPhrase,
} from "./rate-limit";

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("SlidingWindowLimiter", () => {
  it("allows `limit` hits per window, then blocks with a Retry-After", () => {
    const c = clock();
    const l = new SlidingWindowLimiter(3, 60_000, { now: c.now });
    expect(l.consume("a")).toEqual({ ok: true, remaining: 2 });
    c.advance(10_000);
    expect(l.consume("a")).toEqual({ ok: true, remaining: 1 });
    expect(l.consume("a")).toEqual({ ok: true, remaining: 0 });
    // The first hit (t=0) leaves the window at t=60s; we're at t=10s.
    expect(l.consume("a")).toEqual({ ok: false, retryAfterSeconds: 50 });
  });

  it("slides: frees one slot as each old hit expires", () => {
    const c = clock();
    const l = new SlidingWindowLimiter(2, 1000, { now: c.now });
    l.consume("a");
    c.advance(500);
    l.consume("a");
    expect(l.consume("a").ok).toBe(false);
    c.advance(500); // first hit is now exactly a window old
    expect(l.consume("a").ok).toBe(true);
    expect(l.consume("a").ok).toBe(false);
    c.advance(1000);
    expect(l.check("a")).toEqual({ ok: true, remaining: 2 });
  });

  it("doesn't count blocked attempts, so hammering doesn't extend the block", () => {
    const c = clock();
    const l = new SlidingWindowLimiter(1, 1000, { now: c.now });
    l.consume("a");
    for (let i = 0; i < 50; i++) l.consume("a");
    c.advance(1000);
    expect(l.consume("a").ok).toBe(true);
  });

  it("keeps keys independent and check() never records", () => {
    const l = new SlidingWindowLimiter(1, 1000);
    expect(l.check("a").ok).toBe(true);
    expect(l.check("a").ok).toBe(true);
    expect(l.consume("a").ok).toBe(true);
    expect(l.consume("a").ok).toBe(false);
    expect(l.consume("b").ok).toBe(true);
  });

  it("bounds memory: expired keys are swept and live keys capped (LRU)", () => {
    const c = clock();
    const l = new SlidingWindowLimiter(5, 1000, { now: c.now, maxKeys: 3 });
    for (const k of ["a", "b", "c", "d", "e"]) l.consume(k);
    expect(l.size).toBe(3);
    expect(l.check("a")).toEqual({ ok: true, remaining: 5 }); // evicted, starts fresh
    c.advance(2000);
    l.consume("z"); // over the cap again: the sweep drops c, d, e (all expired)
    expect(l.size).toBe(1);
  });

  it("drops expired keys as it goes, without waiting to hit the cap", () => {
    const c = clock();
    const l = new SlidingWindowLimiter(5, 1000, { now: c.now, maxKeys: 100 });
    for (let i = 0; i < 50; i++) l.consume(`k${i}`);
    c.advance(1000);
    l.consume("fresh");
    expect(l.size).toBe(1);
  });

  it("stays fast and bounded under a flood of unique keys", () => {
    const l = new SlidingWindowLimiter(1, 60_000, { maxKeys: 1000 });
    const started = Date.now();
    for (let i = 0; i < 100_000; i++) l.consume(`ip${i}`);
    expect(l.size).toBe(1000);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("rejects nonsense limits", () => {
    expect(() => new SlidingWindowLimiter(0, 1000)).toThrow();
    expect(() => new SlidingWindowLimiter(1, 0)).toThrow();
  });
});

describe("consumeAll", () => {
  it("records in every limiter only when all allow it", () => {
    const perIp = new SlidingWindowLimiter(5, 60_000);
    const perBand = new SlidingWindowLimiter(1, 60_000);
    expect(consumeAll([[perIp, "1.2.3.4"], [perBand, "band"]]).ok).toBe(true);
    const blocked = consumeAll([[perIp, "1.2.3.4"], [perBand, "band"]]);
    expect(blocked.ok).toBe(false);
    // The blocked call didn't spend the IP's budget.
    expect(perIp.check("1.2.3.4")).toEqual({ ok: true, remaining: 4 });
  });

  it("reports the longest wait of the blocking rules", () => {
    const c = clock();
    const short = new SlidingWindowLimiter(1, 10_000, { now: c.now });
    const long = new SlidingWindowLimiter(1, 90_000, { now: c.now });
    consumeAll([[short, "k"], [long, "k"]]);
    expect(consumeAll([[short, "k"], [long, "k"]])).toEqual({ ok: false, retryAfterSeconds: 90 });
  });
});

describe("namedLimiter", () => {
  it("returns one shared instance per name and can be reset", () => {
    const a = namedLimiter("test:x", 1, 1000);
    expect(namedLimiter("test:x", 1, 1000)).toBe(a);
    a.consume("k");
    expect(a.check("k").ok).toBe(false);
    resetRateLimits();
    expect(a.check("k").ok).toBe(true);
  });
});

describe("tooManyRequests", () => {
  it("is a 429 with Retry-After in whole seconds", async () => {
    const res = tooManyRequests(12.2);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("13");
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });
});

describe("waitPhrase", () => {
  it("rounds up to friendly units", () => {
    expect(waitPhrase(5)).toBe("a minute");
    expect(waitPhrase(61)).toBe("2 minutes");
    expect(waitPhrase(600)).toBe("10 minutes");
    expect(waitPhrase(3600)).toBe("an hour");
  });
});

describe("clientIpFromHeaders", () => {
  const h = (values: Record<string, string>) => new Headers(values);

  it("uses the first X-Forwarded-For hop (what Railway's edge writes)", () => {
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "203.0.113.7, 100.64.0.2", "x-real-ip": "198.51.100.1" }))).toBe(
      "203.0.113.7"
    );
  });

  it("falls back to X-Real-IP when X-Forwarded-For is missing or not an IP", () => {
    expect(clientIpFromHeaders(h({ "x-real-ip": "198.51.100.1" }))).toBe("198.51.100.1");
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "evil, 1.2.3.4", "x-real-ip": "198.51.100.1" }))).toBe(
      "198.51.100.1"
    );
  });

  it("drops an IPv6 zone id instead of failing", () => {
    expect(ipBucket(clientIpFromHeaders(h({ "x-forwarded-for": "fe80::1%eth0" })))).toBe("fe80:0000:0000:0000::/64");
  });

  it("strips ports and brackets, rejects junk", () => {
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "203.0.113.7:51234" }))).toBe("203.0.113.7");
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "[2001:db8::1]:443" }))).toBe("2001:db8::1");
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "not-an-ip" }))).toBeNull();
    expect(clientIpFromHeaders(h({}))).toBeNull();
  });
});

describe("ipBucket", () => {
  it("keeps IPv4 as is and groups IPv6 by /64", () => {
    expect(ipBucket("203.0.113.7")).toBe("203.0.113.7");
    expect(ipBucket("2001:db8:1:2:aaaa::1")).toBe("2001:0db8:0001:0002::/64");
    expect(ipBucket("2001:DB8:1:2:ffff:ffff:ffff:ffff")).toBe("2001:0db8:0001:0002::/64");
    expect(ipBucket("2001:db8::")).toBe("2001:0db8:0000:0000::/64");
    expect(ipBucket("::1")).toBe("0000:0000:0000:0000::/64");
  });

  it("treats IPv4-mapped IPv6 as the IPv4 address", () => {
    expect(ipBucket("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("puts requests without an IP into one shared bucket", () => {
    expect(ipBucket(null)).toBe("unknown");
  });
});
