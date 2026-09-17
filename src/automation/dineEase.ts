import { Employee, ConversationState } from '@prisma/client';
import { chromium, Browser, BrowserContext, Page } from 'playwright';
import prisma from '../db/prisma';

// Placeholder URL and Selectors (Requires exact details from DineEase)
const DINE_EASE_URL = 'https://dineeas.com';
const SELECTORS = {
    LOGIN_USER: 'input[name="username"]',
    LOGIN_PASS: 'input[name="password"]',
    LOGIN_BTN: 'button[type="submit"]',
    MEAL_CATEGORY_URL: (meal: string) => {
        if (meal === 'Breakfast') return `${DINE_EASE_URL}/order?category=1`;
        if (meal === 'Lunch') return `${DINE_EASE_URL}/order?category=2`;
        if (meal === 'Dinner') return `${DINE_EASE_URL}/order?category=7`;
        return `${DINE_EASE_URL}/order?category=1`;
    },
    FOOD_ITEM: 'li.item',
    FOOD_NAME: '.item-name',
    FOOD_DESC: 'p',
    FOOD_PRICE: '.item-price',
    ADD_TO_PLATE_BTN: '.add-btn',
    PLATE_CONTAINER: '.cart-box',
    PLATE_ITEM_NAME: '.cart-box tbody',
    PLATE_TOTAL: '.cart-box h4 span.numb',
    PROCEED_TO_CART_BTN: '.cart-box button.paybtn',
    CART_CONTAINER: '#cartModal',
    CART_PAY_IN_STORE_BTN: '#cartModal a.btn-info',
    ORDER_REFERENCE: '.order-ref-id',
    ORDER_CONFIRMATION_REF: '#order-reference-id'
};

let browser: Browser | null = null;
const userPages = new Map<number, { context: BrowserContext, page: Page }>();

const getBrowser = async () => {
    if (!browser) {
        browser = await chromium.launch({ 
            headless: true,
            args: [
                '--no-sandbox', 
                '--disable-setuid-sandbox', 
                '--disable-dev-shm-usage',
                '--disable-accelerated-2d-canvas',
                '--no-first-run',
                '--no-zygote',
                '--single-process',
                '--disable-gpu'
            ]
        });
    }
    return browser;
};

export const closeUserPage = async (employeeId: number) => {
    const session = userPages.get(employeeId);
    if (session) {
        try {
            await session.context.close();
        } catch (e) { }
        userPages.delete(employeeId);
    }
};

// Helper: Login to DineEase
const loginToDineEase = async (page: Page, employee: Employee) => {
    console.log(`Navigating to login for ${employee.name}`);
    await page.goto(DINE_EASE_URL);

    // Check if already logged in (session persistence)
    const requiresLogin = await page.isVisible(SELECTORS.LOGIN_USER);
    if (requiresLogin) {
        if (!employee.dineEaseUsername || !employee.dineEasePassword) {
            throw new Error('Employee DineEase credentials not found.');
        }
        await page.fill(SELECTORS.LOGIN_USER, employee.dineEaseUsername);
        await page.fill(SELECTORS.LOGIN_PASS, employee.dineEasePassword);
        
        await Promise.all([
            page.waitForNavigation({ waitUntil: 'networkidle' }).catch(() => {}),
            page.click(SELECTORS.LOGIN_BTN)
        ]);
    }
    return page;
};

export const getOrCreateUserPage = async (employee: Employee): Promise<Page> => {
    let session = userPages.get(employee.id);
    if (!session) {
        const b = await getBrowser();
        const context = await b.newContext();
        const page = await context.newPage();
        session = { context, page };
        userPages.set(employee.id, session);
        await loginToDineEase(page, employee);
    }
    return session.page;
};

// Phase C: Scrape Available Food
export const scrapeAvailableFood = async (employee: Employee, selectedMeal: string) => {
    try {
        const page = await getOrCreateUserPage(employee);

        await page.goto(SELECTORS.MEAL_CATEGORY_URL(selectedMeal), { waitUntil: 'networkidle' });
        await page.waitForSelector(SELECTORS.FOOD_ITEM, { timeout: 15000 }).catch(() => {});

        // Extract food items
        const foodElements = await page.$$(SELECTORS.FOOD_ITEM);
        const foodOptions = [];

        for (const el of foodElements) {
            try {
                const name = await el.$eval(SELECTORS.FOOD_NAME, node => node.textContent?.trim()).catch(() => '');
                const desc = await el.$eval(SELECTORS.FOOD_DESC, node => node.textContent?.trim()).catch(() => '');
                const price = await el.$eval(SELECTORS.FOOD_PRICE, node => node.textContent?.trim()).catch(() => '');
                if (name) {
                    foodOptions.push({ name, desc, price });
                }
            } catch (e) {
                // Ignore errors for individual items
            }
        }

        // We do not close the context here so the user can continue viewing
        return foodOptions;
    } catch (error) {
        console.error(`Scrape Error for ${employee.name}:`, error);
        await closeUserPage(employee.id);
        return [];
    }
};

