import { ShelfAny } from '../types';
import * as React from 'react';
import { Notice, normalizePath } from 'obsidian';
import ShelfPlugin, { openFileRight } from '../main';
import { searchTMDB, getTMDBDetails } from '../api/tmdb';
import { searchGoogleBooks } from '../api/googleBooks';
import { searchIGDB, fetchIGDBToken } from '../api/igdb';
import { searchBGG } from '../api/bgg';
import { searchComicVine, getComicVineDetails } from '../api/comicVine';
import { getPokemonSets, getPokemonSetDetails, formatTcgdexLogoUrl } from '../api/tcgdex';
import { NoteGenerator } from '../services/NoteGenerator';

const BGG_POWERED_BY_LOGO = 'https://cf.geekdo-images.com/HZy35cmzmmyV9BarSuk6ug__imagepage/img/FOGhR5OgYhcg-1jdqT5i5W8Xfbg=/fit-in/900x600/filters:no_upscale():strip_icc()/pic7779581.png';

export const AddMediaModal = ({
    plugin,
    onClose,
    defaultTab,
    onCollectionCreated
}: {
    plugin: ShelfPlugin;
    onClose: () => void;
    defaultTab?: 'Movies' | 'TV' | 'Board Games' | 'Video Games' | 'Books' | 'Comics & Manga' | 'Collections';
    onCollectionCreated?: (folderPath: string) => void;
}) => {
    const [query, setQuery] = React.useState('');
    const [type, setType] = React.useState<'Movies' | 'TV' | 'Board Games' | 'Video Games' | 'Books' | 'Comics & Manga' | 'Collections'>(defaultTab || 'Movies');
    const [results, setResults] = React.useState<ShelfAny[]>([]);
    const [loading, setLoading] = React.useState(false);
    const [error, setError] = React.useState('');

    // Collection creation state
    const [collectionName, setCollectionName] = React.useState('');
    const [collectionType, setCollectionType] = React.useState<'tcg' | 'other'>('tcg');
    const [collectionCategory, setCollectionCategory] = React.useState('pokemon');
    const [collectionSet, setCollectionSet] = React.useState('');
    const [collectionCoverUrl, setCollectionCoverUrl] = React.useState('');
    const [setFilterQuery, setSetFilterQuery] = React.useState('');
    const [isSetDropdownOpen, setIsSetDropdownOpen] = React.useState(false);
    const setDropdownTriggerRef = React.useRef<HTMLDivElement | null>(null);
    const setDropdownMenuRef = React.useRef<HTMLDivElement | null>(null);
    const [pokemonSets, setPokemonSets] = React.useState<ShelfAny[]>([]);
    const [loadingSets, setLoadingSets] = React.useState(false);

    React.useEffect(() => {
        if (!isSetDropdownOpen) return;
        const handleOutsideClick = (e: MouseEvent) => {
            const target = e.target as Node;
            if (
                setDropdownTriggerRef.current &&
                !setDropdownTriggerRef.current.contains(target) &&
                setDropdownMenuRef.current &&
                !setDropdownMenuRef.current.contains(target)
            ) {
                setIsSetDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        return () => document.removeEventListener('mousedown', handleOutsideClick);
    }, [isSetDropdownOpen]);

    React.useEffect(() => {
        if (type === 'Collections' && collectionType === 'tcg' && collectionCategory === 'pokemon' && pokemonSets.length === 0) {
            setLoadingSets(true);
            getPokemonSets()
                .then(sets => {
                    // Reverse so newest sets are easy to see, or keep API order
                    setPokemonSets([...sets].reverse());
                })
                .catch(err => console.error('Failed to load TCGdex sets:', err))
                .finally(() => setLoadingSets(false));
        }
    }, [type, collectionType, collectionCategory]);

    const handleCreateCollection = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = collectionName.trim();
        if (!trimmedName) {
            setError('Please enter a Collection Name.');
            return;
        }

        setLoading(true);
        setError('');
        try {
            const safeFolderName = trimmedName.replace(/:/g, ' -').replace(/[\\/"*?<>|]/g, '').trim();
            const parentFolder = plugin.settings.collectionsDestinationFolder || 'Shelf/Collections';
            const folderPath = normalizePath(`${parentFolder}/${safeFolderName}`);

            const generator = new NoteGenerator(plugin);
            await generator.ensureFolderExists(folderPath);

            let coverUrl = collectionCoverUrl.trim();
            let setName = '';
            let totalCardsInSet: number | undefined = undefined;
            let officialCardsInSet: number | undefined = undefined;
            let setReleaseDate = '';

            if (collectionType === 'tcg' && collectionSet) {
                const setDetails = await getPokemonSetDetails(collectionSet);
                if (setDetails) {
                    if (!coverUrl) {
                        coverUrl = formatTcgdexLogoUrl(setDetails.logo || setDetails.symbol, 'png');
                    }
                    setName = setDetails.name || collectionSet;
                    totalCardsInSet = setDetails.cardCount?.total || setDetails.cardCount?.official || undefined;
                    officialCardsInSet = setDetails.cardCount?.official || setDetails.cardCount?.total || undefined;
                    setReleaseDate = setDetails.releaseDate || '';
                }
            }

            if (!plugin.settings.collectionsData) {
                plugin.settings.collectionsData = {};
            }

            plugin.settings.collectionsData[folderPath] = {
                name: trimmedName,
                folderPath,
                collectionType,
                collectionCategory: collectionType === 'tcg' ? collectionCategory : undefined,
                collectionSet: collectionType === 'tcg' && collectionSet ? collectionSet : undefined,
                collectionSetName: setName || undefined,
                coverUrl: coverUrl || undefined,
                totalCardsInSet,
                officialCardsInSet,
                releaseDate: setReleaseDate || undefined,
            };

            await plugin.saveSettings();
            new Notice(`Created collection "${trimmedName}"`);
            if (onCollectionCreated) {
                onCollectionCreated(folderPath);
            }
            onClose();
        } catch (err: ShelfAny) {
            setError('Failed to create collection: ' + ((err as any)?.message || String(err)));
        } finally {
            setLoading(false);
        }
    };

    const handleSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!query) return;
        setLoading(true);
        setError('');
        setResults([]);

        try {
            if (type === 'Movies' || type === 'TV') {
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                const res = await searchTMDB(query, plugin.settings.tmdbApiKey);
                // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                const filtered = res.filter((r: ShelfAny) => type === 'Movies' ? r.media_type === 'movie' : r.media_type === 'tv');
                // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call -- Dynamic API response
                setResults(filtered.map((r: ShelfAny) => ({
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    title: r.title || r.name,
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                    coverUrl: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : '',
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    releaseDate: r.release_date || r.first_air_date || '',
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    externalId: r.id.toString(),
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    overview: r.overview || '',
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    rating: r.vote_average || '',
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    originalLanguage: r.original_language || '',
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                    raw: r
                // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                })));
            } else if (type === 'Comics & Manga') {
                const res = await searchComicVine(query, plugin.settings.comicVineApiKey);
                setResults(res.results.map((r: ShelfAny) => {
                    const isIssue = r.resource_type === 'issue' || (r.api_detail_url && r.api_detail_url.includes('/issue/')) || !!r.issue_number;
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
                    
                    const rawDate = r.store_date || r.cover_date || r.start_year || '';
                    const prefixedId = isIssue ? `4000-${r.id}` : `4050-${r.id}`;
                    
                    // Simple translation/language heuristic (ComicVine usually lists publisher or name variations)
                    // If a volume has multiple languages, it's often in the title like "Attack on Titan (German)"
                    return {
                        title: `${titleName} ${tag}`,
                        coverUrl: r.image && (r.image.medium_url || r.image.super_url || r.image.original_url) || '',
                        releaseDate: rawDate.length > 10 ? rawDate.substring(0, 10) : rawDate,
                        externalId: prefixedId,
                        overview: r.deck || '',
                        publisher: r.publisher ? r.publisher.name : '',
                        resourceType: r.resource_type,
                        raw: r
                    };
                }));
            } else if (type === 'Books') {
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                const res = await searchGoogleBooks(query, plugin.settings.googleBooksApiKey);
                // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call -- Dynamic API response
                setResults(res.map((r: ShelfAny) => {
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    const info = r.volumeInfo;
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                    return {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        title: info.title,
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        coverUrl: info.imageLinks?.thumbnail ? info.imageLinks.thumbnail.replace('http:', 'https:') : '',
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        releaseDate: info.publishedDate || '',
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        externalId: r.id,
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        authors: info.authors || [],
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        genres: info.categories || [],
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        publisher: info.publisher || '',
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        pageCount: info.pageCount || '',
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        description: info.description || '',
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                        raw: r
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                    };
                // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                }));
            } else if (type === 'Board Games') {
                try {
                    const res = await searchBGG(query, plugin.settings.bggApiKey);
                    setResults(res.map(r => ({
                        title: r.title,
                        coverUrl: r.coverUrl,
                        releaseDate: r.releaseDate,
                        releaseState: r.releaseState,
                        externalId: r.externalId,
                        genres: r.genres,
                        developer: r.developer,
                        publisher: r.developer,
                        creator: r.creator,
                        summary: r.summary,
                        raw: r
                    })));
                } catch (e: ShelfAny) {
                    setError('BGG search failed: ' + ((e as any)?.message || String(e)));
                }
            } else if (type === 'Video Games') {
                try {
                    let res;
                    try {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        res = await searchIGDB(query, plugin.settings.igdbClientId, plugin.settings.igdbAccessToken);
                    } catch (e: ShelfAny) {
                        if (e.message === "IGDB_401") {
                            if (!plugin.settings.igdbClientSecret) {
                                new Notice('IGDB Access Token expired. Please enter an IGDB Client Secret in settings to auto-renew.');
                                throw new Error('Token Expired');
                            }
                            new Notice('Refreshing IGDB Access Token...');
                            const newToken = await fetchIGDBToken(plugin.settings.igdbClientId, plugin.settings.igdbClientSecret);
                            plugin.settings.igdbAccessToken = newToken;
                            await plugin.saveSettings();
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                            res = await searchIGDB(query, plugin.settings.igdbClientId, plugin.settings.igdbAccessToken);
                        } else {
                            throw e;
                        }
                    }
                    
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call -- Dynamic API response
                    setResults(res.map((r: ShelfAny) => ({
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        title: r.name,
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call -- Dynamic API response
                        coverUrl: r.cover?.url ? `https:${r.cover.url.replace('t_thumb', 't_cover_big')}` : '',
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                        releaseDate: r.first_release_date ? new Date(r.first_release_date * 1000).toISOString().split('T')[0] : '',
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        externalId: r.id.toString(),
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        summary: r.summary || '',
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                        rating: r.rating ? Math.round(r.rating) : '',
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- Dynamic API response
                        genres: r.genres ? r.genres.map((g: ShelfAny) => g.name) : [],
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- Dynamic API response
                        developer: (() => {
                            if (!r.involved_companies) return [];
                            const devs = r.involved_companies.filter((c: ShelfAny) => c.developer).map((c: ShelfAny) => c.company?.name).filter(Boolean);
                            if (devs.length > 0) return devs;
                            const pubs = r.involved_companies.filter((c: ShelfAny) => c.publisher).map((c: ShelfAny) => c.company?.name).filter(Boolean);
                            if (pubs.length > 0) return pubs;
                            return r.involved_companies.map((c: ShelfAny) => c.company?.name).filter(Boolean);
                        })(),
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- Dynamic API response
                        publisher: r.involved_companies ? r.involved_companies.filter((c: ShelfAny) => c.publisher).map((c: ShelfAny) => c.company?.name).filter(Boolean) : [],
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                        raw: r
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                    })));
                } catch (e: ShelfAny) {
                    setError('IGDB search failed: ' + (e.message || String(e)));
                }
            }
        } catch (err: ShelfAny) {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
            setError(err.message || 'An error occurred during search');
        } finally {
            setLoading(false);
        }
    };

    const handleAdd = async (result: ShelfAny) => {
        setLoading(true);
        setError('');
        try {
            let finalMetadata: ShelfAny = {
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                coverUrl: result.coverUrl,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                releaseDate: result.releaseDate,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                externalId: result.externalId,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                overview: result.overview,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                rating: result.rating,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                originalLanguage: result.originalLanguage,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                authors: result.authors,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                pageCount: result.pageCount,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                description: result.description,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                summary: result.summary,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                genres: result.genres,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                studios: result.studios,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                developer: result.developer,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                publisher: result.publisher,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                creator: result.creator,
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                raw: result.raw
            };

            if (type === 'Movies' || type === 'TV') {
                // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                const details = await getTMDBDetails(result.externalId, type === 'Movies' ? 'movie' : 'tv', plugin.settings.tmdbApiKey);
                if (details) {
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    finalMetadata.genres = details.genres?.map((g: ShelfAny) => g.name) || [];
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                    finalMetadata.studios = details.production_companies?.map((c: ShelfAny) => c.name) || [];
                    if (type === 'Movies') {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        finalMetadata.directors = details.credits?.crew?.filter((c: ShelfAny) => c.job === 'Director').map((c: ShelfAny) => c.name) || [];
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        if (details.status === 'Released') finalMetadata.releaseState = 'Released';
                        else finalMetadata.releaseState = 'Upcoming';
                    } else {
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        finalMetadata.directors = details.created_by?.map((c: ShelfAny) => c.name) || [];
                        
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        if (details.status === 'Returning Series') finalMetadata.releaseState = 'Continuing';
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        else if (details.status === 'Ended') finalMetadata.releaseState = 'Ended';
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        else if (details.status === 'Canceled') finalMetadata.releaseState = 'Canceled';
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                        else finalMetadata.releaseState = details.status;
                        
                        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                        if (details.seasons) {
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
                            // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                            plugin.settings.tvTrackerData[result.externalId] = {
                                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                                seasons: parsedSeasons,
                                watched: [],
                                progress: 0,
                                nextEpisode: nextEp
                            };
                            await plugin.saveSettings();
                        }
                    }
                }
            } else if (type === 'Board Games') {
                // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                finalMetadata.releaseState = result.releaseState || 'Released';
            } else if (type === 'Video Games') {
                if (result.releaseDate) {
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                    const releaseDate = new Date(result.releaseDate);
                    if (releaseDate > new Date()) finalMetadata.releaseState = 'Upcoming';
                    else finalMetadata.releaseState = 'Released';
                // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                } else if (result.raw?.status !== undefined) {
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                    if (result.raw.status === 0 || result.raw.status === 4) finalMetadata.releaseState = 'Released';
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- Dynamic API response
                    else if (result.raw.status === 6) finalMetadata.releaseState = 'Canceled';
                    else finalMetadata.releaseState = 'Upcoming';
                } else {
                    finalMetadata.releaseState = 'Released';
                }
            } else if (type === 'Comics & Manga') {
                const details = await getComicVineDetails(result.externalId, plugin.settings.comicVineApiKey);
                if (details && details.results) {
                    const r = details.results;
                    const chars = r.character_credits || r.characters;
                    if (chars) finalMetadata.characters = chars.map((c: any) => c.name);
                    
                    const peeps = r.person_credits || r.people;
                    if (peeps) {
                        finalMetadata.author = peeps.map((c: any) => c.name);
                        finalMetadata.authors = finalMetadata.author; // Alias
                    }
                    
                    const concepts = r.concept_credits || r.concepts;
                    if (concepts) finalMetadata.categories = concepts.map((c: any) => c.name);
                    
                    if (r.publisher) finalMetadata.publisher = r.publisher.name;
                    if (r.issue_number) finalMetadata.issueNumber = r.issue_number;
                    if (r.store_date) finalMetadata.releaseDate = r.store_date;
                    else if (r.cover_date) finalMetadata.releaseDate = r.cover_date;
                    else if (r.start_year) finalMetadata.releaseDate = r.start_year;
                    if (r.cover_date) finalMetadata.coverDate = r.cover_date;
                }
                finalMetadata.releaseState = 'Released';
            } else if (type === 'Books') {
                if (result.releaseDate) {
                    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
                    const releaseDate = new Date(result.releaseDate);
                    if (releaseDate > new Date()) finalMetadata.releaseState = 'Upcoming';
                    else finalMetadata.releaseState = 'Released';
                } else {
                    finalMetadata.releaseState = 'Released';
                }
            }

            const generator = new NoteGenerator(plugin);
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Dynamic API response
            const newFile = await generator.generateNote(type as 'Movies' | 'TV' | 'Board Games' | 'Video Games' | 'Books' | 'Comics & Manga', result.title, finalMetadata);
            // eslint-disable-next-line @typescript-eslint/no-floating-promises -- Dynamic API response
            openFileRight(plugin, newFile);
            onClose();
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call -- Dynamic API response
        } catch (e: ShelfAny) {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call -- Dynamic API response
            if ((e as any).message && (e as any).message.includes('already exists')) {
                setError('This item is already in your library!');
            } else {
                setError('Failed to add to library: ' + (e as any).message);
            }
        } finally {
            setLoading(false);
        }
    };

    const filteredSets = pokemonSets.filter((s: ShelfAny) => {
        if (!setFilterQuery.trim()) return true;
        const q = setFilterQuery.toLowerCase();
        return String(s.name || '').toLowerCase().includes(q) || String(s.id || '').toLowerCase().includes(q);
    });

    const selectedSetObj = pokemonSets.find((s: ShelfAny) => s.id === collectionSet);

    return (
        <div className="shelf-modal-overlay">
            <div className="shelf-modal" style={type === 'Collections' ? { overflow: 'visible' } : undefined}>
                <div className="shelf-modal-header">
                    <h2>{type === 'Collections' ? 'Create a Collection' : 'Add to Library'}</h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        {type === 'Board Games' && (
                            <img
                                src={BGG_POWERED_BY_LOGO}
                                alt="Powered by BGG"
                                title="Powered by BoardGameGeek"
                                style={{ height: '28px', width: 'auto', objectFit: 'contain', opacity: 0.85 }}
                            />
                        )}
                        <button className="close-btn" onClick={onClose}>&times;</button>
                    </div>
                </div>
                <div className="shelf-modal-body" style={type === 'Collections' ? { overflow: 'visible' } : undefined}>
                    <div className="shelf-search-bar" style={{ marginBottom: '16px' }}>
                        <select value={type} onChange={e => { setType(e.target.value as ShelfAny); setResults([]); setError(''); }} style={{ width: '100%' }}>
                            <option value="Movies">Movies</option>
                            <option value="TV">TV Shows</option>
                            <option value="Board Games">Board Games</option>
                            <option value="Video Games">Video Games</option>
                            <option value="Books">Books</option>
                            <option value="Comics & Manga">Comics & Manga</option>
                            {plugin.settings.enableCollections && (
                                <option value="Collections">Collections</option>
                            )}
                        </select>
                    </div>

                    {type === 'Collections' ? (
                        <form className="shelf-collection-create-form" onSubmit={(e) => { void handleCreateCollection(e); }} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            <div>
                                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>Collection Name</label>
                                <input
                                    type="text"
                                    placeholder="e.g., Vivid Voltage, Sheet Music..."
                                    value={collectionName}
                                    onChange={e => setCollectionName(e.target.value)}
                                    style={{ width: '100%', height: '38px', padding: '0 14px', borderRadius: '8px', border: '1px solid var(--background-modifier-border)', backgroundColor: 'var(--background-primary)', color: 'var(--text-normal)' }}
                                    autoFocus
                                />
                            </div>

                            <div>
                                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>Collection Type</label>
                                <select
                                    value={collectionType}
                                    onChange={e => setCollectionType(e.target.value as 'tcg' | 'other')}
                                    style={{ width: '100%', height: '38px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--background-modifier-border)', backgroundColor: 'var(--background-secondary)', color: 'var(--text-normal)' }}
                                >
                                    <option value="tcg">Trading Card Game</option>
                                    <option value="other">Other</option>
                                </select>
                            </div>

                            {collectionType === 'tcg' && (
                                <>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>Collection Category</label>
                                        <select
                                            value={collectionCategory}
                                            onChange={e => setCollectionCategory(e.target.value)}
                                            style={{ width: '100%', height: '38px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--background-modifier-border)', backgroundColor: 'var(--background-secondary)', color: 'var(--text-normal)' }}
                                        >
                                            <option value="pokemon">Pokémon</option>
                                        </select>
                                    </div>

                                    <div style={{ position: 'relative' }}>
                                        <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>
                                            Collection Set <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(Optional)</span>
                                        </label>
                                        <div
                                            ref={setDropdownTriggerRef}
                                            onClick={() => {
                                                if (loadingSets) return;
                                                setIsSetDropdownOpen(!isSetDropdownOpen);
                                            }}
                                            style={{
                                                width: '100%',
                                                height: '38px',
                                                padding: '0 12px',
                                                borderRadius: '8px',
                                                border: '1px solid var(--background-modifier-border)',
                                                backgroundColor: 'var(--background-secondary)',
                                                color: 'var(--text-normal)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                cursor: loadingSets ? 'wait' : 'pointer',
                                                boxSizing: 'border-box'
                                            }}
                                        >
                                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {loadingSets
                                                    ? 'Loading sets from TCGdex...'
                                                    : selectedSetObj
                                                        ? `${selectedSetObj.name} (${selectedSetObj.id})`
                                                        : '— No specific set (All Pokémon Sets) —'}
                                            </span>
                                            <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginLeft: '8px' }}>▼</span>
                                        </div>

                                        {isSetDropdownOpen && (
                                            <div
                                                ref={setDropdownMenuRef}
                                                style={{
                                                    position: 'absolute',
                                                    top: 'calc(100% + 4px)',
                                                    left: 0,
                                                    right: 0,
                                                    backgroundColor: 'var(--background-primary)',
                                                    border: '1px solid var(--background-modifier-border)',
                                                    borderRadius: '8px',
                                                    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.35)',
                                                    zIndex: 2000,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    maxHeight: '260px',
                                                    overflow: 'hidden'
                                                }}
                                            >
                                                <div style={{ padding: '8px', borderBottom: '1px solid var(--background-modifier-border)' }}>
                                                    <input
                                                        type="text"
                                                        placeholder="Filter sets..."
                                                        value={setFilterQuery}
                                                        onChange={e => setSetFilterQuery(e.target.value)}
                                                        onClick={e => e.stopPropagation()}
                                                        autoFocus
                                                        style={{
                                                            width: '100%',
                                                            height: '32px',
                                                            padding: '0 10px',
                                                            borderRadius: '6px',
                                                            border: '1px solid var(--background-modifier-border)',
                                                            backgroundColor: 'var(--background-secondary)',
                                                            color: 'var(--text-normal)',
                                                            boxSizing: 'border-box'
                                                        }}
                                                    />
                                                </div>
                                                <div style={{ overflowY: 'auto', flex: 1 }}>
                                                    <div
                                                        onClick={() => {
                                                            setCollectionSet('');
                                                            setIsSetDropdownOpen(false);
                                                            setSetFilterQuery('');
                                                        }}
                                                        style={{
                                                            padding: '8px 12px',
                                                            cursor: 'pointer',
                                                            backgroundColor: collectionSet === '' ? 'var(--background-modifier-hover)' : 'transparent',
                                                            fontWeight: collectionSet === '' ? 600 : 400
                                                        }}
                                                    >
                                                        — No specific set (All Pokémon Sets) —
                                                    </div>
                                                    {filteredSets.map((s: ShelfAny) => (
                                                        <div
                                                            key={s.id}
                                                            onClick={() => {
                                                                setCollectionSet(s.id);
                                                                setIsSetDropdownOpen(false);
                                                                setSetFilterQuery('');
                                                            }}
                                                            style={{
                                                                padding: '8px 12px',
                                                                cursor: 'pointer',
                                                                backgroundColor: collectionSet === s.id ? 'var(--background-modifier-hover)' : 'transparent',
                                                                fontWeight: collectionSet === s.id ? 600 : 400
                                                            }}
                                                        >
                                                            {s.name} <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>({s.id})</span>
                                                        </div>
                                                    ))}
                                                    {filteredSets.length === 0 && (
                                                        <div style={{ padding: '8px 12px', color: 'var(--text-muted)' }}>No matching sets found.</div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}

                            <div>
                                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>
                                    Set Picture URL <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(Optional)</span>
                                </label>
                                <input
                                    type="text"
                                    placeholder="https://example.com/set-logo.png (leaves default set logo if blank)"
                                    value={collectionCoverUrl}
                                    onChange={e => setCollectionCoverUrl(e.target.value)}
                                    style={{ width: '100%', height: '38px', padding: '0 14px', borderRadius: '8px', border: '1px solid var(--background-modifier-border)', backgroundColor: 'var(--background-primary)', color: 'var(--text-normal)', boxSizing: 'border-box' }}
                                />
                            </div>

                            {error && <div className="shelf-error">{error}</div>}

                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px' }}>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    style={{ padding: '8px 18px', borderRadius: '20px', border: '1px solid var(--background-modifier-border)', backgroundColor: 'var(--background-secondary)', color: 'var(--text-normal)', cursor: 'pointer' }}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={loading}
                                    style={{ padding: '8px 20px', borderRadius: '20px', border: 'none', backgroundColor: 'var(--interactive-accent)', color: 'var(--text-on-accent)', fontWeight: 600, cursor: 'pointer' }}
                                >
                                    {loading ? 'Creating...' : 'Create Collection'}
                                </button>
                            </div>
                        </form>
                    ) : (
                        <>
                            <form className="shelf-search-bar" onSubmit={(e) => { void handleSearch(e); }}>
                                <div className="shelf-search-row">
                                    <input 
                                        type="text" 
                                        placeholder="Search title..." 
                                        value={query}
                                        onChange={e => setQuery(e.target.value)}
                                        autoFocus
                                    />
                                    <button type="submit" disabled={loading}>{loading ? 'Searching...' : 'Search'}</button>
                                </div>
                            </form>

                            {error && <div className="shelf-error">{error}</div>}

                            <div className="shelf-gallery shelf-modal-results">
                                {results.map((result, idx) => (
                                    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                                    <div key={idx} className="shelf-card" onClick={() => { void handleAdd(result); }}>
                                        {result.coverUrl ? (
                                            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Dynamic API response
                                            <img src={result.coverUrl} className={`shelf-card-image ${type === 'Board Games' ? 'shelf-boardgame-image' : ''}`} alt={result.title} />
                                        ) : (
                                            <div className={`shelf-card-image ${type === 'Board Games' ? 'shelf-boardgame-image' : ''}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>No Cover</div>
                                        )}
                                        <div className="shelf-card-content">
                                            <div className="shelf-card-title">{result.title}</div>
                                            {result.releaseDate && <div className="shelf-card-subtitle">{result.releaseDate}</div>}
                                            <div style={{
                                                fontSize: '12px', 
                                                padding: '6px 16px', 
                                                borderRadius: '100px',
                                                fontWeight: 600,
                                                backgroundColor: 'var(--interactive-accent)',
                                                color: 'var(--text-on-accent)',
                                                textAlign: 'center',
                                                marginTop: 'auto',
                                                alignSelf: 'flex-start'
                                            }}>Add to Library</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};



