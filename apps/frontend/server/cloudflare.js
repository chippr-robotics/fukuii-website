/* fukuii.com is served through Cloudflare, so the address Cloud Run sees is Cloudflare's, for every visitor.
 * Cloudflare names the visitor in CF-Connecting-IP. That header is believed only when the request came from one of
 * Cloudflare's own addresses: the service's run.app address is public, and anyone can send the header there. */

import { BlockList, isIP } from 'node:net';

// https://www.cloudflare.com/ips-v4 and /ips-v6, read on 2026-12-30. A range missing here is safe: its visitors
// share one limit, as if this file did not exist.
const RANGES = `
173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20
188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13
131.0.72.0/22
2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32
`.trim().split(/\s+/);

const cloudflare = new BlockList();
for (const range of RANGES) {
    const [address, bits] = range.split('/');
    cloudflare.addSubnet(address, Number(bits), isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

/** The visitor's address: what Cloudflare names, for a request that came through it, and else the address seen. */
export function throughCloudflare(seen, connectingIp) {
    const named = (connectingIp || '').trim();
    const family = isIP(seen);
    if (!family || !isIP(named)) return seen;
    return cloudflare.check(seen, family === 6 ? 'ipv6' : 'ipv4') ? named : seen;
}
