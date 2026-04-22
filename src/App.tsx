import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  FileText, 
  Download, 
  Trash2, 
  Copy, 
  Check, 
  Type, 
  Hash, 
  AlignLeft,
  FileDown,
  Info,
  Upload,
  FileJson,
  FileType,
  Code,
  FileCode,
  Share2,
  ExternalLink,
  Loader2,
  X
} from 'lucide-react';
import { db, auth } from './firebase';
import { collection, addDoc, getDoc, doc, serverTimestamp, getDocFromServer } from 'firebase/firestore';

// Validate Connection to Firestore
async function testConnection() {
  try {
    // We use a dummy path to test connection
    await getDocFromServer(doc(db, '_connection_test_', 'check'));
  } catch (error: any) {
    if (error?.message?.includes('offline') || error?.code === 'unavailable') {
      console.error("Please check your Firebase configuration. The client appears to be offline or the project ID is incorrect.");
    }
  }
}
testConnection();

interface FirestoreErrorInfo {
  error: string;
  operationType: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write';
  path: string | null;
  authInfo: {
    userId: string;
    email: string;
    emailVerified: boolean;
    isAnonymous: boolean;
    providerInfo: { providerId: string; displayName: string; email: string; }[];
  }
}

const handleFirestoreError = (error: any, operationType: FirestoreErrorInfo['operationType'], path: string | null = null) => {
  if (error?.code === 'permission-denied') {
    const authInfo = {
      userId: auth.currentUser?.uid || 'unauthenticated',
      email: auth.currentUser?.email || 'N/A',
      emailVerified: auth.currentUser?.emailVerified || false,
      isAnonymous: auth.currentUser?.isAnonymous || false,
      providerInfo: auth.currentUser?.providerData.map(p => ({
        providerId: p.providerId,
        displayName: p.displayName || '',
        email: p.email || ''
      })) || []
    };
    
    const errorInfo: FirestoreErrorInfo = {
      error: error.message,
      operationType,
      path,
      authInfo
    };
    
    throw new Error(JSON.stringify(errorInfo));
  }
  throw error;
};

type ExportFormat = 'txt' | 'md' | 'json' | 'html';

const FORMAT_CONFIG: Record<ExportFormat, { label: string, icon: any, mime: string }> = {
  txt: { label: 'Plain Text', icon: FileType, mime: 'text/plain' },
  md: { label: 'Markdown', icon: FileCode, mime: 'text/markdown' },
  json: { label: 'JSON', icon: FileJson, mime: 'application/json' },
  html: { label: 'HTML', icon: Code, mime: 'text/html' }
};

