"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const playwright_1 = require("playwright");
const dotenv = __importStar(require("dotenv"));
dotenv.config();
// Put your test credentials here
const TEST_USERNAME = 'YOUR_DINEEASE_USERNAME';
const TEST_PASSWORD = 'YOUR_DINEEASE_PASSWORD';
const DINE_EASE_URL = process.env.DINE_EASE_URL || 'https://dineeas.com/login';
// Edit these selectors as you inspect the page
const SELECTORS = {
    LOGIN_USER: 'input[name="username"]',
    LOGIN_PASS: 'input[name="password"]',
    LOGIN_BTN: 'button[type="submit"]',
    MEAL_CATEGORY: (meal) => `div.item-block:has-text("${meal}")`, // e.g. Breakfast, Lunch
    FOOD_ITEM: 'li.item',
    FOOD_NAME: '.item-name'
};
const runTest = async () => {
    console.log('Launching browser in visible mode for manual testing...');
    // headless: false so you can see what's happening
    // slowMo: 50 slows down actions by 50ms so you can watch it
    const browser = await playwright_1.chromium.launch({ headless: false, slowMo: 50 });
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
        console.log(`Navigating to ${DINE_EASE_URL}...`);
        await page.goto(DINE_EASE_URL);
        // 1. LOGIN
        console.log('Attempting to fill login details...');
        // Waiting for the username field to be visible before filling
        await page.waitForSelector(SELECTORS.LOGIN_USER, { timeout: 10000 });
        await page.fill(SELECTORS.LOGIN_USER, TEST_USERNAME);
        await page.fill(SELECTORS.LOGIN_PASS, TEST_PASSWORD);
        await page.click(SELECTORS.LOGIN_BTN);
        console.log('Waiting for login to complete...');
        // Wait for network idle or a specific element on the dashboard
        await page.waitForLoadState('networkidle');
        // 2. FIND MEALS
        console.log('Looking for Lunch category...');
        // Adjust the click below based on the actual UI
        const lunchSelector = SELECTORS.MEAL_CATEGORY('Lunch');
        // Let's just wait 10 seconds here so you can visually inspect the page
        // before the script automatically closes it!
        console.log('Login successful! You have 30 seconds to inspect the DOM and find the correct CSS selectors...');
        await page.waitForTimeout(30000);
        /*
        // Example of how to continue once you find the right selectors:
        await page.click(lunchSelector);
        await page.waitForTimeout(2000);
        
        const foodElements = await page.$$(SELECTORS.FOOD_ITEM);
        console.log(`Found ${foodElements.length} food items.`);
        for (const el of foodElements) {
            const name = await el.$eval(SELECTORS.FOOD_NAME, node => node.textContent?.trim());
            console.log('-', name);
        }
        */
    }
    catch (error) {
        console.error('Test script failed:', error);
    }
    finally {
        console.log('Closing browser...');
        await browser.close();
    }
};
runTest();
//# sourceMappingURL=testAutomation.js.map