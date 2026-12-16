import { verifyAlbumDownloadToken } from "../_security.js";

export async function onRequest(context) {
    const { request, env } = context;

    // Enforce allowed HTTP methods: only GET and HEAD
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', {
            status: 405,
            headers: {
                'Allow': 'GET, HEAD',
                'Content-Type': 'text/plain; charset=utf-8',
                'X-Content-Type-Options': 'nosniff'
            }
        });
    }

    const url = new URL(request.url);
    const origin = url.origin;

    // Strictly require a valid, unexpired HMAC token issued by /api/submit-free-gifts
    const token = url.searchParams.get('token') || '';
    const verification = await verifyAlbumDownloadToken(token, env);
    if (!verification.valid) {
        return new Response(
            request.method === 'HEAD' ? null : (verification.error || 'This download link is invalid or has expired. Please submit the Free Gifts form to get a fresh link.'),
            {
                status: 403,
                headers: {
                    'Content-Type': 'text/plain; charset=utf-8',
                    'Cache-Control': 'no-store, no-cache, must-revalidate',
                    'X-Content-Type-Options': 'nosniff',
                    'X-Robots-Tag': 'noindex, nofollow'
                }
            }
        );
    }

    // Fast-path for HEAD requests
    if (request.method === 'HEAD') {
        return new Response(null, {
            headers: {
                "Content-Type": "application/zip",
                "Content-Disposition": 'attachment; filename="Win_Anyway_Full_Album_Marchello_Sciortino.zip"',
                "Content-Length": "66156645",
                "Cache-Control": "private, no-store, no-cache, must-revalidate",
                "X-Content-Type-Options": "nosniff",
                "X-Robots-Tag": "noindex, nofollow"
            }
        });
    }

    const partPaths = [
        '/assets/free-gifts/win-anyway/album_part_1.bin',
        '/assets/free-gifts/win-anyway/album_part_2.bin',
        '/assets/free-gifts/win-anyway/album_part_3.bin',
        '/assets/free-gifts/win-anyway/album_part_4.bin'
    ];

    try {
        const fetchPart = async (partPath) => {
            if (context.env && context.env.ASSETS) {
                return context.env.ASSETS.fetch(new URL(partPath, origin));
            }
            return fetch(new URL(partPath, origin));
        };

        const responses = await Promise.all(partPaths.map(p => fetchPart(p)));
        for (const res of responses) {
            if (!res.ok) {
                return new Response(`Failed to load album part (${res.status})`, { status: 500 });
            }
        }

        const { readable, writable } = new TransformStream();
        const writer = writable.getWriter();

        const streamPromise = (async () => {
            try {
                for (const res of responses) {
                    const reader = res.body.getReader();
                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        await writer.write(value);
                    }
                }
            } catch (err) {
                console.error('[Stream Error]', err);
            } finally {
                await writer.close();
            }
        })();

        if (context.waitUntil) {
            context.waitUntil(streamPromise);
        }

        return new Response(readable, {
            headers: {
                "Content-Type": "application/zip",
                "Content-Disposition": 'attachment; filename="Win_Anyway_Full_Album_Marchello_Sciortino.zip"',
                "Content-Length": "66156645",
                "Cache-Control": "private, no-store, no-cache, must-revalidate",
                "X-Content-Type-Options": "nosniff",
                "X-Robots-Tag": "noindex, nofollow"
            }
        });
    } catch (e) {
        console.error("[Album Assembly Error]", e && e.message ? e.message : "Unknown error");
        return new Response('Error assembling album package', {
            status: 500,
            headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "X-Content-Type-Options": "nosniff"
            }
        });
    }
}
