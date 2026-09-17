"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initWhatsApp = exports.whatsappClient = void 0;
const whatsapp_web_js_1 = require("whatsapp-web.js");
const qrcode_terminal_1 = __importDefault(require("qrcode-terminal"));
const { PostgresStore } = require('wwebjs-postgres');
const { Pool } = require('pg');
let store;
if (process.env.DATABASE_URL) {
    const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false }
    });
    store = new PostgresStore({ pool: pool });
}
exports.whatsappClient = new whatsapp_web_js_1.Client({
    authStrategy: store ? new whatsapp_web_js_1.RemoteAuth({
        store: store,
        dataPath: './',
        backupSyncIntervalMs: 300000
    }) : new whatsapp_web_js_1.RemoteAuth({ store: null }), // Will crash if DB not provided, expected for deployment
    puppeteer: {
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    }
});
exports.whatsappClient.on('qr', (qr) => {
    // Generate and scan this code with your phone
    qrcode_terminal_1.default.generate(qr, { small: true });
    console.log('QR Code generated. Please scan it with WhatsApp.');
});
exports.whatsappClient.on('ready', () => {
    console.log('WhatsApp Client is ready!');
});
const initWhatsApp = () => {
    console.log('Initializing WhatsApp Client...');
    exports.whatsappClient.initialize();
};
exports.initWhatsApp = initWhatsApp;
//# sourceMappingURL=client.js.map