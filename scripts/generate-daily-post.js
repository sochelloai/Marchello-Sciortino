const fs = require('fs');
const path = require('path');
const https = require('https');

// Automated daily post generator — Strictly powered by Google Gemini API (re-roll Dec 15, 2026)
const rawApiKey = (process.env.GEMINI_API_KEY || '').trim();
const GEMINI_API_KEY = rawApiKey.replace(/^["']|["']$/g, '').trim();

if (!GEMINI_API_KEY && require.main === module) {
    console.error("CRITICAL ERROR: GEMINI_API_KEY is not defined in the environment.");
    console.error("-> Ensure the repository secret GEMINI_API_KEY is configured in GitHub Settings -> Secrets and variables -> Actions with a permanent Google AI Studio key (starts with 'AIza').");
    process.exit(1);
}

if (GEMINI_API_KEY.startsWith('ya29.')) {
    console.warn("WARNING: GEMINI_API_KEY starts with 'ya29.' (a short-lived OAuth2 access token that expires after ~1 hour). Use a permanent Google AI Studio API key ('AIza...') in GitHub Secrets for unattended daily runs.");
}

// Extract appropriate authentication headers for Google Generative Language API
function getGoogleAuthHeaders(key) {
    if (!key) return {};
    const sanitized = key.trim().replace(/^["']|["']$/g, '');
    if (sanitized.toLowerCase().startsWith('bearer ')) {
        return { 'Authorization': sanitized };
    }
    if (sanitized.startsWith('ya29.')) {
        return { 'Authorization': `Bearer ${sanitized}` };
    }
    return {
        'x-goog-api-key': sanitized
    };
}

// Define monthly themes and instructions
const MONTHLY_THEMES = {
    0: "January — New Beginnings (focus on vision, fresh starts, discipline, goal-setting, and rebuilding)",
    1: "February — Love, Service & Purpose (focus on relationships, loving people well, service, compassion, and leadership)",
    2: "March — Growth & Renewal (focus on spring, renewed thinking, breaking old patterns, courage, and creativity)",
    3: "April — Faith, Reflection & Resurrection (focus on hope after hardship, new life, restoration, and believing again)",
    4: "May — Strength, Family & Legacy (focus on family lessons, honoring sacrifice, leadership, and gratitude)",
    5: "June — Courage, Midyear Reflection & Momentum (focus on summer energy, consistency, Father's Day, and staying consistent)",
    6: "July — Freedom & Responsibility (focus on personal freedom, discipline, spiritual freedom, and Independence Day)",
    7: "August — Preparation & Back-to-School Mindset (focus on learning, growth, discipline, mentorship, and preparation)",
    8: "September — Work, Calling & Resilience (focus on Labor Day, service, purpose, consistency, and overcoming burnout)",
    9: "October — Courage & Awareness (focus on facing fear, disability awareness, mental strength, and faith under pressure)",
    10: "November — Gratitude & Reflection (focus on Thanksgiving, family, faithfulness, and seeing blessings inside hardship)",
    11: "December — Hope, Giving & Vision (focus on Christmastime, generosity, miracles, and closing the year strong)"
};

// Define monthly art styles and visual themes for image generation
const MONTHLY_ART_STYLES = {
    0: { // January
        name: "January — New Beginnings & Fresh Start (New Year's theme)",
        colorPalette: "cool crisp blues, silver metallic, frosty whites, subtle platinum gradients, with a single warm golden spark of dawn",
        mood: "optimistic, clean, focused, reflecting fresh determination and clear vision",
        style: "Minimalist crisp geometry, icy textures, sharp crystal structures, generous negative space",
        geometry: "linear paths, crystalline polygons, clean sharp horizons",
        textures: "frosted glass, ice, platinum, brushed silver"
    },
    1: { // February
        name: "February — Love, Service & Connection (Valentine's theme)",
        colorPalette: "deep crimson, warm rose gold, soft burgundy gradients, glowing amber accents, rich dark plum background",
        mood: "warm, heart-centered, compassionate, highlighting connection and service",
        style: "Soft curves, fluid overlapping circular shapes, warm internal glows, translucent layering",
        geometry: "intertwined circles, infinity loops, soft rounded paths",
        textures: "polished rose quartz, translucent acrylic, warm glowing glass"
    },
    2: { // March
        name: "March — Growth, Renewal & Spring Equinox",
        colorPalette: "vibrant emerald green, fresh lime accents, warm gold highlights, deep forest green background, light spring yellow beams",
        mood: "courageous, creative, energetic, reflecting renewed thinking and breaking constraints",
        style: "Organic geometries, leaf-like folding planes, ascending spiral patterns, spring energy",
        geometry: "ascending spirals, organic curves, expanding hexagonal grids",
        textures: "polished jade, fresh dew-like glass, metallic gold leaf"
    },
    3: { // April
        name: "April — Faith, Resurrection & Restoration (Easter / Spring Bloom theme)",
        colorPalette: "radiant lavender, royal purple accents, soft pastel pinks, gold beams, clean sky blue gradients",
        mood: "spiritual, hopeful, restorative, reflecting new life and light after hardship",
        style: "Volumetric light shafts, ascending vertical elements, delicate glass-like floral geometry, radiant halo effects",
        geometry: "vertical lines, intersecting light rays, expanding circles",
        textures: "crystal prisms, opal, pearlescent surfaces, soft light diffusers"
    },
    4: { // May
        name: "May — Strength, Family & Legacy (Mother's Day & Memorial Day theme)",
        colorPalette: "earthy copper, rich bronze gradients, warm terracotta, soft cream, fresh mint green highlights",
        mood: "grounded, grateful, steady, honoring sacrifice and strong foundations",
        style: "Solid grounding forms, interlocking bands, concentric circles, structural integrity",
        geometry: "concentric rings, interlocking shapes, square bases",
        textures: "patinated bronze, polished copper, textured stone, matte ceramics"
    },
    5: { // June
        name: "June — Courage, Consistency & Father's Day (Summer Solstice theme)",
        colorPalette: "bright solar gold, vibrant saffron orange, deep cobalt blue base, fiery amber highlights",
        mood: "radiant, consistent, bold, representing midyear momentum and summer energy",
        style: "Expanding triangular vectors, sharp geometric arrows, high contrast shadows, solar rays",
        geometry: "triangles, expanding angles, radiating lines",
        textures: "gold leaf, polished brass, solar cells, light-guiding glass"
    },
    6: { // July
        name: "July — Freedom, Responsibility & Independence (Independence Day theme)",
        colorPalette: "deep navy background, rich crimson/ruby red accents, electric blue gradients, brilliant white-gold starbursts",
        mood: "liberated, dynamic, visionary, reflecting personal freedom and expanding horizons",
        style: "Bursting radial patterns, star-like intersecting points, dynamic expanding waves, soaring forms",
        geometry: "starbursts, radiating vectors, rising curves",
        textures: "shattered glass, glowing steel, electric wires, carbon fiber"
    },
    7: { // August
        name: "August — Preparation, Mentorship & Learning (Back-to-School theme)",
        colorPalette: "warm honey gold, copper, deep teal base, bright golden yellow accents",
        mood: "reflective, disciplined, eager, reflecting preparation and structured growth",
        style: "Isometric blocks, layered staircases, clean intersecting lines, crystalline architectural structures",
        geometry: "cubes, isometric grids, step structures, grid lines",
        textures: "frosted acrylic blocks, copper wire, polished wood grains, paper layers"
    },
    8: { // September
        name: "September — Work, Calling & Resilience (Labor Day & Harvest theme)",
        colorPalette: "deep amber, burnt orange, golden yellow, dark chocolate brown, warm brass accents",
        mood: "resilient, industrious, productive, reflecting autumn warmth and harvest calling",
        style: "Interlocking circular gears, leaf-like chevron patterns, warm harvest lighting, structured progress",
        geometry: "interlocking circles, gear teeth, chevrons, organic curves",
        textures: "brushed brass, amber, warm glass, wood veneer"
    },
    9: { // October
        name: "October — Courage, Awareness & Faith Under Pressure (Disability Awareness theme)",
        colorPalette: "midnight blue, rich pumpkin orange, violet gradients, warm flame-like gold highlights",
        mood: "fearless, focused, strong, highlighting disability awareness and facing fear",
        style: "High contrast chiaroscuro lighting, lantern-like glowing prisms, sharp protective triangles, inner light",
        geometry: "prisms, octahedrons, protective borders, single point perspectives",
        textures: "obsidian, glowing glass facets, burnished steel, dark quartz"
    },
    10: { // November
        name: "November — Gratitude & Thanksgiving",
        colorPalette: "warm mahogany, metallic gold, burnt copper, warm olive green, soft peach gradients",
        mood: "grateful, humble, peaceful, reflecting abounding warmth and cozy reflections",
        style: "Soft concentric ripples, overlapping organic shapes, warm cozy ambient lighting, full vessels",
        geometry: "concentric ripples, rounded vessels, horizontal flows",
        textures: "brushed copper, warm mahogany wood, polished amber, velvet-like surfaces"
    },
    11: { // December
        name: "December — Hope, Generosity & Miracles (Christmas theme)",
        colorPalette: "deep forest green, rich crimson red, shimmering gold rays, brilliant diamond white light",
        mood: "wonder, joy, hope, closing the year strong with faith and generous vision",
        style: "Starry focal points, crystalline snowflake geometry, glowing evergreen structures, festive light refractions",
        geometry: "stars, snowflake hexagons, vertical cones, intersecting light beams",
        textures: "glittering ice crystals, emerald glass, ruby enamel, polished gold"
    }
};

// Define dynamic holiday highlights by month to branch off seasonal accents
const HOLIDAY_HIGHLIGHTS = {
    0: [ // January: New Year, MLK Day
        { name: "New Year / Dawn of Possibility", highlight: "a solitary radiant dawn beam cutting through morning mist, glowing horizon line, crisp crystalline sparkles of renewal" },
        { name: "Martin Luther King Jr. Day / Purpose & Unity", highlight: "harmonious ascending concentric rings, pillars of quiet dignity, uplifting golden resonance lines" }
    ],
    1: [ // February: Valentine's, Presidents' Day
        { name: "Valentine's Season / Compassion & Heart", highlight: "subtle heart-resonance waveforms, warm rose-gold ambient halos, interlocking ribbons of warmth" },
        { name: "Presidents' Day / Enduring Leadership", highlight: "stately geometric arches, grounded marble-like facets, steady unwavering pillars of light" }
    ],
    2: [ // March: Spring Equinox, St. Patrick's
        { name: "St. Patrick's Season / Abundance & Heritage", highlight: "shimmering clover-green facets, luminous emerald crystal refraction, golden thread accents" },
        { name: "Spring Equinox / Awakening", highlight: "unfurling spiral fronds, blossoming geometric petals, dawn-gold rays piercing fertile deep green" }
    ],
    3: [ // April: Easter, Earth Day
        { name: "Easter & Resurrection / Light Victorious", highlight: "an empty radiant archway, transcendent golden sunburst breaking through soft lavender clouds, morning triumph" },
        { name: "Earth Day / Stewardship & Harmony", highlight: "spherical terrarium-like glass orb, interconnected ecological lines, vibrant leaf geometry" }
    ],
    4: [ // May: Mother's Day, Memorial Day
        { name: "Mother's Day / Unconditional Nurture", highlight: "gentle protective sheltering arches, soft blooming rose-gold petals, warm welcoming hearth glow" },
        { name: "Memorial Day / Honor & Sacrifice", highlight: "reverent solitary monolith, poignant beam of celestial light, deep crimson and bronze commemorative textures" }
    ],
    5: [ // June: Father's Day, Juneteenth, Summer Solstice
        { name: "Father's Day / Steady Foundation", highlight: "strong geometric cornerstone, towering oak-like angular pillars, reassuring warm amber foundation" },
        { name: "Juneteenth / Liberation & Jubilation", highlight: "broken geometric bonds bursting into golden sparks, soaring kinetic ribbons, unconstrained light vectors" },
        { name: "Summer Solstice / Maximum Vitality", highlight: "a blazing radiant solar crown, zenith light pouring down in brilliant golden shafts, energetic warmth" }
    ],
    6: [ // July: Independence Day
        { name: "Independence Day / Freedom & Vision", highlight: "bursting celebratory radial starbursts, soaring dynamic kinetic arcs, electric crimson and sapphire illumination" },
        { name: "Summer Expansion / Open Frontiers", highlight: "boundless open horizontal vistas, sweeping wind-like curvilinear ribbons, soaring perspective lines" }
    ],
    7: [ // August: Back to School, Harvest Eve
        { name: "Back-to-School Season / Wisdom & Growth", highlight: "ascending geometric staircases of light, illuminated isometric book-like leaves, inquisitive prisms" },
        { name: "Late Summer Warmth / Anticipation", highlight: "honeyed golden dusk light, ripening wheat-like diagonal vectors, calm balanced composition" }
    ],
    8: [ // September: Labor Day, Autumn Equinox
        { name: "Labor Day Season / Craft & Calling", highlight: "precision interlocking brass gears, industrious geometric clockwork, warm hearth illumination celebrating diligent craft" },
        { name: "Autumn Equinox / Harvest Balance", highlight: "balanced dual-tone geometry, golden harvest sheaves of stylized lines, rich amber foliage abstractions" }
    ],
    9: [ // October: Disability Awareness, Autumn Harvest
        { name: "Disability Awareness Month / Unstoppable Adaptability", highlight: "a glowing geometric prism transforming obstacles into radiant light beams, adaptive interlocking bridges, fearless inner radiance" },
        { name: "Autumn Harvest Season / Golden Bounty", highlight: "glowing lantern-like faceted spheres, rich pumpkin-gold and obsidian contrasts, atmospheric autumn warmth" }
    ],
    10: [ // November: Thanksgiving, Veterans Day
        { name: "Veterans Day / Courage & Dedication", highlight: "steadfast geometric shield motifs, dignified metallic gold chevron bands, resilient angular forms" },
        { name: "Thanksgiving / Abundant Gratitude", highlight: "cornucopia of flowing concentric ripples, rich mahogany and warm peach glow, brimming chalice geometry" }
    ],
    11: [ // December: Christmas, New Year's Eve
        { name: "Christmas Season / Wonder & The Star", highlight: "a brilliant eight-pointed solitary Bethlehem star of pure diamond light, evergreen conical forms, sacred warmth" },
        { name: "New Year's Eve / Reflective Horizon", highlight: "crystalline hourglass geometry, shimmering midnight and champagne gold confetti bursts, threshold archways" }
    ]
};

// Select a specific holiday highlight based on day of month for rich daily variety
function getHolidayHighlight(monthIdx, dayOfMonth) {
    const list = HOLIDAY_HIGHLIGHTS[monthIdx] || [];
    if (list.length === 0) return { name: "Seasonal Reflection", highlight: "luminous seasonal atmospheric light and delicate ambient depth" };
    return list[(dayOfMonth - 1) % list.length];
}

// Calculate Date in Central Time (US)
let centralDate;
if (process.env.TARGET_DATE) {
    centralDate = new Date(process.env.TARGET_DATE);
} else if (process.argv[2]) {
    centralDate = new Date(process.argv[2]);
} else {
    centralDate = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Chicago" }));
}
const monthIndex = centralDate.getMonth(); // 0-11
const dayOfMonth = centralDate.getDate(); // 1-31
const currentMonthTheme = MONTHLY_THEMES[monthIndex];
const currentMonthArtStyle = MONTHLY_ART_STYLES[monthIndex];
const currentHolidayHighlight = getHolidayHighlight(monthIndex, dayOfMonth);

const dateOptions = { month: 'long', day: 'numeric', year: 'numeric' };
const todayDateStr = centralDate.toLocaleDateString('en-US', dateOptions);

// Generate article ID based on date
const sanitizeId = (str) => str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const articleId = `daily-${sanitizeId(todayDateStr)}`;

console.log(`Starting generation for: ${todayDateStr}`);
console.log(`Month Theme: ${currentMonthTheme}`);
console.log(`Month Art Style Theme: ${currentMonthArtStyle.name}`);
console.log(`Article ID: ${articleId}`);

// Affiliate link configurations for Higgsfield AI
const HIGGSFIELD_AFFILIATE_URL = "https://higgsfield.ai?fpr=marchello-73dbdc";

// Diverse anchor text variations for Higgsfield
const HIGGSFIELD_ANCHOR_VARIATIONS = [
    "Higgsfield",
    "Try Higgsfield today",
    "Higgsfield AI",
    "explore Higgsfield",
    "create with Higgsfield",
    "try out Higgsfield",
    "Higgsfield creative suite",
    "Higgsfield's AI tools",
    "test Higgsfield for yourself",
    "give Higgsfield a try",
    "explore Higgsfield AI",
    "design with Higgsfield",
    "try Higgsfield",
    "Higgsfield platform",
    "Higgsfield's creative platform"
];

// Determine if today should feature Higgsfield (at least 3 times a week)
function shouldFeatureHiggsfield(date, articlesList = []) {
    const dayOfWeek = date.getDay(); // 0 = Sunday, 1 = Monday, 2 = Tuesday, 3 = Wednesday, 4 = Thursday, 5 = Friday, 6 = Saturday
    // Designated core days: Tuesday (2), Thursday (4), Sunday (0) = 3 days/week
    if ([0, 2, 4].includes(dayOfWeek)) return true;

    // Rolling 7-day safety check: if fewer than 3 posts in the trailing 7 days mentioned Higgsfield, trigger catch-up
    const trailing7 = articlesList.slice(-7);
    const count = trailing7.filter(p => p.body && p.body.includes(HIGGSFIELD_AFFILIATE_URL)).length;
    if (count < 3 && (dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 3)) {
        return true;
    }
    return false;
}

// Determine if today should reference "Limitations to Liberation" / its steps (at most once every 7 days)
function shouldFeatureLimitationsBook(articlesList = []) {
    const trailing6 = articlesList.slice(-6);
    const mentionedRecently = trailing6.some(p => {
        const b = p?.body || '';
        return /limitationstoliberation\.com|limitations?\s+to\s+liberation|limitation\s+liberation\s+lifestyle|7\s+shifts/i.test(b);
    });
    return !mentionedRecently;
}

// Select varied anchor text based on date seed while guaranteeing no consecutive duplicate anchors
function getHiggsfieldAnchorText(seedNumber, articlesList = []) {
    let idx = Math.abs(seedNumber) % HIGGSFIELD_ANCHOR_VARIATIONS.length;
    let candidate = HIGGSFIELD_ANCHOR_VARIATIONS[idx];

    // Inspect the most recent post featuring Higgsfield to avoid repeating the same anchor consecutively
    for (let i = articlesList.length - 1; i >= 0; i--) {
        const body = articlesList[i]?.body || '';
        if (body.includes('higgsfield.ai')) {
            const match = body.match(/<a[^>]*href=["'][^"']*higgsfield\.ai[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
            if (match && match[1]) {
                const lastAnchor = match[1].replace(/<[^>]+>/g, '').trim().toLowerCase();
                if (lastAnchor === candidate.toLowerCase()) {
                    idx = (idx + 1) % HIGGSFIELD_ANCHOR_VARIATIONS.length;
                    candidate = HIGGSFIELD_ANCHOR_VARIATIONS[idx];
                }
            }
            break;
        }
    }

    return candidate;
}

// Helper to make HTTPS POST requests with promise and Google API header injection
function postJson(url, headers = {}, body = {}) {
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        let reqHeaders = {
            'Content-Type': 'application/json',
            ...headers
        };

        if (u.hostname.includes('generativelanguage.googleapis.com')) {
            const googleHeaders = getGoogleAuthHeaders(GEMINI_API_KEY);
            reqHeaders = { ...googleHeaders, ...reqHeaders };
            if (googleHeaders['x-goog-api-key'] || googleHeaders['Authorization']) {
                u.searchParams.delete('key');
            }
        }

        const options = {
            hostname: u.hostname,
            path: u.pathname + u.search,
            method: 'POST',
            timeout: 180000, // 3 minutes timeout
            headers: reqHeaders
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    try {
                        resolve(JSON.parse(data));
                    } catch (parseErr) {
                        reject(new Error(`HTTP ${res.statusCode}: Failed to parse JSON response.`));
                    }
                } else {
                    const err = new Error(`HTTP ${res.statusCode}: ${data.slice(0, 600)}`);
                    err.statusCode = res.statusCode;
                    reject(err);
                }
            });
        });

        req.on('timeout', () => {
            req.destroy();
            reject(new Error(`Request timed out after 3 minutes (180000ms).`));
        });

        req.on('error', reject);
        req.write(JSON.stringify(body));
        req.end();
    });
}

