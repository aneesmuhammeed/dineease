import dns from 'node:dns';
dns.setDefaultResultOrder('ipv4first');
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

const DEFAULT_HEADERS: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Sec-Ch-Ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
    'Upgrade-Insecure-Requests': '1'
};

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
            for (const [key, val] of Object.entries(DEFAULT_HEADERS)) {
                if (!headers.has(key)) {
                    headers.set(key, val);
                }
            }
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
                            const cleanHeaders = new Headers(options.headers || {});
                            cleanHeaders.delete('Content-Type');
                            cleanHeaders.delete('Origin');
                            cleanHeaders.set('Referer', currentUrl);
                            options = { ...options, method: 'GET', headers: cleanHeaders, body: undefined };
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

                // Check if this response is an anti-DDoS / Cloudflare / Engintron challenge page
                const clone = res.clone();
                const text = await clone.text();
                const isChallengePage =
                    text.includes('One moment, please') ||
                    (text.includes('window.location.reload') && text.includes('setTimeout')) ||
                    text.includes('Checking your browser before accessing');

                if (isChallengePage) {
                    console.warn(`[DineEase] Anti-DDoS / Waiting challenge page detected on ${currentUrl} (Status: ${res.status}).`);
                    console.warn(`[DineEase] Response Headers:`, Object.fromEntries(res.headers.entries()));
                    console.warn(`[DineEase] Current Cookie Jar:`, this.getCookieString());
                    console.warn(`[DineEase] Full Challenge HTML:\n--------------------\n${text}\n--------------------`);

                    // Check if the script assigns a cookie directly: document.cookie = "..."
                    const cookieMatch = text.match(/document\.cookie\s*=\s*['"]([^'"]+)['"]/);
                    if (cookieMatch) {
                        const rawCookie = cookieMatch[1].split(';')[0].trim();
                        const eq = rawCookie.indexOf('=');
                        if (eq !== -1) {
                            const ck = rawCookie.substring(0, eq).trim();
                            const cv = rawCookie.substring(eq + 1).trim();
                            this.jar.set(ck, cv);
                            console.log(`[DineEase] Set challenge cookie: ${ck}=${cv}`);
                        }
                    }

                    if (redirects < maxRedirects) {
                        const waitMatch = text.match(/setTimeout\s*\([^,]+,\s*(\d+)\)/i);
                        const waitMs = waitMatch ? parseInt(waitMatch[1], 10) + 1000 : 6000;
                        console.log(`[DineEase] Waiting ${waitMs}ms before retrying challenge request to ${currentUrl}...`);
                        await new Promise(resolve => setTimeout(resolve, waitMs));
                        redirects++;
                        continue;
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

        if (res.status === 403) {
            console.error('[DineEase] Login blocked with HTTP 403 Forbidden.');
            throw new Error('DineEase access denied (HTTP 403 Forbidden). The portal firewall may be blocking datacenter/hosting IP addresses.');
        }

        if (res.status >= 500) {
            console.error(`[DineEase] Login failed with server error HTTP ${res.status}.`);
            throw new Error(`DineEase portal server error (HTTP ${res.status}). Please try again later.`);
        }

        // Check if DineEase returned an immediate rejection (Refresh header back to /login)
        const refreshHeader = res.headers.get('refresh');
        if (refreshHeader && refreshHeader.includes('/login')) {
            throw new Error('Invalid credentials: login failed on DineEase.');
        }

        const html = await res.text();
        const hasDashboardContent =
            html.includes('Your Plate') ||
            (username && html.includes(username)) ||
            /logout/i.test(html) ||
            /order\s+pick\*up\s+date/i.test(html) ||
            /order\s+your\s+food\s+before/i.test(html) ||
            (html.includes('BREAKFAST') && html.includes('LUNCH'));

        const hasInvalidText = /invalid\s+(?:username|password|credentials)/i.test(html);

        if (!hasDashboardContent || hasInvalidText) {
            console.error(`[DineEase] Login check failed for "${username}". Status: ${res.status}, URL: ${res.url || DINE_EASE_URL}`);
            console.error(`[DineEase] Response Headers:`, Object.fromEntries(res.headers.entries()));
            console.error(`[DineEase] Current Cookie Jar:`, this.getCookieString());
            console.error(`[DineEase] Full Response HTML:\n--------------------\n${html}\n--------------------`);
            if (hasInvalidText) {
                throw new Error('Invalid credentials: login failed on DineEase.');
            }
            throw new Error(`DineEase login failed (HTTP ${res.status}). Unexpected dashboard response received.`);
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

export type VerificationResult = {
    success: boolean;
    error?: string;
};

export const verifyAndSaveSession = async (
    employeeId: number,
    username: string,
    password: string
): Promise<VerificationResult> => {
    try {
        const session = new DineEaseSession({ id: employeeId, dineEaseUsername: username, dineEasePassword: password } as any);
        await session.loginWithCredentials(username, password);
        userSessions.set(employeeId, session);
        return { success: true };
    } catch (err: any) {
        console.error(`[DineEase] Credential verification failed for employee ${employeeId}:`, err);
        return { success: false, error: err?.message || 'Login failed' };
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
            const existingBooking = await prisma.booking.findFirst({
                where: {
                    employeeId: employee.id,
                    date: { gte: new Date(new Date().setHours(0, 0, 0, 0) + 24 * 60 * 60 * 1000) },
                    meal: state.selectedMeal,
                    status: 'SUCCESS'
                }
            });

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
        const warningAlert = $success('.alert-warning, .alert-info').text().trim();
        const alertText = errorAlert || warningAlert;
        if (errorAlert && !successHtml.includes('Reference ID') && !successHtml.includes('Order Confirmed')) {
            if (/already\s+(?:booked|ordered|placed|exists?)/i.test(errorAlert)) {
                await closeUserPage(employee.id);
                return {
                    success: false,
                    isAlreadyBooked: true,
                    error: errorAlert
                };
            }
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
        const hasConfirmationTable = Object.keys(orderDetails).length > 0;
        const hasConfirmedText = /order\s+confirmed|reference\s+id/i.test(successHtml);

        if (!hasConfirmationTable && !hasConfirmedText) {
            const pageText = $success('body').text().replace(/\s+/g, ' ').trim();
            const alreadyBookedMatch = /already\s+(?:booked|ordered|placed|exists?)/i.test(alertText || pageText);

            console.error(`[DineEase] Order confirmation missing for ${employee.name}. Status: ${orderRes.status}, URL: ${orderRes.url}`);
            console.error(`[DineEase] Alert: "${alertText}", Page snippet: "${pageText.slice(0, 500)}"`);

            if (alreadyBookedMatch) {
                await closeUserPage(employee.id);
                return {
                    success: false,
                    isAlreadyBooked: true,
                    error: alertText || `You already have an active booking for ${state.selectedMeal} on DineEase.`
                };
            }

            throw new Error(alertText || 'DineEase did not return an order confirmation. You may have already booked this meal on the website—please check My Orders on DineEase.');
        }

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
export const hasOrderedMealOnWebsite = async (employee: Employee, meal: string): Promise<boolean> => {
    try {
        const session = await getOrCreateSession(employee);
        
        // Try the My Orders page first to see if we can parse it in the future
        const response = await fetch('https://dineeas.com/my-orders', {
            headers: { 'Cookie': session.getCookieString() }
        });
        // We could parse response.text() here if we knew the structure.
        
        // Fallback: Check if the "Add to Plate" buttons are available on the menu page
        const categoryUrl = getCategoryUrl(meal);
        const menuResponse = await session.request(categoryUrl);
        const menuHtml = await menuResponse.text();
        const $menu = cheerio.load(menuHtml);
        
        const addButtons = $menu('.add-btn');
        
        // If there are no add buttons, they likely already ordered, or the meal is closed.
        if (addButtons.length === 0) {
            return true; 
        }
        
        return false;
    } catch (error) {
        console.error(`Error checking if ${employee.name} ordered ${meal}:`, error);
        return false; // Fail open (send reminder if we can't check)
    }
};
