/**
 * Saves a few DineEase portal pages to scripts/captured/ so we can see how the portal
 * looks once a meal is booked. Run it yourself; credentials come from env vars and are
 * never written to disk.
 *
 *   PowerShell:  $env:DE_USER="T10602"; $env:DE_PASS="<password>"; npx tsx scripts/capture-portal.ts
 *   bash:        DE_USER=T10602 DE_PASS='<password>' npx tsx scripts/capture-portal.ts
 */
import * as cheerio from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'https://dineeas.com';
const user = process.env.DE_USER;
const pass = process.env.DE_PASS;
if (!user || !pass) {
    console.error('Set DE_USER and DE_PASS first (see the comment at the top of this file).');
    process.exit(1);
}

const jar = new Map<string, string>();
const cookieHeader = () => Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');

async function get(url: string, init: RequestInit = {}, hops = 6): Promise<{ res: Response; finalUrl: string }> {
    let current = new URL(url, BASE).href;
    for (let i = 0; i <= hops; i++) {
        const res = await fetch(current, {
            ...init,
            headers: { ...(init.headers as Record<string, string>), Cookie: cookieHeader() },
            redirect: 'manual'
        });
        for (const c of res.headers.getSetCookie?.() ?? []) {
            const [pair] = c.split(';');
            const eq = pair.indexOf('=');
            if (eq > 0 && pair.slice(eq + 1).trim()) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
        }
        const loc = res.headers.get('location');
        if (res.status >= 300 && res.status < 400 && loc) {
            current = new URL(loc, current).href;
            init = { method: 'GET' };
            continue;
        }
        return { res, finalUrl: current };
    }
    throw new Error('Too many redirects');
}

async function main() {
    await get('/login');
    const body = new URLSearchParams({ username: user!, password: pass! }).toString();
    const login = await get('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: BASE, Referer: `${BASE}/login` },
        body
    });
    const dashboard = await login.res.text();
    if (/name="password"/.test(dashboard)) {
        console.error('Login did not work (the login form came back).');
        process.exit(1);
    }

    const out = path.join(__dirname, 'captured');
    fs.mkdirSync(out, { recursive: true });
    const save = (name: string, html: string) => fs.writeFileSync(path.join(out, name), html);

    save('dashboard.html', dashboard);

    // Links that might lead to an order history page.
    const $ = cheerio.load(dashboard);
    const links = new Set<string>();
    $('a[href]').each((_, a) => {
        const href = $(a).attr('href') || '';
        const text = $(a).text().replace(/\s+/g, ' ').trim();
        if (/order|history|booking|my/i.test(href + ' ' + text) && !/logout/i.test(href)) links.add(`${text || '(no text)'}  ->  ${href}`);
    });
    console.log('\nLinks on the dashboard that look relevant:');
    [...links].forEach((l) => console.log('  ' + l));

    for (const [file, url] of [
        ['lunch.html', '/order?category=2'],
        ['dinner.html', '/order?category=7'],
        ['my-orders.html', '/my-orders']
    ] as const) {
        const { res, finalUrl } = await get(url);
        save(file, await res.text());
        console.log(`\n${file}: HTTP ${res.status}, ended at ${finalUrl}`);
    }

    console.log(`\nSaved to ${out}\nOpen the files and remove anything personal before sharing them.`);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
