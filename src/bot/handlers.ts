import { proto } from '@whiskeysockets/baileys';
import { getOrCreateState, updateState, resetState, BotState } from './stateMachine';
import { scrapeAvailableFood, scrapeSpecials, addSpecialToPlateAndVerify, addToPlateAndVerify, processFinalOrder, closeUserPage, verifyAndSaveSession } from '../automation/dineEase';
import prisma from '../db/prisma';
import { whatsappSocket } from './client';

export const pendingOptionsCache = new Map<number, any[]>();
export const pendingSpecialsCache = new Map<number, any[]>();
export const selectedLunchCache = new Map<number, any>();
export const bookingInfoCache = new Map<number, any>();
export const pollKeyCache = new Map<number, any>();

export const formatTimeDisplay = (timeStr?: string | null): string => {
    if (!timeStr) return 'Turned Off ❌';
    const [hStr, mStr] = timeStr.split(':');
    let h = parseInt(hStr, 10);
    const m = (mStr || '00').padStart(2, '0');
    const period = h >= 12 ? 'PM' : 'AM';
    if (h > 12) h -= 12;
    if (h === 0) h = 12;
    return `${h.toString().padStart(2, '0')}:${m} ${period} ✅`;
};

export const isGreetingMessage = (cleanText: string, raw: string): boolean => {
    const greetingWords = new Set([
        'hi', 'hy', 'hii', 'hiii', 'hiiii',
        'hey', 'heyy', 'heyyy',
        'hello', 'helo', 'hellow', 'hlo',
        'hai', 'haai', 'hola', 'yo',
        'start', 'menu', 'order', 'food', 'restart',
        'goodmorning', 'goodafternoon', 'goodevening'
    ]);

    if (greetingWords.has(cleanText)) return true;

    // Matches greetings with extra words like "hi bot", "hy dineease", "hello!", "hey there"
    return /^(h+[i|y]+|h+e+y+|h+e+l+o+|h+l+o+|h+a+i+|hola|yo|start|menu|order|restart)\b/i.test(raw.trim());
};

const userMessageQueues = new Map<string, Promise<void>>();

export const handleIncomingMessage = async (msg: proto.IWebMessageInfo) => {
    const from = msg.key?.remoteJid;
    if (!from) return;

    // Ignore groups and broadcasts early
    if (from.endsWith('@g.us') || from === 'status@broadcast') return;

    // Sequence messages per user so fast successive messages do not race or corrupt state
    const previousTask = userMessageQueues.get(from) || Promise.resolve();
    const currentTask = previousTask
        .then(() => processUserMessage(msg, from))
        .catch((err) => {
            console.error(`[MessageQueue] Error processing message for ${from}:`, err);
        })
        .finally(() => {
            if (userMessageQueues.get(from) === currentTask) {
                userMessageQueues.delete(from);
            }
        });

    userMessageQueues.set(from, currentTask);
    await currentTask;
};

