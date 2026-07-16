require('dotenv').config();
const { scrapeProduct } = require('./services/scraper');

async function test() {
    const testUrl = 'https://www.ajio.com/puma-unisex-x-ray-speed-lace-up-sneakers/p/469275037_white';
    console.log(`Testing scraper with URL: ${testUrl}`);
    console.log(`Ensure ZENROWS_API_KEY is set in .env!`);
    console.log('----------------------------------------------------');

    try {
        const data = await scrapeProduct(testUrl);
        console.log('\n✅ Scraped Data:\n');
        console.log(JSON.stringify(data, null, 2));
    } catch (error) {
        console.error('\n❌ Scraping Failed:', error.message);
    }
}

test();
