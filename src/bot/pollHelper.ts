import { decryptPollVote, proto, jidNormalizedUser } from '@whiskeysockets/baileys';
import crypto from 'crypto';

export const getDecryptedPollVote = (msg: proto.IWebMessageInfo, originalMsg: proto.IWebMessageInfo, botJid: string) => {
    try {
        const encPayload = msg.message?.pollUpdateMessage?.vote?.encPayload;
        const encIv = msg.message?.pollUpdateMessage?.vote?.encIv;
        if (!encPayload || !encIv) return null;

        const pollCreatorJid = jidNormalizedUser(botJid);
        const pollMsgId = originalMsg.key?.id!;
        const pollEncKey = originalMsg.message?.messageContextInfo?.messageSecret;
        if (!pollEncKey) {
            console.error('No messageSecret found in original poll message');
            return null;
        }
        
        let voterJid = msg.key?.participant || msg.key?.remoteJid!;
        voterJid = jidNormalizedUser(voterJid);

        const vote = decryptPollVote(
            { encPayload, encIv },
            { pollCreatorJid, pollMsgId, pollEncKey, voterJid }
        );
        
        return vote; // This is a proto.Message.PollVoteMessage
    } catch (e) {
        console.error('Failed to decrypt poll vote:', e);
        return null;
    }
};

export const getSelectedOptionName = (vote: proto.Message.IPollVoteMessage, pollOptions: string[]) => {
    if (!vote || !vote.selectedOptions || vote.selectedOptions.length === 0) return null;
    
    // We just take the first selected option since it's a single choice poll
    const selectedHash = Buffer.from(vote.selectedOptions[0]).toString('hex');
    
    for (const option of pollOptions) {
        const hash = crypto.createHash('sha256').update(option).digest('hex');
        if (hash === selectedHash) {
            return option;
        }
    }
    
    return null;
};
