import { Employee, ConversationState } from '@prisma/client';
import * as cheerio from 'cheerio';
import prisma from '../db/prisma';

const DINE_EASE_URL = 'https://dineeas.com';

const getCategoryUrl = (meal: string) => {
    const m = meal.toLowerCase();
    if (m === 'breakfast') return `${DINE_EASE_URL}/order?category=1`;
    if (m === 'lunch') return `${DINE_EASE_URL}/order?category=2`;
    if (m === 'dinner') return `${DINE_EASE_URL}/order?category=7`;
    if (m === 'specials' || m === 'special') return `${DINE_EASE_URL}/order?category=2&subcategory=39`;
    return `${DINE_EASE_URL}/order?category=1`;
};

/**
 * What the portal says when you try to add to the plate after already ordering:
 * "Thank you for your order! You can order free meals only one time in a day."
 */
const ALREADY_ORDERED = /one time in a day/i;
const ALREADY_ORDERED_ERROR = 'You already have a meal booked for that day on DineEase (it allows only one free meal per day).';

/** A confirmed booking of ours for this meal, for the upcoming pick-up day. */
export const findExistingBooking = (employeeId: number, meal: string) =>
    prisma.booking.findFirst({
        where: {
            employeeId,
            date: { gte: new Date(new Date().setHours(0, 0, 0, 0) + 24 * 60 * 60 * 1000) },
            meal,
            status: 'SUCCESS'
        }
    });

class DineEaseSession {
    private jar = new Map<string, string>();
    private employee?: Employee;

    constructor(employee?: Employee) {
        this.employee = employee;
    }

    private resolveUrl(url: string, base: string = DINE_EASE_URL): string {
        try {
            return new URL(url, base).href;
        } catch {
            return url.startsWith('/') ? `${DINE_EASE_URL}${url}` : `${DINE_EASE_URL}/${url}`;
        }
    }

    private updateCookies(res: Response) {
        const getSetCookie = (res.headers as any).getSetCookie;
        const setCookieHeaders = getSetCookie ? getSetCookie.call(res.headers) : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
        
        for (const header of setCookieHeaders) {
            if (!header) continue;
            // Parse cookie name and value (ignoring attributes like expires, path)
            const cookiePart = header.split(';')[0].trim();
            const eqIdx = cookiePart.indexOf('=');
            if (eqIdx !== -1) {
                const k = cookiePart.substring(0, eqIdx).trim();
                const v = cookiePart.substring(eqIdx + 1).trim();
                if (k && v) this.jar.set(k, v);
            }
        }
    }