// Helper to make HTTPS GET requests with promise and Google API header injection
function getJson(url, headers = {}) {
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        let reqHeaders = { ...headers };

        if (u.hostname.includes('generativelanguage.googleapis.com')) {
            const googleHeaders = getGoogleAuthHeaders(GEMINI_API_KEY);
            reqHeaders = { ...googleHeaders, ...reqHeaders };
            if (googleHeaders['x-goog-api-key'] || googleHeaders['Authorization']) {
                u.searchParams.delete('key');
            }
        }

        const options = {
            hostname: u.hostname,
            path: u.pathname + u.search,
            method: 'GET',
            timeout: 30000,
            headers: reqHeaders
        };

        const req = https.get(options, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    try {
                        resolve(JSON.parse(data));
                    } catch (parseErr) {
                        reject(new Error(`HTTP ${res.statusCode}: Failed to parse JSON response.`));
                    }
                } else {
                    const err = new Error(`HTTP ${res.statusCode}: ${data.slice(0, 600)}`);
                    err.statusCode = res.statusCode;
                    reject(err);
                }
            });
        });

        req.on('timeout', () => {
            req.destroy();
            reject(new Error("GET request timed out after 30 seconds."));
        });

        req.on('error', reject);
    });
}

// Fetch all models available to the configured GEMINI_API_KEY (handling pagination)
async function fetchAllAvailableModels() {
    const allModels = [];
    let pageToken = '';
    for (let page = 0; page < 5; page++) {
        const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
        const url = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100${tokenParam}`;
        const res = await getJson(url);
        if (res && Array.isArray(res.models)) {
            allModels.push(...res.models);
        }
        if (res && res.nextPageToken) {
            pageToken = res.nextPageToken;
        } else {
            break;
        }
    }
    return allModels;
}

// Rank discovered text models (newest Flash / stable models first)
function buildTextModelCandidates(availableModels) {
    const getMethods = m => (m.supportedGenerationMethods || m.supportedMethods || []).map(x => x.toLowerCase());
    const excludedSubstrings = [
        'image', 'banana', 'tts', 'audio', 'embedding', 'imagen', 'veo',
        'aqa', 'vision', 'robotics', 'computer-use', 'live', 'gemma', 'learnlm'
    ];

    const discovered = availableModels
        .filter(m => {
            const id = (m.name || '').replace(/^models\//, '').toLowerCase();
            if (!id.startsWith('gemini-')) return false;
            if (!getMethods(m).includes('generatecontent')) return false;
            return !excludedSubstrings.some(ex => id.includes(ex));
        })
        .map(m => m.name.replace(/^models\//, ''));

    const scoreTextModel = (id) => {
        const lower = id.toLowerCase();
        let score = 0;
        if (lower.startsWith('gemini-3')) score += 300;
        else if (lower.startsWith('gemini-2.5')) score += 200;
        else if (lower === 'gemini-flash-latest') score += 250;
        else if (lower.startsWith('gemini-2.0')) score += 100;

        if (lower.includes('flash') && !lower.includes('lite')) score += 50;
        else if (lower.includes('pro')) score += 35;
        else if (lower.includes('flash-lite')) score += 25;

        if (!lower.includes('exp') && !lower.includes('001')) score += 15;
        if (!lower.includes('preview')) score += 10;
        return score;
    };

    discovered.sort((a, b) => scoreTextModel(b) - scoreTextModel(a));

    const fallbackIds = [
        "gemini-flash-latest",
        "gemini-3-flash-preview",
        "gemini-2.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-2.0-flash"
    ];

    return [...new Set([...discovered, ...fallbackIds])];
}

// Rank discovered native Gemini image-generation models (strictly Gemini multimodal generateContent, never Imagen)
function buildImageModelCandidates(availableModels) {
    const getMethods = m => (m.supportedGenerationMethods || m.supportedMethods || []).map(x => x.toLowerCase());

    const discovered = availableModels
        .filter(m => {
            const id = (m.name || '').replace(/^models\//, '').toLowerCase();
            if (!id.startsWith('gemini-')) return false;
            if (!getMethods(m).includes('generatecontent')) return false;
            if (id.includes('embedding') || id.includes('tts') || id.includes('audio')) return false;
            return id.includes('image') || id.includes('banana');
        })
        .map(m => m.name.replace(/^models\//, ''));

    const scoreImageModel = (id) => {
        const lower = id.toLowerCase();
        let score = 0;
        if (lower.includes('3.1-flash-image') && !lower.includes('lite')) score += 400;
        else if (lower.includes('nano-banana-2')) score += 390;
        else if (lower.includes('3-pro-image')) score += 380;
        else if (lower.includes('3') && lower.includes('image') && !lower.includes('lite')) score += 350;
        else if (lower.includes('2.5-flash-image')) score += 320;
        else if (lower.includes('lite-image')) score += 250;
        else score += 200;

        if (!lower.includes('exp')) score += 20;
        if (!lower.includes('preview')) score += 10;
        return score;
    };

    discovered.sort((a, b) => scoreImageModel(b) - scoreImageModel(a));

    const knownImageModels = [
        "gemini-3.1-flash-image",
        "gemini-3.1-flash-image-preview",
        "gemini-3-pro-image",
        "gemini-3-pro-image-preview",
        "gemini-nano-banana-2.1",
        "gemini-2.5-flash-image",
        "gemini-2.5-flash-image-preview",
        "gemini-3.1-flash-lite-image"
    ];

    return [...new Set([...discovered, ...knownImageModels])];
}

// Generic helper to execute a POST to Gemini with transient error retries (429, 500, 503, UNAVAILABLE)
async function postGeminiWithRetry(geminiUrl, payload, maxRetries = 3) {
    let delay = 2500;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await postJson(geminiUrl, {}, payload);
        } catch (apiErr) {
            const msg = apiErr.message || '';
            const status = apiErr.statusCode || 0;
            const isTransient = (
                status === 429 ||
                status === 500 ||
                status === 502 ||
                status === 503 ||
                status === 504 ||
                msg.includes("UNAVAILABLE") ||
                msg.includes("DEADLINE_EXCEEDED") ||
                msg.includes("timed out")
            );
            if (isTransient && attempt < maxRetries) {
                console.warn(`Warning: Transient Gemini API error (status ${status || 'timeout'}). Retrying in ${delay}ms (Attempt ${attempt}/${maxRetries})...`);
                await new Promise(resolve => setTimeout(resolve, delay));
                delay *= 2;
            } else {
                throw apiErr;
            }
        }
    }
}

// Extract final non-thought text part from a Gemini candidate
function extractCandidateText(candidate) {
    const parts = candidate?.content?.parts || [];
    const nonThoughtTextParts = parts.filter(p => !p.thought && typeof p.text === 'string' && p.text.trim().length > 0);
    if (nonThoughtTextParts.length > 0) {
        return nonThoughtTextParts[nonThoughtTextParts.length - 1].text;
    }
    const anyTextPart = parts.find(p => typeof p.text === 'string' && p.text.trim().length > 0);
    return anyTextPart ? anyTextPart.text : null;
}

// Extract final non-thought image inlineData buffer from a Gemini candidate
function extractCandidateImageBuffer(responseData) {
    const candidates = responseData?.candidates || [];
    for (const cand of candidates) {
        const parts = cand?.content?.parts || [];
        const nonThoughtImages = parts.filter(p => !p.thought && p?.inlineData?.data);
        if (nonThoughtImages.length > 0) {
            const chosen = nonThoughtImages[nonThoughtImages.length - 1];
            return Buffer.from(chosen.inlineData.data, 'base64');
        }
        const anyImages = parts.filter(p => p?.inlineData?.data);
        if (anyImages.length > 0) {
            const chosen = anyImages[anyImages.length - 1];
            return Buffer.from(chosen.inlineData.data, 'base64');
        }
    }
    return null;
}

// Automatically compress and optimize blog images using sharp (16:9 1280x720, .webp + .jpg + .png side-by-side)
async function processAndSaveBlogImages(imageBuffer, imageSlug, blogAssetsDir) {
    if (!fs.existsSync(blogAssetsDir)) {
        fs.mkdirSync(blogAssetsDir, { recursive: true });
    }

    const sharp = require('sharp');
    const base = sharp(imageBuffer).resize(1280, 720, {
        fit: 'cover',
        position: 'center'
    });

    // Optimize WebP (target <= 120 KB)
    let webpQuality = 82;
    let webpBuf = await base.clone().webp({ quality: webpQuality, effort: 5 }).toBuffer();
    while (webpBuf.length > 120 * 1024 && webpQuality > 54) {
        webpQuality -= 8;
        webpBuf = await base.clone().webp({ quality: webpQuality, effort: 5 }).toBuffer();
    }

    // Optimize JPEG (target <= 150 KB)
    let jpgQuality = 82;
    let jpgBuf = await base.clone().jpeg({ quality: jpgQuality, mozjpeg: true }).toBuffer();
    while (jpgBuf.length > 150 * 1024 && jpgQuality > 54) {
        jpgQuality -= 8;
        jpgBuf = await base.clone().jpeg({ quality: jpgQuality, mozjpeg: true }).toBuffer();
    }

    // Optimize quantized PNG (target <= 400 KB)
    let pngColours = 256;
    let pngBuf = await base.clone().png({ colours: pngColours, quality: 75, palette: true, compressionLevel: 9, dither: 0.5 }).toBuffer();
    while (pngBuf.length > 395 * 1024 && pngColours > 48) {
        pngColours = Math.max(48, Math.floor(pngColours * 0.7));
        pngBuf = await base.clone().png({ colours: pngColours, quality: 70, palette: true, compressionLevel: 9, dither: 0.35 }).toBuffer();
    }

    const webpPath = path.join(blogAssetsDir, `${imageSlug}.webp`);
    const jpgPath = path.join(blogAssetsDir, `${imageSlug}.jpg`);
    const pngPath = path.join(blogAssetsDir, `${imageSlug}.png`);

    fs.writeFileSync(webpPath, webpBuf);
    fs.writeFileSync(jpgPath, jpgBuf);
    fs.writeFileSync(pngPath, pngBuf);

    console.log(`Blog image compressed successfully for "${imageSlug}":`);
    console.log(`- WebP (q=${webpQuality}): ${(webpBuf.length / 1024).toFixed(1)} KB`);
    console.log(`- JPEG (q=${jpgQuality}): ${(jpgBuf.length / 1024).toFixed(1)} KB`);
    console.log(`- PNG  (palette): ${(pngBuf.length / 1024).toFixed(1)} KB`);

    return `assets/blog/${imageSlug}.webp`;
}

// Deterministic pre-publish quality-control checks (readability, SEO, links, originality, depth, cadence rules)
function runProgrammaticQualityChecks(article, { diversityWindow = [], isHiggsfieldDay = false, isLimitationsBookDay = false } = {}) {
    const issues = [];
    const warnings = [];
    const allowedTags = ["Story Notes", "AI and Accessibility", "Lessons From Limitation", "Tools I Use", "Daily Inspiration"];
    const allowedInternalRoots = new Set(["/story", "/services", "/speaking", "/chelloai", "/accessible-aim", "/hub", "/free-gifts", "/contact", "/mission", "/marchellos-blog", "acceptance", "skydiving", "avatar", "win-matrix"]);
    const knownArticleIds = new Set(diversityWindow.map(p => p.id).filter(Boolean));
    const knownSlugs = new Set(diversityWindow.map(p => p.url_slug).filter(Boolean));

    const requiredFields = [
        "title", "desc", "tag", "body", "image_prompt",
        "meta_title", "meta_description", "url_slug", "primary_keyword",
        "search_intent_classification", "image_alt_text",
        "social_sharing_title", "social_sharing_description"
    ];
    for (const field of requiredFields) {
        if (!article[field] || typeof article[field] !== "string" || article[field].trim().length === 0) {
            issues.push(`Missing or empty required SEO/metadata field: "${field}".`);
        }
    }
    if (article.tag && !allowedTags.includes(article.tag)) {
        issues.push(`Invalid tag "${article.tag}". Must be one of: ${allowedTags.join(', ')}.`);
    }
    if (article.meta_description && article.meta_description.length > 165) {
        warnings.push(`meta_description is ${article.meta_description.length} chars (target <= 160).`);
    }

    // Short, punchy, song-title-style headline check (2-6 words, never bloated)
    const titleStr = (article.title || "").trim();
    const titleWords = titleStr.split(/\s+/).filter(Boolean).length;
    if (titleStr.length > 58 || titleWords > 8) {
        issues.push(`Title "${titleStr}" is too long (${titleWords} words, ${titleStr.length} chars). Make it short, powerful, and enticing like a song name (2-6 words, under 50 characters, no long subtitle).`);
    } else if (titleStr.length > 48 || titleWords > 6) {
        warnings.push(`Title "${titleStr}" is slightly long (${titleWords} words, ${titleStr.length} chars; ideal is 2-6 words like a song name).`);
    }

    const body = article.body || "";
    const plainBody = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const wordCount = plainBody.split(" ").filter(Boolean).length;

    if (wordCount < 900) {
        issues.push(`Article body is too short (${wordCount} words). Target ~1,800-2,500 words for a developed, emotionally rich story.`);
    } else if (wordCount < 1500) {
        warnings.push(`Article body is ${wordCount} words (target ~1,800-2,500 words when appropriate).`);
    }

    // Readability & HTML hygiene
    if (/<h1[\s>]/i.test(body)) {
        issues.push("Body contains forbidden <h1> tag; use <h2> and <h3> only.");
    }
    if (/(^|\s)(\*\*[^*]+\*\*|##\s)/m.test(body)) {
        issues.push("Body contains raw Markdown syntax instead of clean HTML.");
    }
    const paragraphCount = (body.match(/<p[\s>]/gi) || []).length;
    if (paragraphCount < 6) {
        issues.push(`Insufficient paragraph structure (${paragraphCount} <p> tags) for readable long-form storytelling.`);
    }

    // Strip Chello AI sign-off & Glossary when checking main narrative rules
    const mainStoryHtml = body.split(/<p class="chello-ai-signoff"/i)[0].split(/<section class="blog-glossary"/i)[0];
    const mainStoryPlain = mainStoryHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

    // Strict ban: never talk about self-pity
    if (/\bself[\s-]?pity(?:ing)?\b/i.test(plainBody)) {
        issues.push('Article mentions "self-pity", which is strictly forbidden. Remove all references to self-pity.');
    }

    // "Limitations to Liberation" / 7 shifts cadence: only once every 7 days
    if (!isLimitationsBookDay && /limitationstoliberation\.com|limitations?\s+to\s+liberation|limitation\s+liberation\s+lifestyle|7\s+shifts/i.test(mainStoryHtml)) {
        issues.push('"Limitations to Liberation" (and its steps/shifts) is only allowed once every 7 days and was referenced too recently. Remove it from today\'s post.');
    }

    // AI tools cadence: only 3 times a week with Higgsfield AI (excluding the Chello AI sign-off)
    if (!isHiggsfieldDay) {
        if (mainStoryHtml.includes(HIGGSFIELD_AFFILIATE_URL) || /\bhiggsfield\b/i.test(mainStoryPlain)) {
            issues.push('Today is not a scheduled Higgsfield/AI tools day. Remove Higgsfield from today\'s post.');
        }
        if (/\b(ai tools?|artificial intelligence|ai assistants?|ai platforms?|ai workflows?|generative ai|chatgpt|claude|midjourney)\b/i.test(mainStoryPlain)) {
            issues.push('Today is not a scheduled AI tools day (AI tools are only discussed 3x/week alongside Higgsfield AI). Rewrite without mentioning AI tools in the main story.');
        }
    }

    // Opening cliché & generic AI intro check
    if (/^(in today'?s fast-paced|in the modern era|when physical energy dips|struggling to bring)/i.test(plainBody)) {
        issues.push("Opening uses a banned generic/repetitive motivational cliché.");
    }

    // Internal & external link validation
    const hrefMatches = [...body.matchAll(/href=["']([^"']+)["']/gi)].map(m => m[1].trim());
    const internalLinks = hrefMatches.filter(h => h.startsWith("/") || (!h.startsWith("http") && !h.startsWith("mailto:") && !h.startsWith("#")));
    if (internalLinks.length === 0) {
        issues.push("Article is missing at least 1 natural internal link (/story, /services, /speaking, /chelloai, /accessible-aim, /hub, or a past article ID).");
    }
    for (const link of internalLinks) {
        const cleanPath = link.split("?")[0].split("#")[0];
        if (!allowedInternalRoots.has(cleanPath) && !knownArticleIds.has(cleanPath.replace(/^\//, "")) && !knownSlugs.has(cleanPath.replace(/^\//, ""))) {
            issues.push(`Unrecognized or invented internal link "${link}". Only use established site paths or existing article IDs.`);
        }
    }
    if (hrefMatches.some(h => /marchellosciortino\.com/i.test(h))) {
        issues.push("Internal link includes full domain name; use relative paths (e.g. '/story') instead.");
    }
    if (isHiggsfieldDay && !body.includes(HIGGSFIELD_AFFILIATE_URL)) {
        issues.push(`Scheduled Higgsfield day is missing required affiliate URL: ${HIGGSFIELD_AFFILIATE_URL}.`);
    }

    // Originality & consecutive-day variety check against last 60-90 articles
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const curTitle = norm(article.title);
    const curKeyword = norm(article.primary_keyword);
    const curOpening = norm(plainBody.slice(0, 80));
    const curEmotion = norm(article.story_metadata?.primary_emotion || article.story_metadata?.emotional_theme || "");

    for (const prev of diversityWindow) {
        if (curTitle && curTitle === norm(prev.title)) {
            issues.push(`Duplicate title matches existing article "${prev.title}" (${prev.date}).`);
            break;
        }
        if (curOpening && curOpening.length > 35 && curOpening === norm((prev.body || "").replace(/<[^>]+>/g, " ").trim().slice(0, 80))) {
            issues.push(`Opening duplicates existing article "${prev.title}" (${prev.date}).`);
            break;
        }
    }
    const recent14 = diversityWindow.slice(-14);
    for (const prev of recent14) {
        if (curKeyword && curKeyword.length > 4 && curKeyword === norm(prev.primary_keyword)) {
            issues.push(`Primary keyword "${article.primary_keyword}" was already used recently on ${prev.date} ("${prev.title}").`);
            break;
        }
        const prevEmotion = norm(prev.story_metadata?.primary_emotion || "");
        if (curEmotion && prevEmotion && curEmotion === prevEmotion) {
            issues.push(`Primary emotion "${article.story_metadata?.primary_emotion}" was already used on ${prev.date} ("${prev.title}"). Choose a distinct emotion for today's post.`);
            break;
        }
    }

    // Verify story_metadata & glossary_words present
    if (!article.story_metadata || !article.story_metadata.topic || !article.story_metadata.circumstance || !article.story_metadata.primary_emotion) {
        issues.push("Missing structured story_metadata (topic, circumstance, primary_emotion) required for 90-article diversity tracking.");
    }
    if (!Array.isArray(article.glossary_words) || article.glossary_words.length < 3) {
        issues.push("Missing glossary_words (at least 3 main words to remember with definitions).");
    }

    return {
        passed: issues.length === 0,
        wordCount,
        issues,
        warnings
    };
}

