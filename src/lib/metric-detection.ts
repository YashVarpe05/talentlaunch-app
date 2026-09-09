// Numeric-outcome detection, shared by the resume and LinkedIn scorers.
//
// This lives in its own leaf module with no imports because both scorers need
// it and they cannot import each other: the resume intelligence module reaches
// node:crypto, and pulling that into the LinkedIn parser would put it in the
// browser bundle.
//
// The two had a copy each, and the copies drifted. The LinkedIn one ended its
// percentage alternative with a word boundary — `\b\d{1,3}%\b` — which cannot
// match unless a word character follows the "%". "Reduced p99 latency by 40%
// across the fleet" and "Cut infrastructure cost by 30%" both scored as having
// no measurable outcome, and a percentage is the metric a student is most
// likely to write.
//
// On the resume side this drives impact.measure_context, the weight-20 factor
// behind Impact and Evidence. An audit against twenty realistic engineering
// bullets caught only five: latency in ms, throughput in QPS, sizes in KB/TB,
// magnitudes like 2.5M, bare before/after pairs, and countable nouns were all
// invisible. A candidate who quantified everything scored as if they had
// quantified nothing.
//
// Four shapes, each deliberately bounded:
//   1. number + unit, with up to two optional adjectives between them so "3
//      junior engineers", "40 pull requests" and "120+ underprivileged
//      students" all count, and an optional "+" on the number because campus
//      writing reaches for "500+ users" more often than "500 users"
//   2. a magnitude suffix bound to the number — 2.5M, 10K
//   3. currency
//   4. a measured change, "from 1200ms to 400ms" or "from 44 to 96", with year
//      pairs excluded so employment and education date ranges never qualify

export const METRIC_RE = /(?:\b(?:\d+(?:\.\d+)?\+?|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:[a-z-]+\s+){0,2}(?:%|(?:percent|users?|customers?|students?|requests?|records?|endpoints?|tests?|journeys?|issues?|maintainers?|releases?|workflows?|applications?|components?|states?|submissions?|features?|files?|events?|hours?|minutes?|seconds?|days?|weeks?|months?|ms|milliseconds?|secs?|mins?|hrs?|kb|mb|gb|tb|pb|qps|rps|tps|queries|transactions|deploys|commits|repos|repositories|engineers|developers|services|microservices|downloads|installs|sessions|orders|tickets|subscribers|clients|articles|x\b|k\b|million|lakh|crore)\b)|\b\d+(?:\.\d+)?[KMB]\b|[$₹€]\s*\d+|\bfrom\s+(?!(?:19|20)\d{2}\b)\d+(?:\.\d+)?\s*[a-z%]{0,12}\s*to\s+(?!(?:19|20)\d{2}\b)\d+(?:\.\d+)?)/i;

/** Whether a passage carries a number a reader could check. */
export function hasMetric(text: string): boolean {
  return METRIC_RE.test(text);
}
