import { useState, useEffect, useRef, useCallback } from 'react';
import { get, set } from 'idb-keyval';
import { parseSongMarkdown } from '../utils/songParser';
import { prepareSongIndex, searchSongs } from '../utils/songSearch';

/**
 * Hook to maintain a localized song search index with ranked phrase/metadata matching.
 * Only re-reads and parses files that have changed based on lastModified timing.
 */
export function useSearchIndexer(libraryHandle, watcherTrigger) {
  const [isReady, setIsReady] = useState(false);
  const [results, setResults] = useState([]);
  const [query, setQuery] = useState('');

  const [indexedData, setIndexedData] = useState([]);
  const indexedDataRef = useRef([]);
  const preparedIndexRef = useRef([]);
  const queryRef = useRef('');
  const isReadyRef = useRef(false);
  const fileCacheRef = useRef(new Map()); // map of filename -> { lastModified }

  useEffect(() => {
    if (!libraryHandle) return;

    let isCancelled = false;

    const applyIndex = (data) => {
      indexedDataRef.current = data;
      preparedIndexRef.current = prepareSongIndex(data);
      setIndexedData(data);
      if (queryRef.current.trim()) {
        setResults(searchSongs(preparedIndexRef.current, queryRef.current));
      }
    };

    const synchronizeIndex = async () => {
      try {
        const songsHandle = await libraryHandle.getDirectoryHandle('Songs', { create: true });
        let hasUpdates = false;
        let nextData = [...indexedDataRef.current];

        // Load from idb on first mount
        if (!isReadyRef.current && fileCacheRef.current.size === 0) {
          const cachedData = await get('presenter-search-data-v2');
          const cachedMapArr = await get('presenter-search-map-v2');
          if (cachedData && cachedMapArr && !isCancelled) {
            nextData = cachedData.map(d => (d.filename ? d : { ...d, filename: d.id }));
            fileCacheRef.current = new Map(cachedMapArr);
            applyIndex(nextData);
            isReadyRef.current = true;
            setIsReady(true);
          }
        }

        const currentFiles = [];
        for await (const entry of songsHandle.values()) {
          if (entry.kind === 'file' && entry.name.endsWith('.md')) {
            currentFiles.push(entry);
          }
        }

        const currentFileNames = new Set(currentFiles.map(e => e.name));

        // Remove deleted files from index
        const initialLen = nextData.length;
        nextData = nextData.filter(d => currentFileNames.has(d.id));
        if (nextData.length !== initialLen) hasUpdates = true;

        for (const [name] of fileCacheRef.current.entries()) {
          if (!currentFileNames.has(name)) {
            fileCacheRef.current.delete(name);
          }
        }

        // Check for new or modified files
        for (const entry of currentFiles) {
          const file = await entry.getFile();
          const lastModified = file.lastModified;
          const name = entry.name;

          const cached = fileCacheRef.current.get(name);
          if (!cached || cached.lastModified !== lastModified) {
            const text = await file.text();
            const parsed = parseSongMarkdown(text);

            const rawLyrics = parsed.slides.map(s => s.content.join('\n')).join('\n\n');
            const doc = {
              id: name,
              filename: name,
              title: parsed.metadata.title || name.replace('.md', ''),
              artist: parsed.metadata.artist || '',
              ccli: parsed.metadata.ccli || '',
              copyright: parsed.metadata.copyright || '',
              lyrics: rawLyrics,
              rawText: text,
              handle: entry
            };

            fileCacheRef.current.set(name, { lastModified });

            // Remove old version if it exists
            nextData = nextData.filter(d => d.id !== name);
            nextData.push(doc);
            hasUpdates = true;
          }
        }

        if (hasUpdates && !isCancelled) {
          applyIndex(nextData);
          await set('presenter-search-data-v2', nextData);
          await set('presenter-search-map-v2', Array.from(fileCacheRef.current.entries()));
          if (!isReadyRef.current) {
            isReadyRef.current = true;
            setIsReady(true);
          }
        } else if (!isReadyRef.current && !isCancelled) {
          isReadyRef.current = true;
          setIsReady(true);
        }
      } catch (err) {
        console.warn("Failed to synchronize search index", err);
      }
    };

    synchronizeIndex();

    return () => {
      isCancelled = true;
    };
  }, [libraryHandle, watcherTrigger]);

  const search = useCallback((searchQuery) => {
    queryRef.current = searchQuery;
    setQuery(searchQuery);
    if (!searchQuery.trim()) {
      setResults([]);
      return;
    }
    const res = searchSongs(preparedIndexRef.current, searchQuery);
    setResults(res);
  }, []);

  return { isReady, results, search, query, allItems: indexedData };
}
