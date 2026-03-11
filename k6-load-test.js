/**
 * k6 Load Test for Dekhun TV API
 *
 * Tests critical public endpoints under concurrent load.
 * Target: 500 concurrent virtual users (SDD §5.11)
 *
 * Install: brew install k6 (or https://k6.io/docs/get-started/installation)
 * Run:     k6 run k6-load-test.js
 * Report:  k6 run --out json=results.json k6-load-test.js
 */
import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// ── Custom metrics ──────────────────────────────────────
const errorRate = new Rate('errors');
const articleListDuration = new Trend('article_list_duration', true);
const breakingDuration = new Trend('breaking_duration', true);
const articleDetailDuration = new Trend('article_detail_duration', true);

// ── Configuration ───────────────────────────────────────
const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api';

export const options = {
  scenarios: {
    // Ramp up to 500 VUs over 2 minutes, sustain for 5 min, ramp down
    load_test: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 100 },  // Warm up
        { duration: '1m', target: 500 },  // Ramp to peak
        { duration: '5m', target: 500 },  // Sustain peak
        { duration: '1m', target: 0 },    // Cool down
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],  // 95th < 500ms, 99th < 1s
    errors: ['rate<0.05'],                              // Error rate < 5%
    article_list_duration: ['p(95)<400'],
    breaking_duration: ['p(95)<200'],                   // Breaking should be cached
  },
};

// ── Test scenarios ──────────────────────────────────────
export default function () {
  group('Public Article List', () => {
    const res = http.get(`${BASE_URL}/articles?status=PUBLISHED&limit=20`);
    articleListDuration.add(res.timings.duration);
    const success = check(res, {
      'articles: status 200': (r) => r.status === 200,
      'articles: has data array': (r) => {
        try {
          const body = JSON.parse(r.body);
          return Array.isArray(body.data);
        } catch {
          return false;
        }
      },
      'articles: response < 500ms': (r) => r.timings.duration < 500,
    });
    errorRate.add(!success);
  });

  sleep(0.5);

  group('Breaking News', () => {
    const res = http.get(`${BASE_URL}/articles/breaking`);
    breakingDuration.add(res.timings.duration);
    const success = check(res, {
      'breaking: status 200': (r) => r.status === 200,
      'breaking: has data': (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.data !== undefined;
        } catch {
          return false;
        }
      },
      'breaking: response < 200ms': (r) => r.timings.duration < 200,
    });
    errorRate.add(!success);
  });

  sleep(0.5);

  group('Most Read Articles', () => {
    const res = http.get(`${BASE_URL}/articles/most-read`);
    const success = check(res, {
      'most-read: status 200': (r) => r.status === 200,
      'most-read: response < 500ms': (r) => r.timings.duration < 500,
    });
    errorRate.add(!success);
  });

  sleep(0.5);

  group('Category Filter', () => {
    const categories = ['politics', 'sports', 'entertainment', 'business', 'international'];
    const cat = categories[Math.floor(Math.random() * categories.length)];
    const res = http.get(`${BASE_URL}/articles?category=${cat}&limit=12`);
    const success = check(res, {
      'category: status 200': (r) => r.status === 200,
      'category: response < 500ms': (r) => r.timings.duration < 500,
    });
    errorRate.add(!success);
  });

  sleep(0.5);

  group('Search Endpoint', () => {
    const queries = ['বাংলাদেশ', 'cricket', 'রাজনীতি', 'economy'];
    const q = queries[Math.floor(Math.random() * queries.length)];
    const res = http.get(`${BASE_URL}/search?q=${encodeURIComponent(q)}&limit=10`);
    const success = check(res, {
      'search: status 200': (r) => r.status === 200,
      'search: response < 1000ms': (r) => r.timings.duration < 1000,
    });
    errorRate.add(!success);
  });

  sleep(1);
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: '  ', enableColors: true }),
  };
}

function textSummary(data, opts) {
  // k6 built-in summary is used by default
  return JSON.stringify(data, null, 2);
}