    public getCookieString() {
        return Array.from(this.jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    }

    async request(url: string, options: RequestInit = {}, maxRedirects = 5, timeoutMs = 15000, isRetry = false): Promise<Response> {
        let currentUrl = this.resolveUrl(url);
        let redirects = 0;

        while (true) {
            const headers = new Headers(options.headers || {});
            headers.set('Cookie', this.getCookieString());
            
            const controller = new AbortController();
            const timeoutTimer = setTimeout(() => controller.abort(), timeoutMs);

            try {
                const res = await fetch(currentUrl, {
                    ...options,
                    headers,
                    redirect: 'manual',
                    signal: controller.signal
                });
                this.updateCookies(res);

                if (res.status >= 300 && res.status < 400 && redirects < maxRedirects) {
                    const loc = res.headers.get('location');
                    if (loc) {
                        currentUrl = this.resolveUrl(loc, currentUrl);
                        redirects++;
                        if (options.method === 'POST' && (res.status === 302 || res.status === 303)) {
                            options = { ...options, method: 'GET', body: undefined };
                        }
                        continue;
                    }
                }

                // If redirected to login and this wasn't an intentional login request, re-authenticate automatically
                if (!url.includes('/login') && currentUrl.includes('/login') && !isRetry) {
                    if (this.employee?.dineEaseUsername && this.employee?.dineEasePassword) {
                        console.log(`[DineEase] Session expired for ${this.employee.name}. Automatically re-authenticating...`);
                        this.jar.clear();
                        await this.loginWithCredentials(this.employee.dineEaseUsername, this.employee.dineEasePassword);
                        return this.request(url, options, maxRedirects, timeoutMs, true);
                    }
                }

                return res;
            } catch (err: any) {
                if (err.name === 'AbortError' || controller.signal.aborted) {
                    throw new Error(`DineEase request timed out (${timeoutMs / 1000}s). The DineEase portal is slow or unreachable.`);
                }
                throw err;
            } finally {
                clearTimeout(timeoutTimer);
            }
        }
    }


    async loginWithCredentials(username: string, pass: string) {
        if (!username || !pass) {
            throw new Error('Employee DineEase credentials not found.');
        }

        // Get initial cookies
        await this.request(`${DINE_EASE_URL}/login`);

        // Post login
        const params = new URLSearchParams();
        params.append('username', username);
        params.append('password', pass);

        const res = await this.request(`${DINE_EASE_URL}/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Origin': DINE_EASE_URL,
                'Referer': `${DINE_EASE_URL}/login`
            },
            body: params.toString()
        });

        // Check if DineEase returned an immediate rejection (Refresh header back to /login)
        const refreshHeader = res.headers.get('refresh');
        if (refreshHeader && refreshHeader.includes('/login')) {
            throw new Error('Invalid credentials: login failed on DineEase.');
        }

        // Because this.request() automatically follows HTTP 302/303 redirects,
        // a successful login will have already followed the redirect to the dashboard.
        // Elements from the DineEase dashboard (matching user screen):
        // - "Your Plate" right-side panel
        // - The logged-in Employee ID in the top right user menu
        // - "Order your food before" / "Order pick up date" cutoff section
        // - "BREAKFAST" / "LUNCH" / "DINNER" meal tabs
        // - Logout modal / links
        const html = await res.text();
        const hasDashboardContent =
            html.includes('Your Plate') ||
            (username && html.includes(username)) ||
            /logout/i.test(html) ||
            /order\s+pick\s*up\s+date/i.test(html) ||
            /order\s+your\s+food\s+before/i.test(html) ||
            (html.includes('BREAKFAST') && html.includes('LUNCH'));

        if (!hasDashboardContent || /invalid\s+(?:username|password|credentials)/i.test(html)) {
            throw new Error('Invalid credentials: login failed on DineEase.');
        }
    }

    async login(employee: Employee) {
        if (!employee.dineEaseUsername || !employee.dineEasePassword) {
            throw new Error('Employee DineEase credentials not found.');
        }
        await this.loginWithCredentials(employee.dineEaseUsername, employee.dineEasePassword);
    }
}

// In-memory cache of sessions so we don't relogin every time
const userSessions = new Map<number, DineEaseSession>();

export const verifyAndSaveSession = async (employeeId: number, username: string, password: string): Promise<boolean> => {
    try {
        const session = new DineEaseSession({ id: employeeId, dineEaseUsername: username, dineEasePassword: password } as any);
        await session.loginWithCredentials(username, password);
        userSessions.set(employeeId, session);
        return true;
    } catch (err) {
        console.error(`[DineEase] Credential verification failed for employee ${employeeId}:`, err);
        return false;
    }
};

const getOrCreateSession = async (employee: Employee): Promise<DineEaseSession> => {
    let session = userSessions.get(employee.id);
    if (!session) {
        session = new DineEaseSession(employee);
        await session.login(employee);
        userSessions.set(employee.id, session);
    }
    return session;
};

export const closeUserPage = async (employeeId: number) => {
    // We don't have browser pages anymore, just clear the session cache
    userSessions.delete(employeeId);
};


export const scrapeAvailableFood = async (employee: Employee, selectedMeal: string) => {
    try {
        const session = await getOrCreateSession(employee);
        const url = getCategoryUrl(selectedMeal);
        
        const res = await session.request(url);
        const html = await res.text();
        const $ = cheerio.load(html);

        const dateH3 = $('h3').filter((i, el) => $(el).text().includes('Order pick up date:')).first().text().trim();
        const pickUpDate = dateH3.replace('Order pick up date:', '').trim();

        const cutoffH3 = $('h3').filter((i, el) => $(el).text().includes('Order your food before')).first().text().trim();
        const cutoffTime = cutoffH3.replace(/\s+/g, ' ').replace('Order your food before', '').trim();

        let timeLeft = null;
        if (cutoffTime) {
            const match = cutoffTime.match(/(\d+)(?::(\d+))?\s*(AM|PM)/i);
            if (match) {
                let h = parseInt(match[1], 10);
                const m = parseInt(match[2], 10) || 0;
                const period = match[3].toUpperCase();
                
                if (period === 'PM' && h !== 12) h += 12;
                if (period === 'AM' && h === 12) h = 0;
                
                const now = new Date();
                let cutoffDate = new Date(now);
                cutoffDate.setHours(h, m, 0, 0);
                
                let diff = cutoffDate.getTime() - now.getTime();
                
                // If it's already past the cutoff time today, the website has likely 
                // moved the booking to the next available day, so the cutoff is tomorrow.
                if (diff < 0) {
                     cutoffDate.setDate(cutoffDate.getDate() + 1);
                     diff = cutoffDate.getTime() - now.getTime();
                }

                if (diff > 0) {
                    const hoursLeft = Math.floor(diff / (1000 * 60 * 60)).toString().padStart(2, '0');
                    const minsLeft = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)).toString().padStart(2, '0');
                    const secsLeft = Math.floor((diff % (1000 * 60)) / 1000).toString().padStart(2, '0');
                    timeLeft = `${hoursLeft}:${minsLeft}:${secsLeft}`;
                } else {
                    timeLeft = '00:00:00';
                }
            }
        }

        const foodOptions: any[] = [];
        $('li.item').each((i, el) => {
            const name = $(el).find('.item-name').text().trim();
            const desc = $(el).find('p').first().text().trim();
            const price = $(el).find('.item-price').text().trim();
            const addLink = $(el).find('.add-btn').attr('href');

            if (name && addLink) {
                foodOptions.push({ name, desc, price, addLink });
            }
        });

        return { 
            foodOptions, 
            bookingInfo: { pickUpDate, cutoffTime, timeLeft } 
        };
    } catch (error) {
        console.error(`Scrape Error for ${employee.name}:`, error);
        await closeUserPage(employee.id);
        return { foodOptions: [], bookingInfo: null };
    }
};

export const scrapeSpecials = async (employee: Employee): Promise<any[]> => {
    try {
        const session = await getOrCreateSession(employee);
        const url = `${DINE_EASE_URL}/order?category=2&subcategory=39`;
        const res = await session.request(url);
        const html = await res.text();
        const $ = cheerio.load(html);

        const specialsOptions: any[] = [];
        $('li.item').each((i, el) => {
            const name = $(el).find('.item-name').text().trim();
            const desc = $(el).find('p').first().text().trim();
            const price = $(el).find('.item-price').text().trim();
            const addLink = $(el).find('.add-btn').attr('href');

            if (name && addLink) {
                specialsOptions.push({ name, desc, price, addLink });
            }
        });

        return specialsOptions;
    } catch (error) {
        console.error(`Scrape Specials Error for ${employee.name}:`, error);
        return [];
    }
};

export const addSpecialToPlateAndVerify = async (employee: Employee, special: { name: string, addLink?: string }) => {
    try {
        const session = await getOrCreateSession(employee);
        let targetAddLink = special.addLink;

        if (!targetAddLink) {
            const url = `${DINE_EASE_URL}/order?category=2&subcategory=39`;
            const res = await session.request(url);
            const html = await res.text();
            const $ = cheerio.load(html);

            $('li.item').each((i, el) => {
                const name = $(el).find('.item-name').text().trim();
                if (name === special.name) {
                    targetAddLink = $(el).find('.add-btn').attr('href') || '';
                }
            });
        }

        if (!targetAddLink) throw new Error('Selected special is no longer available on the menu.');

        const addRes = await session.request(targetAddLink);
        if (addRes.status >= 400) {
            throw new Error(`Failed to add special to plate (Status: ${addRes.status}).`);
        }
        if (ALREADY_ORDERED.test(await addRes.text())) {
            throw new Error(ALREADY_ORDERED_ERROR);
        }

        return { success: true };
    } catch (error: any) {
        console.error(`Add Special to Plate Error for ${employee.name}:`, error);
        return { success: false, error: error.message };
    }
};

export const addToPlateAndVerify = async (employee: Employee, state: ConversationState & { selectedFoodAddLink?: string }) => {
    try {
        const session = await getOrCreateSession(employee);
        let targetAddLink = state.selectedFoodAddLink;

        if (!targetAddLink) {
            const url = getCategoryUrl(state.selectedMeal!);
            const res = await session.request(url);
            const html = await res.text();
            const $ = cheerio.load(html);

            $('li.item').each((i, el) => {
                const name = $(el).find('.item-name').text().trim();
                if (name === state.selectedFood) {
                    targetAddLink = $(el).find('.add-btn').attr('href') || '';
                }
            });
        }

        if (!targetAddLink) throw new Error('Selected food no longer available on the menu.');

        const addRes = await session.request(targetAddLink);
        if (addRes.status >= 400) {
             throw new Error(`Failed to add to plate (Status: ${addRes.status}).`);
        }
        if (ALREADY_ORDERED.test(await addRes.text())) {
            throw new Error(ALREADY_ORDERED_ERROR);
        }

        return { success: true };
    } catch (error: any) {
        console.error(`Add to Plate Error for ${employee.name}:`, error);
        await closeUserPage(employee.id);
        return { success: false, error: error.message };
    }
};

export const processFinalOrder = async (employee: Employee, state: ConversationState) => {
    try {
        const session = await getOrCreateSession(employee);

        if (state.selectedMeal) {
            const existingBooking = await findExistingBooking(employee.id, state.selectedMeal);

            if (existingBooking) {
                await closeUserPage(employee.id);
                return {
                    success: false,
                    isAlreadyBooked: true,
                    error: `You already have a confirmed booking for ${state.selectedMeal} tomorrow (*${existingBooking.food}* - Ref: ${existingBooking.referenceId || 'Confirmed'}).\n\nNo need to order again!`
                };
            }
        }

        // Fetch dashboard to get Pay In Store Link
        const dashRes = await session.request(DINE_EASE_URL);
        const dashHtml = await dashRes.text();
        const $dash = cheerio.load(dashHtml);

        let payInStoreLink = $dash('#cartModal a[href*="placeorder"]').attr('href') 
            || $dash('a[href*="placeorder"]').attr('href')
            || $dash('#cartModal a.btn-info').attr('href');
        
        // If cart is empty (e.g. session restart, worker spin-down, or dropped cookie), auto re-add to plate
        if (!payInStoreLink && state.selectedFood && state.selectedMeal) {
            console.log(`Cart was empty for ${employee.name}. Automatically re-adding ${state.selectedFood} to plate...`);
            if (state.selectedFood.includes(' + ')) {
                const parts = state.selectedFood.split(' + ');
                const lunchName = parts[0]?.trim();
                const specialName = parts[1]?.trim();
                if (lunchName) await addToPlateAndVerify(employee, { ...state, selectedFood: lunchName });
                if (specialName) await addSpecialToPlateAndVerify(employee, { name: specialName });
            } else {
                await addToPlateAndVerify(employee, state);
            }
            const retryDash = await session.request(DINE_EASE_URL);
            const retryHtml = await retryDash.text();
            const $retryDash = cheerio.load(retryHtml);
            payInStoreLink = $retryDash('#cartModal a[href*="placeorder"]').attr('href') 
                || $retryDash('a[href*="placeorder"]').attr('href')
                || $retryDash('#cartModal a.btn-info').attr('href');
        }

        if (!payInStoreLink) {
            throw new Error('DineEase cart is empty or the ordering window has closed. Please check if orders for tomorrow are still being accepted.');
        }

        // Place the order
        const orderRes = await session.request(payInStoreLink);
        const successHtml = await orderRes.text();
        const $success = cheerio.load(successHtml);

        const errorAlert = $success('.alert-danger, .error-msg').text().trim();
        if (errorAlert && !successHtml.includes('Reference ID') && !successHtml.includes('Order Confirmed')) {
            throw new Error(`DineEase message: ${errorAlert}`);
        }

        
        const orderDetails: Record<string, string> = {};
        $success('.ord-addr-info tbody tr').each((_, tr) => {
            const tds = $success(tr).find('td');
            if (tds.length >= 3) {
                const key = $success(tds[0]).text().trim();
                const value = $success(tds[2]).text().trim();
                if (key && value) {
                    orderDetails[key] = value;
                }
            }
        });

        // The URL usually contains the order reference or we can parse it from HTML.
        const refMatch = payInStoreLink.match(/placeorder\/(\d+)/);
        const orderRefId = orderDetails['Reference ID'] || (refMatch ? refMatch[1] : `ORDER-${Date.now()}`);

        try {
            await prisma.booking.create({
                data: {
                    employeeId: employee.id,
                    date: new Date(new Date().setHours(0, 0, 0, 0) + 24 * 60 * 60 * 1000),
                    meal: state.selectedMeal || 'Lunch',
                    food: state.selectedFood || 'Meal',
                    quantity: 1,
                    total: state.cartTotal || 0,
                    referenceId: orderRefId,
                    status: 'SUCCESS'
                }
            });
        } catch (dbErr) {
            console.error(`Failed to record SUCCESS booking in DB for ${employee.name}:`, dbErr);
        }

        await closeUserPage(employee.id);

        return {
            success: true,
            total: state.cartTotal || 0,
            referenceId: orderRefId,
            orderDetails
        };

    } catch (error: any) {
        console.error(`Order Error for ${employee.name}:`, error);
        try {
            await closeUserPage(employee.id);
        } catch {}

        try {
            await prisma.booking.create({
                data: {
                    employeeId: employee.id,
                    date: new Date(new Date().setHours(0, 0, 0, 0) + 24 * 60 * 60 * 1000),
                    meal: state.selectedMeal || 'UNKNOWN',
                    food: state.selectedFood || 'UNKNOWN',
                    quantity: 1,
                    total: state.cartTotal || 0,
                    status: 'FAILED'
                }
            });
        } catch (dbErr) {
            console.error(`Failed to record FAILED booking in DB for ${employee.name}:`, dbErr);
        }

        return {
            success: false,
            error: error?.message || 'An error occurred while placing your order.'
        };
    }
};

export type BookedCheck = {
    /** True when the reminder should be skipped. */
    booked: boolean;
    /** Why: our own records, what the portal shows, or "unchecked" when we could not tell. */
    reason: 'db' | 'portal' | 'unchecked';
    detail?: string;
};

/**
 * Empties the portal "plate" using the remove links in the cart popup.
 * Returns true only when the dashboard no longer offers a place-order link.
 */
const clearPlate = async (session: DineEaseSession): Promise<boolean> => {
    for (let round = 0; round < 5; round++) {
        const $ = cheerio.load(await (await session.request(DINE_EASE_URL)).text());
        if ($('a[href*="placeorder"]').length === 0) return true;

        const removeLinks = $('#cartModal a[href]')
            .map((_, a) => $(a).attr('href') || '')
            .get()
            .filter((href) => /remove|delete|clear|empty/i.test(href));
        if (removeLinks.length === 0) return false;
        for (const href of removeLinks) await session.request(href);
    }
    return false;
};

/**
 * The portal only reveals "already ordered" when you press Add to plate. So we press it once:
 * - message shown  -> already booked, nothing was added;
 * - no message     -> the item WAS added, so we take it back out of the plate straight away.
 * Only runs when REMINDER_PORTAL_PROBE=on (see checkMealBooked).
 */
const probeAddToPlate = async (session: DineEaseSession, addLink: string, who: string): Promise<boolean> => {
    const text = await (await session.request(addLink)).text();
    if (ALREADY_ORDERED.test(text)) return true;

    let cleaned = false;
    try {
        cleaned = await clearPlate(session);
    } catch (error) {
        console.error(`[Reminder] Clearing the plate failed for ${who}:`, error);
    }
    if (!cleaned) {
        console.error(`[Reminder] WARNING: a probe item may still be on ${who}'s plate. Turn REMINDER_PORTAL_PROBE off until plate removal is fixed.`);
    }
    return false;
};

/**
 * Has this employee already booked `meal` for the upcoming pick-up day?
 * 1. our own Booking records (cheap, no login), then
 * 2. the portal itself: log in, open the menu, and (if REMINDER_PORTAL_PROBE=on) press Add to plate
 *    once to see whether the portal answers "only one free meal a day".
 * Fails open: anything we cannot verify returns booked:false, so a reminder is still sent.
 */
export const checkMealBooked = async (employee: Employee, meal: string): Promise<BookedCheck> => {
    try {
        if (await findExistingBooking(employee.id, meal)) {
            return { booked: true, reason: 'db' };
        }
    } catch (error) {
        console.error(`[Reminder] DB booking check failed for ${employee.name}:`, error);
    }

    if (!employee.dineEaseUsername || !employee.dineEasePassword) {
        return { booked: false, reason: 'unchecked', detail: 'no saved DineEase login' };
    }

    try {
        const session = await getOrCreateSession(employee);
        const res = await session.request(getCategoryUrl(meal));
        const $ = cheerio.load(await res.text());

        // A login form or an error page says nothing about bookings.
        if (res.status >= 400 || $('input[name="password"]').length > 0) {
            return { booked: false, reason: 'unchecked', detail: `unexpected portal page (status ${res.status})` };
        }

        const firstAddLink = $('li.item .add-btn').first().attr('href');
        if (!firstAddLink) {
            // Nothing to order at all: closed, or no menu. A reminder would be useless.
            return { booked: true, reason: 'portal', detail: `no orderable items (${$('li.item').length} listed)` };
        }

        if (process.env.REMINDER_PORTAL_PROBE !== 'on') {
            return { booked: false, reason: 'unchecked', detail: 'portal probe is off (REMINDER_PORTAL_PROBE)' };
        }

        const booked = await probeAddToPlate(session, firstAddLink, employee.name);
        return booked
            ? { booked: true, reason: 'portal', detail: 'portal says one free meal per day' }
            : { booked: false, reason: 'portal', detail: 'portal accepted the add, so nothing is booked yet' };
    } catch (error: any) {
        console.error(`[Reminder] Portal check failed for ${employee.name}:`, error);
        return { booked: false, reason: 'unchecked', detail: error?.message || 'portal check failed' };
    }
};
