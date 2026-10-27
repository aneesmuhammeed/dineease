/**
 * Tries the reminder's "already booked?" check against the real portal for ONE account.
 * You run it; credentials come from env vars and are not stored.
 *
 *   PowerShell:  $env:DE_USER="T10602"; $env:DE_PASS="<password>"; npx tsx scripts/test-booked-check.ts Lunch
 *   bash:        DE_USER=T10602 DE_PASS='<password>' npx tsx scripts/test-booked-check.ts Dinner
 *
 * Expect:  a meal you already ordered  -> booked: true
 *          a meal you have NOT ordered -> booked: false. The check adds one item to the plate and
 *          then removes it; afterwards open the website and make sure the plate is empty.
 */
import { checkMealBooked } from '../src/automation/dineEase';

const meal = process.argv[2] || 'Lunch';
const user = process.env.DE_USER;
const pass = process.env.DE_PASS;
if (!user || !pass) {
    console.error('Set DE_USER and DE_PASS first (see the comment at the top of this file).');
    process.exit(1);
}

process.env.REMINDER_PORTAL_PROBE = 'on';
// id 0 never matches a real booking, so only the portal is tested here.
const employee = { id: 0, name: 'Test', dineEaseUsername: user, dineEasePassword: pass } as any;

checkMealBooked(employee, meal)
    .then((result) => {
        console.log(`\n${meal}:`, result);
        process.exit(0);
    })
    .catch((e) => {
        console.error(e);
        process.exit(1);
    });
