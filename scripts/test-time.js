function calculateTimeLeft(cutoffTimeStr) {
    if (!cutoffTimeStr) return null;
    
    // Parse "10 PM", "8:30 PM", "10:00 AM", etc.
    const match = cutoffTimeStr.match(/(\d+)(?::(\d+))?\s*(AM|PM)/i);
    if (!match) return null;
    
    let hours = parseInt(match[1]);
    const minutes = parseInt(match[2]) || 0;
    const period = match[3].toUpperCase();
    
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    
    const now = new Date();
    
    // Assume cutoff is today
    const cutoffDate = new Date(now);
    cutoffDate.setHours(hours, minutes, 0, 0);
    
    // If the cutoff has already passed today, assume it's for tomorrow? 
    // Or maybe it's just expired. Let's see what the diff is.
    const diff = cutoffDate.getTime() - now.getTime();
    
    if (diff <= 0) {
        return "Expired";
    }
    
    const h = Math.floor(diff / (1000 * 60 * 60));
    const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const s = Math.floor((diff % (1000 * 60)) / 1000);
    
    return `${h}h ${m}m ${s}s`;
}

console.log("10 PM:", calculateTimeLeft("10 PM"));
console.log("8:30 PM:", calculateTimeLeft("8:30 PM"));
