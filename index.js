import fs from 'fs';
import Parser from 'rss-parser';
import { Expo } from 'expo-server-sdk';

// ===== CONFIGURATION - EDIT THESE =====
// Replace these with your actual RSS feeds and keywords
const RSS_FEEDS = [
    'https://weworkremotely.com/remote-jobs.rss',  // Test feed - keep this for now
    // 'https://another-company.com/jobs.rss',     // Add your feeds here, one per line
];

const KEYWORDS = [
    'python',
    'remote',
    'developer',
    'engineer'
];
// ======================================

// File to store already-seen job posts (so we don't notify twice)
const SEEN_FILE = 'seen.json';

// Load previously seen posts (or start empty)
let seenPosts = {};
if (fs.existsSync(SEEN_FILE)) {
    seenPosts = JSON.parse(fs.readFileSync(SEEN_FILE, 'utf-8'));
}

// Create Expo notification sender
let expo = new Expo();

// This is where we'll store push tokens from your phone
// We'll add your token here later
let pushTokens = [];

async function checkFeeds() {
    console.log(`[${new Date().toLocaleTimeString()}] Checking RSS feeds...`);
    let parser = new Parser();
    let newMatchingPosts = [];

    for (let feedUrl of RSS_FEEDS) {
        try {
            console.log(`  Checking: ${feedUrl}`);
            let feed = await parser.parseURL(feedUrl);
            
            // Check the 10 most recent posts
            for (let item of feed.items.slice(0, 10)) {
                let postId = item.link || item.guid || item.title;
                
                // Skip if we've already seen this post
                if (seenPosts[postId]) {
                    continue;
                }
                
                // Combine title and description for keyword checking
                let textToCheck = `${item.title || ''} ${item.contentSnippet || item.description || ''}`.toLowerCase();
                
                // Check if any keyword matches
                let matches = false;
                for (let keyword of KEYWORDS) {
                    if (textToCheck.includes(keyword.toLowerCase())) {
                        matches = true;
                        break;
                    }
                }
                
                if (matches) {
                    console.log(`    ✅ MATCH: ${item.title}`);
                    newMatchingPosts.push({
                        title: item.title.substring(0, 100),
                        body: (item.contentSnippet || item.description || 'New job posted').substring(0, 200),
                        link: item.link
                    });
                }
                
                // Mark as seen so we don't process it again
                seenPosts[postId] = true;
            }
        } catch (err) {
            console.log(`  ❌ ERROR with ${feedUrl}: ${err.message}`);
        }
    }
    
    // Save seen posts to file
    fs.writeFileSync(SEEN_FILE, JSON.stringify(seenPosts, null, 2));
    
    // Send notifications for new matching posts
    if (newMatchingPosts.length > 0) {
        console.log(`\n📱 Sending ${newMatchingPosts.length} notification(s)...`);
        await sendNotifications(newMatchingPosts);
    } else {
        console.log(`  No new matching posts found.`);
    }
    console.log('--- Done ---\n');
}

async function sendNotifications(posts) {
    if (pushTokens.length === 0) {
        console.log('  No push tokens registered. Notifications will be sent once you add your token.');
        return;
    }
    
    let messages = [];
    for (let token of pushTokens) {
        // Validate token
        if (!Expo.isExpoPushToken(token)) {
            console.log(`  Invalid token: ${token}`);
            continue;
        }
        
        for (let post of posts) {
            messages.push({
                to: token,
                sound: 'default',
                title: post.title,
                body: post.body,
                data: { url: post.link }
            });
        }
    }
    
    // Send in chunks (Expo's limit)
    let chunks = expo.chunkPushNotifications(messages);
    for (let chunk of chunks) {
        try {
            let receipts = await expo.sendPushNotificationsAsync(chunk);
            console.log(`  Sent ${chunk.length} notification(s)`);
        } catch (err) {
            console.error(`  Error sending: ${err}`);
        }
    }
}

// Run once immediately
checkFeeds();

// Then run every 15 minutes (900,000 milliseconds)
const CHECK_INTERVAL_MS = 15 * 60 * 1000;
setInterval(checkFeeds, CHECK_INTERVAL_MS);

// Simple web server to keep Render happy
import http from 'http';

const PORT = process.env.PORT || 10000;
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Job Watcher is running!');
});
server.listen(PORT, () => {
    console.log(`Web server running on port ${PORT}`);
});
