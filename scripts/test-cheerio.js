const cheerio = require('cheerio');

const html = `
<h3 style="font-family: Arial, sans-serif; color: #333; font-size: 24px; font-weight: bold; margin-bottom: 10px;">
  Order your food before
  <br>
  10 PM
</h3>
<div id="countdown" style="font-family: Arial, sans-serif; font-size: 18px;">
  <div class="well numb">
    <span id="hour" style="color: #ff6600; font-weight: bold;">6</span>
    :
    <span id="min" style="color: #ff6600; font-weight: bold;">45</span>
    :
    <span id="sec" style="color: #ff6600; font-weight: bold;">19</span>
  </div>
</div>
<h3 style="font-family: Arial, sans-serif; color: #666; font-size: 20px; font-weight: normal;">Order pick up date: 2026-09-21</h3>
`;

const $ = cheerio.load(html);

const dateH3 = $('h3').filter((i, el) => $(el).text().includes('Order pick up date:')).first().text().trim();
const pickUpDate = dateH3.replace('Order pick up date:', '').trim();
console.log('Pick up date:', pickUpDate);

const cutoffH3 = $('h3').filter((i, el) => $(el).text().includes('Order your food before')).first().text().trim();
const cutoffTime = cutoffH3.replace(/\s+/g, ' ').replace('Order your food before', '').trim();
console.log('Cutoff time:', cutoffTime);

const hours = $('#hour').text().trim();
const mins = $('#min').text().trim();
const secs = $('#sec').text().trim();
console.log(`Time left: ${hours}h ${mins}m ${secs}s`);