export default function App() {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('document');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('txt');
  const [copied, setCopied] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [isLoadingShare, setIsLoadingShare] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Check for share ID in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('share');
    if (shareId) {
      loadSharedContent(shareId);
    }
  }, []);

  const loadSharedContent = async (id: string) => {
    setIsLoadingShare(true);
    try {
      const docRef = doc(db, 'shares', id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        setText(data.text);
        setFileName(data.fileName);
        setExportFormat(data.format as ExportFormat);
      } else {
        alert('Shared document not found.');
      }
    } catch (error: any) {
      console.error('Error loading share:', error);
      try {
        handleFirestoreError(error, 'get', `shares/${id}`);
      } catch (e: any) {
        alert(`Failed to load shared document: ${e.message}`);
      }
    } finally {
      setIsLoadingShare(false);
    }
  };

  const stats = useMemo(() => {
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const chars = text.length;
    const paragraphs = text.trim() ? text.split(/\n\s*\n/).length : 0;
    const sentences = text.trim() ? text.split(/[.!?]+/).filter(Boolean).length : 0;
    return { words, chars, paragraphs, sentences };
  }, [text]);

  const handleDownload = useCallback(() => {
    if (!text.trim()) return;
    
    let content = text;
    const config = FORMAT_CONFIG[exportFormat];

    if (exportFormat === 'json') {
      try {
        JSON.parse(text);
      } catch {
        content = JSON.stringify({ content: text, timestamp: new Date().toISOString() }, null, 2);
      }
    } else if (exportFormat === 'html') {
      content = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${fileName}</title>
  <style>body { font-family: sans-serif; line-height: 1.6; padding: 2rem; max-width: 800px; margin: 0 auto; }</style>
</head>
<body>
  ${text.split('\n').map(p => `<p>${p}</p>`).join('\n')}
</body>
</html>`;
    }
    
    const blob = new Blob([content], { type: config.mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileName || 'document'}.${exportFormat}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [text, fileName, exportFormat]);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result;
      if (typeof content === 'string') {
        setText(content);
        const name = file.name.split('.').slice(0, -1).join('.');
        setFileName(name);
      }
    };
    reader.readAsText(file);
  };

  const handleCopy = useCallback(() => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [text]);

  const handleClear = useCallback(() => {
    if (window.confirm('Are you sure you want to clear all text?')) {
      setText('');
      setShareUrl(null);
      // Clear URL params
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleShare = async () => {
    if (!text.trim()) return;
    setIsSharing(true);
    try {
      const docRef = await addDoc(collection(db, 'shares'), {
        text,
        fileName,
        format: exportFormat,
        createdAt: serverTimestamp()
      });
      const url = `${window.location.origin}${window.location.pathname}?share=${docRef.id}`;
      setShareUrl(url);
    } catch (error: any) {
      console.error('Error sharing:', error);
      try {
        handleFirestoreError(error, 'create', 'shares');
      } catch (e: any) {
        alert(`Failed to share document: ${e.message}`);
      }
    } finally {
      setIsSharing(false);
    }
  };

  const copyShareUrl = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-zinc-200 bg-white sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-zinc-900 rounded-xl flex items-center justify-center text-white">
              <FileText size={24} />
            </div>
            <div>
              <h1 className="font-semibold text-lg tracking-tight">Text2file</h1>
              <p className="text-xs text-zinc-500 font-medium uppercase tracking-wider">Universal File Converter</p>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setShowInfo(!showInfo)}
              className="p-2 text-zinc-500 hover:bg-zinc-100 rounded-lg transition-colors"
              title="About Text2file"
            >
              <Info size={20} />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full px-4 py-8 space-y-6">
        <AnimatePresence>
          {showInfo && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="bg-zinc-900 text-zinc-100 p-6 rounded-2xl mb-6 space-y-2">
                <h2 className="font-medium text-lg">About Text2file</h2>
                <p className="text-zinc-400 text-sm leading-relaxed">
                  Text2file is a minimal, privacy-focused utility for converting text and files. 
                  Upload a file to edit its content or paste text to export it as TXT, Markdown, JSON, or HTML.
                  All processing happens locally in your browser.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {isLoadingShare && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="animate-spin text-zinc-400" size={32} />
          </div>
        )}

        {!isLoadingShare && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Editor Area */}
            <div className="lg:col-span-2 space-y-4">
              <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden flex flex-col h-[60vh]">
                <div className="px-4 py-3 border-b border-zinc-100 bg-zinc-50/50 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-1.5 text-zinc-500 text-sm font-medium">
                      <AlignLeft size={16} />
                      <span>Editor</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      onChange={handleFileUpload} 
                      className="hidden" 
                      accept=".txt,.md,.json,.html,.csv,.js,.ts,.css"
                    />
                    <button 
                      onClick={() => fileInputRef.current?.click()}
                      className="p-2 text-zinc-500 hover:bg-zinc-100 rounded-lg transition-colors flex items-center gap-2 text-sm"
                    >
                      <Upload size={16} />
                      <span className="hidden sm:inline">Upload</span>
                    </button>
                    <button 
                      onClick={handleCopy}
                      className="p-2 text-zinc-500 hover:bg-zinc-100 rounded-lg transition-colors flex items-center gap-2 text-sm"
                      disabled={!text}
                    >
                      {copied ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                      <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button 
                      onClick={handleClear}
                      className="p-2 text-zinc-500 hover:bg-red-50 hover:text-red-600 rounded-lg transition-colors flex items-center gap-2 text-sm"
                      disabled={!text}
                    >
                      <Trash2 size={16} />
                      <span className="hidden sm:inline">Clear</span>
                    </button>
                  </div>
                </div>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Paste text or upload a file to begin..."
                  className="flex-1 p-6 resize-none focus:outline-none font-mono text-sm leading-relaxed text-zinc-800 placeholder:text-zinc-300"
                />
              </div>

              {/* Share URL Display */}
              <AnimatePresence>
                {shareUrl && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="bg-emerald-50 border border-emerald-100 p-4 rounded-2xl flex items-center justify-between gap-4"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] uppercase tracking-widest text-emerald-600 font-bold mb-1">Share Link</p>
                      <p className="text-sm text-emerald-900 truncate font-mono">{shareUrl}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button 
                        onClick={copyShareUrl}
                        className="p-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors"
                        title="Copy Share Link"
                      >
                        {copied ? <Check size={16} /> : <Copy size={16} />}
                      </button>
                      <button 
                        onClick={() => setShareUrl(null)}
                        className="p-2 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Sidebar / Controls */}
            <div className="space-y-6">
              {/* Export Settings */}
              <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-6 space-y-6">
                <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-500 flex items-center gap-2">
                  <FileDown size={16} />
                  Export Settings
                </h3>
                
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label htmlFor="filename" className="text-sm font-medium text-zinc-700">
                      Filename
                    </label>
                    <div className="relative">
                      <input
                        id="filename"
                        type="text"
                        value={fileName}
                        onChange={(e) => setFileName(e.target.value)}
                        placeholder="document"
                        className="w-full px-4 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 focus:border-transparent transition-all outline-none text-sm"
                      />
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 text-sm font-mono">.{exportFormat}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-zinc-700">
                      Export Format
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.keys(FORMAT_CONFIG) as ExportFormat[]).map((format) => {
                        const Config = FORMAT_CONFIG[format];
                        const Icon = Config.icon;
                        const isActive = exportFormat === format;
                        return (
                          <button
                            key={format}
                            onClick={() => setExportFormat(format)}
                            className={`flex items-center gap-2 p-2 rounded-xl border text-xs font-medium transition-all ${
                              isActive 
                                ? 'bg-zinc-900 text-white border-zinc-900' 
                                : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                            }`}
                          >
                            <Icon size={14} />
                            {Config.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={handleDownload}
                    disabled={!text.trim()}
                    className="py-3 bg-zinc-900 text-white rounded-xl font-medium flex items-center justify-center gap-2 hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
                  >
                    <Download size={18} />
                    Download
                  </button>
                  <button
                    onClick={handleShare}
                    disabled={!text.trim() || isSharing}
                    className="py-3 bg-zinc-100 text-zinc-900 border border-zinc-200 rounded-xl font-medium flex items-center justify-center gap-2 hover:bg-zinc-200 disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
                  >
                    {isSharing ? <Loader2 className="animate-spin" size={18} /> : <Share2 size={18} />}
                    Share
                  </button>
                </div>
              </section>

              {/* Statistics */}
              <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-6 space-y-4">
                <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-500 flex items-center gap-2">
                  <Hash size={16} />
                  Statistics
                </h3>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-100">
                    <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold mb-1">Words</p>
                    <p className="text-xl font-semibold tabular-nums">{stats.words}</p>
                  </div>
                  <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-100">
                    <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold mb-1">Characters</p>
                    <p className="text-xl font-semibold tabular-nums">{stats.chars}</p>
                  </div>
                  <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-100">
                    <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold mb-1">Sentences</p>
                    <p className="text-xl font-semibold tabular-nums">{stats.sentences}</p>
                  </div>
                  <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-100">
                    <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold mb-1">Paragraphs</p>
                    <p className="text-xl font-semibold tabular-nums">{stats.paragraphs}</p>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      <footer className="py-8 text-center text-zinc-400 text-sm">
        <p>© {new Date().getFullYear()} Text2file • Universal Converter</p>
      </footer>
    </div>
  );
}
