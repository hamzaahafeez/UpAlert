import fetch from "node-fetch";
import cheerio from "cheerio";
import admin from "firebase-admin";
import fs from "fs";

// ?? Load Firebase service account
const serviceAccount = JSON.parse(
    fs.readFileSync("serviceAccountKey.json", "utf8")
);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
});

// ?? Your device token from Firebase app
const deviceToken = process.env.FCM_DEVICE_TOKEN;

// ?? Memory cache for already-seen jobs (so we don’t spam)
const seenJobsFile = "seen.json";
let seenJobs = [];
if (fs.existsSync(seenJobsFile)) {
    seenJobs = JSON.parse(fs.readFileSync(seenJobsFile));
}

// ?? Function to scrape Upwork jobs
async function scrapeJobs(keyword) {
    const url = `https://www.upwork.com/nx/jobs/search/?q=${encodeURIComponent(
        keyword
    )}`;

    console.log("Fetching:", url);

    const response = await fetch(url, {
        headers: {
            "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36",
        },
    });

    const body = await response.text();
    const $ = cheerio.load(body);

    const jobs = [];

    $("section.up-card-section").each((i, el) => {
        const title = $(el).find("h4 a").text().trim();
        const link =
            "https://www.upwork.com" + $(el).find("h4 a").attr("href")?.trim();
        const description = $(el).find("span[data-test='job-description-text']").text().trim();
        const budget = $(el).find("strong").first().text().trim();

        if (title && link) {
            jobs.push({ title, link, description, budget });
        }
    });

    return jobs;
}

// ?? Function to send notification
async function sendNotification(job) {
    const message = {
        notification: {
            title: `New Job: ${job.title}`,
            body: `${job.budget || "Budget N/A"} - ${job.description.substring(0, 60)}...`,
        },
        data: {
            link: job.link,
        },
        token: deviceToken,
    };

    try {
        const response = await admin.messaging().send(message);
        console.log("? Notification sent:", response);
    } catch (err) {
        console.error("? Error sending notification:", err);
    }
}

// ?? Main workflow
async function checkJobs() {
    const keyword = "Dynamics CRM"; // ?? Change this to your skill
    const jobs = await scrapeJobs(keyword);

    for (const job of jobs) {
        if (!seenJobs.includes(job.link)) {
            console.log("?? New Job:", job.title, job.link);
            await sendNotification(job);
            seenJobs.push(job.link);
        }
    }

    // Save seen jobs
    fs.writeFileSync(seenJobsFile, JSON.stringify(seenJobs, null, 2));
}

checkJobs();