// Gemini editorial quality-control review before publishing (fail-closed)
async function runEditorialQualityReview(article, diversityLedger, activeTextModel) {
    const reviewPrompt = `You are the strict managing editor performing a pre-publish quality-control review for Marchello Sciortino's daily blog.
Review the draft article below against ALL 8 quality standards and decide whether it PASSES or FAILS.

DRAFT ARTICLE:
- Title: "${article.title}"
- Tag: "${article.tag}"
- Primary Keyword: "${article.primary_keyword}"
- Meta Description: "${article.meta_description}"
- Story Metadata: ${JSON.stringify(article.story_metadata || {})}
- HTML Body:
${article.body}

RECENT 60-90 ARTICLE DIVERSITY LEDGER:
${diversityLedger}

EVALUATE ALL 8 CRITERIA STRICTLY (score 1-10 each; any major violation or score < 7 on any criterion MUST fail):
1. storytelling_depth: Is there a fully developed central story (characters, circumstances, emotional turning points, discoveries, meaningful conclusion, practical reflections) without repetitive filler or motivational padding?
2. emotional_authenticity: Does it acknowledge real emotional weight honestly, avoid toxic positivity, and deliver believable, emotionally earned hope and excitement for a different version of life?
3. originality: Is the subject, character profile, circumstance, metaphor, opening hook, and conclusion genuinely distinct from the 60-90 article Diversity Ledger (not the same underlying story with swapped names)?
4. factual_accuracy: Are there zero fabricated real people, fake studies, invented historical events, or fake URLs?
5. marchello_accuracy: If Marchello's personal background is mentioned, does it ONLY use verified facts (Friedreich's ataxia, wheelchair use, ClickFunnels Certified Funnel Builder, keynote speaker, ChelloAI, Accessible AIM, "Limitations to Liberation", Winning Despite the Odds, Grandpa Dr. Anthony J. Sciortino's basement chiropractic practice, 14,000-ft duck-tape skydiving, Glucose Wave, 2-Minute Stress Dump) with ZERO invented personal memories, achievements, or quotes? (Not mentioning Marchello's biography at all is completely fine and earns a 10.)
6. source_attribution: If original fiction/parable, is it clearly identified as fiction in the prose? If using real people, historical accounts, or external studies, are they properly attributed with credible links?
7. readability: Does it read like a warm, thoughtful human storyteller with smooth transitions, natural descriptions, sparing headings, a short punchy song-name-style title (2-6 words, enticing, never bloated), and zero generic AI clichés or excessive rhetorical questions?
8. seo_and_links: Are semantic headings (<h2>/<h3>), natural primary keyword integration, valid relative internal links, and required external links properly woven in?

Return ONLY raw JSON matching the schema.`;

    const reviewPayload = {
        contents: [{ parts: [{ text: reviewPrompt }] }],
        generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
            responseSchema: {
                type: "object",
                properties: {
                    passed: { type: "boolean" },
                    scores: {
                        type: "object",
                        properties: {
                            storytelling_depth: { type: "integer" },
                            emotional_authenticity: { type: "integer" },
                            originality: { type: "integer" },
                            factual_accuracy: { type: "integer" },
                            marchello_accuracy: { type: "integer" },
                            source_attribution: { type: "integer" },
                            readability: { type: "integer" },
                            seo_and_links: { type: "integer" }
                        },
                        required: [
                            "storytelling_depth", "emotional_authenticity", "originality",
                            "factual_accuracy", "marchello_accuracy", "source_attribution",
                            "readability", "seo_and_links"
                        ]
                    },
                    issues: { type: "array", items: { type: "string" } },
                    revision_guidance: { type: "string" }
                },
                required: ["passed", "scores", "issues", "revision_guidance"]
            }
        }
    };

    const reviewUrl = `https://generativelanguage.googleapis.com/v1beta/models/${activeTextModel}:generateContent`;
    const res = await postGeminiWithRetry(reviewUrl, reviewPayload);
    const rawText = extractCandidateText(res?.candidates?.[0]);
    if (!rawText) {
        throw new Error("Editorial QC review returned an empty response.");
    }
    const cleaned = rawText.trim().replace(/^```(json)?\s*/i, "").replace(/\s*```$/, "").trim();
    const parsed = JSON.parse(cleaned);
    const s = parsed.scores || {};
    const scoreValues = Object.values(s).map(Number).filter(n => !isNaN(n));
    const avgScore = scoreValues.length > 0 ? (scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length) : 0;
    const minScore = scoreValues.length > 0 ? Math.min(...scoreValues) : 0;
    const integrityMin = Math.min(
        Number(s.factual_accuracy || 0),
        Number(s.marchello_accuracy || 0),
        Number(s.source_attribution || 0),
        Number(s.originality || 0)
    );
    if (integrityMin < 7 || minScore < 6 || avgScore < 7.2) {
        parsed.passed = false;
    }
    return parsed;
}

