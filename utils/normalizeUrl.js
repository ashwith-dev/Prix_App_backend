/**
 * Normalizes e-commerce URLs to prevent duplicate product entries.
 * Extracts the core product identifier (e.g., ASIN for Amazon, PID for Flipkart).
 * 
 * @param {string} rawUrl - The original product URL pasted by the user.
 * @returns {string} - The normalized URL or product identifier.
 */
function normalizeUrl(rawUrl) {
  try {
    const urlObj = new URL(rawUrl);
    
    // As per user request, do not try to extract info like ASIN/PID from the URL.
    // We just return the clean URL by removing query parameters (except if strictly necessary), 
    // or just return the raw URL directly.
    // For maximum safety and adhering to "just use the URL the user is giving", we'll just return the full url.
    
    // We can at least strip trailing slashes to prevent basic duplicates
    let cleanUrl = rawUrl.trim();
    if (cleanUrl.endsWith('/')) {
      cleanUrl = cleanUrl.slice(0, -1);
    }
    
    return cleanUrl;
  } catch (error) {
    console.error(`URL Normalization failed for ${rawUrl}:`, error.message);
    return rawUrl;
  }
}

module.exports = normalizeUrl;
