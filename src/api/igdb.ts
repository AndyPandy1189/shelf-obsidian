import { ShelfAny } from '../types';
import { requestUrl } from 'obsidian';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function postIGDB(body: string, clientId: string, accessToken: string, retries = 3): Promise<ShelfAny> {
    if (!clientId) throw new Error("IGDB Client ID missing");
    if (!accessToken) throw new Error("IGDB_401");

    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const response = await requestUrl({
                url: 'https://api.igdb.com/v4/games',
                method: 'POST',
                contentType: 'text/plain',
                headers: {
                    'Client-ID': clientId,
                    'Authorization': `Bearer ${accessToken}`,
                    'Accept': 'application/json'
                },
                body
            });
            // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- Dynamic API response
            return response.json;
        } catch (e: ShelfAny) {
            const status = (e as any)?.status;
            const msg = String((e as any)?.message || '');
            if (status === 401 || msg.includes('401')) {
                throw new Error("IGDB_401");
            }
            if ((status === 429 || msg.includes('429')) && attempt < retries) {
                await sleep(350 * (attempt + 1));
                continue;
            }
            throw e;
        }
    }
}

export async function fetchIGDBToken(clientId: string, clientSecret: string): Promise<string> {
    const response = await requestUrl({
        url: `https://id.twitch.tv/oauth2/token?client_id=${clientId}&client_secret=${clientSecret}&grant_type=client_credentials`,
        method: 'POST'
    });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access -- Dynamic API response
    return response.json.access_token;
}

export async function searchIGDB(query: string, clientId: string, accessToken: string) {
    const body = `search "${query}"; fields name, cover.url, first_release_date, slug, summary, rating, genres.name, involved_companies.developer, involved_companies.publisher, involved_companies.company.name, status; limit 10;`;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- Dynamic API response
    return await postIGDB(body, clientId, accessToken);
}

export async function getIGDBDetails(id: string, clientId: string, accessToken: string) {
    const cleanId = String(id).trim();
    const body = `where id = ${cleanId}; fields name, cover.url, first_release_date, slug, summary, rating, genres.name, involved_companies.developer, involved_companies.publisher, involved_companies.company.name, status; limit 1;`;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
    const json = await postIGDB(body, clientId, accessToken);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access -- Dynamic API response
    return Array.isArray(json) ? json[0] : undefined;
}
