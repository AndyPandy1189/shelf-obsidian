import { ShelfAny } from '../types';
import * as React from 'react';
import ShelfPlugin, { openFileRight } from '../main';
import { useMediaLibrary, MediaItem } from '../store/cache';
import { CalendarView } from './CalendarView';
import { CollectionsView } from './CollectionsView';
import { AddMediaModal } from './AddMediaModal';
import { TrackerModal } from './TrackerModal';
import { getTMDBDetails } from '../api/tmdb';
import { getIGDBDetails, fetchIGDBToken } from '../api/igdb';
import { getBGGDetails } from '../api/bgg';
import { getGoogleBooksDetails } from '../api/googleBooks';
import { getComicVineDetails } from '../api/comicVine';
import { getPokemonCardDetails, calculateFrontmatterVariantsValue, calculateFrontmatterTotalVariantCount } from '../api/tcgdex';
import { Notice } from 'obsidian';

export const App = ({ plugin }: { plugin: ShelfPlugin }) => {
    const items = useMediaLibrary(plugin);
    const [activeTab, setActiveTab] = React.useState<'Movies' | 'TV' | 'Board Games' | 'Video Games' | 'Books' | 'Comics & Manga' | 'Collections' | 'Calendar'>('Movies');
    const [selectedBinderPath, setSelectedBinderPath] = React.useState<string | null>(null);
    const [collectionsVersion, setCollectionsVersion] = React.useState<number>(0);
    const [isAddModalOpen, setIsAddModalOpen] = React.useState(false);
    const [trackingItem, setTrackingItem] = React.useState<MediaItem | null>(null);
    const [sortMode, setSortMode] = React.useState<'Title' | 'Release Date'>('Title');
    const [sortAscending, setSortAscending] = React.useState(true);
    const [groupMode, setGroupMode] = React.useState<'None' | 'Status'>('None');
    const [filterStatus, setFilterStatus] = React.useState<string>('All');
    const [filterCollection, setFilterCollection] = React.useState<string>('All');
    const [filterRating, setFilterRating] = React.useState<string>('All');
    const [filterReleaseState, setFilterReleaseState] = React.useState<string>('All');
    const [searchQuery, setSearchQuery] = React.useState<string>('');

    const [isRefreshing, setIsRefreshing] = React.useState(false);

    const refreshSingleItem = async (item: MediaItem) => {
        if (!item.externalId) throw new Error("No external ID");

        const t = (variable: string) => {
            let template = '';
            if (item.type === 'Movies') template = plugin.settings.movieTemplate;
            else if (item.type === 'TV') template = plugin.settings.tvTemplate;
            else if (item.type === 'Board Games') template = plugin.settings.boardGameTemplate;
            else if (item.type === 'Video Games') template = plugin.settings.gameTemplate;
            else if (item.type === 'Books') template = plugin.settings.bookTemplate;
            else if (item.type === 'Comics & Manga') template = plugin.settings.comicMangaTemplate;
            else if (item.type === 'Collections') template = plugin.settings.tcgPokemonTemplate;
            
            const regex = new RegExp(`^\\s*([^:\\n]+):.*\\{\\{${variable}\\}\\}`, 'm');
            const match = template.match(regex);
            if (match) return match[1].trim();
            return variable;
        };

        if (item.type === 'Movies' || item.type === 'TV') {
            const typeStr = item.type === 'Movies' ? 'movie' : 'tv';
            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
            const details = await getTMDBDetails(item.externalId, typeStr, plugin.settings.tmdbApiKey);
            if (details) {
                await plugin.app.fileManager.processFrontMatter(item.file, (fm: ShelfAny) => {
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                    if (details.poster_path) {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        fm[t('coverUrl')] = `https://image.tmdb.org/t/p/w500${details.poster_path}`;
                    }
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    if (details.genres) fm[t('genres')] = details.genres.map((g: ShelfAny) => g.name);
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    if (details.production_companies) fm[t('studios')] = details.production_companies.map((c: ShelfAny) => c.name);
                    if (item.type === 'Movies') {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        if (details.title) fm[t('title')] = details.title;
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        if (details.credits?.crew) {
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            fm[t('directors')] = details.credits.crew.filter((c: ShelfAny) => c.job === 'Director').map((c: ShelfAny) => c.name);
                        }
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        if (details.release_date) fm[t('releaseDate')] = details.release_date;
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        if (details.status === 'Released') fm[t('releaseState')] = 'Released';
                        else fm[t('releaseState')] = 'Upcoming';
                    }
                    if (item.type === 'TV') {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        if (details.name) fm[t('title')] = details.name;
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        if (details.created_by) {
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            fm[t('directors')] = details.created_by.map((c: ShelfAny) => c.name);
                        }
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        if (details.first_air_date) fm[t('releaseDate')] = details.first_air_date;
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        if (details.status === 'Returning Series') fm[t('releaseState')] = 'Continuing';
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        else if (details.status === 'Ended') fm[t('releaseState')] = 'Ended';
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        else if (details.status === 'Canceled') fm[t('releaseState')] = 'Canceled';
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        else fm[t('releaseState')] = details.status;
                    }
                });
                
                // Handle TV specific tracker data
                // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                if (item.type === 'TV' && details.seasons) {
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    const parsedSeasons = details.seasons
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        .filter((s: ShelfAny) => s.season_number >= 0 && s.episode_count > 0)
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        .map((s: ShelfAny) => ({
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            season: s.season_number,
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            name: s.name || `Season ${s.season_number}`,
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            episodes: s.episode_count
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        }));
                    
                    let nextEp = undefined;
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                    if (details.next_episode_to_air) {
                        nextEp = {
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            date: details.next_episode_to_air.air_date,
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            title: details.next_episode_to_air.name,
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            season: details.next_episode_to_air.season_number,
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            episode: details.next_episode_to_air.episode_number
                        };
                    }

                    if (!plugin.settings.tvTrackerData) plugin.settings.tvTrackerData = {};
                    
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    const fm = plugin.app.metadataCache.getFileCache(item.file)?.frontmatter;
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    const fmWatched = fm?.watchedEpisodes;
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    const fmSkipped = fm?.skippedEpisodes;
                    
                    const watchedArray = fmWatched !== undefined && fmWatched !== null ? (Array.isArray(fmWatched) ? fmWatched.map(String) : [String(fmWatched)]) : (plugin.settings.tvTrackerData[item.externalId]?.watched || []);
                    const skippedArray = fmSkipped !== undefined && fmSkipped !== null ? (Array.isArray(fmSkipped) ? fmSkipped.map(String) : [String(fmSkipped)]) : (plugin.settings.tvTrackerData[item.externalId]?.skipped || []);

                    plugin.settings.tvTrackerData[item.externalId] = {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        seasons: parsedSeasons,
                        watched: watchedArray,
                        skipped: skippedArray,
                        progress: plugin.settings.tvTrackerData[item.externalId]?.progress || 0,
                        nextEpisode: nextEp
                    };
                    await plugin.saveSettings();
                }
                return true;
            }
        } else if (item.type === 'Board Games') {
            const details = await getBGGDetails(item.externalId, plugin.settings.bggApiKey);
            if (details) {
                const mappedBoardGame = (variable: string) => {
                    const regex = new RegExp(`^\\s*([^:\\n]+):.*\\{\\{${variable}\\}\\}`, 'm');
                    const match = plugin.settings.boardGameTemplate.match(regex);
                    return match ? match[1].trim() : null;
                };

                await plugin.app.fileManager.processFrontMatter(item.file, (fm: ShelfAny) => {
                    if (details.title) fm[t('title')] = details.title;
                    if (details.coverUrl) fm[t('coverUrl')] = details.coverUrl;
                    if (details.genres && details.genres.length > 0) fm[t('genres')] = details.genres;
                    if (details.developer) fm[t('developer')] = details.developer;
                    if (details.releaseDate) fm[t('releaseDate')] = details.releaseDate;
                    if (details.releaseState) fm[t('releaseState')] = details.releaseState;

                    const creatorKey = mappedBoardGame('creator');
                    if (creatorKey && details.creator && details.creator.length > 0) {
                        fm[creatorKey] = details.creator;
                    } else if ('creator' in fm && details.creator && details.creator.length > 0) {
                        fm['creator'] = details.creator;
                    }

                    const summaryKey = mappedBoardGame('summary') || mappedBoardGame('overview') || mappedBoardGame('description');
                    if (summaryKey && details.summary) {
                        fm[summaryKey] = details.summary;
                    }
                });
                return true;
            }
        } else if (item.type === 'Video Games') {
            let details: ShelfAny = {};
            try {
                details = await getIGDBDetails(item.externalId, plugin.settings.igdbClientId, plugin.settings.igdbAccessToken);
            } catch (e: ShelfAny) {
                if (e.message === "IGDB_401") {
                    if (plugin.settings.igdbClientSecret) {
                        const newToken = await fetchIGDBToken(plugin.settings.igdbClientId, plugin.settings.igdbClientSecret);
                        plugin.settings.igdbAccessToken = newToken;
                        await plugin.saveSettings();
                        details = await getIGDBDetails(item.externalId, plugin.settings.igdbClientId, plugin.settings.igdbAccessToken);
                    } else {
                        throw new Error('Token Expired');
                    }
                } else {
                    throw e;
                }
            }
            if (details) {
                const mappedGame = (variable: string) => {
                    const regex = new RegExp(`^\\s*([^:\\n]+):.*\\{\\{${variable}\\}\\}`, 'm');
                    const match = plugin.settings.gameTemplate.match(regex);
                    return match ? match[1].trim() : null;
                };

                await plugin.app.fileManager.processFrontMatter(item.file, (fm: ShelfAny) => {
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    if (details.name) fm[t('title')] = details.name;
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call -- Dynamic API response
                    if (details.cover?.url) {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call -- Dynamic API response
                        fm[t('coverUrl')] = `https:${String(details.cover.url).replace('t_thumb', 't_cover_big')}`;
                    }
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    if (details.genres) fm[t('genres')] = details.genres.map((g: ShelfAny) => g.name);
                    if (details.involved_companies && Array.isArray(details.involved_companies)) {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        const devs = details.involved_companies.filter((c: ShelfAny) => c.developer).map((c: ShelfAny) => c.company?.name).filter(Boolean);
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        const pubs = details.involved_companies.filter((c: ShelfAny) => c.publisher).map((c: ShelfAny) => c.company?.name).filter(Boolean);
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        const allCompanies = details.involved_companies.map((c: ShelfAny) => c.company?.name).filter(Boolean);

                        const devKey = t('developer');
                        const primaryList = devs.length > 0 ? devs : (pubs.length > 0 ? pubs : allCompanies);
                        if (primaryList.length > 0) {
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            fm[devKey] = primaryList;
                        }
                        if ('publisher' in fm && devKey !== 'publisher') {
                            const pubList = pubs.length > 0 ? pubs : primaryList;
                            if (pubList.length > 0) {
                                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                                fm['publisher'] = pubList;
                            }
                        }
                        if ('creator' in fm && devKey !== 'creator') {
                            const creatorList = devs.length > 0 ? devs : primaryList;
                            if (creatorList.length > 0) {
                                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                                fm['creator'] = creatorList;
                            }
                        }
                    }
                    const summaryKey = mappedGame('summary') || mappedGame('overview');
                    if (summaryKey && details.summary) {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        fm[summaryKey] = details.summary;
                    }
                    if (details.first_release_date) {
                        const releaseDate = new Date(details.first_release_date * 1000);
                        fm[t('releaseDate')] = releaseDate.toISOString().split('T')[0];
                        if (releaseDate > new Date()) fm[t('releaseState')] = 'Upcoming';
                        else fm[t('releaseState')] = 'Released';
                    } else if (details.status !== undefined) {
                        if (details.status === 0 || details.status === 4) fm[t('releaseState')] = 'Released';
                        else if (details.status === 6) fm[t('releaseState')] = 'Canceled';
                        else fm[t('releaseState')] = 'Upcoming';
                    } else {
                        fm[t('releaseState')] = 'Released';
                    }
                });
                return true;
            }
        } else if (item.type === 'Comics & Manga') {
            const details = await getComicVineDetails(item.externalId, plugin.settings.comicVineApiKey);
            if (details && details.results) {
                await plugin.app.fileManager.processFrontMatter(item.file, (fm: ShelfAny) => {
                    const r = details.results;
                    
                    // We determine issue/volume based on ID if resource_type is missing from details endpoint
                    const isIssue = r.resource_type === 'issue' || item.externalId.startsWith('4000-') || (r.api_detail_url && r.api_detail_url.includes('/issue/')) || !!r.issue_number;
                    const tag = isIssue ? `[Issue #${r.issue_number || '?'}]` : (r.start_year ? `[Volume ${r.start_year}]` : '[Volume]');
                    let titleName = 'Unknown';
                    if (isIssue) {
                        const volName = r.volume && r.volume.name ? r.volume.name.trim() : '';
                        const issueName = r.name && r.name.trim() ? r.name.trim() : '';
                        if (volName && issueName) {
                            titleName = `${volName}: ${issueName}`;
                        } else if (volName) {
                            titleName = volName;
                        } else if (issueName) {
                            titleName = issueName;
                        }
                    } else {
                        titleName = (r.name && r.name.trim()) ? r.name.trim() : (r.volume && r.volume.name ? r.volume.name.trim() : 'Unknown');
                    }
                    fm[t('title')] = `${titleName} ${tag}`;
                    
                    const mapped = (variable: string) => {
                        const regex = new RegExp(`^\\s*([^:\\n]+):.*\\{\\{${variable}\\}\\}`, 'm');
                        const match = plugin.settings.comicMangaTemplate.match(regex);
                        return match ? match[1].trim() : null;
                    };
                    
                    const charKey = mapped('characters');
                    const chars = r.character_credits || r.characters;
                    if (chars && charKey) fm[charKey] = chars.map((c: any) => c.name);
                    
                    const authorKey = mapped('author') || mapped('authors');
                    const peeps = r.person_credits || r.people;
                    if (peeps && authorKey) fm[authorKey] = peeps.map((c: any) => c.name);
                    
                    const pubKey = mapped('publisher');
                    if (r.publisher && pubKey) fm[pubKey] = r.publisher.name;

                    const catKey = mapped('categories') || mapped('genres');
                    const concepts = r.concept_credits || r.concepts;
                    if (concepts && catKey) fm[catKey] = concepts.map((c: any) => c.name);
                    
                    const issueKey = mapped('issueNumber');
                    if (r.issue_number && issueKey) fm[issueKey] = r.issue_number;
                    
                    const dateKey = mapped('releaseDate');
                    if (dateKey) {
                        if (r.store_date) fm[dateKey] = r.store_date.length > 10 ? r.store_date.substring(0, 10) : r.store_date;
                        else if (r.cover_date) fm[dateKey] = r.cover_date.length > 10 ? r.cover_date.substring(0, 10) : r.cover_date;
                        else if (r.start_year) fm[dateKey] = r.start_year;
                    }
                    
                    const stateKey = mapped('releaseState');
                    if (stateKey) fm[stateKey] = 'Released';
                    
                    const posterKey = mapped('posterImage');
                    if (r.image && (r.image.medium_url || r.image.super_url || r.image.original_url) && posterKey) {
                        fm[posterKey] = r.image.medium_url || r.image.super_url || r.image.original_url;
                    }
                    
                    const overviewKey = mapped('overview');
                    if (r.deck && overviewKey) fm[overviewKey] = r.deck;
                });
                return true;
            }
        } else if (item.type === 'Books') {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
            const details = await getGoogleBooksDetails(item.externalId, plugin.settings.googleBooksApiKey);
            // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
            if (details && details.volumeInfo) {
                await plugin.app.fileManager.processFrontMatter(item.file, (fm: ShelfAny) => {
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    const info = details.volumeInfo;
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call -- Dynamic API response
                    if (info.imageLinks?.thumbnail) {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        fm[t('coverUrl')] = info.imageLinks.thumbnail.replace('http:', 'https:');
                    }
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    if (info.authors) fm[t('authors')] = info.authors; // Google Books authors is already string[]
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    if (info.categories) fm[t('genres')] = info.categories; // Google Books categories is already string[]
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    if (info.publisher) fm[t('publisher')] = info.publisher;
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                    if (info.publishedDate) {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        fm[t('releaseDate')] = info.publishedDate;
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- Dynamic API response
                        const pubDate = new Date(info.publishedDate);
                        if (pubDate > new Date()) fm[t('releaseState')] = 'Upcoming';
                        else fm[t('releaseState')] = 'Released';
                    } else {
                        fm[t('releaseState')] = 'Released';
                    }
                });
                return true;
            }
        } else if (item.type === 'Collections') {
            const details = await getPokemonCardDetails(item.externalId);
            if (details) {
                const { card, releaseDate, releaseState, coverUrl, variants, variantValues } = details;
                const todayStr = new Date().toISOString().split('T')[0];

                const mapped = (variable: string) => {
                    const regex = new RegExp(`^\\s*([^:\\n]+):.*\\{\\{${variable}\\}\\}`, 'm');
                    const match = plugin.settings.tcgPokemonTemplate.match(regex);
                    return match ? match[1].trim() : null;
                };

                await plugin.app.fileManager.processFrontMatter(item.file, (fm: ShelfAny) => {
                    const titleKey = mapped('title');
                    if (titleKey && card.name) fm[titleKey] = card.name;

                    const dateKey = mapped('releaseDate');
                    if (dateKey && releaseDate) fm[dateKey] = releaseDate;

                    const stateKey = mapped('releaseState');
                    if (stateKey) fm[stateKey] = releaseState;

                    const coverKey = mapped('coverUrl');
                    if (coverKey && coverUrl) fm[coverKey] = coverUrl;

                    const rarityKey = mapped('rarity');
                    if (rarityKey && card.rarity) fm[rarityKey] = card.rarity;

                    const setKey = mapped('collectionSet');
                    if (setKey && card.set?.id) fm[setKey] = card.set.id;

                    const illKey = mapped('illustrator');
                    if (illKey && card.illustrator) fm[illKey] = [card.illustrator];

                    if (variants && typeof variants === 'object') {
                        for (const [k, v] of Object.entries(fm as Record<string, ShelfAny>)) {
                            if (k.startsWith('variant') && !k.endsWith('Value') && k.length > 7) {
                                const qty = typeof v === 'number' ? v : parseInt(String(v), 10);
                                if (!(k in variants) && (!qty || qty <= 0)) {
                                    delete fm[k];
                                    delete fm[`${k}Value`];
                                }
                            }
                        }
                        for (const vKey of Object.keys(variants)) {
                            const existingVal = fm[vKey];
                            if (existingVal === undefined || existingVal === null || existingVal === '') {
                                fm[vKey] = 0;
                            } else if (typeof existingVal !== 'number') {
                                const parsed = parseInt(String(existingVal), 10);
                                fm[vKey] = isNaN(parsed) ? 0 : Math.max(0, parsed);
                            }
                            const valProp = `${vKey}Value`;
                            const unitVal = variantValues?.[valProp];
                            if (typeof unitVal === 'number' && !isNaN(unitVal)) {
                                fm[valProp] = Number(unitVal.toFixed(2));
                            } else if (fm[valProp] === undefined) {
                                fm[valProp] = 0;
                            }
                        }
                    }

                    const valKey = mapped('currentValue') || 'currentValue';
                    const lastUpdKey = mapped('lastValueUpdate') || 'lastValueUpdate';
                    fm[valKey] = calculateFrontmatterVariantsValue(fm as Record<string, ShelfAny>);
                    fm.collection = calculateFrontmatterTotalVariantCount(fm as Record<string, ShelfAny>) > 0;
                    fm[lastUpdKey] = todayStr;
                });
                return true;
            }
        }
        return false;
    };

    const handleGlobalRefresh = async () => {
        if (activeTab === 'Calendar') return;
        const currentItems = items.filter(item => item.type === activeTab && item.externalId);
        
        if (currentItems.length === 0) {
            new Notice(`No items found for ${activeTab} with an external ID.`);
            return;
        }

        setIsRefreshing(true);
        new Notice(`Refreshing ${currentItems.length} items for ${activeTab}...`);

        let refreshed = 0;
        let failed = 0;

        for (const item of currentItems) {
            try {
                const success = await refreshSingleItem(item);
                if (success) refreshed++;
                else failed++;
            } catch (err) {
                console.error(`Failed to refresh item: ${item.title}`, err);
                failed++;
            }
        }

        setIsRefreshing(false);
        new Notice(`Refresh complete: ${refreshed} refreshed, ${failed} failed.`);
    };

    const renderCard = (item: MediaItem) => (
        <div key={item.id} className="shelf-card" onClick={() => {
            // eslint-disable-next-line @typescript-eslint/no-floating-promises -- Dynamic API response
            // eslint-disable-next-line @typescript-eslint/no-floating-promises -- Dynamic API response
            openFileRight(plugin, item.file);
        }}>
            <div className="shelf-card-image-wrapper" style={{ position: 'relative', width: '100%' }}>
                {item.coverUrl ? (
                    <img src={item.coverUrl} className={`shelf-card-image ${item.type === 'Board Games' ? 'shelf-boardgame-image' : ''}`} alt={item.title} />
                ) : (
                    <div className={`shelf-card-image ${item.type === 'Board Games' ? 'shelf-boardgame-image' : ''}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>No Cover</div>
                )}
                {item.releaseState && (
                    <div className={`shelf-card-release-banner state-${item.releaseState.toLowerCase().replace(' ', '-')}`}>
                        {item.releaseState}
                    </div>
                )}
            </div>
            <div 
                className={`shelf-collection-icon ${item.collection ? 'in-collection' : ''}`}
                onClick={(e) => {
                    void (async () => {
                        e.stopPropagation();
                        const newVal = !item.collection;
                        await plugin.app.fileManager.processFrontMatter(item.file, (fm: ShelfAny) => {
                            fm.collection = newVal;
                        });
                    })();
                }}
                title={item.collection ? "In Collection" : "Add to Collection"}
            >
                {item.collection ? (
                    <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z"/></svg>
                ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20"><path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z"/></svg>
                )}
            </div>
            <select
                className={`shelf-rating-select rating-${item.rating || 'none'}`}
                value={item.rating || ''}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                    void (async () => {
                        const val = e.target.value;
                        const ratingNum = val ? parseInt(val) : null;
                        await plugin.app.fileManager.processFrontMatter(item.file, (fm: ShelfAny) => {
                            if (ratingNum === null) {
                                delete fm.rating;
                            } else {
                                fm.rating = ratingNum;
                            }
                        });
                    })();
                }}
                title="Rate"
            >
                <option value="">⚪</option>
                <option value="5">❤️</option>
                <option value="3">👍</option>
                <option value="1">👎</option>
            </select>
            <div className="shelf-card-content">
                <div className="shelf-card-title">{item.title}</div>
                {item.releaseDate && <div className="shelf-card-subtitle">{item.releaseDate}</div>}
                
                {item.type === 'TV' && item.externalId && plugin.settings.tvTrackerData[item.externalId] && (() => {
                    const tvd = plugin.settings.tvTrackerData[item.externalId];
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    const fm = plugin.app.metadataCache.getFileCache(item.file)?.frontmatter;
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    const fmWatched = fm?.watchedEpisodes;
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    const fmSkipped = fm?.skippedEpisodes;
                    
                    const watchedCount = fmWatched !== undefined && fmWatched !== null ? (Array.isArray(fmWatched) ? fmWatched.length : 1) : (tvd.watched?.length || 0);
                    const skippedCount = fmSkipped !== undefined && fmSkipped !== null ? (Array.isArray(fmSkipped) ? fmSkipped.length : 1) : (tvd.skipped?.length || 0);

                    const total = tvd.seasons.reduce((acc, s) => acc + s.episodes, 0);
                    const watchedPct = total > 0 ? (watchedCount / total) * 100 : 0;
                    const skippedPct = total > 0 ? (skippedCount / total) * 100 : 0;
                    
                    return (
                        <div style={{ marginTop: '4px', marginBottom: '8px' }} title={`${Math.round(watchedPct + skippedPct)}% Completed`}>
                            <div className="progress-bar-bg" style={{ width: '100%', height: '4px' }}>
                                <div className="progress-bar-fill" style={{ width: `${watchedPct}%` }} />
                                <div className="progress-bar-fill" style={{ width: `${skippedPct}%`, backgroundColor: '#3b82f6' }} />
                            </div>
                        </div>
                    );
                })()}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                    <select 
                        className={`shelf-card-status status-${(item.status || 'not started').toLowerCase().replace(' ', '-')}`}
                        value={item.status || 'Not Started'}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                            void (async () => {
                                e.stopPropagation();
                                const newStatus = e.target.value;
                                await plugin.app.fileManager.processFrontMatter(item.file, (fm: ShelfAny) => {
                                    fm.status = newStatus;
                                });
                            })();
                        }}
                    >
                        <option value="Not Started">Not Started</option>
                        {(item.type === 'Movies' || item.type === 'TV') && <option value="Watching">Watching</option>}
                        {(item.type === 'Board Games' || item.type === 'Video Games') && <option value="Playing">Playing</option>}
                        {(item.type === 'Books' || item.type === 'Comics & Manga') && <option value="Reading">Reading</option>}
                        <option value="Complete">Complete</option>
                        <option value="Dropped">Dropped</option>
                    </select>
                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                        <button 
                            style={{ 
                                padding: '0', 
                                height: '24px', 
                                width: '24px', 
                                display: 'flex', 
                                alignItems: 'center', 
                                justifyContent: 'center', 
                                borderRadius: '50%', 
                                border: 'none', 
                                backgroundColor: 'var(--interactive-normal)', 
                                cursor: 'pointer', 
                                color: 'var(--text-muted)' 
                            }}
                            onClick={(e) => { void (async () => {
                                e.stopPropagation();
                                setIsRefreshing(true);
                                try {
                                    const success = await refreshSingleItem(item);
                                    if (success) {
                                        new Notice(`Refreshed ${item.title}`);
                                    } else {
                                        new Notice(`Failed to refresh ${item.title}`);
                                    }
                                } catch (err) {
                                    console.error(`Failed to refresh item: ${item.title}`, err);
                                    new Notice(`Failed to refresh ${item.title}`);
                                } finally {
                                    setIsRefreshing(false);
                                }
                            })(); }}
                            title="Refresh Metadata"
                        >
                            ↻
                        </button>
                        {item.type === 'TV' && (
                            <button 
                                style={{ 
                                    fontSize: '11px', 
                                    padding: '4px 12px', 
                                    borderRadius: '100px',
                                    fontWeight: 600,
                                    border: 'none',
                                    backgroundColor: 'var(--interactive-normal)',
                                    cursor: 'pointer'
                                }}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setTrackingItem(item);
                                }}
                            >
                                Track
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );

    let processedItems = items.filter(item => item.type === activeTab);

    if (filterStatus !== 'All') {
        processedItems = processedItems.filter(item => item.status === filterStatus);
    }

    if (filterCollection !== 'All') {
        const wantsInCollection = filterCollection === 'In Collection';
        processedItems = processedItems.filter(item => !!item.collection === wantsInCollection);
    }

    if (filterRating !== 'All') {
        if (filterRating === 'Unrated') {
            processedItems = processedItems.filter(item => !item.rating);
        } else {
            const num = parseInt(filterRating);
            processedItems = processedItems.filter(item => item.rating === num);
        }
    }

    if (filterReleaseState !== 'All') {
        if (filterReleaseState === 'Unknown') {
            processedItems = processedItems.filter(item => !item.releaseState);
        } else {
            processedItems = processedItems.filter(item => item.releaseState === filterReleaseState);
        }
    }

    if (searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase();
        processedItems = processedItems.filter(item => item.title.toLowerCase().includes(query));
    }

    processedItems.sort((a, b) => {
        let result = 0;
        if (sortMode === 'Release Date') {
            const dateA = a.releaseDate || '0000-00-00';
            const dateB = b.releaseDate || '0000-00-00';
            if (dateA === dateB) {
                result = a.title.localeCompare(b.title);
            } else {
                result = dateA.localeCompare(dateB);
            }
        } else {
            result = a.title.localeCompare(b.title);
        }
        return sortAscending ? result : -result;
    });

    let renderContent;

    if (groupMode === 'Status') {
        const groups: Record<string, MediaItem[]> = {};
        processedItems.forEach(item => {
            const status = item.status || 'Not Started';
            if (!groups[status]) groups[status] = [];
            groups[status].push(item);
        });

        const statusOrder = ['Not Started', 'Watching', 'Playing', 'Reading', 'Complete', 'Dropped'];

        renderContent = (
            <div className="shelf-grouped-gallery">
                {statusOrder.filter(s => groups[s]).map(status => (
                    <div key={status} className="shelf-group-section">
                        <h3 className="shelf-group-header">{status}</h3>
                        <div className="shelf-gallery" style={{ paddingTop: '12px', paddingBottom: '24px' }}>
                            {groups[status].map(item => renderCard(item))}
                        </div>
                    </div>
                ))}
                {Object.keys(groups).filter(s => !statusOrder.includes(s)).map(status => (
                    <div key={status} className="shelf-group-section">
                        <h3 className="shelf-group-header">{status}</h3>
                        <div className="shelf-gallery" style={{ paddingTop: '12px', paddingBottom: '24px' }}>
                            {groups[status].map(item => renderCard(item))}
                        </div>
                    </div>
                ))}
                {processedItems.length === 0 && <div style={{ color: 'var(--text-muted)', padding: '24px' }}>No items found for {activeTab}.</div>}
            </div>
        );
    } else {
        renderContent = (
            <div className="shelf-gallery">
                {processedItems.map(item => renderCard(item))}
                {processedItems.length === 0 && <div style={{ color: 'var(--text-muted)' }}>No items found for {activeTab}.</div>}
            </div>
        );
    }

    const visibleTabs = plugin.settings.enableCollections
        ? ['Movies', 'TV', 'Board Games', 'Video Games', 'Books', 'Comics & Manga', 'Collections', 'Calendar']
        : ['Movies', 'TV', 'Board Games', 'Video Games', 'Books', 'Comics & Manga', 'Calendar'];

    return (
        <div className="shelf-app">
            <div className="shelf-header">
                <div className="shelf-tabs-desktop">
                    {visibleTabs.map(tab => (
                        <div 
                            key={tab} 
                            className={`shelf-tab ${activeTab === tab ? 'active' : ''}`}
                            onClick={() => {
                                setActiveTab(tab as ShelfAny);
                                if (tab === 'Collections') setSelectedBinderPath(null);
                            }}
                        >
                            {tab}
                        </div>
                    ))}
                </div>
                <div className="shelf-tabs-mobile">
                    <select
                        value={activeTab}
                        onChange={(e) => {
                            const nextTab = e.target.value as ShelfAny;
                            setActiveTab(nextTab);
                            if (nextTab === 'Collections') setSelectedBinderPath(null);
                        }}
                        className="shelf-tab-select"
                    >
                        <option value="Movies">Movies</option>
                        <option value="TV">TV</option>
                        <option value="Board Games">Board Games</option>
                        <option value="Video Games">Video Games</option>
                        <option value="Books">Books</option>
                        <option value="Comics & Manga">Comics & Manga</option>
                        {plugin.settings.enableCollections && (
                            <option value="Collections">Collections</option>
                        )}
                        <option value="Calendar">Calendar</option>
                    </select>
                </div>
                <div style={{flexGrow: 1}} />
                {activeTab !== 'Calendar' && activeTab !== 'Collections' && (
                    <button 
                        className="shelf-fab" 
                        style={{ marginRight: '8px', backgroundColor: 'var(--interactive-normal)', color: 'var(--text-normal)' }} 
                        onClick={() => { void handleGlobalRefresh(); }}
                        disabled={isRefreshing}
                        title={`Refresh ${activeTab}`}
                    >
                        ↻ <span className="hide-on-mobile" style={{ marginLeft: '4px' }}>{isRefreshing ? 'Refreshing...' : `Refresh ${activeTab}`}</span>
                    </button>
                )}
                <button className="shelf-fab" onClick={() => setIsAddModalOpen(true)} title="Add to Library">
                    + <span className="hide-on-mobile" style={{ marginLeft: '4px' }}>Add to Library</span>
                </button>
            </div>

            {activeTab !== 'Calendar' && activeTab !== 'Collections' && (
                <div className="shelf-action-bar">
                    <div className="action-group" style={{ flexGrow: 1 }}>
                        <input 
                            type="text" 
                            className="shelf-search-input"
                            placeholder="Search library..." 
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                    <div className="action-group">
                        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} title="Filter by Status">
                            <option value="All">All Statuses</option>
                            <option value="Not Started">Not Started</option>
                            {(activeTab === 'Movies' || activeTab === 'TV') && <option value="Watching">Watching</option>}
                            {(activeTab === 'Board Games' || activeTab === 'Video Games') && <option value="Playing">Playing</option>}
                            {(activeTab === 'Books' || activeTab === 'Comics & Manga') && <option value="Reading">Reading</option>}
                            <option value="Complete">Complete</option>
                            <option value="Dropped">Dropped</option>
                        </select>
                        <select value={filterCollection} onChange={e => setFilterCollection(e.target.value)} title="Filter by Collection">
                            <option value="All">All Collections</option>
                            <option value="In Collection">In Collection</option>
                            <option value="Not In Collection">Not In Collection</option>
                        </select>
                        <select value={filterRating} onChange={e => setFilterRating(e.target.value)} title="Filter by Rating">
                            <option value="All">All Ratings</option>
                            <option value="5">❤️ Love (5)</option>
                            <option value="3">👍 Like (3)</option>
                            <option value="1">👎 Dislike (1)</option>
                            <option value="Unrated">Unrated</option>
                        </select>
                        <select value={filterReleaseState} onChange={e => setFilterReleaseState(e.target.value)} title="Filter by Release State">
                            <option value="All">All Releases</option>
                            <option value="Upcoming">Upcoming</option>
                            <option value="Released">Released</option>
                            {activeTab === 'TV' && <option value="Continuing">Continuing</option>}
                            {activeTab === 'TV' && <option value="Ended">Ended</option>}
                            {activeTab === 'TV' && <option value="Canceled">Canceled</option>}
                            <option value="Unknown">Unknown</option>
                        </select>
                    </div>
                    <div className="action-group">
                        <label>Sort By:</label>
                        <select value={sortMode} onChange={e => {
                            setSortMode(e.target.value as ShelfAny);
                            if (e.target.value === 'Release Date') setSortAscending(false); // Default newest first
                            else setSortAscending(true); // Default A-Z
                        }}>
                            <option value="Title">Title</option>
                            <option value="Release Date">Release Date</option>
                        </select>
                        <button 
                            className="shelf-icon-button"
                            onClick={() => setSortAscending(!sortAscending)}
                            title={sortAscending ? "Ascending" : "Descending"}
                        >
                            {sortAscending ? "↑" : "↓"}
                        </button>
                    </div>
                    <div className="action-group">
                        <label>Group By:</label>
                        <select value={groupMode} onChange={e => setGroupMode(e.target.value as ShelfAny)}>
                            <option value="None">None</option>
                            <option value="Status">Status</option>
                        </select>
                    </div>
                </div>
            )}
            
            <div className="shelf-view-container shelf-gallery-container">
                {activeTab === 'Calendar' ? (
                    <CalendarView items={items} plugin={plugin} />
                ) : activeTab === 'Collections' ? (
                    <CollectionsView
                        plugin={plugin}
                        items={items}
                        selectedBinderPath={selectedBinderPath}
                        onSelectBinder={setSelectedBinderPath}
                        onRefreshSingleItem={refreshSingleItem}
                        isRefreshing={isRefreshing}
                        setIsRefreshing={setIsRefreshing}
                        collectionsVersion={collectionsVersion}
                    />
                ) : renderContent}
            </div>

            {isAddModalOpen && (
                <AddMediaModal
                    plugin={plugin}
                    onClose={() => setIsAddModalOpen(false)}
                    defaultTab={activeTab === 'Calendar' ? 'Movies' : activeTab}
                    onCollectionCreated={(_folderPath) => {
                        setCollectionsVersion(v => v + 1);
                        setActiveTab('Collections');
                        setSelectedBinderPath(null);
                    }}
                />
            )}
            
            {trackingItem && (
                <TrackerModal plugin={plugin} item={trackingItem} onClose={() => setTrackingItem(null)} />
            )}
        </div>
    );
};


