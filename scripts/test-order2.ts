import * as cheerio from 'cheerio';

const url = 'https://dineeas.com/login';
const username = 'T10602';
const pass = 'Anees@2004';

async function run() {
    const jar = new Map();
    const updateCookies = (res: Response) => {
        const setCookieHeaders = res.headers.get('set-cookie');
        if (setCookieHeaders) {
            const cookies = setCookieHeaders.split(',').map(c => c.split(';')[0].trim());
            cookies.forEach(c => {
                const [k, v] = c.split('=');
                if (k && v) jar.set(k, v);
            });
        }
    };
    const getCookieString = () => Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');

    const request = async (u: string, opts: any = {}) => {
        opts.headers = { ...opts.headers, 'Cookie': getCookieString() };
        opts.redirect = 'manual';
        const res = await fetch(u, opts);
        updateCookies(res);
        return res;
    };

    console.log('Logging in...');
    await request(url);
    const params = new URLSearchParams();
    params.append('username', username);
    params.append('password', pass);
    await request(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Origin': 'https://dineeas.com',
            'Referer': 'https://dineeas.com/login'
        },
        body: params.toString()
    });

    console.log('Fetching dinner...');
    let res = await request('https://dineeas.com/order?category=7');
    const $ = cheerio.load(await res.text());
    const addLink = $('li.item').first().find('.add-btn').attr('href');
    console.log('Add Link:', addLink);

    if (addLink) {
        console.log('Clicking add link...');
        let addRes = await request(addLink);
        console.log('Add res status:', addRes.status, addRes.headers.get('location'));
        
        if (addRes.status === 302 || addRes.status === 303) {
            const loc = addRes.headers.get('location');
            if (loc) {
                console.log('Following redirect to', loc);
                await request(loc);
            }
        }
    }

    console.log('Fetching dashboard to check cart...');
    const dashRes = await request('https://dineeas.com/');
    const $dash = cheerio.load(await dashRes.text());
    
    console.log('Cart HTML:', $dash('#cartModal .modal-body tbody').html());
    console.log('Pay In Store Link:', $dash('#cartModal a.btn-info').attr('href'));

    // Check right panel cart
    console.log('Side Cart HTML:', $dash('.cart-box').html());
}

run().catch(console.error);
