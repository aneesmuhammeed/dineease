const cheerio = require('cheerio');

const html = `
<h3 style="font-family: Arial, sans-serif; color: #333; font-size: 24px; font-weight: bold; margin-bottom: 10px;">
  Order your food before 
  <br>
  10 PM
</h3>
`;

const $ = cheerio.load(html);

const cutoffH3 = $('h3').filter((i, el) => $(el).text().includes('Order your food before')).first().text().trim();
console.log('cutoffH3 text():', JSON.stringify(cutoffH3));
const cutoffTime = cutoffH3.replace(/\s+/g, ' ').replace('Order your food before', '').trim();
console.log('parsed cutoffTime:', JSON.stringify(cutoffTime));

const match = cutoffTime.match(/(\d+)(?::(\d+))?\s*(AM|PM)/i);
console.log('match:', match);
