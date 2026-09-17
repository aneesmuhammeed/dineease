import { Client, RemoteAuth } from 'whatsapp-web.js';
import qrcode from 'qrcode-terminal';
const { PostgresStore } = require('wwebjs-postgres');
const { Pool } = require('pg');

let store: any;
if (process.env.DATABASE_URL) {
    const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false }
    });
    store = new PostgresStore({ pool: pool });
}

export const whatsappClient = new Client({
    authStrategy: store ? new RemoteAuth({
        store: store,
        dataPath: './',
        backupSyncIntervalMs: 300000
    }) : new RemoteAuth({ store: null as any, backupSyncIntervalMs: 300000 }), // Will crash if DB not provided, expected for deployment
    puppeteer: {
        args: [
            '--no-sandbox', 
            '--disable-setuid-sandbox', 
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--single-process',
            '--disable-gpu',
            '--disable-web-security',
            '--js-flags="--max-old-space-size=100"'
        ]
    }
});

whatsappClient.on('qr', (qr) => {
    // Generate and scan this code with your phone
    qrcode.generate(qr, { small: true });
    console.log('QR Code generated. Please scan it with WhatsApp.');
});

whatsappClient.on('ready', () => {
    console.log('WhatsApp Client is ready!');
});

export const initWhatsApp = () => {
    console.log('Initializing WhatsApp Client...');
    whatsappClient.initialize();
};