const processUserMessage = async (msg: proto.IWebMessageInfo, from: string) => {
    const getBody = (message: any): string => {
        if (!message) return '';
        return message.conversation ||
            message.extendedTextMessage?.text ||
            message.ephemeralMessage?.message?.conversation ||
            message.ephemeralMessage?.message?.extendedTextMessage?.text || '';
    };

    const body = getBody(msg.message);

    console.log(`\n[DEBUG] Received message: "${body}" from: ${from}`);

    // Ignore empty messages
    if (!body) return;

    // We store the full JID (e.g. 1234@s.whatsapp.net or 1234@lid) to properly route messages back
    const whatsappNumber = from;
    const raw = body.trim();
    let text = raw.toUpperCase();
    const cleanText = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    const firstLetter = (cleanText.match(/^[a-z]/) || [''])[0].toUpperCase();

    const reply = async (text: string) => {
        if (!whatsappSocket) {
            console.error('[WhatsApp] Cannot send reply: WhatsApp socket is disconnected.');
            return;
        }
        await whatsappSocket.sendMessage(from, { text });
    };


    let employeeId: number | null = null;
    try {
        const session = await getOrCreateState(whatsappNumber);
        if (!session) return;
        const { employee, state } = session;
        employeeId = employee.id;


        if (cleanText === 'settime' || cleanText === 'time' || cleanText === 'timeset' || cleanText === 'setreminder' || cleanText === 'reminders') {
            await closeUserPage(employee.id);
            await resetState(employee.id);
            const statusMsg = `Configure your daily meal reminders:\n\n` +
                `Current Status:\n` +
                `• Lunch: ${formatTimeDisplay(employee.lunchReminderTime)}\n` +
                `• Dinner: ${formatTimeDisplay(employee.dinnerReminderTime)}\n\n` +
                `A. Set Lunch reminder\n` +
                `B. Set Dinner reminder\n` +
                `C. Turn off reminders`;
            await whatsappSocket.sendMessage(from, { text: statusMsg });
            await updateState(employee.id, { state: BotState.TIMESET_MEAL_SELECTION });
            return;
        }

        if (['stoplunch', 'offlunch', 'turnofflunch', 'cancellunch'].includes(cleanText)) {
            await closeUserPage(employee.id);
            await resetState(employee.id);
            await prisma.employee.update({
                where: { id: employee.id },
                data: { lunchReminderTime: null }
            });
            await reply('🛑 Your daily *Lunch reminder* has been turned off.\n\nYou will no longer receive automated lunch reminder alerts. Reply with *SETTIME* anytime to turn them back on.');
            return;
        }

        if (['stopdinner', 'offdinner', 'turnoffdinner', 'canceldinner'].includes(cleanText)) {
            await closeUserPage(employee.id);
            await resetState(employee.id);
            await prisma.employee.update({
                where: { id: employee.id },
                data: { dinnerReminderTime: null }
            });
            await reply('🛑 Your daily *Dinner reminder* has been turned off.\n\nYou will no longer receive automated dinner reminder alerts. Reply with *SETTIME* anytime to turn them back on.');
            return;
        }

        if (['stopall', 'offall', 'turnoffall', 'cancelall', 'stopallreminders'].includes(cleanText)) {
            await closeUserPage(employee.id);
            await resetState(employee.id);
            await prisma.employee.update({
                where: { id: employee.id },
                data: { lunchReminderTime: null, dinnerReminderTime: null }
            });
            await reply('🛑 All daily reminders (*Lunch & Dinner*) have been turned off.\n\nYou will no longer receive automated reminder alerts. Reply with *SETTIME* anytime to turn them back on.');
            return;
        }

        if (['stop', 'off', 'turnoff', 'stopreminders', 'turnoffreminders', 'stopreminder', 'turnoffreminder', 'cancelreminders'].includes(cleanText)) {
            await closeUserPage(employee.id);
            await resetState(employee.id);
            const statusMsg = `Which reminder would you like to turn off?\n\n` +
                `Current Status:\n` +
                `• Lunch: ${formatTimeDisplay(employee.lunchReminderTime)}\n` +
                `• Dinner: ${formatTimeDisplay(employee.dinnerReminderTime)}\n\n` +
                `A. Turn off Lunch reminder\n` +
                `B. Turn off Dinner reminder\n` +
                `C. Turn off All reminders`;
            await whatsappSocket.sendMessage(from, { text: statusMsg });
            await updateState(employee.id, { state: BotState.TURNOFF_REMINDER_SELECTION });
            return;
        }

        if (['resetcredentials', 'resetcredential', 'clearcredentials', 'logout'].includes(cleanText)) {
            await closeUserPage(employee.id);
            await prisma.employee.update({
                where: { id: employee.id },
                data: { dineEaseUsername: null, dineEasePassword: null }
            });
            await reply('Your saved credentials have been erased.\n\nPlease reply with "HI" to start again.');
            await resetState(employee.id);
            return;
        }

        if (['resetdate', 'resetdates'].includes(cleanText)) {
            await prisma.employee.update({
                where: { id: employee.id },
                data: { lastLunchReminderDate: "2000-01-01", lastDinnerReminderDate: "2000-01-01" }
            });
            await reply('✅ Dev: Reminder dates reset to 2000-01-01! The cron job can now trigger again today.');
            return;
        }

        if (['triggerlunch', 'testlunch'].includes(cleanText)) {
            const chatId = employee.whatsappNumber.includes('@')
                ? employee.whatsappNumber
                : `${employee.whatsappNumber}@s.whatsapp.net`;
            try {
                await whatsappSocket.sendMessage(from, { text: "1. Message sent using 'from'" });
                await whatsappSocket.sendMessage(chatId, { text: "2. Message sent using 'chatId'" });
                await reply(`✅ Debug Info:\nfrom: ${from}\nchatId: ${chatId}\nEqual? ${from === chatId}`);
            } catch (err: any) {
                await reply(`❌ Error dispatching message: ${err.message}`);
            }
            return;
        }

        if (['help', 'commands', 'info', 'menuhelp'].includes(cleanText)) {
            const helpText = `🤖 *DineEase Bot Commands*\n\n` +
                `*HI* / *START* / *MENU* - Start a new food order manually\n` +
                `*SETTIME* / *SET TIME* - Configure daily Lunch or Dinner reminder times\n` +
                `*STOP* / *OFF* - Turn off daily reminders\n` +
                `*STOP LUNCH* - Turn off Lunch reminder immediately\n` +
                `*STOP DINNER* - Turn off Dinner reminder immediately\n` +
                `*STOP ALL* - Turn off All reminders immediately\n` +
                `*RESET CREDENTIALS* - Erase your saved DineEase Employee ID & password\n` +
                `*HELP* - Show this list of commands`;
            await reply(helpText);
            return;
        }

        if (isGreetingMessage(cleanText, raw)) {
            await closeUserPage(employee.id);
            await resetState(employee.id);

            if (!employee.dineEaseUsername || !employee.dineEasePassword) {
                await reply(
                    '👋 *Welcome to DineEase Bot!*\n\n' +
                    'To automate your DineEase meal orders, I need your login credentials.\n\n' +
                    'Please enter your DineEase *Employee ID*:'
                );
                await updateState(employee.id, { state: BotState.AWAITING_USERNAME });
            } else {
                await reply(
                    '👋 *Welcome to DineEase Bot!*\n\n' +
                    'Please choose your meal:\n\n' +
                    'A. Breakfast\n' +
                    'B. Lunch\n' +
                    'C. Dinner\n' +
                    'D. Specials\n\n' +
                    '💡 _Reply with *SETTIME* to configure daily reminders, or *HELP* for options._'
                );
                await updateState(employee.id, { state: BotState.MENU_SENT });
            }
            return;
        }


        switch (state.state) {
            case BotState.TIMESET_MEAL_SELECTION:
                const prevMealKey = pollKeyCache.get(employee.id);
                if (prevMealKey) {
                    try {
                        await whatsappSocket.sendMessage(from, { delete: prevMealKey });
                    } catch (e) {
                        console.warn('Failed to delete previous meal poll:', e);
                    }
                }

                if (firstLetter === 'A' || cleanText === 'lunch') {
                    await whatsappSocket.sendMessage(from, { text: 'Select Lunch Reminder Time:\n\nA. 05:30 PM\nB. 08:00 PM\nC. 09:30 PM\nD. Custom time' });
                    await updateState(employee.id, { state: BotState.TIMESET_LUNCH_POLL });
                } else if (firstLetter === 'B' || cleanText === 'dinner') {
                    await whatsappSocket.sendMessage(from, { text: 'Select Dinner Reminder Time:\n\nA. 10:00 AM\nB. 12:30 PM\nC. 03:30 PM\nD. Custom time' });
                    await updateState(employee.id, { state: BotState.TIMESET_DINNER_POLL });
                } else if (firstLetter === 'C' || ['off', 'turnoff', 'stop', 'all'].includes(cleanText)) {
                    const statusMsg = `Which reminder would you like to turn off?\n\n` +
                        `Current Status:\n` +
                        `• Lunch: ${formatTimeDisplay(employee.lunchReminderTime)}\n` +
                        `• Dinner: ${formatTimeDisplay(employee.dinnerReminderTime)}\n\n` +
                        `A. Turn off Lunch reminder\n` +
                        `B. Turn off Dinner reminder\n` +
                        `C. Turn off All reminders`;
                    await whatsappSocket.sendMessage(from, { text: statusMsg });
                    await updateState(employee.id, { state: BotState.TURNOFF_REMINDER_SELECTION });
                } else {
                    await whatsappSocket.sendMessage(from, { text: 'Please select A for Lunch, B for Dinner, or C to turn off reminders.' });
                }
                break;

            case BotState.TIMESET_LUNCH_POLL:
                const prevLunchKey = pollKeyCache.get(employee.id);
                if (prevLunchKey) {
                    try {
                        await whatsappSocket.sendMessage(from, { delete: prevLunchKey });
                    } catch (e) {
                        console.warn('Failed to delete previous lunch poll:', e);
                    }
                }

                if (firstLetter === 'A') {
                    await prisma.employee.update({ where: { id: employee.id }, data: { lunchReminderTime: '17:30' } });
                    await reply('✅ Lunch reminder set for 05:30 PM.');
                    await resetState(employee.id);
                } else if (firstLetter === 'B') {
                    await prisma.employee.update({ where: { id: employee.id }, data: { lunchReminderTime: '20:00' } });
                    await reply('✅ Lunch reminder set for 08:00 PM.');
                    await resetState(employee.id);
                } else if (firstLetter === 'C') {
                    await prisma.employee.update({ where: { id: employee.id }, data: { lunchReminderTime: '21:30' } });
                    await reply('✅ Lunch reminder set for 09:30 PM.');
                    await resetState(employee.id);
                } else if (firstLetter === 'D' || cleanText === 'custom' || cleanText === 'customtime') {
                    await reply('Please enter your custom time in HH:MM AM/PM format (e.g., 06:45 PM). Must be before 10:00 PM.');
                    await updateState(employee.id, { state: BotState.TIMESET_CUSTOM_LUNCH_TIME });
                } else {
                    await whatsappSocket.sendMessage(from, { text: 'Invalid option. Please reply with A, B, C, or D.' });
                }
                break;

            case BotState.TIMESET_DINNER_POLL:
                const prevDinnerKey = pollKeyCache.get(employee.id);
                if (prevDinnerKey) {
                    try {
                        await whatsappSocket.sendMessage(from, { delete: prevDinnerKey });
                    } catch (e) {
                        console.warn('Failed to delete previous dinner poll:', e);
                    }
                }

                if (firstLetter === 'A') {
                    await prisma.employee.update({ where: { id: employee.id }, data: { dinnerReminderTime: '10:00' } });
                    await reply('✅ Dinner reminder set for 10:00 AM.');
                    await resetState(employee.id);
                } else if (firstLetter === 'B') {
                    await prisma.employee.update({ where: { id: employee.id }, data: { dinnerReminderTime: '12:30' } });
                    await reply('✅ Dinner reminder set for 12:30 PM.');
                    await resetState(employee.id);
                } else if (firstLetter === 'C') {
                    await prisma.employee.update({ where: { id: employee.id }, data: { dinnerReminderTime: '15:30' } });
                    await reply('✅ Dinner reminder set for 03:30 PM.');
                    await resetState(employee.id);
                } else if (firstLetter === 'D' || cleanText === 'custom' || cleanText === 'customtime') {
                    await reply('Please enter your custom time in HH:MM AM/PM format (e.g., 02:15 PM). Must be before 05:00 PM.');
                    await updateState(employee.id, { state: BotState.TIMESET_CUSTOM_DINNER_TIME });
                } else {
                    await whatsappSocket.sendMessage(from, { text: 'Invalid option. Please reply with A, B, C, or D.' });
                }
                break;

            case BotState.TIMESET_CUSTOM_LUNCH_TIME:
            case BotState.TIMESET_CUSTOM_DINNER_TIME:
                const timeMatch = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
                if (!timeMatch) {
                    await reply('Invalid format. Please use HH:MM AM/PM format (e.g., 06:45 PM).');
                    break;
                }
                let h = parseInt(timeMatch[1]);
                const m = parseInt(timeMatch[2]);
                const period = timeMatch[3].toUpperCase();

                if (h > 12 || h < 1 || m > 59 || m < 0) {
                    await reply('Invalid time. Please use valid HH:MM AM/PM format.');
                    break;
                }

                let h24 = h;
                if (period === 'PM' && h !== 12) h24 += 12;
                if (period === 'AM' && h === 12) h24 = 0;

                const timeStr = `${h24.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;

                if (state.state === BotState.TIMESET_CUSTOM_LUNCH_TIME) {
                    if (h24 >= 22) {
                        await reply('Time must be before 10:00 PM. Please try again.');
                        break;
                    }
                    await prisma.employee.update({ where: { id: employee.id }, data: { lunchReminderTime: timeStr } });
                    await reply(`✅ Custom lunch reminder set for ${timeMatch[0].toUpperCase()}.`);
                } else {
                    if (h24 >= 17) {
                        await reply('Time must be before 05:00 PM. Please try again.');
                        break;
                    }
                    await prisma.employee.update({ where: { id: employee.id }, data: { dinnerReminderTime: timeStr } });
                    await reply(`✅ Custom dinner reminder set for ${timeMatch[0].toUpperCase()}.`);
                }
                await resetState(employee.id);
                break;

            case BotState.TURNOFF_REMINDER_SELECTION:
                if (firstLetter === 'A' || cleanText === 'lunch') {
                    await prisma.employee.update({
                        where: { id: employee.id },
                        data: { lunchReminderTime: null }
                    });
                    await reply('🛑 Your daily *Lunch reminder* has been turned off.\n\nReply with *SETTIME* anytime to configure it again.');
                    await resetState(employee.id);
                } else if (firstLetter === 'B' || cleanText === 'dinner') {
                    await prisma.employee.update({
                        where: { id: employee.id },
                        data: { dinnerReminderTime: null }
                    });
                    await reply('🛑 Your daily *Dinner reminder* has been turned off.\n\nReply with *SETTIME* anytime to configure it again.');
                    await resetState(employee.id);
                } else if (firstLetter === 'C' || cleanText === 'all') {
                    await prisma.employee.update({
                        where: { id: employee.id },
                        data: { lunchReminderTime: null, dinnerReminderTime: null }
                    });
                    await reply('🛑 All daily reminders (*Lunch & Dinner*) have been turned off.\n\nReply with *SETTIME* anytime to configure them again.');
                    await resetState(employee.id);
                } else {
                    await whatsappSocket.sendMessage(from, { text: 'Invalid option. Please reply with A for Lunch, B for Dinner, or C for All reminders.' });
                }
                break;

            case BotState.IDLE:
                await reply(
                    '👋 *Welcome to DineEase Bot!*\n\n' +
                    'Reply with *HI* or *MENU* to begin ordering, *SETTIME* to configure daily meal reminders, or *HELP* for options.'
                );
                break;

            case BotState.AWAITING_USERNAME:
                await prisma.employee.update({
                    where: { id: employee.id },
                    data: { dineEaseUsername: raw }
                });
                await reply('Great! Now please enter your DineEase *Password*:');
                await updateState(employee.id, { state: BotState.AWAITING_PASSWORD });
                break;

            case BotState.AWAITING_PASSWORD:
                const enteredPassword = raw;
                const username = employee.dineEaseUsername;

                if (!username) {
                    await reply('⚠️ Employee ID not found. Please reply with *HI* to enter your Employee ID first.');
                    await resetState(employee.id);
                    break;
                }

                await reply('⏳ Verifying your credentials with DineEase, please wait a moment...');

                const verifyResult = await verifyAndSaveSession(employee.id, username, enteredPassword);

                if (!verifyResult.success) {
                    const isCredError = verifyResult.error?.includes('Invalid credentials');
                    if (isCredError) {
                        await reply(
                            '❌ *Login Failed!*\n\n' +
                            'The Employee ID or password you entered is incorrect on DineEase.\n\n' +
                            'Please enter your DineEase *Password* again to retry (or reply with *HI* to re-enter your Employee ID):'
                        );
                    } else {
                        await reply(
                            '❌ *DineEase Connection Error!*\n\n' +
                            `${verifyResult.error || 'Unable to connect to the DineEase portal.'}\n\n` +
                            'Please check your server logs or try again shortly.'
                        );
                    }
                    break;
                }

                // Credentials verified successfully - save password and show menu
                await prisma.employee.update({
                    where: { id: employee.id },
                    data: { dineEasePassword: enteredPassword }
                });

                await reply(
                    '✅ *Login verified successfully!*\n' +
                    '(Note: You may delete your password message for security if you wish).\n\n' +
                    'Please choose your meal:\n\n' +
                    'A. Breakfast\n' +
                    'B. Lunch\n' +
                    'C. Dinner\n' +
                    'D. Specials'
                );

                await updateState(employee.id, { state: BotState.MENU_SENT });
                break;

            case BotState.MENU_SENT:
                const mealMap: { [key: string]: string } = {
                    'A': 'Breakfast',
                    'B': 'Lunch',
                    'C': 'Dinner',
                    'D': 'Specials',
                    'BREAKFAST': 'Breakfast',
                    'LUNCH': 'Lunch',
                    'DINNER': 'Dinner',
                    'SPECIALS': 'Specials',
                    'SPECIAL': 'Specials'
                };
                const selectedMeal = mealMap[firstLetter] || mealMap[cleanText.toUpperCase()];

                if (selectedMeal) {
                    await reply(`Searching DineEase menu for ${selectedMeal}...\nPlease wait a moment.`);

                    await updateState(employee.id, { state: BotState.MEAL_SELECTED, selectedMeal });

                    let foodOptions: any[] = [];
                    let bookingInfo: any = null;

                    if (selectedMeal === 'Lunch') {
                        const [foodResult, specials] = await Promise.all([
                            scrapeAvailableFood(employee, selectedMeal),
                            scrapeSpecials(employee)
                        ]);
                        foodOptions = foodResult.foodOptions;
                        bookingInfo = foodResult.bookingInfo;

                        if (specials && specials.length > 0) {
                            pendingSpecialsCache.set(employee.id, specials);
                        } else {
                            pendingSpecialsCache.delete(employee.id);
                        }
                    } else {
                        const res = await scrapeAvailableFood(employee, selectedMeal);
                        foodOptions = res.foodOptions;
                        bookingInfo = res.bookingInfo;
                        pendingSpecialsCache.delete(employee.id);
                    }

                    if (!foodOptions || foodOptions.length === 0) {
                        await reply(`Sorry, no food options found for ${selectedMeal}.`);
                        await resetState(employee.id);
                        return;
                    }

                    pendingOptionsCache.set(employee.id, foodOptions);
                    if (bookingInfo) bookingInfoCache.set(employee.id, bookingInfo);
                    else bookingInfoCache.delete(employee.id);

                    let headerText = `🍛 ${selectedMeal} Options`;
                    if (bookingInfo?.pickUpDate) {
                        headerText = `🍛 ${selectedMeal} for ${bookingInfo.pickUpDate}`;
                        if (bookingInfo.cutoffTime) headerText += `\n(Order before ${bookingInfo.cutoffTime})`;
                        if (bookingInfo.timeLeft) headerText += `\n⏳ Time left: ${bookingInfo.timeLeft}`;
                    }

                    let optionsText = `${headerText}\n\n`;
                    foodOptions.forEach((food: any, idx: number) => {
                        const letter = String.fromCharCode(65 + idx);
                        optionsText += `${letter}. *${food.name}* - ${food.price}\n   _${food.desc}_\n\n`;
                    });

                    await reply(optionsText);
                    await updateState(employee.id, { state: BotState.FOOD_SELECTION_PENDING });
                } else {
                    await reply('Invalid choice. Please reply with A, B, C, or D (or Breakfast, Lunch, Dinner).');
                }
                break;

            case BotState.FOOD_SELECTION_PENDING:
                const isSingleLetter = cleanText.length === 1 && cleanText >= 'a' && cleanText <= 'z';
                const isDigit = /^[1-9]\d*$/.test(cleanText);

                if (isSingleLetter || isDigit) {
                    const options = pendingOptionsCache.get(employee.id);
                    if (!options || options.length === 0) {
                        await reply('Session expired. Please start over by sending "HI".');
                        await resetState(employee.id);
                        return;
                    }

                    const selectedIdx = isSingleLetter
                        ? cleanText.charCodeAt(0) - 97
                        : parseInt(cleanText, 10) - 1;

                    if (selectedIdx < 0 || selectedIdx >= options.length) {
                        await reply(`Invalid choice. Please reply with a letter between A and ${String.fromCharCode(64 + options.length)}.`);
                        return;
                    }

                    const selectedFood = options[selectedIdx];
                    const foodPrice = parseFloat(selectedFood.price.replace(/[^0-9.]/g, '')) || 0;

                    await reply(`Adding *${selectedFood.name}* to the plate... Please wait.`);

                    await updateState(employee.id, { selectedFood: selectedFood.name, cartTotal: foodPrice });

                    const result = await addToPlateAndVerify(employee, {
                        ...state,
                        selectedFood: selectedFood.name,
                        selectedFoodAddLink: selectedFood.addLink
                    });

                    if (!result.success) {
                        await reply(`Failed to add ${selectedFood.name} to plate: ${result.error}\n\nPlease try again later.`);
                        await resetState(employee.id);
                        return;
                    }

                    if (state.selectedMeal === 'Lunch') {
                        const specials = pendingSpecialsCache.get(employee.id) || [];
                        if (specials.length > 0) {
                            selectedLunchCache.set(employee.id, selectedFood);
                            await updateState(employee.id, { state: BotState.SPECIAL_SELECTION_PENDING });

                            let msg = `✅ Added: *${selectedFood.name}*\n\n` +
                                      `⭐ Would you like to add a Special to your lunch?\n\n`;
                            specials.forEach((item: any, idx: number) => {
                                const letter = String.fromCharCode(65 + idx);
                                msg += `${letter}. *${item.name}* - ${item.price}\n`;
                            });
                            msg += `\nReply with the letter (A, B, C...) to add, or reply *N* / *SKIP* for lunch directly book it.`;
                            await reply(msg);
                            return;
                        } else {
                            // No specials available today - directly book lunch per user instructions!
                            await reply('Finalizing your lunch order... Please wait.');
                            try {
                                const orderResult = await processFinalOrder(employee, {
                                    ...state,
                                    selectedFood: selectedFood.name,
                                    cartTotal: foodPrice
                                });
                                if (orderResult.success) {
                                    let confirmationMsg = `✅ Order Confirmed!\n\n`;
                                    if (orderResult.orderDetails && Object.keys(orderResult.orderDetails).length > 0) {
                                        for (const [key, val] of Object.entries(orderResult.orderDetails)) {
                                            confirmationMsg += `*${key}*: ${val}\n`;
                                        }
                                    } else {
                                        confirmationMsg += `*Reference ID*: ${orderResult.referenceId}\n`;
                                    }
                                    const info = bookingInfoCache.get(employee.id);
                                    const dateDisplay = info?.pickUpDate ? `on ${info.pickUpDate}` : "for tomorrow";
                                    confirmationMsg += `\nYour lunch has been booked ${dateDisplay}.`;
                                    await reply(confirmationMsg.trim());
                                } else if ((orderResult as any).isAlreadyBooked) {
                                    await reply(`ℹ️ *Booking Already Exists*\n\n${orderResult.error}\n\nReply with *HI* to order a different meal or manage reminders.`);
                                } else {
                                    await reply(`❌ Order Failed.\nReason: ${orderResult.error || 'DineEase was unable to process the order'}\n\nPlease try again by replying with "HI".`);
                                }
                            } catch (orderErr: any) {
                                console.error('Final order execution error:', orderErr);
                                await reply(`❌ Order Failed.\nReason: ${orderErr?.message || 'Error communicating with DineEase'}\n\nPlease try again by replying with "HI".`);
                            }
                            selectedLunchCache.delete(employee.id);
                            pendingSpecialsCache.delete(employee.id);
                            bookingInfoCache.delete(employee.id);
                            await resetState(employee.id);
                            return;
                        }
                    }

                    await updateState(employee.id, { state: BotState.FIRST_CONFIRMATION_PENDING });

                    const info = bookingInfoCache.get(employee.id);
                    const dateDisplay = info?.pickUpDate ? info.pickUpDate : "Tomorrow";

                    const reviewMsg = `⚠️ REVIEW YOUR ORDER\n\nDate: ${dateDisplay}\nMeal: ${state.selectedMeal}\nFood: ${selectedFood.name}\nQuantity: 1\nTotal: ${selectedFood.price}\n\nAre you sure you want to proceed?\n\nReply:\nP - PROCEED\nor\nC - CANCEL`;
                    await reply(reviewMsg);
                } else {
                    await reply('Please reply with a single letter (e.g., A, B, C) corresponding to your food choice.');
                }
                break;

            case BotState.SPECIAL_SELECTION_PENDING:
                const isSkip = firstLetter === 'N' || ['skip', 'no', 'none', 'lunch', 'lunchonly', 'skipit', 'direct', 'book'].includes(cleanText);

                if (isSkip) {
                    await reply('Finalizing your lunch order... Please wait.');
                    try {
                        const orderResult = await processFinalOrder(employee, state);
                        if (orderResult.success) {
                            let confirmationMsg = `✅ Order Confirmed!\n\n`;
                            if (orderResult.orderDetails && Object.keys(orderResult.orderDetails).length > 0) {
                                for (const [key, val] of Object.entries(orderResult.orderDetails)) {
                                    confirmationMsg += `*${key}*: ${val}\n`;
                                }
                            } else {
                                confirmationMsg += `*Reference ID*: ${orderResult.referenceId}\n`;
                            }
                            const info = bookingInfoCache.get(employee.id);
                            const dateDisplay = info?.pickUpDate ? `on ${info.pickUpDate}` : "for tomorrow";
                            confirmationMsg += `\nYour lunch has been booked ${dateDisplay}.`;
                            await reply(confirmationMsg.trim());
                        } else if ((orderResult as any).isAlreadyBooked) {
                            await reply(`ℹ️ *Booking Already Exists*\n\n${orderResult.error}\n\nReply with *HI* to order a different meal or manage reminders.`);
                        } else {
                            await reply(`❌ Order Failed.\nReason: ${orderResult.error || 'DineEase was unable to process the order'}\n\nPlease try again by replying with "HI".`);
                        }
                    } catch (orderErr: any) {
                        console.error('Final order execution error:', orderErr);
                        await reply(`❌ Order Failed.\nReason: ${orderErr?.message || 'Error communicating with DineEase'}\n\nPlease try again by replying with "HI".`);
                    }
                    selectedLunchCache.delete(employee.id);
                    pendingSpecialsCache.delete(employee.id);
                    bookingInfoCache.delete(employee.id);
                    await resetState(employee.id);
                    return;
                }

                if (cleanText === 'c' || cleanText === 'cancel' || cleanText === 'stop') {
                    await closeUserPage(employee.id);
                    await reply('Order cancelled. Reply with "HI" to start again.');
                    selectedLunchCache.delete(employee.id);
                    pendingSpecialsCache.delete(employee.id);
                    bookingInfoCache.delete(employee.id);
                    await resetState(employee.id);
                    return;
                }

                const isSpecialLetter = cleanText.length === 1 && cleanText >= 'a' && cleanText <= 'z';
                const isSpecialDigit = /^[1-9]\d*$/.test(cleanText);

                if (isSpecialLetter || isSpecialDigit) {
                    const specials = pendingSpecialsCache.get(employee.id);
                    if (!specials || specials.length === 0) {
                        await reply('Specials session expired. Please start over by sending "HI".');
                        await resetState(employee.id);
                        return;
                    }

                    const selectedIdx = isSpecialLetter
                        ? cleanText.charCodeAt(0) - 97
                        : parseInt(cleanText, 10) - 1;

                    if (selectedIdx < 0 || selectedIdx >= specials.length) {
                        await reply(`Invalid choice. Please reply with a letter between A and ${String.fromCharCode(64 + specials.length)}, or reply N to skip.`);
                        return;
                    }

                    const selectedSpecial = specials[selectedIdx];
                    await reply(`Adding *${selectedSpecial.name}* to your plate... Please wait.`);

                    const specialResult = await addSpecialToPlateAndVerify(employee, selectedSpecial);
                    if (!specialResult.success) {
                        await reply(`⚠️ Could not add ${selectedSpecial.name} to plate: ${specialResult.error}\n\nPlease try again or reply N to skip.`);
                        return;
                    }

                    const lunchDish = selectedLunchCache.get(employee.id) || { name: state.selectedFood || 'Lunch', price: '₹0' };
                    const lunchPrice = parseFloat(lunchDish.price?.replace(/[^0-9.]/g, '') || '0') || 0;
                    const specialPrice = parseFloat(selectedSpecial.price?.replace(/[^0-9.]/g, '') || '0') || 0;
                    const combinedTotal = lunchPrice + specialPrice;

                    const combinedFoodName = `${lunchDish.name} + ${selectedSpecial.name}`;

                    await updateState(employee.id, {
                        state: BotState.FIRST_CONFIRMATION_PENDING,
                        selectedFood: combinedFoodName,
                        cartTotal: combinedTotal
                    });

                    const info = bookingInfoCache.get(employee.id);
                    const dateDisplay = info?.pickUpDate ? info.pickUpDate : "Tomorrow";

                    const reviewMsg = `⚠️ REVIEW YOUR COMBO ORDER\n\n` +
                        `Date: ${dateDisplay}\n` +
                        `• Lunch: ${lunchDish.name} (${lunchDish.price || '₹0'})\n` +
                        `• Special: ${selectedSpecial.name} (${selectedSpecial.price})\n` +
                        `Total: ₹${combinedTotal}\n\n` +
                        `Are you sure you want to proceed?\n\n` +
                        `Reply:\n` +
                        `P - PROCEED\nor\n` +
                        `C - CANCEL`;
                    await reply(reviewMsg);
                } else {
                    await reply('Please reply with the letter corresponding to your Special, or reply *N* / *SKIP* for lunch directly book it.');
                }
                break;

            case BotState.FIRST_CONFIRMATION_PENDING:
                if (firstLetter === 'P' || cleanText === 'proceed' || cleanText === 'yes' || cleanText === 'confirm') {
                    await reply('Finalizing your order... Please wait.');

                    try {
                        const result = await processFinalOrder(employee, state);

                        if (result.success) {
                            let confirmationMsg = `✅ Order Confirmed!\n\n`;
                            if (result.orderDetails && Object.keys(result.orderDetails).length > 0) {
                                for (const [key, val] of Object.entries(result.orderDetails)) {
                                    confirmationMsg += `*${key}*: ${val}\n`;
                                }
                            } else {
                                confirmationMsg += `*Reference ID*: ${result.referenceId}\n`;
                                if (state.selectedFood) {
                                    confirmationMsg += `*Item*: ${state.selectedFood}\n`;
                                }
                                if (state.cartTotal !== null && state.cartTotal !== undefined) {
                                    confirmationMsg += `*Total*: ₹${state.cartTotal}\n`;
                                }
                            }
                            const info = bookingInfoCache.get(employee.id);
                            const dateDisplay = info?.pickUpDate ? `on ${info.pickUpDate}` : "for tomorrow";
                            confirmationMsg += `\nYour meal has been booked ${dateDisplay}.`;

                            await reply(confirmationMsg.trim());
                        } else if ((result as any).isAlreadyBooked) {
                            await reply(`ℹ️ *Booking Already Exists*\n\n${result.error}\n\nReply with *HI* to order a different meal or manage reminders.`);
                        } else {
                            await reply(`❌ Order Failed.\nReason: ${result.error || 'DineEase was unable to process the order'}\n\nPlease try again by replying with "HI".`);
                        }
                    } catch (orderErr: any) {
                        console.error('Final order execution error:', orderErr);
                        await reply(`❌ Order Failed.\nReason: ${orderErr?.message || 'Error communicating with DineEase'}\n\nPlease try again by replying with "HI".`);
                    }
                    selectedLunchCache.delete(employee.id);
                    pendingSpecialsCache.delete(employee.id);
                    bookingInfoCache.delete(employee.id);
                    await resetState(employee.id);
                } else if (firstLetter === 'C' || cleanText === 'cancel' || cleanText === 'no' || cleanText === 'stop') {
                    await closeUserPage(employee.id);
                    await reply('Order cancelled. Reply with "HI" to start again.');
                    selectedLunchCache.delete(employee.id);
                    pendingSpecialsCache.delete(employee.id);
                    bookingInfoCache.delete(employee.id);
                    await resetState(employee.id);
                } else {
                    await reply('Please reply with P to confirm your order, or C to cancel.');
                }
                break;

            default:
                await reply(
                    '👋 *Welcome to DineEase Bot!*\n\n' +
                    'Reply with *HI* or *MENU* to begin ordering, *SETTIME* to configure daily meal reminders, or *HELP* for options.'
                );
                if (employeeId) {
                    await resetState(employeeId);
                }
                break;
        }

    } catch (error: any) {
        console.error('Error handling message:', error);
        const reasonText = error?.message ? `\nReason: ${error.message}` : '';
        await reply(`⚠️ An unexpected error occurred.${reasonText}\n\nThe process has been stopped. Reply with *HI* to try again.`);
        if (employeeId) {
            try {
                await resetState(employeeId);
            } catch (resetErr) {
                console.error('Error resetting state on error:', resetErr);
            }
        }
    }
};