// Phase D: Add to Plate & Verify
export const addToPlateAndVerify = async (employee: Employee, state: ConversationState) => {
    try {
        const page = await getOrCreateUserPage(employee);

        await page.goto(SELECTORS.MEAL_CATEGORY_URL(state.selectedMeal!), { waitUntil: 'networkidle' });
        await page.waitForSelector(SELECTORS.FOOD_ITEM, { timeout: 15000 }).catch(() => {});

        // Find specific food
        const foodItems = await page.$$(SELECTORS.FOOD_ITEM);
        let targetFood = null;
        for (const el of foodItems) {
            const name = await el.$eval(SELECTORS.FOOD_NAME, node => node.textContent?.trim()).catch(() => '');
            if (name === state.selectedFood) {
                targetFood = el;
                break;
            }
        }

        if (!targetFood) throw new Error('Selected food no longer available on the menu.');

        // Add to plate
        const addBtn = await targetFood.$(SELECTORS.ADD_TO_PLATE_BTN);
        if (addBtn) {
            await addBtn.click();
        } else {
            throw new Error('Add to plate button not found.');
        }

        // Verify Plate
        await page.waitForSelector(SELECTORS.PLATE_CONTAINER);
        const plateItem = await page.textContent(SELECTORS.PLATE_ITEM_NAME);
        if (!plateItem?.includes(state.selectedFood!)) {
            throw new Error('Plate verification failed. Food not found in plate.');
        }

        // We successfully added it to the plate. Keep page open.
        return { success: true };
    } catch (error: any) {
        console.error(`Add to Plate Error for ${employee.name}:`, error);
        await closeUserPage(employee.id);
        return { success: false, error: error.message };
    }
};

// Phase E: Final Submission
export const processFinalOrder = async (employee: Employee, state: ConversationState) => {
    try {
        const page = await getOrCreateUserPage(employee);

        // 1. Check for duplicates
        const existingBooking = await prisma.booking.findFirst({
            where: {
                employeeId: employee.id,
                date: {
                    gte: new Date(new Date().setHours(0, 0, 0, 0) + 24 * 60 * 60 * 1000) // Tomorrow
                },
                meal: state.selectedMeal!,
                status: 'SUCCESS'
            }
        });

        if (existingBooking) {
            throw new Error('A booking for this meal already exists.');
        }

        // Since addToPlateAndVerify already added the item to the session's cart,
        // we can just proceed to the cart directly from the dashboard.
        await page.click(SELECTORS.PROCEED_TO_CART_BTN);
        await page.waitForSelector(SELECTORS.CART_CONTAINER);

        // 6. Final "Pay In Store" click
        await page.click(SELECTORS.CART_PAY_IN_STORE_BTN);

        // 7. Extract Order Reference ID
        await page.waitForSelector(SELECTORS.ORDER_CONFIRMATION_REF).catch(() => { });
        const refId = await page.textContent(SELECTORS.ORDER_CONFIRMATION_REF).catch(() => null);
        const orderRefId = refId || await page.textContent(SELECTORS.ORDER_REFERENCE).catch(() => null);

        if (!orderRefId) throw new Error('Order confirmation page did not load correctly.');

        // 8. Save Booking Result
        await prisma.booking.create({
            data: {
                employeeId: employee.id,
                date: new Date(new Date().setHours(0, 0, 0, 0) + 24 * 60 * 60 * 1000), // Tomorrow
                meal: state.selectedMeal!,
                food: state.selectedFood!,
                quantity: 1,
                total: state.cartTotal || 0,
                referenceId: orderRefId.trim(),
                status: 'SUCCESS'
            }
        });

        await closeUserPage(employee.id); // Done with the flow, close it

        return {
            success: true,
            total: state.cartTotal || 0,
            referenceId: orderRefId.trim()
        };

    } catch (error: any) {
        console.error(`Order Error for ${employee.name}:`, error);
        await closeUserPage(employee.id);

        // Record failure
        await prisma.booking.create({
            data: {
                employeeId: employee.id,
                date: new Date(new Date().setHours(0, 0, 0, 0) + 24 * 60 * 60 * 1000), // Tomorrow
                meal: state.selectedMeal || 'UNKNOWN',
                food: state.selectedFood || 'UNKNOWN',
                quantity: 1,
                total: state.cartTotal || 0,
                status: 'FAILED'
            }
        });

        return {
            success: false,
            error: error.message
        };
    }
};
