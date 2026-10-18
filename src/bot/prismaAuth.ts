import {
    initAuthCreds,
    BufferJSON,
    proto,
    AuthenticationState,
    AuthenticationCreds
} from '@whiskeysockets/baileys';
import prisma from '../db/prisma';

export const usePrismaAuthState = async (sessionId: string): Promise<{ state: AuthenticationState, saveCreds: () => Promise<void> }> => {
    const writeData = async (data: any, id: string) => {
        const json = JSON.stringify(data, BufferJSON.replacer);
        await prisma.baileysAuth.upsert({
            where: { id: `${sessionId}-${id}` },
            update: { data: json },
            create: { id: `${sessionId}-${id}`, data: json }
        });
    };

    const readData = async (id: string) => {
        const res = await prisma.baileysAuth.findUnique({
            where: { id: `${sessionId}-${id}` }
        });
        if (res) {
            return JSON.parse(res.data, BufferJSON.reviver);
        }
        return null;
    };

    const removeData = async (id: string) => {
        try {
            await prisma.baileysAuth.delete({
                where: { id: `${sessionId}-${id}` }
            });
        } catch {}
    };

    const creds: AuthenticationCreds = await readData('creds') || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data: { [key: string]: any } = {};
                    await Promise.all(
                        ids.map(async id => {
                            let value = await readData(`${type}-${id}`);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            data[id] = value;
                        })
                    );
                    return data;
                },
                set: async (data) => {
                    const tasks: Promise<void>[] = [];
                    for (const category of Object.keys(data)) {
                        const categoryData = data[category as keyof typeof data];
                        if (categoryData) {
                            for (const id of Object.keys(categoryData as any)) {
                                const value = (categoryData as any)[id];
                                const key = `${category}-${id}`;
                                if (value) {
                                    tasks.push(writeData(value, key));
                                } else {
                                    tasks.push(removeData(key));
                                }
                            }
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: () => {
            return writeData(creds, 'creds');
        }
    };
};

export const clearPrismaAuthState = async (sessionId: string = 'baileys-session'): Promise<void> => {
    try {
        const deleted = await prisma.baileysAuth.deleteMany({
            where: {
                id: {
                    startsWith: `${sessionId}-`
                }
            }
        });
        console.log(`[Auth] Cleared ${deleted.count} session records for '${sessionId}' from database.`);
    } catch (error) {
        console.error(`[Auth] Error clearing session records for '${sessionId}':`, error);
    }
};

