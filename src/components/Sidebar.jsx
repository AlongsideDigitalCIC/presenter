import { useState, useEffect, useRef, useCallback } from 'react';
import { Search, Plus, Layers, File, Music, Image as ImgIcon, Video, FileText, CheckCircle, Check, Trash2, Sparkles, Settings, BookOpen, Headphones, Presentation, Upload } from 'lucide-react';
import BibleModule from './BibleModule';
import ServiceFlow from './ServiceFlow';
import { processBibleJson } from '../services/bibleService';
import ConfirmModal from './ConfirmModal';
import { parseLiturgyMarkdown } from '../utils/liturgyParser';
import { parseSongMarkdown } from '../utils/songParser';
import { convertPdfToImages } from '../utils/pdfConverter';

export default function Sidebar({ 
  activeTab, 
  libraryHandle, 
  searchState, 
  folderFiles,
  linesPerSlide = 2,
  liturgyLinesPerSlide = 2,
  serviceItems, 
  onServiceReorder, 
  onSelectItem,
  onNewSong, onOpenSongImport,
  onRemoveServiceItem,
  onUpdateServiceItem,
  onSaveService,
  onLoadService,
  onClearService,
  systemTrigger,
  onRefresh,
  onDeleteItem,
  selectedItem,
  liveItemId,
  playbackStatus = { time: 0, duration: 0, paused: true },
  playedItems,
  onResetPlayed,
  onResetItemPlayed,
  stickyAudioId,
  onToggleSticky
}) {
  const effectiveTab = (activeTab === 'new_song' || activeTab === 'edit_song') ? 'Songs' : 
                       (activeTab === 'new_liturgy' || activeTab === 'edit_liturgy') ? 'Liturgy' : 
                       activeTab;

  const [localQuery, setLocalQuery] = useState('');
  const [prevEffectiveTab, setPrevEffectiveTab] = useState(effectiveTab);
  if (prevEffectiveTab !== effectiveTab) {
    setPrevEffectiveTab(effectiveTab);
    setLocalQuery('');
  }
  const [bibleToDelete, setBibleToDelete] = useState(null);
  const [songToDelete, setSongToDelete] = useState(null);
  const [fileToDelete, setFileToDelete] = useState(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [isFetchingTitle, setIsFetchingTitle] = useState(false);
  const [isLoadingMedia, setIsLoadingMedia] = useState(false);
  const [mediaLoadLabel, setMediaLoadLabel] = useState('Processing Media...');
  const imageImportInputRef = useRef(null);

  const handleImportImagesOrDecks = async (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (!libraryHandle || picked.length === 0) return;

    setIsLoadingMedia(true);
    try {
      const imagesDir = await libraryHandle.getDirectoryHandle('Images', { create: true });
      for (const file of picked) {
        const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
        if (ext === 'pptx') {
          setMediaLoadLabel(`Extracting ${file.name}...`);
          try {
            const { extractPptxToLibrary } = await import('../utils/pptxConverter');
            await extractPptxToLibrary(file, libraryHandle, (msg) => setMediaLoadLabel(msg));
          } catch (err) {
            console.error('PPTX extraction failed, saving raw file:', err);
            const fh = await imagesDir.getFileHandle(file.name, { create: true });
            const w = await fh.createWritable();
            await w.write(file);
            await w.close();
          }
        } else {
          setMediaLoadLabel(`Importing ${file.name}...`);
          const fh = await imagesDir.getFileHandle(file.name, { create: true });
          const w = await fh.createWritable();
          await w.write(file);
          await w.close();
        }
      }
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error('Failed to import image/presentation files:', err);
    } finally {
      setMediaLoadLabel('Processing Media...');
      setIsLoadingMedia(false);
    }
  };

  // Liturgy state
  const [liturgyFiles, setLiturgyFiles] = useState([]);
  const [liturgyToDelete, setLiturgyToDelete] = useState(null);
  const [selectedLiturgyFile, setSelectedLiturgyFile] = useState(null);

  const loadLiturgyFiles = useCallback(async () => {
    if (!libraryHandle) return;
    try {
      const dir = await libraryHandle.getDirectoryHandle('Liturgy', { create: true });
      const files = [];
      for await (const [name, handle] of dir.entries()) {
        if (handle.kind === 'file' && name.endsWith('.md')) {
          files.push({ name, handle });
        }
      }
      files.sort((a, b) => a.name.localeCompare(b.name));
      setLiturgyFiles(files);
    } catch (err) {
      console.warn('Could not read Liturgy folder', err);
    }
  }, [libraryHandle]);

  useEffect(() => {
    if (effectiveTab === 'Liturgy') loadLiturgyFiles();
  }, [activeTab, systemTrigger, loadLiturgyFiles]);

  const handleSearch = (e) => {
    const val = e.target.value;
    setLocalQuery(val);
    
    if (effectiveTab === 'Songs') {
      if (searchState && searchState.search) searchState.search(val);
    }
  };

  const handleAddExternalVideo = (e) => {
    e.preventDefault();
    if (!videoUrl.trim()) return;

    let url = videoUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      if (/^(?:(?:www|m)\.)?(?:youtube\.com|youtu\.be|vimeo\.com)/i.test(url)) {
        url = `https://${url}`;
      } else {
        alert('Please enter a valid video URL starting with https:// or http://');
        return;
      }
    }
    let title = videoTitle.trim() || "External Video";
    let isVideo = true;
    let type = 'video';
    let isYouTube = false;
    let isVimeo = false;

    // Detect YouTube (watch, youtu.be, embed, shorts, live, mobile)
    const ytMatch = url.match(/(?:https?:\/\/)?(?:(?:www|m)\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (ytMatch) {
       url = `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`;
       isYouTube = true;
       if (!videoTitle.trim()) title = "YouTube Video";
    }

    // Detect Vimeo (standard, player, channels/groups/showcase, optional unlisted privacy hash)
    const vimeoMatch = url.match(/(?:https?:\/\/)?(?:www\.)?(?:player\.vimeo\.com\/video\/|vimeo\.com\/(?:(?:channels\/[^/]+|groups\/[^/]+\/videos|album\/\d+\/video|showcase\/\d+\/video)\/)?)(\d+)(?:\/([a-f0-9]+))?/i);
    if (vimeoMatch) {
       const vimeoHash = vimeoMatch[2] || (() => {
         try { return new URL(url).searchParams.get('h'); } catch { return null; }
       })();
       url = `https://player.vimeo.com/video/${vimeoMatch[1]}${vimeoHash ? `?h=${vimeoHash}` : ''}`;
       isVimeo = true;
       if (!videoTitle.trim()) title = "Vimeo Video";
    }
 
    if (!ytMatch && !vimeoMatch && !videoTitle.trim()) {
       try {
         const pathname = new URL(url).pathname;
         const filename = pathname.split('/').pop();
         if (filename) title = filename;
       } catch {
         // ignore invalid URL
       }
    }

    onSelectItem({
      title,
      url,
      isVideo,
      type,
      isYouTube,
      isVimeo,
      isExternal: true,
      id: url,
      filename: title
    });
  };

  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    if (!videoUrl.trim() || effectiveTab !== 'Videos') return;
    
    const fetchTitle = async () => {
      // Basic check for YT/Vimeo to avoid unnecessary fetches
      const isYT = videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be');
      const isVimeo = videoUrl.includes('vimeo.com');
      
      if (!isYT && !isVimeo) return;

      setIsFetchingTitle(true);
      try {
        let endpoint = '';
        if (isYT) endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`;
        if (isVimeo) endpoint = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(videoUrl)}`;

        const res = await fetch(endpoint);
        if (res.ok) {
           const data = await res.json();
           if (data.title) setVideoTitle(data.title);
        }
      } catch (err) {
        console.warn("Failed to fetch video title", err);
      } finally {
        setIsFetchingTitle(false);
      }
    };

    const timer = setTimeout(fetchTitle, 500);
    return () => clearTimeout(timer);
  }, [videoUrl, activeTab]);

  const handleGenericFileClick = async (fileObj) => {
    setIsLoadingMedia(true);
    // Yield to let the loading state render
    await new Promise(r => setTimeout(r, 50));
    
    try {
        if (fileObj.isDirectory) {
        if (activeTab === 'Images') {
            const imgArray = [];
            for await (const [name, handle] of fileObj.handle.entries()) {
                  if (handle.kind === 'file' && name.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
                       const file = await handle.getFile();
                       imgArray.push({ name, url: URL.createObjectURL(file) });
                   }
            }
            
            imgArray.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
            
            onSelectItem({
                title: fileObj.name,
                type: 'slide_deck',
                images: imgArray.map(img => ({ url: img.url })),
                id: fileObj.name,
                folder: activeTab,
                filename: fileObj.name
            });
            setIsLoadingMedia(false);
            return;
        }

        onSelectItem({
            title: fileObj.name,
            type: 'folder_explorer',
            handle: fileObj.handle,
            id: fileObj.name,
            folder: activeTab,
            filename: fileObj.name,
            _internalFileClick: handleGenericFileClick
        });
        setIsLoadingMedia(false);
        return;
    }

    const fileHandle = fileObj.handle || fileObj;
    const file = await fileHandle.getFile();
    const url = URL.createObjectURL(file);
    const ext = file.name.split('.').pop().toLowerCase();
    
    let previewItem = {
      title: file.name,
      type: 'media',
      url: url,
      fileHandle: fileHandle,
      extension: ext,
      id: file.name,
      folder: activeTab, // Track which folder it came from
      filename: file.name
    };

    if (['jpg', 'jpeg', 'png', 'gif'].includes(ext) || (ext === 'webp')) {
       previewItem.images = [{ url }];
       previewItem.type = 'image';
    } else if (['mp4', 'webm', 'mov'].includes(ext)) {
       previewItem.isVideo = true;
       previewItem.type = 'video';
    } else if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'].includes(ext)) {
       previewItem.isAudio = true;
       previewItem.type = 'audio';
    } else if (ext === 'pdf') {
       try {
           const images = await convertPdfToImages(file);
           previewItem.images = images;
           previewItem.type = 'slide_deck';
       } catch (e) {
           console.error("Failed to parse PDF", e);
           previewItem.isDocument = true;
           previewItem.type = 'document';
       }
    } else if (ext === 'pptx') {
       try {
           const { convertPptxToImages } = await import('../utils/pptxConverter');
           const result = await convertPptxToImages(file);
           previewItem.images = result.images;
           previewItem.type = 'slide_deck';
       } catch (e) {
           console.error("Failed to parse PPTX", e);
           previewItem.isDocument = true;
           previewItem.type = 'document';
       }
    } else if (['ppt', 'doc', 'docx', 'xls', 'xlsx', 'key', 'pages', 'numbers'].includes(ext)) {
       previewItem.isDocument = true;
       previewItem.type = 'document';
    } else if (['md', 'txt', 'presenter'].includes(ext)) {
       const text = await file.text();
       if (activeTab === 'Liturgy' || (text.includes('---') && (text.includes('Leader:') || text.includes('Congregation:') || text.includes('People:') || text.includes('Speaker:')))) {
          const parsed = parseLiturgyMarkdown(text, liturgyLinesPerSlide);
          previewItem = { ...previewItem, ...parsed, type: 'liturgy', linesPerSlide: liturgyLinesPerSlide, slides: parsed.slides, rawText: text };
       } else {
          const parsed = parseSongMarkdown(text, linesPerSlide);
          previewItem = { 
            ...previewItem, 
            ...parsed, 
            title: parsed.metadata?.title || previewItem.title,
            artist: parsed.metadata?.artist || '',
            ccli: parsed.metadata?.ccli || '',
            copyright: parsed.metadata?.copyright || '',
            type: 'song', 
            linesPerSlide,
            slides: parsed.slides, 
            rawText: text 
          };
       }
    } else if (['json'].includes(ext) && activeTab === 'Bible') {
       const text = await file.text();
       const rawData = JSON.parse(text);
       const parsedData = processBibleJson(rawData);
       previewItem = { ...parsedData, id: file.name, type: 'bible', folder: 'Bible', filename: file.name }; 
    }

    onSelectItem(previewItem);
    setIsLoadingMedia(false);
  } catch (err) {
      console.error("Error processing media file:", err);
      setIsLoadingMedia(false);
  }
  };



  const checkInService = (idOrTitle) => serviceItems.some(i => 
    i.id === idOrTitle || 
    i.title === idOrTitle || 
    i.reference === idOrTitle ||
    i.filename === idOrTitle
  );

  const handleDeleteBibleFile = (e, file) => {
    e.stopPropagation();
    setBibleToDelete(file);
  };

  const confirmDeleteBible = async () => {
    if (!libraryHandle || !bibleToDelete) return;
    try {
        const dir = await libraryHandle.getDirectoryHandle('Bible');
      await dir.removeEntry(bibleToDelete.name);
      if (onDeleteItem) onDeleteItem(bibleToDelete.name);
      if (onRefresh) onRefresh();
      setBibleToDelete(null); // Close modal after successful deletion
    } catch(err) {
      alert("Failed to delete Bible file: " + err.message);
      setBibleToDelete(null); // Close modal even on error
    }
  };

  const confirmDeleteSong = async () => {
    if (!libraryHandle || !songToDelete) return;
    try {
      const dir = await libraryHandle.getDirectoryHandle('Songs');
      await dir.removeEntry(songToDelete.id);
      if (onDeleteItem) onDeleteItem(songToDelete.id);
      if (onRefresh) onRefresh();
      setSongToDelete(null);
    } catch(err) {
      alert("Failed to delete song: " + err.message);
      setSongToDelete(null);
    }
  };

  const handleDeleteSong = (e, song) => {
    e.stopPropagation();
    setSongToDelete(song);
  };

  const confirmDeleteGenericFile = async () => {
    if (!libraryHandle || !fileToDelete || !effectiveTab) return;
    try {
      const dir = await libraryHandle.getDirectoryHandle(effectiveTab);
      await dir.removeEntry(fileToDelete.name, { recursive: fileToDelete.isDirectory ? true : false });
      if (onDeleteItem) onDeleteItem(fileToDelete.name);
      if (onRefresh) onRefresh();
      setFileToDelete(null);
    } catch(err) {
      alert("Failed to delete file: " + err.message);
      setFileToDelete(null);
    }
  };

  const handleDeleteGenericFile = (e, file) => {
    e.stopPropagation();
    setFileToDelete(file);
  };


  // 0b. Liturgy View
  if (effectiveTab === 'Liturgy') {
    const confirmDeleteLiturgy = async () => {
      if (!libraryHandle || !liturgyToDelete) return;
      try {
        const dir = await libraryHandle.getDirectoryHandle('Liturgy', { create: false });
        await dir.removeEntry(liturgyToDelete.name);
        if (onDeleteItem) onDeleteItem(liturgyToDelete.name);
        setLiturgyToDelete(null);
        setSelectedLiturgyFile(null);
        loadLiturgyFiles();
      } catch (err) {
        alert('Failed to delete: ' + err.message);
        setLiturgyToDelete(null);
      }
    };

    const handleLiturgySelect = async (file) => {
      try {
        const f = await file.handle.getFile();
        const text = await f.text();
        const parsed = parseLiturgyMarkdown(text, liturgyLinesPerSlide);
        onSelectItem({
          type: 'liturgy',
          id: file.name,
          filename: file.name,
          title: parsed.metadata.title || file.name.replace('.md', ''),
          linesPerSlide: liturgyLinesPerSlide,
          slides: parsed.slides,
          rawText: text,
          fileHandle: file.handle,
        });
        setSelectedLiturgyFile(file.name);
      } catch (err) {
        console.error('Failed to load liturgy file', err);
      }
    };

    return (
      <div className="flex flex-col h-full w-full gap-4 pt-2">
        <div className="flex justify-between items-center">
          <div className="text-xs font-bold text-[#526075] uppercase tracking-widest flex items-center gap-2">
            <BookOpen size={14} className="text-[#3D7B8C]" /> Liturgy Library
          </div>
          <button
            onClick={() => {
              onSelectItem({ type: 'new_liturgy', id: 'new_liturgy' });
              setSelectedLiturgyFile(null);
            }}
            className="text-[10px] bg-[#7A502A] hover:bg-[#654121] text-white shadow-sm px-2.5 py-1 rounded-lg font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            + New
          </button>
        </div>

        <div className="relative">
          <input
            type="text"
            placeholder="Filter Liturgy..."
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            className="w-full bg-white border border-[#E4E1DA] rounded-xl text-sm font-medium text-[#1C355E] placeholder:text-[#526075]/70 pl-10 pr-3 py-2.5 outline-none focus:border-[#3D7B8C] transition-colors"
          />
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#526075]" />
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 border-t border-[#E4E1DA] pt-3 px-1">
          {liturgyFiles.length === 0 && (
            <div className="text-sm font-medium text-[#526075] italic text-center bg-white rounded-2xl border border-[#E4E1DA] border-dashed mt-4 p-6">
              No liturgy files yet.<br/>
              <span className="text-[11px]">Click "+ New" to create one.</span>
            </div>
          )}
          {liturgyFiles
            .filter(f => f.name.toLowerCase().includes(localQuery.toLowerCase()))
            .map(file => {
              const isInService = checkInService(file.name);
              const isSelected = selectedLiturgyFile === file.name;
              return (
                <div
                  key={file.name}
                  onClick={() => handleLiturgySelect(file)}
                  className={`p-3.5 rounded-xl cursor-pointer border transition-colors flex justify-between items-center shadow-sm ${isSelected ? 'bg-[#1C355E] text-white border-[#1C355E]' : isInService ? 'bg-[#EDF4F6] border-[#3D7B8C]/40 text-[#1C355E]' : 'bg-white border-[#E4E1DA] hover:bg-[#F0EBE1]/60 hover:border-[#3D7B8C] text-[#1C355E]'}`}
                >
                  <div className="flex items-center gap-3 truncate flex-1">
                    <BookOpen size={14} className={isSelected ? 'text-[#77A0A8]' : 'text-[#526075]'} />
                    <div className={`font-semibold text-xs truncate ${isSelected ? 'text-white' : 'text-[#1C355E]'}`}>
                      {file.name.replace('.md', '')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {isInService && <CheckCircle size={14} className={isSelected ? 'text-[#77A0A8] flex-shrink-0' : 'text-[#3D7B8C] flex-shrink-0'} />}
                    <div
                      onClick={(e) => { e.stopPropagation(); setLiturgyToDelete(file); }}
                      className={`p-1.5 rounded-lg transition-colors ${isSelected ? 'text-white/70 hover:bg-white/15 hover:text-white' : 'text-[#526075] hover:bg-rose-50 hover:text-[#B91C1C]'}`}
                      title="Delete Liturgy File"
                    >
                      <Trash2 size={14} />
                    </div>
                  </div>
                </div>
              );
            })
          }
        </div>

        <ConfirmModal
          isOpen={!!liturgyToDelete}
          title="Delete Liturgy File?"
          message={`Are you sure you want to permanently delete "${liturgyToDelete?.name?.replace('.md', '')}"?`}
          onConfirm={confirmDeleteLiturgy}
          onCancel={() => setLiturgyToDelete(null)}
          confirmText="Delete File"
        />
      </div>
    );
  }

  // 1. Service View
  if (activeTab === 'Service') {
    return (
      <div className="flex flex-col h-full w-full">
        <ServiceFlow 
          items={serviceItems} 
          onReorder={onServiceReorder} 
          onSelect={onSelectItem}           
          onRemove={onRemoveServiceItem}
          onUpdate={onUpdateServiceItem}
          onSave={onSaveService}
           onLoad={onLoadService}
           onClear={onClearService}
           liveItemId={liveItemId}
           playbackStatus={playbackStatus}
           playedItems={playedItems}
           onResetPlayed={onResetPlayed}
           onResetItemPlayed={onResetItemPlayed}
           stickyAudioId={stickyAudioId}
           onToggleSticky={onToggleSticky}
         />
      </div>
    );
  }

  // 2. Bible View
  if (activeTab === 'Bible') {
    return (
      <div className="flex flex-col h-full w-full gap-4 pt-2">
        <BibleModule 
           libraryHandle={libraryHandle} 
           systemTrigger={systemTrigger} 
           onSelectDocument={(data) => onSelectItem({...data, type: 'bible'})} 
        />
        
        <div className="flex-1 overflow-y-auto custom-scrollbar mt-2 border-t border-[#E4E1DA] pt-3">
          <div className="text-[10px] font-bold text-[#526075] uppercase tracking-widest mb-3 px-1">Saved Offline Verses</div>
          {folderFiles.length === 0 && <div className="text-xs text-[#526075] px-1 italic">No offline verses cached yet.</div>}
          <div className="space-y-2 px-1">
            {folderFiles.map(file => {
               const isInService = checkInService(file.name);
               const isSelected = selectedItem?.filename === file.name || selectedItem?.title === file.name || selectedItem?.id === file.name;
               return (
                 <div 
                   key={file.name} 
                   onClick={() => handleGenericFileClick(file)}
                   className={`p-3.5 rounded-xl cursor-pointer transition-colors border flex justify-between items-center shadow-sm ${isSelected ? 'bg-[#1C355E] text-white border-[#1C355E]' : isInService ? 'bg-[#EDF4F6] border-[#3D7B8C]/40' : 'bg-white border-[#E4E1DA] hover:bg-[#F0EBE1]/60 hover:border-[#3D7B8C]'}`}
                 >
                   <div className="flex-1 min-w-0">
                     <div className={`text-xs font-bold truncate ${isSelected ? 'text-white' : 'text-[#1C355E]'}`}>{file.name.replace('.json', '').toUpperCase()}</div>
                     <div className={`text-[10px] font-medium ${isSelected ? 'text-white/75' : 'text-[#526075]'}`}>OFFLINE CACHE</div>
                   </div>
                   <div className="flex items-center gap-2">
                     {isInService && <CheckCircle size={14} className={isSelected ? 'text-[#77A0A8] flex-shrink-0' : 'text-[#3D7B8C] flex-shrink-0'} />}
                     <div 
                        onClick={(e) => handleDeleteBibleFile(e, file)}
                        className={`p-1.5 rounded-lg transition-colors ${isSelected ? 'text-white/70 hover:bg-white/15 hover:text-white' : 'text-[#526075] hover:bg-rose-50 hover:text-[#B91C1C]'}`}
                        title="Remove from Cache"
                     >
                        <Trash2 size={14} />
                     </div>
                   </div>
                 </div>
               )
            })}
          </div>
        </div>


        <ConfirmModal 
           isOpen={!!bibleToDelete}
           title="Remove from Cache?"
           message={`Are you sure you want to remove "${bibleToDelete?.name?.replace('.json', '').toUpperCase()}" from your offline Bible cache?`}
           onConfirm={confirmDeleteBible}
           onCancel={() => setBibleToDelete(null)}
           confirmText="Remove Verse"
        />
      </div>
    );
  }

  // 3. Songs View
  if (effectiveTab === 'Songs') {
    return (
        <div className="flex flex-col h-full gap-4 pt-2 w-full">
            <div className="flex justify-between items-center">
                <div className="text-xs font-bold text-[#526075] uppercase tracking-widest flex items-center gap-2">
                    <Music size={14} className="text-[#3D7B8C]" /> Songs Library
                </div>
                <div className="flex items-center gap-1.5">
                    {onOpenSongImport && (
                        <button
                            type="button"
                            onClick={onOpenSongImport}
                            title="Import songs from ProPresenter, FreeShow, OpenLP, Quelea, WorshipTools & more"
                            className="text-[10px] bg-white hover:bg-[#EDF4F6] text-[#1C355E] hover:text-[#3D7B8C] border border-[#E4E1DA] hover:border-[#3D7B8C]/40 shadow-sm px-2.5 py-1 rounded-lg font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1"
                        >
                            <Upload size={11} className="text-[#3D7B8C]" /> Import
                        </button>
                    )}
                    <button onClick={onNewSong} className="text-[10px] bg-[#7A502A] hover:bg-[#654121] text-white shadow-sm px-2.5 py-1 rounded-lg font-bold uppercase tracking-wider transition-colors cursor-pointer">
                        + New
                    </button>
                </div>
            </div>
            
            <div className="relative mt-1">
                <input 
                  type="text" 
                  placeholder="Search Library..." 
                  value={localQuery} 
                  onChange={handleSearch} 
                  className="w-full bg-white border border-[#E4E1DA] rounded-xl text-sm font-medium text-[#1C355E] placeholder:text-[#526075]/70 pl-10 pr-3 py-2.5 outline-none focus:border-[#3D7B8C] transition-colors" 
                />
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 transition-colors text-[#526075]" />
            </div>



            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 mt-1 border-t border-[#E4E1DA] pt-4 px-1">
                {!localQuery.trim() && (searchState.allItems || []).length === 0 && (
                    <div className="text-center bg-white rounded-2xl border border-[#E4E1DA] border-dashed mt-2 p-5 flex flex-col items-center gap-3">
                        <div className="text-xs font-bold text-[#1C355E]">Your Song Library is empty</div>
                        <p className="text-[11px] text-[#526075] leading-relaxed">
                            Migrate your songs from ProPresenter, FreeShow, OpenLP, Quelea, WorshipTools, EasyWorship, or SongSelect in seconds.
                        </p>
                        {onOpenSongImport && (
                            <button
                                type="button"
                                onClick={onOpenSongImport}
                                className="w-full py-2.5 px-3 bg-[#EDF4F6] hover:bg-[#3D7B8C] text-[#1C355E] hover:text-white border border-[#3D7B8C]/30 rounded-xl text-[11px] font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer"
                            >
                                <Upload size={13} /> Import Song Database
                            </button>
                        )}
                    </div>
                )}
                {localQuery.trim() && (searchState.results || []).length === 0 && (
                    <div className="text-sm font-medium text-[#526075] italic text-center bg-white rounded-2xl border border-[#E4E1DA] border-dashed mt-2 p-6">
                        No matching songs found.
                    </div>
                )}
                {(localQuery.trim() ? searchState.results : (searchState.allItems || [])).map(res => {
                    const isInService = checkInService(res.id) || checkInService(res.title);
                    const isSelected = selectedItem?.id === res.id;
                    return (
                        <div 
                             key={res.id} 
                             onClick={() => onSelectItem({ type: 'song', ...res, slides: res.slides })} 
                             className={`p-3.5 rounded-xl cursor-pointer border transition-colors flex justify-between items-start shadow-sm ${isSelected ? 'bg-[#1C355E] text-white border-[#1C355E]' : isInService ? 'bg-[#EDF4F6] border-[#3D7B8C]/40' : 'bg-white border-[#E4E1DA] hover:bg-[#F0EBE1]/60 hover:border-[#3D7B8C]'}`}
                        >
                            <div className="truncate pr-2 flex-1">
                                <div className={`font-semibold text-sm truncate ${isSelected ? 'text-white' : 'text-[#1C355E]'}`}>{res.title}</div>
                                {res.artist && <div className={`text-[10px] font-bold uppercase tracking-wider mt-1 truncate ${isSelected ? 'text-white/75' : 'text-[#526075]'}`}>{res.artist}</div>}
                            </div>
                            <div className="flex items-center gap-2">
                                {isInService && <CheckCircle size={14} className={isSelected ? 'text-[#77A0A8] flex-shrink-0' : 'text-[#3D7B8C] flex-shrink-0'} />}
                                <div 
                                    onClick={(e) => handleDeleteSong(e, res)}
                                    className={`p-1.5 rounded-lg transition-colors ${isSelected ? 'text-white/70 hover:bg-white/15 hover:text-white' : 'text-[#526075] hover:bg-rose-50 hover:text-[#B91C1C]'}`}
                                    title="Delete Song"
                                >
                                    <Trash2 size={14} />
                                </div>
                            </div>
                        </div>
                    )
                })}
            </div>

            <ConfirmModal 
                isOpen={!!songToDelete}
                title="Delete Song?"
                message={`Are you sure you want to permanently delete "${songToDelete?.title}" from your library?`}
                onConfirm={confirmDeleteSong}
                onCancel={() => setSongToDelete(null)}
                confirmText="Delete Song"
            />
        </div>
    );
  }

  // 4. Generic Folder View (Documents, Videos, Images, Music)
  const IconProps = { size: 14, className: "text-[#3D7B8C]" };
  const getIcon = () => {
      switch(effectiveTab) {
          case 'Videos': return <Video {...IconProps} />;
          case 'Images': return <ImgIcon {...IconProps} />;
          case 'Music': return <Headphones {...IconProps} />;
          default: return <File {...IconProps} />;
      }
  };

  const singularTabLabel =
    effectiveTab === 'Music'
      ? 'Audio Track'
      : effectiveTab === 'Videos'
      ? 'Video'
      : effectiveTab === 'Images'
      ? 'Image'
      : effectiveTab.replace(/s$/i, '');

  return (
    <div className="flex flex-col h-full gap-4 pt-2 w-full">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-[#526075] uppercase tracking-widest flex items-center gap-2">
           {getIcon()} {effectiveTab} Library
        </div>
        {effectiveTab === 'Images' && (
          <>
            <input
              ref={imageImportInputRef}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.pptx"
              onChange={handleImportImagesOrDecks}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => imageImportInputRef.current?.click()}
              title="Import Images, PDF, or PowerPoint (.pptx)"
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#7A502A] hover:bg-[#654121] text-white rounded-lg text-[10px] font-bold uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
            >
              <Upload size={12} /> Import
            </button>
          </>
        )}
      </div>
      
      <div className="relative">
        <input 
          type="text" 
          placeholder={`Filter ${effectiveTab}...`}
          value={localQuery}
          onChange={(e) => setLocalQuery(e.target.value)}
          className="w-full bg-white border border-[#E4E1DA] rounded-xl text-sm font-medium text-[#1C355E] placeholder:text-[#526075]/70 pl-10 pr-3 py-2.5 outline-none focus:border-[#3D7B8C] transition-colors"
        />
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#526075]" />
      </div>

      {activeTab === 'Videos' && (
        <form onSubmit={handleAddExternalVideo} className="bg-white border border-[#E4E1DA] rounded-xl p-4 flex flex-col gap-3 shadow-sm">
           <div className="text-[10px] font-bold text-[#526075] uppercase tracking-widest flex justify-between">
              <span>Add Video URL</span>
              {isFetchingTitle && <span className="animate-pulse text-[#3D7B8C]">Fetching Info...</span>}
           </div>
           <div className="flex flex-col gap-2">
              <input 
                type="text" 
                placeholder="Paste URL (YouTube, Vimeo...)"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                className="w-full bg-[#FAF6F0] border border-[#E4E1DA] rounded-lg text-xs py-2 px-3 text-[#1C355E] placeholder:text-[#526075]/70 outline-none focus:border-[#3D7B8C] transition-colors"
              />
              <input 
                type="text" 
                placeholder="Video Title (Optional)"
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                className="w-full bg-[#FAF6F0] border border-[#E4E1DA] rounded-lg text-xs py-2 px-3 text-[#1C355E] placeholder:text-[#526075]/70 outline-none focus:border-[#3D7B8C] transition-colors"
              />
              <div className="text-[10px] text-[#526075] px-1 mt-1 leading-relaxed">
                 <span className="text-[#3D7B8C] font-bold uppercase tracking-tight mr-1">Tip:</span> 
                 Some sites (like Pixabay) block embedding. Try to find a "Direct Link" or "Embed" URL if it fails to load.
              </div>
           <div className="flex gap-2 mt-1">
              <button 
                type="submit"
                disabled={!videoUrl.trim()}
                className="flex-1 bg-[#7A502A] hover:bg-[#654121] disabled:opacity-50 text-white text-[10px] font-bold uppercase tracking-wider py-2.5 rounded-lg transition-colors shadow-sm cursor-pointer"
              >
                PREVIEW VIDEO
              </button>
              <button 
                type="button"
                onClick={() => { setVideoUrl(''); setVideoTitle(''); }}
                title="Clear URL Form"
                className="px-3 bg-[#FAF6F0] hover:bg-[#F0EBE1] text-[#526075] hover:text-[#B91C1C] rounded-lg border border-[#E4E1DA] transition-colors flex items-center justify-center cursor-pointer"
              >
                <Trash2 size={16} />
              </button>
           </div>
          </div>
        </form>
      )}



      <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 mt-2 border-t border-[#E4E1DA] pt-4 px-1 relative">
          {isLoadingMedia && (
            <div className="absolute inset-0 bg-white/85 backdrop-blur-sm z-10 flex flex-col items-center justify-center rounded-xl">
               <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#3D7B8C] mb-3"></div>
               <div className="text-xs font-bold text-[#3D7B8C] tracking-widest uppercase text-center px-4">{mediaLoadLabel}</div>
            </div>
          )}
          {folderFiles
             .filter(f => f.name.toLowerCase().includes(localQuery.toLowerCase()))
             .map(file => {
                const isInService = checkInService(file.name);
                const isSelected = selectedItem?.id === file.name || selectedItem?.filename === file.name;
                return (
                  <div 
                    key={file.name} 
                    onClick={() => handleGenericFileClick(file)}
                    className={`p-3.5 rounded-xl cursor-pointer border transition-colors flex items-center justify-between gap-3 shadow-sm ${isSelected ? 'bg-[#1C355E] text-white border-[#1C355E]' : isInService ? 'bg-[#EDF4F6] border-[#3D7B8C]/40 text-[#1C355E]' : 'bg-white border-[#E4E1DA] hover:bg-[#F0EBE1]/60 hover:border-[#3D7B8C] text-[#1C355E]'}`}
                  >
                   <div className="flex items-center gap-3 truncate">
                      {file.isDirectory ? (
                        <Layers size={16} className={isSelected ? 'text-[#77A0A8] flex-shrink-0' : 'text-[#3D7B8C] flex-shrink-0'} />
                      ) : file.name.toLowerCase().endsWith('.pptx') ? (
                        <Presentation size={16} className={isSelected ? 'text-[#77A0A8] flex-shrink-0' : 'text-[#3D7B8C] flex-shrink-0'} />
                      ) : /.(jpg|jpeg|png|gif|webp)$/i.test(file.name) ? (
                        <ImgIcon size={16} className={isSelected ? 'text-[#77A0A8] flex-shrink-0' : 'text-[#3D7B8C] flex-shrink-0'} />
                      ) : (
                        <FileText size={16} className={isSelected ? 'text-white/80 flex-shrink-0' : 'text-[#526075] flex-shrink-0'} />
                      )}
                      <div className={`font-semibold text-xs truncate ${isSelected ? 'text-white' : 'text-[#1C355E]'}`}>{file.name}</div>
                   </div>
                   <div className="flex items-center gap-2">
                       {isInService && <CheckCircle size={14} className={isSelected ? 'text-[#77A0A8] flex-shrink-0' : 'text-[#3D7B8C] flex-shrink-0'} />}
                       <div 
                          onClick={(e) => handleDeleteGenericFile(e, file)}
                          className={`p-1.5 rounded-lg transition-colors ${isSelected ? 'text-white/70 hover:bg-white/15 hover:text-white' : 'text-[#526075] hover:bg-rose-50 hover:text-[#B91C1C]'}`}
                          title={file.isDirectory && effectiveTab === 'Images' ? 'Delete Slide Deck' : `Delete ${singularTabLabel}`}
                       >
                          <Trash2 size={14} />
                       </div>
                    </div>
                 </div>
               )
          })}

          {folderFiles.length === 0 && (
             <div className="text-sm font-medium text-[#526075] italic text-center bg-white rounded-2xl border border-[#E4E1DA] border-dashed mt-4 p-6">
                 No files found.
             </div>
          )}
      </div>

      <ConfirmModal 
          isOpen={!!fileToDelete}
          title={fileToDelete?.isDirectory && effectiveTab === 'Images' ? 'Delete Slide Deck?' : `Delete ${singularTabLabel}?`}
          message={`Are you sure you want to permanently delete "${fileToDelete?.name}" from your ${effectiveTab} library?`}
          onConfirm={confirmDeleteGenericFile}
          onCancel={() => setFileToDelete(null)}
          confirmText={fileToDelete?.isDirectory ? 'Delete Deck' : 'Delete File'}
      />
    </div>
  );
}