async function run() {
    try {
        if (!GEMINI_API_KEY) {
            throw new Error("CRITICAL ERROR: GEMINI_API_KEY is not defined in the environment.");
        }
        // Load articles.json first to serve as context for non-repetition
        const articlesJsonPath = path.join(__dirname, '..', 'data', 'articles.json');
        let articles = [];

        if (fs.existsSync(articlesJsonPath)) {
            const rawJson = fs.readFileSync(articlesJsonPath, 'utf8');
            articles = JSON.parse(rawJson);
        }

        // Check if an article with today's ID already exists
        const exists = articles.some(a => a.id === articleId);
        if (exists) {
            console.log(`Article with ID '${articleId}' already exists for today (${todayDateStr}). Skipping generation to avoid duplicate runs and content overwrites.`);
            return;
        }

        // Step 0: Verify Gemini API connectivity & discover active models for this API key
        console.log("Verifying Gemini API key and discovering available models...");
        let availableModels = [];
        try {
            availableModels = await fetchAllAvailableModels();
            console.log(`Connected to Google Gemini API (${availableModels.length} models listed).`);
        } catch (authErr) {
            throw new Error(`Failed to authenticate or list models from Google Gemini API: ${authErr.message}`);
        }

        const textCandidateModels = buildTextModelCandidates(availableModels);
        const imageCandidateModels = buildImageModelCandidates(availableModels);
        console.log(`Top text model candidates: ${textCandidateModels.slice(0, 5).join(', ')}`);
        console.log(`Top Gemini image model candidates: ${imageCandidateModels.slice(0, 5).join(', ')}`);

        // Build 60-90 article content-diversity ledger (tracks topics, characters, circumstances, emotional themes, structures, intros, metaphors, conclusions)
        const diversityWindow = articles.slice(-90);
        const stripHtml = (html) => (html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const extractIntro = (body) => stripHtml(body).slice(0, 95);
        const extractConclusion = (body) => {
            const noSig = (body || '').split(/Frequently Asked Questions/i)[0].split(/Much love, party people/i)[0];
            const plain = stripHtml(noSig);
            return plain.length > 95 ? plain.slice(-95) : plain;
        };
        const uniq = (arr) => [...new Set(arr.map(x => String(x || '').trim()).filter(Boolean))];

        const topicsTracked = uniq(diversityWindow.map(p => p.story_metadata?.topic || p.primary_keyword || p.title));
        const charactersTracked = uniq(diversityWindow.flatMap(p => {
            const c = p.story_metadata?.characters;
            return Array.isArray(c) ? c : (c ? [c] : []);
        }));
        const circumstancesTracked = uniq(diversityWindow.map(p => p.story_metadata?.circumstance));
        const emotionalThemesTracked = uniq(diversityWindow.map(p => p.story_metadata?.emotional_theme));
        const primaryEmotionsTracked = uniq(diversityWindow.map(p => p.story_metadata?.primary_emotion));
        const structuresTracked = uniq(diversityWindow.map(p => p.story_metadata?.storytelling_structure));
        const metaphorsTracked = uniq(diversityWindow.map(p => p.story_metadata?.metaphor));
        const introsTracked = uniq(diversityWindow.slice(-20).map(p => p.story_metadata?.introduction_hook || extractIntro(p.body)));
        const conclusionsTracked = uniq(diversityWindow.slice(-20).map(p => p.story_metadata?.conclusion_takeaway || extractConclusion(p.body)));

        const diversityLedger = diversityWindow.length > 0 ? `DIVERSITY LEDGER ACROSS LAST ${diversityWindow.length} PUBLISHED ARTICLES (DO NOT REPEAT THESE):
- Topics / Primary Keywords Used (${topicsTracked.length}): ${topicsTracked.slice(-60).join(' | ')}
- Primary Emotions Used Recently: ${primaryEmotionsTracked.length > 0 ? primaryEmotionsTracked.join(' | ') : 'None logged yet (pick a fresh, distinct emotion every day)'}
- Characters / Historical Figures Used: ${charactersTracked.length > 0 ? charactersTracked.join(' | ') : 'None logged yet (vary widely)'}
- Circumstances Used: ${circumstancesTracked.length > 0 ? circumstancesTracked.join(' | ') : 'None logged yet (vary widely)'}
- Emotional Themes Used: ${emotionalThemesTracked.length > 0 ? emotionalThemesTracked.join(' | ') : 'None logged yet (vary widely)'}
- Storytelling Structures Used: ${structuresTracked.length > 0 ? structuresTracked.join(' | ') : 'None logged yet (vary widely)'}
- Central Metaphors Used: ${metaphorsTracked.length > 0 ? metaphorsTracked.join(' | ') : 'None logged yet (avoid stars, thresholds, dark skies, and generic visual design metaphors)'}
- Recent Introduction Hooks (last 20): ${introsTracked.join(' || ')}
- Recent Conclusions / Takeaways (last 20): ${conclusionsTracked.join(' || ')}` : "No prior articles yet.";

        // Get the last 10 posts in detail for immediate non-repetition (newest first)
        const recentPosts = articles.slice(-10).reverse();
        let recentPostsContext = "";
        if (recentPosts.length > 0) {
            recentPostsContext = recentPosts.map((post, idx) => {
                const sm = post.story_metadata;
                const metaLine = sm
                    ? `\n- Story Identity: [${sm.storytelling_structure || 'N/A'}] Subject="${sm.topic || ''}" | Characters="${Array.isArray(sm.characters) ? sm.characters.join(', ') : (sm.characters || '')}" | Circumstance="${sm.circumstance || ''}" | Metaphor="${sm.metaphor || ''}" | Theme="${sm.emotional_theme || ''}"`
                    : '';
                return `Post ${idx + 1}:
- Title: "${post.title}" (${post.date}, Tag: "${post.tag}")
- Primary Keyword: "${post.primary_keyword || 'N/A'}"
- Opening: "${extractIntro(post.body)}..."${metaLine}`;
            }).join("\n\n");
        } else {
            recentPostsContext = "None (this is the first post)";
        }

        // Evaluate Higgsfield / AI tools feature (3 times/week) & "Limitations to Liberation" cadence (once every 7 days)
        const isHiggsfieldDay = shouldFeatureHiggsfield(centralDate, articles);
        const isLimitationsBookDay = shouldFeatureLimitationsBook(articles);
        const selectedAnchorText = getHiggsfieldAnchorText(dayOfMonth + centralDate.getDay() + (monthIndex * 7), articles);
        console.log(`Higgsfield & AI Tools Feature Scheduled Today (3x/week): ${isHiggsfieldDay ? 'YES' : 'NO'}`);
        console.log(`"Limitations to Liberation" Book Feature Scheduled Today (1x/7 days): ${isLimitationsBookDay ? 'YES' : 'NO'}`);
        if (isHiggsfieldDay) {
            console.log(`Selected Higgsfield Anchor Text: "${selectedAnchorText}"`);
        }

        // Step 1: Query Gemini API to write the post
        const promptSystem = `You are Marchello Sciortino, a resilient entrepreneur, ClickFunnels Certified Funnel Builder, keynote speaker, and faith-driven innovator who lives with Friedrich's ataxia (a progressive neuromuscular condition affecting coordination, balance, speech, and the heart).
Your writing must strictly adhere to the Marchello Sciortino Brand Voice Guide:

CORE PHILOSOPHY:
- God gives every person purpose, regardless of limitations. Hardships, setbacks, or loss are the beginning of discovering a new purpose.
- AI is not the hero of this story. God is. AI is simply a tool, leverage, and assistance that removes barriers and amplifies human creativity. The human remains the creator; AI is the assistant.
- Every post should reflect gratitude toward God without being preachy, condemning, or using excessive Christian clichés. Faith is shown through humility, wisdom, compassion, and hope.
- Count what God has left in your hands, rather than what was lost. Embrace your constraints as training grounds for focus, innovation, and efficiency.

TONE, CADENCE & STYLE:
- Tone: Warm, thoughtful, emotionally rich, grounded, authentic, wise, encouraging, resilient, optimistic, and grateful. Never sound victimized, arrogant, condescending, or salesy.
- NEVER Talk About Self-Pity: Do NOT mention, discuss, or lecture about "self-pity" anywhere in the article. Focus forward on honest human emotion, courage, curiosity, and action.
- Human Storyteller Craft: Make every article feel individually written by a thoughtful human storyteller—like a trusted mentor having coffee, not an influencer, preacher, or generic AI content generator. Use natural sensory descriptions, believable dialogue when appropriate (only in clearly identified original fiction or verified quotes—never invent dialogue for real people), meaningful human observations, and smooth transitions between scenes and reflections.
- Anti-AI & Anti-Formula Discipline: Strictly avoid generic AI motivational phrases, repetitive introductions, excessive rhetorical questions, artificial melodrama, unnecessary headings that chop up the story, and predictable wrap-up conclusions.
- Cadence: Mix ultra-short sentences (1-3 words) with longer, flowing narrative ones. Use natural contractions (don't, it's, you're, we've, couldn't) to keep the rhythm human and conversational.
- Directness: Cut "throat-clearing" introductory sentences. Drop the reader directly into the scene, human tension, or core observation.
- Simplicity: Choose short, punchy, Anglo-Saxon words over long, Latinate, or academic ones (e.g., use "fix" instead of "rectify", "help" instead of "facilitate").
- Disability: Refuse pity or sympathy. Frame challenges as simple parameters. Do not say "look what I overcame"; focus on "look what became possible." Refer to the condition as "Friedreich's ataxia" (or "Friedrich's ataxia") and never say "suffer from" or "sufferer".
- AI Role & Articulated Inspiration: Describe AI as a tool, leverage, or assistance. AI is a creative/cognitive prosthetic. Articulated Inspiration is joining ideas, feelings, and technology together like joints in a body, allowing them to move, resonate, and come alive.

ESTABLISHED PERSONAL BACKGROUND & STRICT AUTHENTICITY RULES:
You may naturally incorporate Marchello Sciortino's established background and philosophy ONLY when it genuinely strengthens today's story—do NOT make every article about Marchello, and do NOT force personal biography into articles where the external story, study, or metaphor carries the message better on its own.
When Marchello's perspective strengthens the story, draw ONLY from these verified facts:
- Physical Reality & Adaptation: Lives with Friedreich's ataxia (progressive physical limitations affecting coordination, balance, speech, and energy) and uses a wheelchair—treating these realities as practical parameters that sparked smarter creative systems, not a source of pity.
- Entrepreneurship & Creativity: ClickFunnels Certified Funnel Builder, keynote speaker, digital/AI creator (ChelloAI, Accessible AIM), and author of "Limitations to Liberation".
- Winning Despite the Odds Philosophy: "Win Anyway"—refusing to quit when the original plan breaks, counting what God has left in your hands, and building a different, exciting version of life inside real constraints.
- Verified Personal Anchors (use selectively, never all at once): Grandpa Dr. Anthony J. Sciortino's basement chiropractic practice ("weigh your blessings"); tandem skydiving from 14,000 feet after a mentor used white duck tape to hold his legs together for landing; working within peak energy windows (Glucose Wave) and 2-Minute Stress Dumps.
- STRICT ANTI-FABRICATION RULE: NEVER invent personal experiences, achievements, memories, awards, conversations, or quotations for Marchello. If a personal detail is not explicitly established above, DO NOT fabricate it.

CONTENT FORMULA, EMOTIONAL STORYTELLING & DIVERSITY:
Every article MUST prioritize emotional, human-centered storytelling—authentic, meaningful, and deeply felt rather than generic motivational advice.
- CENTRAL MESSAGE: Someone does NOT have to return to their former life to build an extraordinary future. Show how real people discover new meaning, happiness, relationships, interests, independence, and opportunities inside a changed reality.
- AVOID TOXIC POSITIVITY & MAKE HOPE EMOTIONALLY EARNED: Never gloss over grief, fear, exhaustion, or disruption with cheap slogans or forced cheerfulness. Acknowledge the real emotional weight of life-changing circumstances honestly first, so that the hope, excitement, and forward momentum feel believable and earned.
- DEVELOPED CENTRAL STORY & CREDIBLE ATTRIBUTION:
  * Every article MUST include a developed central story (not a one-line aside) that anchors the entire post. Stories may be: (a) original fiction/parable, (b) verified real-life experiences, (c) historical accounts, or (d) conceptual narratives.
  * Clearly Identify Fiction: If you write an original fictional story or parable, explicitly identify it as fiction in the prose (e.g., "Consider this short fictional story..." or "Imagine a fictional character named...") so readers never mistake fiction for real reporting.
  * Verify External Facts & Cite Credible Sources: Whenever you reference real people, scientific studies, historical accounts, or external events, verify the facts using Google Search grounding, attribute them clearly, and include credible external links (<a href="https://..." target="_blank" rel="noopener noreferrer">Source Name</a>) only to URLs you verified.
  * Strict Anti-Fabrication Rule: NEVER fabricate people, events, studies, quotations, or source URLs. If an external detail or exact quote cannot be verified, do NOT invent one—use a clearly labeled original fictional story or conceptual narrative instead.

Each post must take the reader through a genuine human arc anchored in a UNIQUE, DISTINCT PRIMARY EMOTION:
  * DISTINCT EMOTION EVERY DAY: Every single blog post MUST build its relation to a different, specific human emotion (e.g., quiet defiance, curiosity, awe, tenderness, relief, wonder, nostalgia, stubborn joy, vulnerability, anticipation, pride in craft, belonging, forgiveness, restlessness, stillness, resolve, gratitude, courage). Check the Diversity Ledger and NEVER repeat a recently used emotion.
  * Emotional reality & overcoming adversity (naming the real ache, grief, or disruption honestly—without toxic positivity and without ever mentioning self-pity).
  * Personal transformation (the honest inner shift from mourning what changed to owning who you are becoming).
  * Discovering new meaning & possibilities (uncovering new relationships, interests, independence, creative outlets, and opportunities that only opened because the old path closed).
  * Finding earned excitement in a different version of life (proving you don't need the old life back to build an extraordinary, deeply fulfilling future).

1. Open with a vivid human scene, sensory detail, or specific story in the first two sentences—NEVER open with abstract motivational clichés like "When physical energy dips...", "Struggling to bring ideas to life...", or "In today's world...".
2. WIDE HUMAN SPECTRUM & ORGANIC STORY SELECTION (NO FIXED ROTATION):
   - Continuously introduce fresh perspectives and lived experiences by varying characters, ages (young adults, mid-career builders, parents, retirees, elders), backgrounds, professions (trades, medicine, arts, teaching, small business, caregiving, athletics, engineering, music, etc.), relationships (spouses, siblings, parents/children, friends, mentors, communities), ambitions, and life-changing circumstances.
   - Explore the full range of human turning points: disability, career changes, aging, loss, family, relationships, unexpected opportunities, creativity, entrepreneurship, and rediscovered passions.
   - DO NOT follow a fixed or predictable rotation. Guided by the 90-article Diversity Ledger below, organically choose whichever narrative lens best fits today's fresh subject—whether original fiction (clearly labeled), a verified real-life account, a historical builder/artist, a scientific/neurological discovery, a pop culture or creative case study, a "Philosophy of Confusion" word study & short couplet, "Monster Storytelling" (confronting internal fear as a live lesson), or "Faith & The Master Mathematician" in community.
3. Weave this story into Marchello's lived voice and worldview (resilience, faith in God, Winning Despite the Odds, and counting what's left in your hands rather than what was lost):
   - Keep Marchello's warm, grounded mentor voice present, while bringing in his personal background (Friedreich's ataxia, wheelchair use, entrepreneurship, creativity) ONLY when it naturally strengthens today's story—never force every post to be about Marchello, and never invent personal memories, achievements, or quotes.
   - Weave in Marchello's direct "warning" or real-talk—a strong, loving warning against complacency, waiting for ideal conditions, or letting parameters become prisons (NEVER mention self-pity). At least 2 to 3 times a week throughout the generated posts, this warning should be explicit.${isLimitationsBookDay ? `
   - WEEKLY "LIMITATIONS TO LIBERATION" FEATURE (ONCE EVERY 7 DAYS — TODAY IS THE SCHEDULED DAY):
     * Today is the once-a-week post that naturally references Marchello's book <a href="https://www.limitationstoliberation.com/" target="_blank" rel="noopener noreferrer">"Limitations to Liberation"</a> (and/or its concepts or steps) as a practical guide for breaking through.` : `
   - DO NOT REFERENCE "LIMITATIONS TO LIBERATION" OR ITS STEPS TODAY:
     * "Limitations to Liberation" (and its 7 shifts / Limitation Liberation Lifestyle steps) is ONLY referenced once every 7 days. Do NOT mention the book, its steps, or link to limitationstoliberation.com in today's post.`}${isHiggsfieldDay ? `
   - FEATURE AI TOOLS & HIGGSFIELD AI (3x/WEEK SCHEDULED DAY — TODAY IS AN AI TOOLS DAY):
     * Today's post MUST organically discuss AI creative tools and Marchello's go-to AI creative platform: Higgsfield.
     * Real-World Use & Endorsement: Marchello relies on Higgsfield regularly for AI image generation, video creation, workflow integration, and design work. It offers a wide variety of creative tools that act as a practical creative amplifier and cognitive prosthetic. Share this authentic personal recommendation in natural, polished prose.
     * Exact Required Link & Anchor: You MUST include this exact link with the designated anchor text: <a href="${HIGGSFIELD_AFFILIATE_URL}" target="_blank" rel="noopener noreferrer">${selectedAnchorText}</a>.
     * Organic Placement: Weave this link naturally into the lesson or action steps where creative systems, visual workflows, or assistive AI tools are discussed.` : `
   - DO NOT TALK ABOUT AI TOOLS TODAY:
     * AI tools are ONLY discussed 3 times a week alongside Higgsfield AI. Today is NOT an AI tools day—do NOT mention AI tools, artificial intelligence platforms, or Higgsfield in the main story or reflections. Keep today's story 100% focused on human resilience, creativity, relationships, faith, and practical life shifts.`}
4. Introduce a practical opportunity (${isHiggsfieldDay ? 'AI as an accessibility/creative bridge via Higgsfield, system automation, funnel building, or creative adapting' : 'creative adapting, human connection, purposeful habits, mentorship, or building smarter daily routines'}) that connects emotionally and practically to the story.
5. Offer practical guidance.
6. Point back toward believable, emotionally earned hope—showing that someone does not have to return to their former life to build an extraordinary future filled with new meaning, relationships, independence, and joy.

KEY CONCEPTS TO REFERENCE DYNAMICALLY (SELECTIVELY — NEVER FORCE ALL AT ONCE):
- Constraint Advantage / Constraint-Based Thinking: Limitations force you to prioritize ruthlessly and focus on high-impact activities.
- 2-Minute Stress Dump: Writing down worries and racing thoughts at night to process stress, slow heart rate, and clear mental clutter.
- Glucose Wave Approach: Mapping and working with natural energy cycles (Peak Performance Window #1: 10:30 AM–12:30 PM, Peak Performance Window #2: 2:30 PM–4:30 PM, Dip: 12:30 PM–2:00 PM).${isLimitationsBookDay ? `
- Limitation Liberation Lifestyle: 7 shifts from "Limitations to Liberation" (Constraint Consciousness, Energy Sovereignty, Emotional Refinement, Problem Structuring, AI Amplification, Systematic Automation, Legacy Impact) — allowed today because today is the once-per-7-days feature.` : ''}
- Grandpa Sciortino's Basement Practice: Dr. Anthony J. Sciortino chiropractic practice, teaching Marchello to "weigh his blessings".

BRAND VOCABULARY & STRICT CONSTRAINTS:
- Frequently Use: Purpose, Calling, Opportunity, Perspective, Wisdom, Faith, Resilience, Possibility, Creator, Build, Serve, Encourage, Multiply, Gratitude, Innovation, Strength, Hope, Growth, Guide, Equip.
- NEVER Use (Banned AI tells, clichés & jargon): self-pity, self-pitying, stewardship, empower, empowerment, leverage (metaphorically), holistic, holistically, synergy, synergistic, paradigm, paradigm shift, catalyst, delve, dive deep, deeply (as intensifier), foster, nurture, elevate, transform, revolutionize, unlock, unleash, navigate (metaphorically), crucial, vital, paramount, invaluable, seamless, seamlessly, meticulous, meticulously, dynamic, testament, beacon, tapestry, landscape, heartbeat, furthermore, moreover, in addition, in summary, in conclusion.
- NEVER Use opening clichés like "In today's fast-paced digital world..." or "In the modern era...".
- NEVER use anaphora, rhyming patterns of three, or negative contrast parallelism ("it's not X, it's Y"). Frame positively and directly instead.

Write a daily blog post for today: ${todayDateStr}.
The theme for this month is: ${currentMonthTheme}.

The visual design style for this month is: ${currentMonthArtStyle.name}.
Visual theme parameters:
- Color Palette: ${currentMonthArtStyle.colorPalette}.
- Mood: ${currentMonthArtStyle.mood}.
- Style: ${currentMonthArtStyle.style}.
- Geometry: ${currentMonthArtStyle.geometry}.
- Textures: ${currentMonthArtStyle.textures}.
- Today's Holiday / Seasonal Highlight: ${currentHolidayHighlight.name} (${currentHolidayHighlight.highlight}).

CRITICAL - IMAGE PROMPT GENERATION RULES:
When writing the "image_prompt" in the JSON response, follow these strict creative guidelines:
1. Cover the exact contents, core concept, and title of today's post in visual, metaphorical terms.
2. Abstract, Cinematic, Artistic, Illustrated, 3D: The visual must represent the post's topic through tangible, high-end 3D sculptural and architectural metaphors.
3. ABSOLUTELY NO PEOPLE OR HUMAN FIGURES: Do NOT generate actual people, faces, silhouettes, crowds, or hands. Keep it purely conceptual, architectural, sculptural, and atmospheric.
4. STRICTLY NO TEXT OR WORDS: Do NOT render letters, typography, slogans, titles, captions, watermarks, or logos.
5. Harmonize with this month's color palette (${currentMonthArtStyle.colorPalette}) and geometric style, while branching off with highlights from today's holiday/seasonal highlight (${currentHolidayHighlight.name}: ${currentHolidayHighlight.highlight}).
6. Safety Filters: Do NOT mention medical terms, diseases, physical limitations, or wheelchairs in the image prompt. Communicate triumph, clarity, and breakthrough through visual composition alone.

CRITICAL - BLOG CONTENT DIVERSITY RULE (60-90 ARTICLE ANTI-REPETITION SYSTEM):
To ensure every automated daily blog post feels fresh, unique, and timely, you MUST NOT repeat topics, characters, circumstances, emotional themes, storytelling structures, introductions, metaphors, or conclusions from the last 60-90 published articles.
- NEVER repeat the same underlying story with different character names or swapped scenery.
- Give today's article a genuinely distinct subject, narrative identity, opening hook, central metaphor, and emotional takeaway.
- Avoid repetitive calendar/time-based clichés (end-of-month, Monday motivation, seasonal transitions) on consecutive days.

${diversityLedger}

Detailed view of the 10 most recent blog posts:
${recentPostsContext}

SEARCH OPTIMIZATION STANDARDS (SEO/GEO):
Every blog post must be optimized for search engine discoverability (Google, AI-powered search engines, voice assistants, and Generative Engine Optimization).
1. Primary Keyword: Focus on a specific primary keyword related to the post's topic (e.g. "AI transcription hacks", "design constraints", "resilient mindset").
2. Body Structure:
   - Headings: Use semantic heading tags (<h2> and <h3>, NOT <h1>) sparingly and naturally only where a genuine shift in scene or reflection calls for one—never add unnecessary headings that interrupt story flow.
   - Intro: Open naturally and memorably in a way that hooks the reader emotionally and weaves in the primary keyword without feeling mechanical.
   - Formatting: Use scannable paragraphs (2-4 sentences), with occasional blockquotes or brief lists only where they serve the piece—let prose flow smoothly with natural transitions.
   - FAQ: Include a short Frequently Asked Questions section at the end of the body (formatted with <h3> tags for questions and <p> for answers) if appropriate, to match featured snippet formats.
   - Internal Links: Incorporate 1-2 natural internal links in the HTML body, varying which pages you link across articles instead of defaulting to the same page every day. You may ONLY link to the following paths/slugs:
     - "/story" (My Story / Timeline)
     - "/services" (Keynotes, Creative AI, Web Building Services)
     - "/speaking" (Booking info)
     - "/chelloai" (ChelloAI helper)
     - "/accessible-aim" (Accessible AIM initiative)
     - Specific article IDs from the recent posts list above (e.g. "/hub" or linking to previous article IDs like "acceptance", "skydiving", "avatar", "win-matrix").
     Format links as: <a href="/story" target="_blank" rel="noopener noreferrer">my story</a>. ALL links in blog posts (both internal and external) MUST include target="_blank" rel="noopener noreferrer" so they open in a new tab. Do NOT include domain names in internal links.
   - External Links: Include natural links to authoritative external articles/sources used in generating this post${isLimitationsBookDay ? `, plus <a href="https://www.limitationstoliberation.com/" target="_blank" rel="noopener noreferrer">"Limitations to Liberation" book</a>` : ''}${isHiggsfieldDay ? `, plus <a href="${HIGGSFIELD_AFFILIATE_URL}" target="_blank" rel="noopener noreferrer">${selectedAnchorText}</a>` : ''}, or <a href="/accessible-aim" target="_blank" rel="noopener noreferrer">Accessible AIM</a>.
   - Resonant Conclusion: End with a fresh, emotionally earned closing image or reflection (never a predictable formulaic summary) paired with a natural call-to-action and contextual links. (Note: Do NOT manually write the Chello AI sign-off or the Glossary HTML inside "body"—you MUST populate "glossary_words" with 3 to 5 key words and concise definitions from today's story, and "sourced_resources" with clean, direct canonical URLs to the real external articles used in today's story; the publisher will format and append the Chello AI sign-off and Glossary cleanly at the very end.)

Your writing must strictly follow these instructions:
1. Title Craft: Every blog "title" MUST be short, powerful, enticing, and interest-provoking—like a great song name (ideally 2-6 words, under 50 characters, no clunky colons or long subtitles). Put full SEO keyword phrasing in "meta_title", while keeping the visible "title" magnetic and memorable.
2. Tone: Follow the brand voice tone guidelines (Honest, emotionally alive, encouraging, conversational, direct).
3. Narrative Depth & Structure: Follow the search optimization guidelines while crafting a deeply developed story arc:
   - Fully develop characters, circumstances, emotional experiences, turning points, discoveries, and meaningful conclusions.
   - Include practical reflections readers can genuinely apply to their own lives.
   - Keep paragraphs scannable (2-4 sentences), mixing short punchy beats with rich narrative scenes.
4. Length & Quality Discipline: Target approximately 1,800 - 2,500 words when appropriate for the story. Always prioritize quality, emotional truth, and vivid storytelling over hitting a word count—NEVER pad articles with filler or repetitive motivational statements.
5. Closing Signature: End the body text with this exact signature quote: "Much love, party people! That was awesome, the next one will only be better!"

You must return a raw JSON object containing exactly these fields (no markdown wrapper, just JSON):
{
  "title": "A short, powerful, curiosity-provoking title like a song name (2-6 words, under 50 characters, no long colon subtitles)",
  "desc": "A one-sentence summary of the daily lesson",
  "tag": "Choose exactly one: 'Story Notes', 'AI and Accessibility', 'Lessons From Limitation', 'Tools I Use', 'Daily Inspiration'",
  "body": "HTML formatted body content matching the heading hierarchy, list formatting, FAQ, and internal/external links instructions above. Do not output markdown inside the body string, only HTML.",
  "image_prompt": "A detailed, descriptive prompt for an abstract, cinematic, artistic, illustrated 3D render representing the exact topic, title, and core metaphor of today's post. Must be purely conceptual without any people, faces, human silhouettes, hands, text, letters, logos, or watermarks. Must weave in this month's color palette and geometry with today's holiday highlight.",
  "meta_title": "A compelling meta title designed to maximize click-through rate",
  "meta_description": "A compelling meta description designed to maximize click-through rate (under 160 characters)",
  "url_slug": "A clean, URL-safe slug containing the primary keyword (lowercase, hyphen-separated)",
  "primary_keyword": "The primary keyword targeted by this post",
  "secondary_keywords": ["2-3 related phrases or semantic keyword variations"],
  "search_intent_classification": "e.g., Informational, Transactional, Navigational",
  "suggested_internal_links": ["List of suggested internal links from this post"],
  "image_alt_text": "Descriptive, keyword-aligned alt text for the featured image",
  "social_sharing_title": "Optimized headline for social platforms",
  "social_sharing_description": "Engaging summary for social platforms",
  "story_metadata": {
    "topic": "Specific subject/domain of today's article",
    "primary_emotion": "Single distinct core emotion explored today (must differ from recent posts, e.g. 'Quiet Defiance', 'Wonder', 'Tenderness', 'Stubborn Joy', 'Curiosity', 'Relief', 'Belonging')",
    "characters": ["Main character(s) or real figure(s) with brief age/profession/background, e.g. 'Original fiction: Elena, 58, retired violinist' or 'Verified historical: Ludwig van Beethoven'"],
    "circumstance": "Core life-changing circumstance or turning point explored",
    "emotional_theme": "Specific emotional arc and takeaway",
    "storytelling_structure": "e.g. Original Fiction | Verified Real-Life | Historical Account | Scientific Study | Word Study | Monster Storytelling | Faith & Community",
    "introduction_hook": "1-sentence summary of the opening scene",
    "metaphor": "Central visual or conceptual metaphor used",
    "conclusion_takeaway": "1-sentence summary of the closing reflection"
  },
  "glossary_words": [
    { "word": "Key term or memorable word from today's story", "definition": "Clear, warm 1-sentence explanation of what it means in this story" }
  ],
  "sourced_resources": [
    { "title": "Exact title of verified external article or source used in generating this post", "url": "https://verified-direct-link-to-article" }
  ]
}`;

        const articlePayload = {
            contents: [{ parts: [{ text: promptSystem }] }],
            generationConfig: {
                maxOutputTokens: 16384,
                responseMimeType: "application/json",
                responseSchema: {
                    type: "object",
                    properties: {
                        title: { type: "string" },
                        desc: { type: "string" },
                        tag: {
                            type: "string",
                            enum: ["Story Notes", "AI and Accessibility", "Lessons From Limitation", "Tools I Use", "Daily Inspiration"]
                        },
                        body: { type: "string" },
                        image_prompt: { type: "string" },
                        meta_title: { type: "string" },
                        meta_description: { type: "string" },
                        url_slug: { type: "string" },
                        primary_keyword: { type: "string" },
                        secondary_keywords: { type: "array", items: { type: "string" } },
                        search_intent_classification: { type: "string" },
                        suggested_internal_links: { type: "array", items: { type: "string" } },
                        image_alt_text: { type: "string" },
                        social_sharing_title: { type: "string" },
                        social_sharing_description: { type: "string" },
                        story_metadata: {
                            type: "object",
                            properties: {
                                topic: { type: "string" },
                                primary_emotion: { type: "string" },
                                characters: { type: "array", items: { type: "string" } },
                                circumstance: { type: "string" },
                                emotional_theme: { type: "string" },
                                storytelling_structure: { type: "string" },
                                introduction_hook: { type: "string" },
                                metaphor: { type: "string" },
                                conclusion_takeaway: { type: "string" }
                            },
                            required: [
                                "topic", "primary_emotion", "characters", "circumstance", "emotional_theme",
                                "storytelling_structure", "introduction_hook", "metaphor", "conclusion_takeaway"
                            ]
                        },
                        glossary_words: {
                            type: "array",
                            minItems: 3,
                            items: {
                                type: "object",
                                properties: {
                                    word: { type: "string" },
                                    definition: { type: "string" }
                                },
                                required: ["word", "definition"]
                            }
                        },
                        sourced_resources: {
                            type: "array",
                            items: {
                                type: "object",
                                properties: {
                                    title: { type: "string" },
                                    url: { type: "string" }
                                },
                                required: ["title", "url"]
                            }
                        }
                    },
                    required: [
                        "title", "desc", "tag", "body", "image_prompt",
                        "meta_title", "meta_description", "url_slug", "primary_keyword",
                        "secondary_keywords", "search_intent_classification", "suggested_internal_links",
                        "image_alt_text", "social_sharing_title", "social_sharing_description",
                        "story_metadata", "glossary_words", "sourced_resources"
                    ]
                }
            }
        };

        const groundedArticlePayload = {
            ...articlePayload,
            tools: [{ google_search: {} }]
        };

        let generatedArticle = null;
        let activeTextModel = null;
        let lastTextError = null;
        let groundedResources = [];

        const extractGroundingResources = (candidate) => {
            const chunks = candidate?.groundingMetadata?.groundingChunks || [];
            return chunks
                .filter(c => c?.web?.uri && /^https?:\/\//i.test(c.web.uri))
                .map(c => ({
                    title: (c.web.title || c.web.uri).trim(),
                    url: c.web.uri.trim()
                }));
        };

        for (const modelName of textCandidateModels) {
            try {
                console.log(`Attempting article generation with Gemini model: "${modelName}" (with Google Search grounding)...`);
                const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
                let geminiRes;
                try {
                    geminiRes = await postGeminiWithRetry(geminiUrl, groundedArticlePayload);
                } catch (groundErr) {
                    if (groundErr.statusCode === 400) {
                        console.warn(`Notice: "${modelName}" rejected Google Search + JSON schema (${groundErr.message.slice(0, 140)}). Retrying without search tool...`);
                        geminiRes = await postGeminiWithRetry(geminiUrl, articlePayload);
                    } else {
                        throw groundErr;
                    }
                }
                const candidate = geminiRes?.candidates?.[0];
                const foundGroundings = extractGroundingResources(candidate);
                if (foundGroundings.length > 0) {
                    groundedResources = foundGroundings;
                    console.log(`✓ Grounded with ${foundGroundings.length} verified source(s): ${foundGroundings.slice(0, 5).map(r => r.url).join(', ')}`);
                }
                const rawText = extractCandidateText(candidate);

                if (!rawText) {
                    throw new Error(`Empty text candidate returned (finishReason: ${candidate?.finishReason || 'unknown'}).`);
                }

                let cleanedText = rawText.trim();
                if (cleanedText.startsWith("```")) {
                    cleanedText = cleanedText.replace(/^```(json)?\s*/i, "").replace(/\s*```$/, "").trim();
                }

                const parsed = JSON.parse(cleanedText);
                if (!parsed.title || !parsed.body) {
                    throw new Error("Parsed JSON missing required title or body.");
                }

                generatedArticle = parsed;
                activeTextModel = modelName;
                console.log(`✓ Successfully generated article using model: "${modelName}"`);
                break;
            } catch (err) {
                console.warn(`Warning: Text model "${modelName}" failed: ${err.message}`);
                lastTextError = err;
            }
        }

        if (!generatedArticle) {
            throw new Error(`CRITICAL: All Gemini text models failed to generate today's article. Last error: ${lastTextError ? lastTextError.message : 'Unknown error'}`);
        }

        // Programmatic enforcement: all links open in new tab, closing signature, Chello AI sign-off, and Glossary of Resources & Main Words to Remember
        const escapeHtmlAttr = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const enforceNewTabLinks = (html) => {
            if (!html) return html;
            return html.replace(/<a\b([^>]*?)>/gi, (match, attrs) => {
                let updated = attrs.replace(/\s*target\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
                updated = updated.replace(/\s*rel\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
                return `<a${updated} target="_blank" rel="noopener noreferrer">`;
            });
        };

        // Resolve Google Vertex grounding redirect URLs to clean, direct canonical URLs
        const resolveCanonicalUrl = (rawUrl, depth = 0) => new Promise((resolve) => {
            if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return resolve(null);
            const trimmed = rawUrl.trim();
            if (!/vertexaisearch\.cloud\.google\.com/i.test(trimmed)) return resolve(trimmed);
            if (depth >= 4) return resolve(null);
            try {
                const u = new URL(trimmed);
                const req = https.request({
                    hostname: u.hostname,
                    path: u.pathname + u.search,
                    method: 'HEAD',
                    timeout: 5000,
                    headers: { 'User-Agent': 'Mozilla/5.0' }
                }, (res) => {
                    res.resume();
                    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                        const nextUrl = new URL(res.headers.location, trimmed).toString();
                        resolve(resolveCanonicalUrl(nextUrl, depth + 1));
                    } else {
                        resolve(/vertexaisearch\.cloud\.google\.com/i.test(trimmed) ? null : trimmed);
                    }
                });
                req.on('timeout', () => { req.destroy(); resolve(null); });
                req.on('error', () => resolve(null));
                req.end();
            } catch (_) {
                resolve(null);
            }
        });

        const finalizeArticleBody = async (articleObj, searchSources = []) => {
            if (!articleObj || !articleObj.body) return;

            // 1. Higgsfield enforcement on scheduled AI-tool days (3x/week)
            if (isHiggsfieldDay && !articleObj.body.includes(HIGGSFIELD_AFFILIATE_URL)) {
                console.log(`Notice: Post body omitted Higgsfield link. Programmatically integrating affiliate link with anchor "${selectedAnchorText}"...`);
                const endorsementParagraph = `<p>When it comes to visual storytelling, image creation, video workflows, and design integration, I rely heavily on <a href="${HIGGSFIELD_AFFILIATE_URL}" target="_blank" rel="noopener noreferrer">${selectedAnchorText}</a>. With its wide variety of creative AI tools, it acts as a practical creative amplifier in my daily stack.</p>`;
                if (articleObj.body.includes('<h3>Frequently Asked Questions</h3>')) {
                    articleObj.body = articleObj.body.replace('<h3>Frequently Asked Questions</h3>', `${endorsementParagraph}\n<h3>Frequently Asked Questions</h3>`);
                } else {
                    articleObj.body = `${articleObj.body}\n${endorsementParagraph}`;
                }
            }

            // 2. Strip any duplicate signature, Chello AI sign-off, or glossary before appending canonical blocks
            let cleaned = articleObj.body;
            cleaned = cleaned.replace(/<section class="blog-glossary"[\s\S]*?<\/section>/gi, "");
            cleaned = cleaned.replace(/<p class="chello-ai-signoff"[\s\S]*?<\/p>/gi, "");
            cleaned = cleaned.replace(/<p[^>]*>\s*(<strong>|<em>|"|'|“|”)*\s*Much\s*love,?\s*party\s*people!.*?(<\/strong>|<\/em>|"|'|“|”)*\s*<\/p>/gi, "");
            cleaned = cleaned.replace(/"??Much\s*love,?\s*party\s*people!.*?better!"??/gi, "");
            cleaned = enforceNewTabLinks(cleaned.trim());

            // 3. Collect clean, direct canonical URLs for articles actually cited/sourced in THIS draft
            const resourceMap = new Map();
            const addResource = async (url, title) => {
                if (!url || !/^https?:\/\//i.test(url)) return;
                const resolved = await resolveCanonicalUrl(url.trim());
                if (!resolved || /vertexaisearch\.cloud\.google\.com/i.test(resolved)) return;
                if (resolved.includes('higgsfield.ai')) return;
                if (!resourceMap.has(resolved)) {
                    resourceMap.set(resolved, (title || resolved).replace(/<[^>]+>/g, '').trim());
                }
            };
            if (Array.isArray(articleObj.sourced_resources)) {
                for (const r of articleObj.sourced_resources) {
                    if (r && r.url) await addResource(r.url, r.title);
                }
            }
            const bodyLinkRegex = /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
            const bodyLinks = [];
            let m;
            while ((m = bodyLinkRegex.exec(cleaned)) !== null) {
                bodyLinks.push([m[1], m[2]]);
            }
            for (const [u, t] of bodyLinks) {
                await addResource(u, t);
            }
            // Only fall back to resolved grounding chunks if no explicit external article URLs were cited
            if (resourceMap.size === 0 && Array.isArray(searchSources)) {
                for (const g of searchSources.slice(0, 4)) {
                    await addResource(g.url, g.title);
                }
            }

            // 4. Build Marchello signature + Chello AI sign-off + Glossary of Resources & Main Words to Remember
            const signatureBlock = `<p style="margin-top: 20px; color: var(--color-teal);"><strong><em>"Much love, party people! That was awesome, the next one will only be better!"</em></strong></p>`;
            const chelloSignOffBlock = `<p class="chello-ai-signoff" style="margin-top: 14px; font-size: 0.92rem; color: var(--color-gray-steel); border-top: 1px solid var(--color-gray-border); padding-top: 12px;"><em>— Written, sourced, cited, and published by <a href="/chelloai" target="_blank" rel="noopener noreferrer">Chello AI</a>, Marchello Sciortino's creative AI assistant.</em></p>`;

            const wordsHtml = Array.isArray(articleObj.glossary_words) && articleObj.glossary_words.length > 0
                ? `<h4>Main Words to Remember</h4><ul>${articleObj.glossary_words.map(w => `<li><strong>${escapeHtmlAttr(w.word)}:</strong> ${escapeHtmlAttr(w.definition)}</li>`).join('')}</ul>`
                : '';

            const resourcesList = [...resourceMap.entries()];
            const resourcesHtml = resourcesList.length > 0
                ? `<h4>Sourced Articles &amp; Resources</h4><ul>${resourcesList.map(([u, t]) => `<li><a href="${escapeHtmlAttr(u)}" target="_blank" rel="noopener noreferrer">${escapeHtmlAttr(t)}</a></li>`).join('')}</ul>`
                : `<h4>Sourced Articles &amp; Resources</h4><p>Original creative narrative — explore more on <a href="/story" target="_blank" rel="noopener noreferrer">Marchello's Story</a> and <a href="/chelloai" target="_blank" rel="noopener noreferrer">Chello AI</a>.</p>`;

            const glossaryBlock = `<section class="blog-glossary" style="margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--color-gray-border);"><h3>Glossary of Resources &amp; Main Words to Remember</h3>${wordsHtml}${resourcesHtml}</section>`;

            articleObj.body = enforceNewTabLinks(`${cleaned}\n${signatureBlock}\n${chelloSignOffBlock}\n${glossaryBlock}`);
        };

        await finalizeArticleBody(generatedArticle, groundedResources);

        // Pre-publish Quality-Control Review Gate (Programmatic + Editorial AI Review, up to 2 revision passes; fail-closed)
        console.log("Running pre-publish quality-control review...");
        for (let qcAttempt = 1; qcAttempt <= 3; qcAttempt++) {
            const progQC = runProgrammaticQualityChecks(generatedArticle, {
                diversityWindow,
                isHiggsfieldDay,
                isLimitationsBookDay
            });
            console.log(`QC Attempt ${qcAttempt} — Programmatic Check: ${progQC.passed ? 'PASS' : 'FAIL'} (${progQC.wordCount} words)`);
            if (progQC.warnings.length > 0) {
                console.warn(`QC Warnings: ${progQC.warnings.join(' | ')}`);
            }

            let editorialQC = null;
            if (progQC.passed) {
                editorialQC = await runEditorialQualityReview(generatedArticle, diversityLedger, activeTextModel);
                console.log(`QC Attempt ${qcAttempt} — Editorial Review: ${editorialQC.passed ? 'PASS' : 'FAIL'} | Scores: ${JSON.stringify(editorialQC.scores)}`);
            }

            const allIssues = [
                ...progQC.issues,
                ...(editorialQC && !editorialQC.passed ? (editorialQC.issues || []) : [])
            ];

            if (progQC.passed && editorialQC && editorialQC.passed) {
                console.log("✓ Quality-control review PASSED. Proceeding to image generation and publishing.");
                break;
            }

            console.warn(`QC Attempt ${qcAttempt} failed with ${allIssues.length} issue(s): ${allIssues.join(' | ')}`);

            if (qcAttempt === 3) {
                throw new Error(`QUALITY CONTROL FAILED — Aborting publish to prevent low-quality or non-compliant article. Issues: ${allIssues.join(' | ')}`);
            }

            // Request a targeted revision from Gemini using the previous draft + exact QC feedback
            console.log(`Requesting targeted revision ${qcAttempt}/2 from Gemini to resolve quality-control issues...`);
            const revisionPrompt = `${promptSystem}

CRITICAL REVISION REQUIRED — YOUR PREVIOUS DRAFT FAILED PRE-PUBLISH QUALITY CONTROL.
Previous Draft Title: "${generatedArticle.title}"
Previous Draft Word Count: ${progQC.wordCount} words
Fix EVERY issue listed below while preserving all brand voice, SEO, link, song-style short title (2-6 words), long-form narrative depth (~1,800-2,500 words), and schema requirements:
- Issues to fix:
${allIssues.map((iss, i) => `  ${i + 1}. ${iss}`).join('\n')}
${editorialQC && editorialQC.revision_guidance ? `- Editor Guidance: ${editorialQC.revision_guidance}` : ''}

Return ONLY the complete, improved raw JSON object matching the exact schema.`;

            const revPayload = {
                ...articlePayload,
                contents: [{ parts: [{ text: revisionPrompt }] }]
            };
            const revGroundedPayload = { ...revPayload, tools: [{ google_search: {} }] };
            const revUrl = `https://generativelanguage.googleapis.com/v1beta/models/${activeTextModel}:generateContent`;
            let revRes;
            try {
                revRes = await postGeminiWithRetry(revUrl, revGroundedPayload);
            } catch (revErr) {
                if (revErr.statusCode === 400) {
                    revRes = await postGeminiWithRetry(revUrl, revPayload);
                } else {
                    throw revErr;
                }
            }
            const revCandidate = revRes?.candidates?.[0];
            // Replace (never carry over stale) grounding resources for the revised draft
            groundedResources = extractGroundingResources(revCandidate);
            const revRawText = extractCandidateText(revCandidate);
            if (!revRawText) {
                throw new Error("QUALITY CONTROL FAILED — Revision attempt returned empty content.");
            }
            const revCleaned = revRawText.trim().replace(/^```(json)?\s*/i, "").replace(/\s*```$/, "").trim();
            const revised = JSON.parse(revCleaned);
            if (!revised.title || !revised.body) {
                throw new Error("QUALITY CONTROL FAILED — Revised JSON missing title or body.");
            }
            generatedArticle = revised;
            await finalizeArticleBody(generatedArticle, groundedResources);
        }

        // Ensure globally unique URL slug and image filename (preventing overwrites or URL collisions)
        const blogAssetsDir = path.join(__dirname, '..', 'assets', 'blog');
        let baseSlug = sanitizeId(generatedArticle.url_slug || generatedArticle.title || articleId);
        if (!baseSlug) baseSlug = articleId;

        const slugAlreadyUsed = articles.some(a => a.id !== articleId && sanitizeId(a.url_slug || '') === baseSlug);
        const imageAlreadyExists = fs.existsSync(path.join(blogAssetsDir, `${baseSlug}.webp`));
        if (slugAlreadyUsed || imageAlreadyExists) {
            baseSlug = `${baseSlug}-${sanitizeId(todayDateStr)}`;
        }
        generatedArticle.url_slug = baseSlug;

        console.log(`Generated Article Title: "${generatedArticle.title}"`);
        console.log(`Tag: ${generatedArticle.tag}`);
        console.log(`Unique URL Slug: ${generatedArticle.url_slug}`);

        // Step 2: Dedicated Image Prompt Rewriter
        console.log("Rewriting image prompt to resonate directly with title, metaphor, month palette, and seasonal highlight...");

        const dailyStyleVariations = [
            "3D sculptural minimalism with refractive glass and warm metals",
            "isometric architectural concept art with dramatic lighting",
            "surreal conceptual 3D illustration with floating dimensional geometry",
            "hyper-detailed cinematic 3D octane render with subsurface scattering",
            "abstract geometric spatial installation with volumetric fog and rim lighting",
            "futuristic architectural diorama with layered textures and internal glow"
        ];
        const selectedDailyStyle = dailyStyleVariations[(dayOfMonth - 1) % dailyStyleVariations.length];

        const promptRewriterSystem = `You are a world-class concept artist and 3D art director.
Your task is to write a single, rich, highly-detailed image generation prompt for a blog post's featured cover artwork.

ARTICLE CONTEXT:
- Title: "${generatedArticle.title}"
- Summary/Description: "${generatedArticle.desc}"
- Key Topic & Metaphor: "${generatedArticle.primary_keyword || generatedArticle.tag}"
- Article Excerpt: "${(generatedArticle.body || '').replace(/<[^>]+>/g, ' ').slice(0, 400).trim()}..."

STRICT VISUAL DIRECTION & CONSTRAINTS:
1. Resonate Directly with Content: The artwork MUST visually express the specific topic, metaphor, and title of this post in a tangible, symbolic form (e.g. if the post is about energy cycles, show rhythmic oscillating sculptural waveforms; if about structural freedom, show an elegant architectural framework).
2. Art Style: Abstract, cinematic, artistic, illustrated, 3D render (${selectedDailyStyle}).
3. NO HUMAN FIGURES: Absolutely NO actual people, human silhouettes, faces, bodies, or hands. Keep it purely conceptual, sculptural, architectural, and atmospheric.
4. STRICTLY NO TEXT: Absolutely NO text, letters, words, titles, typography, slogans, watermark, or logos in the image.
5. Monthly Color Palette & Materials:
   - Base Palette: ${currentMonthArtStyle.colorPalette}
   - Textures & Geometry: ${currentMonthArtStyle.geometry}, ${currentMonthArtStyle.textures}
   - Mood: ${currentMonthArtStyle.mood}
6. Holiday / Seasonal Accent:
   - Branch off with subtle visual highlights from today's seasonal theme: ${currentHolidayHighlight.name} (${currentHolidayHighlight.highlight}).
7. Composition & Lighting: 16:9 widescreen cinematic composition, raytraced volumetric lighting, glowing edges, atmospheric depth, editorial museum quality.
8. Output Format: Return ONLY the final prompt string (no markdown, no quotes, no conversational intro). Keep it between 60 and 120 words.`;

        let tailoredImagePrompt = generatedArticle.image_prompt || "";
        const rewriterModels = activeTextModel
            ? [activeTextModel, ...textCandidateModels.filter(m => m !== activeTextModel)]
            : textCandidateModels;

        for (const rwModel of rewriterModels.slice(0, 3)) {
            try {
                const rewriterUrl = `https://generativelanguage.googleapis.com/v1beta/models/${rwModel}:generateContent`;
                const rewriterRes = await postGeminiWithRetry(rewriterUrl, {
                    contents: [{ parts: [{ text: promptRewriterSystem }] }],
                    generationConfig: {
                        temperature: 0.7,
                        maxOutputTokens: 400
                    }
                });
                const candText = extractCandidateText(rewriterRes?.candidates?.[0]);
                if (candText && candText.trim().length > 25) {
                    tailoredImagePrompt = candText.trim().replace(/^["']|["']$/g, '');
                    console.log(`✓ Image prompt rewritten successfully via "${rwModel}".`);
                    break;
                }
            } catch (rewriteErr) {
                console.warn(`Prompt rewriter attempt with "${rwModel}" failed: ${rewriteErr.message}`);
            }
        }

        const imagePromptText = `${tailoredImagePrompt}. 16:9 widescreen cinematic composition, premium abstract 3D illustrated conceptual artwork, ${selectedDailyStyle}, ${currentMonthArtStyle.colorPalette}, ${currentHolidayHighlight.highlight}, strictly no people, no human silhouettes, no faces, no hands, strictly no text, no words, no letters, no logos, no watermark, 8k render, masterpiece.`;
        console.log(`Final image prompt: "${imagePromptText}"`);

        // Step 3: Strictly Enforced Google Gemini API Multimodal Image Generation
        console.log("Generating featured artwork via Google Gemini API multimodal generateContent...");
        let imageBuffer = null;
        let lastImageError = null;

        const generationConfigs = [
            {
                label: "TEXT+IMAGE (16:9)",
                config: {
                    responseModalities: ["TEXT", "IMAGE"],
                    imageConfig: { aspectRatio: "16:9" }
                }
            },
            {
                label: "TEXT+IMAGE",
                config: {
                    responseModalities: ["TEXT", "IMAGE"]
                }
            },
            {
                label: "IMAGE",
                config: {
                    responseModalities: ["IMAGE"]
                }
            }
        ];

        for (const modelName of imageCandidateModels) {
            for (const variant of generationConfigs) {
                try {
                    console.log(`Attempting Gemini image generation with "${modelName}" [${variant.label}]...`);
                    const genUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
                    const payload = {
                        contents: [{
                            parts: [{
                                text: `Generate a high-resolution 16:9 widescreen abstract 3D conceptual artwork matching this art direction (strictly no people, no faces, no hands, no text, no letters, no logos, no watermarks): ${imagePromptText}`
                            }]
                        }],
                        generationConfig: variant.config
                    };

                    const responseData = await postGeminiWithRetry(genUrl, payload);
                    imageBuffer = extractCandidateImageBuffer(responseData);

                    if (imageBuffer && imageBuffer.length > 5000) {
                        console.log(`✓ Image generated successfully via Google Gemini API ("${modelName}" [${variant.label}], ${(imageBuffer.length / 1024).toFixed(1)} KB raw).`);
                        break;
                    } else {
                        imageBuffer = null;
                        console.warn(`Notice: "${modelName}" [${variant.label}] returned no inline image data.`);
                    }
                } catch (geminiErr) {
                    lastImageError = geminiErr;
                    console.warn(`Gemini image attempt ("${modelName}" [${variant.label}]) failed: ${geminiErr.message}`);
                    // Skip remaining config variants if the model itself is 404 Not Found or 403 Forbidden
                    if (geminiErr.statusCode === 404 || geminiErr.statusCode === 403) {
                        break;
                    }
                }
            }
            if (imageBuffer) break;
        }

        if (!imageBuffer) {
            throw new Error(`CRITICAL: Failed to generate featured image via Google Gemini API across all candidate models. Last error: ${lastImageError ? lastImageError.message : 'No image buffer returned'}`);
        }

        // Step 4: Compress and save side-by-side .webp, .jpg, and .png
        const relativeImageSrc = await processAndSaveBlogImages(imageBuffer, generatedArticle.url_slug, blogAssetsDir);

        // Step 5: Append new post and write back
        const newPost = {
            id: articleId,
            title: generatedArticle.title,
            tag: generatedArticle.tag,
            desc: generatedArticle.desc,
            date: todayDateStr,
            image: relativeImageSrc,
            body: generatedArticle.body,
            meta_title: generatedArticle.meta_title,
            meta_description: generatedArticle.meta_description,
            url_slug: generatedArticle.url_slug,
            primary_keyword: generatedArticle.primary_keyword,
            secondary_keywords: generatedArticle.secondary_keywords || [],
            search_intent_classification: generatedArticle.search_intent_classification,
            suggested_internal_links: generatedArticle.suggested_internal_links || [],
            image_alt_text: generatedArticle.image_alt_text,
            social_sharing_title: generatedArticle.social_sharing_title,
            social_sharing_description: generatedArticle.social_sharing_description,
            story_metadata: generatedArticle.story_metadata || null
        };

        articles = articles.filter(a => a.id !== articleId);
        articles.push(newPost);

        console.log(`Writing article back to: ${articlesJsonPath}`);
        fs.writeFileSync(articlesJsonPath, JSON.stringify(articles, null, 4) + '\n', 'utf8');
        console.log("Database updated successfully. Daily generation complete.");

    } catch (e) {
        console.error("Daily Generation Process Failed:", e.message || e);
        process.exit(1);
    }
}

if (require.main === module) {
    run();
} else {
    module.exports = {
        runProgrammaticQualityChecks,
        runEditorialQualityReview,
        shouldFeatureHiggsfield,
        shouldFeatureLimitationsBook,
        getHiggsfieldAnchorText
    };
}
