import { requestUrl } from 'obsidian';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export interface BGGBoardGameItem {
    externalId: string;
    title: string;
    coverUrl: string;
    releaseDate: string;
    releaseState: 'Released' | 'Upcoming';
    genres: string[];
    developer: string;
    publishers: string[];
    creator: string[];
    summary: string;
}

async function requestBGGXml(url: string, apiKey: string, retries = 3): Promise<Document> {
    const token = (apiKey || '').trim();
    if (!token) {
        throw new Error('BGG Bearer Token missing. Please add it in Shelf plugin settings.');
    }

    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const response = await requestUrl({
                url,
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Accept': 'application/xml, text/xml, */*'
                }
            });

            if (response.status === 202 && attempt < retries) {
                await sleep(600 * (attempt + 1));
                continue;
            }

            const parser = new DOMParser();
            return parser.parseFromString(response.text, 'text/xml');
        } catch (e: unknown) {
            const status = (e as { status?: number })?.status;
            const msg = String((e as { message?: string })?.message || '');
            if ((status === 429 || status === 202 || msg.includes('429')) && attempt < retries) {
                await sleep(600 * (attempt + 1));
                continue;
            }
            if (status === 401 || msg.includes('401')) {
                throw new Error('BGG Bearer Token unauthorized (401). Please check your token in Shelf settings.');
            }
            throw e;
        }
    }

    throw new Error('BGG request failed after retries.');
}

function parseBGGThingItem(itemEl: Element): BGGBoardGameItem {
    const externalId = itemEl.getAttribute('id')?.trim() || '';

    const primaryNameEl = itemEl.querySelector('name[type="primary"]') || itemEl.querySelector('name');
    const title = primaryNameEl?.getAttribute('value')?.trim() || '';

    const imageText = itemEl.querySelector('image')?.textContent?.trim() || '';
    const thumbText = itemEl.querySelector('thumbnail')?.textContent?.trim() || '';
    const coverUrl = imageText || thumbText || '';

    const yearRaw = itemEl.querySelector('yearpublished')?.getAttribute('value')?.trim() || '';
    const yearNum = parseInt(yearRaw, 10);
    const hasValidYear = !isNaN(yearNum) && yearNum > 0;
    const releaseDate = hasValidYear ? String(yearNum) : '';
    const currentYear = new Date().getFullYear();
    const releaseState: 'Released' | 'Upcoming' = hasValidYear && yearNum > currentYear ? 'Upcoming' : 'Released';

    const genres = Array.from(itemEl.querySelectorAll('link[type="boardgamecategory"]'))
        .map(el => el.getAttribute('value')?.trim() || '')
        .filter(Boolean);

    const publishers = Array.from(itemEl.querySelectorAll('link[type="boardgamepublisher"]'))
        .map(el => el.getAttribute('value')?.trim() || '')
        .filter(Boolean);

    const creator = Array.from(itemEl.querySelectorAll('link[type="boardgamedesigner"]'))
        .map(el => el.getAttribute('value')?.trim() || '')
        .filter(Boolean);

    const summary = itemEl.querySelector('description')?.textContent?.trim() || '';

    return {
        externalId,
        title,
        coverUrl,
        releaseDate,
        releaseState,
        genres,
        developer: publishers[0] || '',
        publishers,
        creator,
        summary
    };
}

export async function searchBGG(query: string, apiKey: string): Promise<BGGBoardGameItem[]> {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) return [];

    const searchUrl = `https://boardgamegeek.com/xmlapi2/search?query=${encodeURIComponent(trimmedQuery)}&type=boardgame`;
    const searchDoc = await requestBGGXml(searchUrl, apiKey);

    const itemNodes = Array.from(searchDoc.querySelectorAll('items > item'));
    if (itemNodes.length === 0) return [];

    const lowerQuery = trimmedQuery.toLowerCase();
    const scoredItems = itemNodes.map((node, index) => {
        const id = node.getAttribute('id')?.trim() || '';
        const nameEl = node.querySelector('name[type="primary"]') || node.querySelector('name');
        const name = nameEl?.getAttribute('value')?.trim() || '';
        const lowerName = name.toLowerCase();
        const yearRaw = node.querySelector('yearpublished')?.getAttribute('value')?.trim() || '';
        const yearNum = parseInt(yearRaw, 10);
        const hasYear = !isNaN(yearNum) && yearNum > 0;

        let rank = 3;
        if (lowerName === lowerQuery) rank = 0;
        else if (lowerName.startsWith(lowerQuery)) rank = 1;
        else if (lowerName.includes(lowerQuery)) rank = 2;

        return {
            id,
            name,
            year: hasYear ? String(yearNum) : '',
            hasYear,
            rank,
            index
        };
    }).filter(item => Boolean(item.id));

    // Deduplicate by ID and sort by relevance
    const seenIds = new Set<string>();
    const uniqueSorted = scoredItems.filter(item => {
        if (seenIds.has(item.id)) return false;
        seenIds.add(item.id);
        return true;
    }).sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank;
        if (a.hasYear !== b.hasYear) return a.hasYear ? -1 : 1;
        return a.index - b.index;
    });

    const topItems = uniqueSorted.slice(0, 20);
    const idList = topItems.map(i => i.id).join(',');

    try {
        const thingUrl = `https://boardgamegeek.com/xmlapi2/thing?id=${encodeURIComponent(idList)}`;
        const thingDoc = await requestBGGXml(thingUrl, apiKey);
        const thingMap = new Map<string, BGGBoardGameItem>();

        Array.from(thingDoc.querySelectorAll('items > item')).forEach(el => {
            const parsed = parseBGGThingItem(el);
            if (parsed.externalId) {
                thingMap.set(parsed.externalId, parsed);
            }
        });

        const currentYear = new Date().getFullYear();
        return topItems.map(item => {
            const detailed = thingMap.get(item.id);
            if (detailed) {
                if (!detailed.title && item.name) detailed.title = item.name;
                return detailed;
            }
            const yNum = parseInt(item.year, 10);
            return {
                externalId: item.id,
                title: item.name,
                coverUrl: '',
                releaseDate: item.year,
                releaseState: !isNaN(yNum) && yNum > currentYear ? 'Upcoming' : 'Released',
                genres: [],
                developer: '',
                publishers: [],
                creator: [],
                summary: ''
            };
        });
    } catch {
        const currentYear = new Date().getFullYear();
        return topItems.map(item => {
            const yNum = parseInt(item.year, 10);
            return {
                externalId: item.id,
                title: item.name,
                coverUrl: '',
                releaseDate: item.year,
                releaseState: !isNaN(yNum) && yNum > currentYear ? 'Upcoming' : 'Released',
                genres: [],
                developer: '',
                publishers: [],
                creator: [],
                summary: ''
            };
        });
    }
}

export async function getBGGDetails(id: string, apiKey: string): Promise<BGGBoardGameItem | null> {
    const cleanId = String(id || '').trim();
    if (!cleanId) return null;

    const thingUrl = `https://boardgamegeek.com/xmlapi2/thing?id=${encodeURIComponent(cleanId)}`;
    const thingDoc = await requestBGGXml(thingUrl, apiKey);
    const itemEl = thingDoc.querySelector('items > item');
    if (!itemEl) return null;

    return parseBGGThingItem(itemEl);
}
