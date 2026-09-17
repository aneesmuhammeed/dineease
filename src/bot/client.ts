import makeWASocket, { DisconnectReason } from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import qrcode from 'qrcode-terminal';
import pino from 'pino';
import { usePrismaAuthState } from './prismaAuth';
import { handleIncomingMessage } from './handlers';

export let whatsappSocket: ReturnType<typeof makeWASocket>;

export let currentQR = '';

export const initWhatsApp = async () => {
    console.log('Initializing WhatsApp Client (Baileys)...');

    const { state, saveCreds } = await usePrismaAuthState('baileys-session');

    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
        logger: pino({ level: 'silent' }) as any
    });

    whatsappSocket = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        
        if (qr) {
            console.log('QR Code generated! Visit the /qr endpoint to scan it.');
            currentQR = qr;
        }

        if (connection === 'close') {
            const shouldReconnect = (lastDisconnect?.error as Boom)?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('Connection closed due to', lastDisconnect?.error, ', reconnecting:', shouldReconnect);
            
            if (shouldReconnect) {
                initWhatsApp();
            }
        } else if (connection === 'open') {
            console.log('WhatsApp Client is ready!');
        }
    });

    sock.ev.on('messages.upsert', async (m) => {
        if (m.type === 'notify') {
            for (const msg of m.messages) {
                if (!msg.key.fromMe && msg.message) {
                    await handleIncomingMessage(msg);
                }
            }
        }
    });
};
