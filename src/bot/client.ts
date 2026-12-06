import makeWASocket, { Browsers, DisconnectReason, fetchLatestBaileysVersion, fetchLatestWaWebVersion, WAVersion } from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import qrcode from 'qrcode-terminal';
import pino from 'pino';
import { usePrismaAuthState, clearPrismaAuthState } from './prismaAuth';
import { handleIncomingMessage } from './handlers';

export let whatsappSocket: ReturnType<typeof makeWASocket>;
export let isWhatsAppConnected = false;
export let currentQR = '';

let isReconnecting = false;
let reconnectAttempts = 0;
let lastKnownGoodVersion: WAVersion = [2, 3000, 1056491763];

const getReconnectDelayMs = () => {
    const delay = Math.min(3000 * Math.pow(2, reconnectAttempts), 60000);
    reconnectAttempts++;
    return delay;
};

const resolveWAVersion = async (): Promise<{ version: WAVersion; isLatest: boolean }> => {
    const baileysRes = await fetchLatestBaileysVersion();
    if (baileysRes.isLatest) {
        lastKnownGoodVersion = baileysRes.version;
        return { version: baileysRes.version, isLatest: true };
    }

    console.warn('[WhatsApp] fetchLatestBaileysVersion failed, trying fetchLatestWaWebVersion...', baileysRes.error);
    const waWebRes = await fetchLatestWaWebVersion();
    if (waWebRes.isLatest) {
        lastKnownGoodVersion = waWebRes.version;
        return { version: waWebRes.version, isLatest: true };
    }

    console.warn('[WhatsApp] fetchLatestWaWebVersion also failed, using last known good version:', lastKnownGoodVersion.join('.'), waWebRes.error);
    return { version: lastKnownGoodVersion, isLatest: false };
};

export const resetWhatsAppSession = async () => {
    console.log('[WhatsApp] Resetting WhatsApp session from database...');
    isWhatsAppConnected = false;
    currentQR = '';

    if (whatsappSocket) {
        try {
            whatsappSocket.ev.removeAllListeners('connection.update');
            whatsappSocket.ev.removeAllListeners('creds.update');
            whatsappSocket.ev.removeAllListeners('messages.upsert');
            whatsappSocket.end(undefined);
        } catch (e) {
            console.error('[WhatsApp] Error closing existing socket:', e);
        }
        whatsappSocket = null as any;
    }

    await clearPrismaAuthState('baileys-session');

    setTimeout(() => {
        initWhatsApp();
    }, 1500);
};

export const initWhatsApp = async () => {
    if (isReconnecting) {
        console.log('[WhatsApp] Already initializing or reconnecting. Skipping duplicate attempt.');
        return;
    }
    isReconnecting = true;

    console.log('Initializing WhatsApp Client (Baileys)...');

    // Clean up old socket listeners if any
    if (whatsappSocket) {
        try {
            whatsappSocket.ev.removeAllListeners('connection.update');
            whatsappSocket.ev.removeAllListeners('creds.update');
            whatsappSocket.ev.removeAllListeners('messages.upsert');
        } catch (e) {}
    }

    try {
        const { state, saveCreds } = await usePrismaAuthState('baileys-session');
        const { version, isLatest } = await resolveWAVersion();
        console.log(`[WhatsApp] Using WA Web v${version.join('.')} (isLatest: ${isLatest})`);

        const sock = makeWASocket({
            version,
            auth: state,
            browser: Browsers.ubuntu('Chrome'),
            logger: pino({ level: 'warn' }) as any
        });

        whatsappSocket = sock;

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect, qr } = update;
            
            if (qr) {
                currentQR = qr;
                console.log('\n======================================================');
                console.log('⚡ NEW WHATSAPP QR CODE GENERATED ⚡');
                console.log('Scan below in WhatsApp -> Linked Devices -> Link a Device:');
                try {
                    qrcode.generate(qr, { small: true });
                } catch (e) {
                    console.log('Raw QR Data:', qr);
                }
                console.log('Or scan via web browser: visit your Render URL at /qr');
                console.log('======================================================\n');
            }

            if (connection === 'open') {
                isWhatsAppConnected = true;
                currentQR = '';
                reconnectAttempts = 0;
                console.log('✅ WhatsApp Client is successfully connected and ready!');
            }

            if (connection === 'close') {
                isWhatsAppConnected = false;
                const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
                const reason = (lastDisconnect?.error as Error)?.message;
                const isLoggedOut = statusCode === DisconnectReason.loggedOut;
                console.log(`[WhatsApp] Connection closed (status: ${statusCode}, reason: ${reason}). Logged out: ${isLoggedOut}`);

                if (isLoggedOut) {
                    console.warn('[WhatsApp] Session logged out or invalidated. Clearing old credentials from DB and generating fresh QR code...');
                    await clearPrismaAuthState('baileys-session');
                    currentQR = '';
                    isReconnecting = false;
                    setTimeout(() => {
                        initWhatsApp();
                    }, 3000);
                } else {
                    const delayMs = getReconnectDelayMs();
                    console.log(`[WhatsApp] Disconnected temporarily. Reconnecting in ${Math.round(delayMs / 1000)} seconds...`);
                    isReconnecting = false;
                    setTimeout(() => {
                        initWhatsApp();
                    }, delayMs);
                }
            }
        });

        sock.ev.on('messages.upsert', async (m) => {
            if (m.type === 'notify') {
                for (const msg of m.messages) {
                    if (!msg.key.fromMe && msg.message) {
                        try {
                            await handleIncomingMessage(msg);
                        } catch (err) {
                            console.error('[WhatsApp] Error handling incoming message:', err);
                        }
                    }
                }
            }
        });
    } catch (err) {
        console.error('[WhatsApp] Error during WhatsApp initialization:', err);
        // Retry in 10 seconds if database or network failed
        setTimeout(() => {
            isReconnecting = false;
            initWhatsApp();
        }, 10000);
    } finally {
        isReconnecting = false;
    }
};

