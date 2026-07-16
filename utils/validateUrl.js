const dns = require('dns').promises;
const net = require('net');

const PRIVATE_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

/**
 * Checks if a given IP address is loopback, RFC1918 private, link-local, or multicast.
 * Supports both IPv4 and IPv6.
 * 
 * @param {string} ip - IP address to validate.
 * @returns {boolean} - True if the IP is private, false otherwise.
 */
function isPrivateIp(ip) {
  // IPv4 Loopback
  if (ip.startsWith('127.')) return true;

  // IPv4 Private networks (RFC 1918)
  if (ip.startsWith('10.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  if (ip.startsWith('192.168.')) return true;

  // IPv4 Link-local (RFC 3927)
  if (ip.startsWith('169.254.')) return true;

  // IPv4 Multicast (224.0.0.0/4)
  const firstOctet = parseInt(ip.split('.')[0], 10);
  if (!isNaN(firstOctet) && firstOctet >= 224 && firstOctet <= 239) return true;

  // IPv6 checks
  const lowerIp = ip.toLowerCase();
  // Loopback (::1)
  if (lowerIp === '::1' || lowerIp === '0:0:0:0:0:0:0:1') return true;
  // Unique Local Address (fc00::/7)
  if (lowerIp.startsWith('fc') || lowerIp.startsWith('fd')) return true;
  // Link-local (fe80::/10)
  if (lowerIp.startsWith('fe8') || lowerIp.startsWith('fe9') || lowerIp.startsWith('fea') || lowerIp.startsWith('feb')) return true;
  // Multicast (ff00::/8)
  if (lowerIp.startsWith('ff')) return true;

  return false;
}

/**
 * Validates that the provided URL is a public HTTP(S) URL.
 * Performs DNS resolution to verify the domain does not resolve to private addresses (SSRF mitigation).
 * 
 * @param {string} rawUrl - The input URL string.
 * @returns {Promise<string>} - The validated, normalized URL string.
 */
async function validatePublicHttpUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid product URL');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP(S) product URLs are supported');
  }

  const hostname = parsed.hostname.toLowerCase();

  // If hostname is directly an IP or matches localhost list
  if (PRIVATE_HOSTS.has(hostname) || net.isIP(hostname)) {
    if (PRIVATE_HOSTS.has(hostname) || isPrivateIp(hostname)) {
      throw new Error('Private network URLs are not allowed');
    }
  }

  // Resolve DNS to prevent SSRF DNS rebinding and verify resolved IPs
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (records.some((record) => isPrivateIp(record.address))) {
      throw new Error('Private network URLs are not allowed');
    }
  } catch (dnsErr) {
    throw new Error('Unable to resolve product hostname');
  }

  return parsed.toString();
}

module.exports = {
  validatePublicHttpUrl,
  isPrivateIp
};
