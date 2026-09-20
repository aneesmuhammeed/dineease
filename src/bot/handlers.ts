import { getDecryptedPollVote, getSelectedOptionName } from './pollHelper';
import { proto } from '@whiskeysockets/baileys';
import { getOrCreateState, updateState, resetState, BotState } from './stateMachine';
import { scrapeAvailableFood, addToPlateAndVerify, processFinalOrder, closeUserPage } from '../automation/dineEase';  
import prisma from '../db/prisma';
import { whatsappSocket } from './client';

export const pendingOptionsCache = new Map<number, any[]>();
export const bookingInfoCache = new Map<number, any>();
export const pollKeyCache = new Map<number, any>();

export const handleIncomingMessage = async (msg: proto.IWebMessageInfo) => {
    const from = msg.key?.remoteJid;
    if (!from) return;
    
    const getBody = (message: any): string => {
        if (!message) return '';
        return message.conversation || 
               message.extendedTextMessage?.text || 
               message.ephemeralMessage?.message?.conversation ||
               message.ephemeralMessage?.message?.extendedTextMessage?.text || '';
    };
    
    const body = getBody(msg.message);
    
    console.log(`\n[DEBUG] Received message: "${body}" from: ${from}`);
    
    // Ignore groups, broadcasts, and empty messages
    if (from.endsWith('@g.us') || from === 'status@broadcast') return;
    if (!body && !msg.message?.pollUpdateMessage) return;

    const whatsappNumber = from.split('@')[0];
    let text = body.trim().toUpperCase();

    const reply = async (text: string) => {
        await whatsappSocket.sendMessage(from, { text });
    };

    
    let employeeId: number | null = null;
    try {
        const session = await getOrCreateState(whatsappNumber);
        if (!session) return;
        const { employee, state } = session;
        
        if (msg.message?.pollUpdateMessage) {
            const originalMsg = pollKeyCache.get(employee.id);
            if (originalMsg) {
                const botJid = whatsappSocket.user?.id || '';
                const vote = getDecryptedPollVote(msg, originalMsg, botJid);
                
                let selectedOption = null;
                if (vote) {
                    if (state.state === BotState.TIMESET_MEAL_SELECTION) {
                        selectedOption = getSelectedOptionName(vote, ['Lunch', 'Dinner']);
                    } else if (state.state === BotState.TIMESET_LUNCH_POLL) {
                        selectedOption = getSelectedOptionName(vote, ['05:30 PM', '08:00 PM', '09:30 PM', 'Custom time']);
                    } else if (state.state === BotState.TIMESET_DINNER_POLL) {
                        selectedOption = getSelectedOptionName(vote, ['10:00 AM', '12:30 PM', '03:30 PM', 'Custom time']);
                    }
                }
                
                if (selectedOption) {
                    if (selectedOption === 'Lunch') text = 'LUNCH';
                    if (selectedOption === 'Dinner') text = 'DINNER';
                    if (selectedOption === '05:30 PM' || selectedOption === '10:00 AM') text = 'A';
                    if (selectedOption === '08:00 PM' || selectedOption === '12:30 PM') text = 'B';
                    if (selectedOption === '09:30 PM' || selectedOption === '03:30 PM') text = 'C';
                    if (selectedOption === 'Custom time') text = 'D';
                } else {
                    return; // Ignore empty/invalid votes
                }
            } else {
                return;
            }
        }

        employeeId = employee.id;

        
        if (text === 'TIMESET') {
            await closeUserPage(employee.id);
            await resetState(employee.id);
            const sentMsg = await whatsappSocket.sendMessage(from, { poll: { name: 'Which meal reminder would you like to set?', values: ['Lunch', 'Dinner'], selectableCount: 1 } });
            pollKeyCache.set(employee.id, sentMsg?.key);
            await updateState(employee.id, { state: BotState.TIMESET_MEAL_SELECTION });
            return;
        }

        if (text === 'RESET CREDENTIALS') {
            await closeUserPage(employee.id);
            await prisma.employee.update({
                where: { id: employee.id },
                data: { dineEaseUsername: null, dineEasePassword: null }
            });
            await reply('Your saved credentials have been erased.\n\nPlease reply with "HI" to start again.');
            await resetState(employee.id);
            return;
        }

        if (text === 'HI' || text === 'HELLO' || text === 'START') {
            await closeUserPage(employee.id);
            await resetState(employee.id);
            
            if (!employee.dineEaseUsername || !employee.dineEasePassword) {
                await reply('Welcome! To automate your DineEase orders, I need your DineEase login details.\n\nPlease enter your DineEase *Username*:');
                await updateState(employee.id, { state: BotState.AWAITING_USERNAME });
            } else {
                await reply('Please choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner');
                await updateState(employee.id, { state: BotState.MENU_SENT });
            }
            return;
        }

        switch (state.state) {
            case BotState.IDLE:
                await reply('I am the DineEase Bot. Reply with "HI" or "START" to begin your food order.');
                break;

            case BotState.AWAITING_USERNAME:
                await prisma.employee.update({
                    where: { id: employee.id },
                    data: { dineEaseUsername: body.trim() }
                });
                await reply('Great! Now please enter your DineEase *Password*:');
                await updateState(employee.id, { state: BotState.AWAITING_PASSWORD });
                break;

            case BotState.AWAITING_PASSWORD:
                await prisma.employee.update({
                    where: { id: employee.id },
                    data: { dineEasePassword: body.trim() }
                });
                await reply('Credentials saved successfully! (Note: Delete your password message for security if you wish).\n\nPlease choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner');
                
                await updateState(employee.id, { state: BotState.MENU_SENT });
                break;

            case BotState.MENU_SENT:
                if (['A', 'B', 'C'].includes(text)) {
                    const mealMap: { [key: string]: string } = { 'A': 'Breakfast', 'B': 'Lunch', 'C': 'Dinner' };
                    const selectedMeal = mealMap[text];
                    
                    await reply(`Searching DineEase menu for ${selectedMeal}...\nPlease wait a moment.`);
                    
                    await updateState(employee.id, { state: BotState.MEAL_SELECTED, selectedMeal });
                    
                    const { foodOptions, bookingInfo } = await scrapeAvailableFood(employee, selectedMeal);
                    
                    if (!foodOptions || foodOptions.length === 0) {
                        await reply(`Sorry, no food options found for ${selectedMeal}.`);
                        await resetState(employee.id);
                        return;
                    }

                    pendingOptionsCache.set(employee.id, foodOptions);
                    if (bookingInfo) bookingInfoCache.set(employee.id, bookingInfo);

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
                    await reply('Invalid choice. Please reply with A, B, or C.');
                }
                break;

            case BotState.FOOD_SELECTION_PENDING:
                if (text.length === 1 && text >= 'A' && text <= 'Z') {
                    const options = pendingOptionsCache.get(employee.id);
                    if (!options) {
                        await reply('Session expired. Please start over by sending "HI".');
                        await resetState(employee.id);
                        return;
                    }
                    
                    const selectedIdx = text.charCodeAt(0) - 65;
                    if (selectedIdx < 0 || selectedIdx >= options.length) {
                        await reply('Invalid choice. Please select a valid letter.');
                        return;
                    }
                    
                    const selectedFood = options[selectedIdx];
                    
                    await reply(`Adding *${selectedFood.name}* to the plate... Please wait.`);
                    
                    await updateState(employee.id, { selectedFood: selectedFood.name, cartTotal: parseFloat(selectedFood.price.replace(/[^0-9.]/g, '')) || 0 });

                    const result = await addToPlateAndVerify(employee, { ...state, selectedFood: selectedFood.name });
                    
                    if (!result.success) {
                        await reply(`Failed to add ${selectedFood.name} to plate: ${result.error}\n\nPlease try again later.`);
                        await resetState(employee.id);
                        return;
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

            case BotState.FIRST_CONFIRMATION_PENDING:
                if (text === 'P' || text === 'PROCEED') {
                    await reply('Finalizing your order... Please wait.');
                    
                    const result = await processFinalOrder(employee, state);
                    
                    if (result.success) {
                        let confirmationMsg = `✅ Order Confirmed!\n\n`;
                        if (result.orderDetails && Object.keys(result.orderDetails).length > 0) {
                            for (const [key, val] of Object.entries(result.orderDetails)) {
                                confirmationMsg += `*${key}*: ${val}\n`;
                            }
                        } else {
                            confirmationMsg += `*Reference ID*: ${result.referenceId}\n`;
                        }
                        const info = bookingInfoCache.get(employee.id);
                        const dateDisplay = info?.pickUpDate ? `on ${info.pickUpDate}` : "for tomorrow";
                        confirmationMsg += `\nYour meal has been booked ${dateDisplay}.`;
                        
                        await reply(confirmationMsg.trim());
                    } else {
                        await reply(`❌ Order Failed.\nReason: ${result.error}\n\nPlease try again later.`);
                    }
                    await resetState(employee.id);
                } else if (text === 'C' || text === 'CANCEL') {
                    await closeUserPage(employee.id);
                    await reply('Order cancelled. Reply with "HI" to start again.');
                    await resetState(employee.id);
                } else {
                    await reply('Please reply with P to confirm your order, or C to cancel.');
                }
                break;

            default:
                break;
        }
    } catch (error) {
        console.error('Error handling message:', error);
        await reply('⚠️ An unexpected error occurred. The process has been stopped.');
        if (employeeId) {
            await resetState(employeeId);
        }
    }
};
