import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  LogOut, 
  StickyNote, 
  Trash2, 
  Edit3, 
  Tag, 
  ChevronRight, 
  User as UserIcon,
  Sparkles,
  LayoutGrid,
  List,
  Moon,
  Sun,
  X,
  Check,
  MoreVertical,
  Image as ImageIcon,
  Paperclip,
  Loader2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { User, Note, AuthMode } from './types';
import { GoogleGenAI } from "@google/genai";
import { supabase } from './supabaseClient';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<Partial<Note> | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  // Auth States
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        const userData: User = {
          id: session.user.id,
          email: session.user.email || '',
          name: session.user.user_metadata?.name || session.user.email?.split('@')[0] || 'User'
        };
        setUser(userData);
        fetchNotes(userData.id);
      }
    };

    checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const userData: User = {
          id: session.user.id,
          email: session.user.email || '',
          name: session.user.user_metadata?.name || session.user.email?.split('@')[0] || 'User'
        };
        setUser(userData);
        fetchNotes(userData.id);
      } else {
        setUser(null);
        setNotes([]);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchNotes = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('notes')
        .select('*')
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      setNotes(data || []);
      generateSignedUrls(data || []);
    } catch (err) {
      console.error('Failed to fetch notes:', err);
    }
  };

  const generateSignedUrls = async (notesList: Note[]) => {
    const notesWithImages = notesList.filter(n => n.image_path);
    if (notesWithImages.length === 0) return;

    const urls: Record<string, string> = {};
    for (const note of notesWithImages) {
      if (note.image_path) {
        const { data, error } = await supabase.storage
          .from('app-files')
          .createSignedUrl(note.image_path, 3600); // 1 hour
        if (data) urls[note.image_path] = data.signedUrl;
      }
    }
    setSignedUrls(prev => ({ ...prev, ...urls }));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setIsUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
      // Path: {uid}/notes/{temp_or_id}/{uuid}.{ext}
      const filePath = `${user.id}/notes/${editingNote?.id || 'temp'}/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('app-files')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      setEditingNote(prev => ({ ...prev!, image_path: filePath }));
      
      // Get a temporary signed URL for preview
      const { data } = await supabase.storage
        .from('app-files')
        .createSignedUrl(filePath, 3600);
      
      if (data) {
        setSignedUrls(prev => ({ ...prev, [filePath]: data.signedUrl }));
      }
    } catch (err: any) {
      alert('Upload failed: ' + err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (authMode === 'signup') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { name }
          }
        });
        if (signUpError) throw signUpError;
        
        if (data.user && !data.session) {
          setAuthMode('login');
          setError("Check your email and confirm your account before logging in.");
        } else if (data.session) {
          const userData: User = {
            id: data.user!.id,
            email: data.user!.email || '',
            name: data.user!.user_metadata?.name || data.user!.email?.split('@')[0] || 'User'
          };
          setUser(userData);
          fetchNotes(userData.id);
        }
      } else {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password
        });
        if (signInError) throw signInError;
        
        if (data.session) {
          const userData: User = {
            id: data.session.user.id,
            email: data.session.user.email || '',
            name: data.session.user.user_metadata?.name || data.session.user.email?.split('@')[0] || 'User'
          };
          setUser(userData);
          fetchNotes(userData.id);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setNotes([]);
  };

  const handleGoogleLogin = async () => {
    setError(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin
        }
      });
      if (error) throw error;
    } catch (err: any) {
      setError(err.message || 'Failed to sign in with Google');
    }
  };

  const saveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingNote) return;

    try {
      if (editingNote.id) {
        const { error } = await supabase
          .from('notes')
          .update({
            title: editingNote.title,
            content: editingNote.content,
            category: editingNote.category,
            color: editingNote.color,
            image_path: editingNote.image_path
          })
          .eq('id', editingNote.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('notes')
          .insert([{
            user_id: user.id,
            title: editingNote.title,
            content: editingNote.content,
            category: editingNote.category,
            color: editingNote.color,
            image_path: editingNote.image_path
          }]);
        if (error) throw error;
      }
      
      setIsNoteModalOpen(false);
      setEditingNote(null);
      fetchNotes(user.id);
    } catch (err) {
      console.error('Failed to save note:', err);
    }
  };

  const deleteNote = async (id: number) => {
    if (!user) return;
    const noteToDelete = notes.find(n => n.id === id);
    
    try {
      // Delete from storage if exists
      if (noteToDelete?.image_path) {
        await supabase.storage
          .from('app-files')
          .remove([noteToDelete.image_path]);
      }

      const { error } = await supabase
        .from('notes')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
      fetchNotes(user.id);
    } catch (err) {
      console.error('Failed to delete note:', err);
    }
  };

  const improveNoteWithAI = async () => {
    if (!editingNote?.content) return;
    setIsGenerating(true);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Improve the following note by making it clearer and more organized. Keep the tone friendly. 
        Note: ${editingNote.content}`,
      });
      const improvedContent = response.text;
      if (improvedContent) {
        setEditingNote(prev => ({ ...prev, content: improvedContent }));
      }
    } catch (err) {
      console.error('AI improvement failed', err);
    } finally {
      setIsGenerating(false);
    }
  };

  const filteredNotes = useMemo(() => {
    return notes.filter(note => {
      const matchesSearch = note.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                           note.content.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = selectedCategory === 'All' || note.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [notes, searchQuery, selectedCategory]);

  const categories = useMemo(() => {
    const cats = new Set(notes.map(n => n.category));
    return ['All', ...Array.from(cats)];
  }, [notes]);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-stone-50">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white p-8 rounded-3xl shadow-xl border border-stone-100"
        >
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-emerald-100 flex items-center justify-center rounded-2xl mb-4">
              <StickyNote className="w-8 h-8 text-emerald-600" />
            </div>
            <h1 className="text-3xl font-display font-bold text-stone-900">MindKeep</h1>
            <p className="text-stone-500 mt-2">Your thoughts, beautifully organized.</p>
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            {authMode === 'signup' && (
              <div>
                <label className="block text-sm font-medium text-stone-700 mb-1">Full Name</label>
                <input 
                  type="text" 
                  required 
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all"
                  placeholder="John Doe"
                />
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">Email Address</label>
              <input 
                type="email" 
                required 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">Password</label>
              <input 
                type="password" 
                required 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all"
                placeholder="••••••••"
              />
            </div>

            {error && (
              <motion.p 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-sm text-red-500 bg-red-50 p-3 rounded-lg"
              >
                {error}
              </motion.p>
            )}

            <button 
              type="submit" 
              disabled={loading}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-xl transition-all shadow-lg shadow-emerald-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Processing...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>

            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-stone-200"></div>
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="px-2 bg-white text-stone-500">Or continue with</span>
              </div>
            </div>

            <button 
              type="button"
              onClick={handleGoogleLogin}
              className="w-full flex items-center justify-center gap-3 bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 font-medium py-3 rounded-xl transition-all"
            >
              <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-5 h-5" referrerPolicy="no-referrer" />
              Google
            </button>
          </form>

          <div className="mt-6 text-center">
            <button 
              onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
              className="text-sm text-stone-500 hover:text-emerald-600 transition-colors"
            >
              {authMode === 'login' ? "Don't have an account? Sign up" : "Already have an account? Sign in"}
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 flex">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-stone-200 hidden md:flex flex-col p-6">
        <div className="flex items-center gap-3 mb-10">
          <div className="w-10 h-10 bg-emerald-100 flex items-center justify-center rounded-xl">
            <StickyNote className="w-6 h-6 text-emerald-600" />
          </div>
          <span className="text-xl font-display font-bold text-stone-900">MindKeep</span>
        </div>

        <nav className="flex-1 space-y-2">
          <p className="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-4 px-2">Categories</p>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl transition-all ${
                selectedCategory === cat 
                  ? 'bg-emerald-50 text-emerald-700 font-medium' 
                  : 'text-stone-600 hover:bg-stone-50'
              }`}
            >
              <Tag className={`w-4 h-4 ${selectedCategory === cat ? 'text-emerald-600' : 'text-stone-400'}`} />
              {cat}
            </button>
          ))}
        </nav>

        <div className="mt-auto pt-6 border-t border-stone-100">
          <div className="flex items-center gap-3 mb-4 px-2">
            <div className="w-8 h-8 bg-stone-100 rounded-full flex items-center justify-center">
              <UserIcon className="w-4 h-4 text-stone-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-stone-900 truncate">{user.name}</p>
              <p className="text-xs text-stone-500 truncate">{user.email}</p>
            </div>
          </div>
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 text-stone-600 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-white border-b border-stone-200 flex items-center justify-between px-6 shrink-0">
          <div className="flex-1 max-w-2xl">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
              <input 
                type="text" 
                placeholder="Search notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-stone-50 border-transparent focus:bg-white focus:ring-2 focus:ring-emerald-500/20 rounded-xl transition-all outline-none text-sm"
              />
            </div>
          </div>
          <div className="flex items-center gap-4 ml-4">
            <button 
              onClick={() => {
                setEditingNote({ title: '', content: '', category: 'General', color: '#ffffff' });
                setIsNoteModalOpen(true);
              }}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition-all shadow-lg shadow-emerald-200"
            >
              <Plus className="w-4 h-4" />
              New Note
            </button>
          </div>
        </header>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-7xl mx-auto">
            <div className="flex items-center justify-between mb-8">
              <div>
                <h2 className="text-2xl font-display font-bold text-stone-900">
                  {selectedCategory === 'All' ? 'My Notes' : selectedCategory}
                </h2>
                <p className="text-stone-500 text-sm">{filteredNotes.length} notes found</p>
              </div>
            </div>

            {filteredNotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="w-20 h-20 bg-stone-100 rounded-3xl flex items-center justify-center mb-4">
                  <StickyNote className="w-10 h-10 text-stone-300" />
                </div>
                <h3 className="text-lg font-medium text-stone-900">No notes yet</h3>
                <p className="text-stone-500 max-w-xs mt-2">Start capturing your thoughts and ideas today.</p>
                <button 
                  onClick={() => {
                    setEditingNote({ title: '', content: '', category: 'General', color: '#ffffff' });
                    setIsNoteModalOpen(true);
                  }}
                  className="mt-6 text-emerald-600 font-medium hover:underline"
                >
                  Create your first note
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                <AnimatePresence mode="popLayout">
                  {filteredNotes.map(note => (
                    <motion.div
                      layout
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      key={note.id}
                      className="group relative bg-white p-6 rounded-3xl border border-stone-200 hover:border-emerald-200 hover:shadow-xl hover:shadow-emerald-500/5 transition-all cursor-pointer note-card-shadow overflow-hidden"
                      onClick={() => {
                        setEditingNote(note);
                        setIsNoteModalOpen(true);
                      }}
                    >
                      {note.image_path && signedUrls[note.image_path] && (
                        <div className="absolute inset-0 z-0 opacity-10 group-hover:opacity-20 transition-opacity">
                          <img 
                            src={signedUrls[note.image_path]} 
                            alt="" 
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                      <div className="relative z-10">
                        <div className="flex items-start justify-between mb-3">
                        <span className="px-2 py-1 bg-stone-100 text-stone-500 text-[10px] font-bold uppercase tracking-wider rounded-md">
                          {note.category}
                        </span>
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteNote(note.id);
                            }}
                            className="p-1.5 text-stone-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <h3 className="text-lg font-display font-bold text-stone-900 mb-2 line-clamp-1">{note.title || 'Untitled'}</h3>
                      <p className="text-stone-600 text-sm line-clamp-4 leading-relaxed">{note.content}</p>
                      <div className="mt-4 pt-4 border-t border-stone-50 flex items-center justify-between">
                        <span className="text-[10px] text-stone-400 font-medium">
                          {new Date(note.created_at).toLocaleDateString()}
                        </span>
                        <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-emerald-500 transition-colors" />
                      </div>
                    </div>
                  </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Note Modal */}
      <AnimatePresence>
        {isNoteModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsNoteModalOpen(false)}
              className="absolute inset-0 bg-stone-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden"
            >
              <form onSubmit={saveNote}>
                <div className="p-6 border-b border-stone-100 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <input 
                      type="text"
                      value={editingNote?.category || ''}
                      onChange={(e) => setEditingNote(prev => ({ ...prev!, category: e.target.value }))}
                      placeholder="Category"
                      className="px-3 py-1 bg-stone-100 text-stone-600 text-xs font-bold uppercase tracking-wider rounded-lg outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer p-2 text-stone-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition-all">
                      <ImageIcon className="w-5 h-5" />
                      <input 
                        type="file" 
                        className="hidden" 
                        accept="image/*"
                        onChange={handleFileUpload}
                        disabled={isUploading}
                      />
                    </label>
                    <button 
                      type="button"
                      onClick={improveNoteWithAI}
                      disabled={isGenerating || !editingNote?.content}
                      className="flex items-center gap-2 px-3 py-1.5 text-emerald-600 hover:bg-emerald-50 rounded-xl text-xs font-medium transition-all disabled:opacity-50"
                    >
                      <Sparkles className={`w-3.5 h-3.5 ${isGenerating ? 'animate-pulse' : ''}`} />
                      {isGenerating ? 'Improving...' : 'AI Improve'}
                    </button>
                    <button 
                      type="button"
                      onClick={() => setIsNoteModalOpen(false)}
                      className="p-2 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-xl transition-all"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                <div className="p-8 space-y-4">
                  {editingNote?.image_path && signedUrls[editingNote.image_path] && (
                    <div className="relative w-full h-48 rounded-2xl overflow-hidden mb-4 group">
                      <img 
                        src={signedUrls[editingNote.image_path]} 
                        alt="Attachment" 
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (editingNote.image_path) {
                            await supabase.storage.from('app-files').remove([editingNote.image_path]);
                            setEditingNote(prev => ({ ...prev!, image_path: undefined }));
                          }
                        }}
                        className="absolute top-2 right-2 p-2 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-lg"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  {isUploading && (
                    <div className="w-full h-48 rounded-2xl bg-stone-50 flex flex-col items-center justify-center animate-pulse border-2 border-dashed border-stone-200">
                      <Loader2 className="w-8 h-8 text-emerald-500 animate-spin mb-2" />
                      <p className="text-xs text-stone-400 font-medium">Uploading to app-files...</p>
                    </div>
                  )}
                  <input 
                    type="text"
                    required
                    value={editingNote?.title || ''}
                    onChange={(e) => setEditingNote(prev => ({ ...prev!, title: e.target.value }))}
                    placeholder="Note Title"
                    className="w-full text-3xl font-display font-bold text-stone-900 placeholder:text-stone-200 outline-none border-none"
                  />
                  <textarea 
                    required
                    value={editingNote?.content || ''}
                    onChange={(e) => setEditingNote(prev => ({ ...prev!, content: e.target.value }))}
                    placeholder="Start writing your thoughts..."
                    className="w-full h-64 text-stone-600 placeholder:text-stone-300 outline-none border-none resize-none leading-relaxed text-lg"
                  />
                </div>

                <div className="p-6 bg-stone-50 flex items-center justify-end gap-3">
                  <button 
                    type="button"
                    onClick={() => setIsNoteModalOpen(false)}
                    className="px-6 py-2.5 text-stone-600 font-medium hover:bg-stone-200 rounded-xl transition-all"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    className="px-8 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl transition-all shadow-lg shadow-emerald-200 flex items-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    Save Note
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
