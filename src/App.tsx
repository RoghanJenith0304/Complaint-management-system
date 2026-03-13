import React, { useState, useEffect } from 'react';
import { 
  Shield, 
  Clock, 
  CheckCircle, 
  AlertCircle, 
  Plus, 
  Search, 
  Filter, 
  MessageSquare, 
  ChevronRight, 
  ArrowRight,
  BarChart3,
  Users,
  Settings,
  LogOut,
  Send,
  Loader2,
  Menu,
  X,
  Sparkles
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from "@google/genai";

// --- Types ---
interface Complaint {
  id: number;
  title: string;
  description: string;
  category: string;
  status: 'pending' | 'in-progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high';
  user_email: string;
  created_at: string;
  updated_at: string;
  updates?: Update[];
}

interface Update {
  id: number;
  complaint_id: number;
  message: string;
  author: string;
  created_at: string;
}

// --- Components ---

const Badge = ({ children, variant = 'default' }: { children: React.ReactNode, variant?: string }) => {
  const variants: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'in-progress': 'bg-blue-100 text-blue-800 border-blue-200',
    resolved: 'bg-green-100 text-green-800 border-green-200',
    closed: 'bg-gray-100 text-gray-800 border-gray-200',
    high: 'bg-red-100 text-red-800 border-red-200',
    medium: 'bg-orange-100 text-orange-800 border-orange-200',
    low: 'bg-slate-100 text-slate-800 border-slate-200',
    default: 'bg-slate-100 text-slate-800 border-slate-200'
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${variants[variant] || variants.default}`}>
      {children}
    </span>
  );
};

// --- Error Boundary ---
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="bg-white p-10 rounded-3xl shadow-2xl border border-slate-200 text-center max-w-md">
            <AlertCircle size={48} className="text-red-500 mx-auto mb-4" />
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Something went wrong</h2>
            <p className="text-slate-500 mb-6">We encountered an unexpected error. Please try refreshing the page.</p>
            <button onClick={() => window.location.reload()} className="bg-indigo-600 text-white px-8 py-3 rounded-xl font-bold">Refresh Page</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

export default function App() {
  const [view, setView] = useState<'login' | 'landing' | 'dashboard' | 'admin' | 'file' | 'community' | 'settings'>('landing');
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);
  const [loading, setLoading] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [toasts, setToasts] = useState<{id: number, message: string, type: 'success' | 'error'}[]>([]);
  const [profile, setProfile] = useState({ name: '', notifications: { updates: true, mentions: false, summary: true } });
  const [communityPosts, setCommunityPosts] = useState<{id: number, author: string, content: string, likes: number, created_at: string}[]>([]);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [newPost, setNewPost] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3000);
  };

  const fetchProfile = async (email: string) => {
    try {
      const res = await fetch(`/api/profile/${email}`);
      const data = await res.json();
      setProfile(data);
    } catch (err) {
      console.error("Failed to fetch profile:", err);
    }
  };

  const fetchCommunityPosts = async () => {
    try {
      const res = await fetch('/api/community/posts');
      const data = await res.json();
      setCommunityPosts(data);
    } catch (err) {
      console.error("Failed to fetch community posts:", err);
    }
  };

  // Form states
  const [newComplaint, setNewComplaint] = useState({
    title: '',
    description: '',
    category: 'General',
    priority: 'medium'
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  useEffect(() => {
    if (userEmail) {
      fetchProfile(userEmail);
    }
    if (view === 'community') {
      fetchCommunityPosts();
    }
  }, [userEmail, view]);

  const handleUpdateStatus = async (id: number, newStatus: Complaint['status']) => {
    try {
      await handleStatusChange(id, newStatus);
      showToast(`Status updated to ${newStatus}`);
    } catch (err) {
      showToast("Failed to update status", "error");
    }
  };

  const handleDeleteComplaint = async (id: number) => {
    if (deleteConfirmId !== id) {
      setDeleteConfirmId(id);
      setTimeout(() => setDeleteConfirmId(null), 3000);
      showToast("Click again to confirm deletion", "error");
      return;
    }
    setDeleteConfirmId(null);
    try {
      const res = await fetch(`/api/complaints/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete');
      setComplaints(prev => prev.filter(c => c.id !== id));
      if (selectedComplaint?.id === id) setSelectedComplaint(null);
      showToast('Complaint deleted', 'error');
    } catch (err) {
      showToast("Failed to delete complaint", "error");
    }
  };

  const fetchComplaints = async (email?: string) => {
    setLoading(true);
    try {
      const url = email && email !== 'admin@system.com' ? `/api/complaints?email=${email}` : '/api/complaints';
      const res = await fetch(url);
      const data = await res.json();
      setComplaints(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const analyzeComplaint = async () => {
    if (!newComplaint.description || newComplaint.description.length < 20) return;
    
    setIsAnalyzing(true);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Analyze this complaint description and return a JSON object with "category" (one of: Technical, Billing, Service Quality, Safety, General) and "priority" (one of: low, medium, high). 
        Description: "${newComplaint.description}"`,
        config: { responseMimeType: "application/json" }
      });
      
      const analysis = JSON.parse(response.text || '{}');
      setNewComplaint(prev => ({
        ...prev,
        category: analysis.category || prev.category,
        priority: analysis.priority || prev.priority
      }));
    } catch (err) {
      console.error("AI Analysis failed:", err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await fetch('/api/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newComplaint, user_email: userEmail })
      });
      setNewComplaint({ title: '', description: '', category: 'General', priority: 'medium' });
      setView('dashboard');
      fetchComplaints(userEmail);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddUpdate = async (complaintId: number, message: string) => {
    try {
      await fetch(`/api/complaints/${complaintId}/updates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, author: userEmail || 'System' })
      });
      // Refresh selected complaint
      const res = await fetch(`/api/complaints/${complaintId}`);
      const data = await res.json();
      setSelectedComplaint(data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleStatusChange = async (complaintId: number, status: string) => {
    try {
      const res = await fetch(`/api/complaints/${complaintId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (!res.ok) throw new Error('Failed to update status');
      fetchComplaints(userEmail === 'admin@system.com' ? undefined : userEmail);
      if (selectedComplaint) {
        setSelectedComplaint({ ...selectedComplaint, status: status as any });
      }
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  const login = (email: string) => {
    if (!email) return;
    setUserEmail(email);
    if (email === 'admin@system.com') {
      setView('admin');
      fetchComplaints();
    } else {
      setView('dashboard');
      fetchComplaints(email);
    }
  };

  const filteredComplaints = React.useMemo(() => {
    return complaints.filter(c => {
      const matchesSearch = c.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                           c.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesFilter = filterStatus === 'all' || c.status === filterStatus;
      return matchesSearch && matchesFilter;
    });
  }, [complaints, searchQuery, filterStatus]);

  const stats = React.useMemo(() => ({
    total: complaints.length,
    pending: complaints.filter(c => c.status === 'pending').length,
    resolved: complaints.filter(c => c.status === 'resolved').length,
    highPriority: complaints.filter(c => c.priority === 'high').length
  }), [complaints]);

  // --- Views ---

  const LoginPage = () => (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white p-10 rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md"
      >
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-indigo-600 rounded-2xl flex items-center justify-center text-white mx-auto mb-4 shadow-lg shadow-indigo-200">
            <Shield size={32} />
          </div>
          <h2 className="text-3xl font-bold text-slate-900">Welcome Back</h2>
          <p className="text-slate-500 mt-2">Sign in to manage your resolutions</p>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); login(userEmail); }} className="space-y-6">
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-widest">Email Address</label>
            <input 
              required
              type="email" 
              placeholder="name@company.com"
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 rounded-xl outline-none transition-all"
            />
          </div>
          <button 
            type="submit"
            className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold text-lg hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
          >
            Sign In
          </button>
        </form>

        <div className="mt-8 pt-8 border-t border-slate-100 text-center">
          <p className="text-sm text-slate-400 mb-4">Quick access for testing:</p>
          <div className="flex gap-2 justify-center">
            <button onClick={() => login('demo@user.com')} className="text-xs font-bold text-indigo-600 bg-indigo-50 px-3 py-2 rounded-lg hover:bg-indigo-100 transition-all">Demo User</button>
            <button onClick={() => login('admin@system.com')} className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-2 rounded-lg hover:bg-slate-200 transition-all">Admin Portal</button>
          </div>
        </div>
      </motion.div>
    </div>
  );

  const LandingPage = () => (
    <div className="min-h-screen bg-white text-slate-900 font-sans selection:bg-indigo-100">
      {/* Nav */}
      <nav className="flex items-center justify-between px-6 py-4 border-b border-slate-100 max-w-7xl mx-auto">
        <div className="flex items-center gap-2 font-bold text-xl tracking-tight">
          <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white">
            <Shield size={20} />
          </div>
          Complaint Management System
        </div>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setView('login')}
            className="bg-slate-900 text-white px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-slate-800 transition-all shadow-sm"
          >
            Sign In
          </button>
        </div>
      </nav>

      {/* Hero */}
      <section className="px-6 py-24 max-w-7xl mx-auto text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <h1 className="text-5xl md:text-7xl font-bold tracking-tight text-slate-900 mb-6">
            Resolution, <span className="text-indigo-600">Accelerated.</span>
          </h1>
          <p className="text-xl text-slate-600 max-w-2xl mx-auto mb-10 leading-relaxed">
            The billion-dollar platform for transparent, fast, and AI-powered complaint resolution. 
            Empowering everyone to voice concerns and get results in record time.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <button 
              onClick={() => setView('login')}
              className="w-full sm:w-auto bg-indigo-600 text-white px-8 py-4 rounded-xl font-semibold text-lg hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200 flex items-center justify-center gap-2 group"
            >
              Get Started Now
              <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
            </button>
            <button className="w-full sm:w-auto bg-white border border-slate-200 text-slate-700 px-8 py-4 rounded-xl font-semibold text-lg hover:bg-slate-50 transition-all">
              Watch Demo
            </button>
          </div>
        </motion.div>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-24">
          {[
            { label: 'Average Resolution', value: '4.2 Hours', icon: Clock },
            { label: 'User Satisfaction', value: '98.4%', icon: CheckCircle },
            { label: 'Active Resolutions', value: '12.5k+', icon: Shield },
          ].map((stat, i) => (
            <motion.div 
              key={i}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 + i * 0.1 }}
              className="p-8 bg-slate-50 rounded-2xl border border-slate-100 text-left"
            >
              <stat.icon className="text-indigo-600 mb-4" size={32} />
              <div className="text-3xl font-bold text-slate-900 mb-1">{stat.value}</div>
              <div className="text-slate-500 font-medium">{stat.label}</div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Trust Signals */}
      <section className="bg-slate-900 py-20 text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-12">
            <h2 className="text-sm font-bold uppercase tracking-widest text-indigo-400 mb-4">Trusted by Industry Leaders</h2>
            <div className="flex flex-wrap justify-center gap-12 opacity-50 grayscale invert">
              {/* Mock Logos */}
              {['GlobalCorp', 'TechFlow', 'SecureNet', 'PrimeLogistics', 'EcoSystems'].map(logo => (
                <span key={logo} className="text-2xl font-bold italic">{logo}</span>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );

  const Sidebar = () => (
    <div className={`bg-slate-900 text-slate-400 w-64 flex-shrink-0 flex flex-col transition-all duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full absolute z-50 h-full'}`}>
      <div className="p-6 flex items-center gap-3 text-white">
        <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center">
          <Shield size={20} />
        </div>
        <span className="font-bold text-lg tracking-tight">CMS</span>
      </div>
      
      <nav className="flex-1 px-4 space-y-2">
        <button 
          onClick={() => setView(userEmail === 'admin@system.com' ? 'admin' : 'dashboard')}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${view === 'dashboard' || view === 'admin' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 hover:text-white'}`}
        >
          <BarChart3 size={20} />
          <span className="font-medium">Dashboard</span>
        </button>
        {userEmail !== 'admin@system.com' && (
          <button 
            onClick={() => setView('file')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${view === 'file' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 hover:text-white'}`}
          >
            <Plus size={20} />
            <span className="font-medium">File Complaint</span>
          </button>
        )}
        <button 
          onClick={() => setView('community')}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${view === 'community' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 hover:text-white'}`}
        >
          <Users size={20} />
          <span className="font-medium">Community</span>
        </button>
        <button 
          onClick={() => setView('settings')}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${view === 'settings' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 hover:text-white'}`}
        >
          <Settings size={20} />
          <span className="font-medium">Settings</span>
        </button>
      </nav>

      <div className="p-4 border-t border-slate-800">
        <div className="flex items-center gap-3 px-4 py-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center text-white font-bold">
            {userEmail[0]?.toUpperCase()}
          </div>
          <div className="overflow-hidden">
            <div className="text-white font-medium truncate">{userEmail.split('@')[0]}</div>
            <div className="text-xs text-slate-500 truncate">{userEmail}</div>
          </div>
        </div>
        <button 
          onClick={() => { setView('landing'); setUserEmail(''); }}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-red-400 hover:bg-red-400/10 transition-all"
        >
          <LogOut size={20} />
          <span className="font-medium">Sign Out</span>
        </button>
      </div>
    </div>
  );

  const Dashboard = () => (
    <div className="flex-1 flex flex-col bg-slate-50 overflow-hidden">
      <header className="bg-white border-b border-slate-200 px-8 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-500">
            <Menu size={20} />
          </button>
          <h2 className="text-xl font-bold text-slate-900">
            {view === 'admin' ? 'Global Overview' : 'My Complaints'}
          </h2>
        </div>
        <div className="flex items-center gap-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text" 
              placeholder="Search complaints..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 pr-4 py-2 bg-slate-100 border-transparent focus:bg-white focus:border-indigo-600 rounded-xl text-sm w-64 transition-all outline-none"
            />
          </div>
          <button className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 relative">
            <AlertCircle size={20} />
            {stats.highPriority > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full border-2 border-white"></span>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-8">
        {/* Stats Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total', value: stats.total, color: 'bg-slate-100 text-slate-600' },
            { label: 'Pending', value: stats.pending, color: 'bg-yellow-50 text-yellow-600' },
            { label: 'Resolved', value: stats.resolved, color: 'bg-green-50 text-green-600' },
            { label: 'High Priority', value: stats.highPriority, color: 'bg-red-50 text-red-600' },
          ].map((s, i) => (
            <div key={i} className={`p-4 rounded-2xl border border-transparent ${s.color} flex flex-col`}>
              <span className="text-xs font-bold uppercase tracking-widest opacity-70 mb-1">{s.label}</span>
              <span className="text-2xl font-black">{s.value}</span>
            </div>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 className="animate-spin text-indigo-600" size={32} />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* List */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between mb-2">
                <div className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
                  Activity Feed ({filteredComplaints.length})
                </div>
                <div className="flex items-center gap-2">
                  <select 
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="text-xs font-bold bg-white border border-slate-200 rounded-lg px-3 py-2 outline-none"
                  >
                    <option value="all">All Status</option>
                    <option value="pending">Pending</option>
                    <option value="in-progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
              </div>

              {filteredComplaints.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center">
                  <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
                    <MessageSquare size={32} />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mb-2">No results found</h3>
                  <p className="text-slate-500">Try adjusting your search or filters.</p>
                </div>
              ) : (
                filteredComplaints.map((c) => (
                  <motion.div 
                    layoutId={`complaint-${c.id}`}
                    key={c.id}
                    onClick={() => setSelectedComplaint(c)}
                    className={`bg-white p-6 rounded-2xl border transition-all cursor-pointer group ${selectedComplaint?.id === c.id ? 'border-indigo-600 ring-4 ring-indigo-50 shadow-lg' : 'border-slate-200 hover:border-indigo-300 hover:shadow-md'}`}
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <Badge variant={c.status}>{c.status.toUpperCase()}</Badge>
                          <Badge variant={c.priority}>{c.priority.toUpperCase()}</Badge>
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">{c.title}</h3>
                      </div>
                      <div className="text-xs text-slate-400 font-medium">
                        {new Date(c.created_at).toLocaleDateString()}
                      </div>
                    </div>
                    <p className="text-slate-600 text-sm line-clamp-2 mb-4 leading-relaxed">
                      {c.description}
                    </p>
                    <div className="flex items-center justify-between pt-4 border-t border-slate-50">
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                          <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-[10px]">
                            {(c.user_email[0] || '').toUpperCase()}
                          </div>
                          {c.user_email}
                        </div>
                        {view === 'admin' && (
                          <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
                            <button 
                              onClick={(e) => { e.stopPropagation(); handleDeleteComplaint(c.id); }}
                              className="p-1.5 hover:bg-red-50 text-slate-400 hover:text-red-500 rounded-lg transition-all"
                              title="Delete"
                            >
                              <X size={16} />
                            </button>
                            <select 
                              value={c.status}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => { e.stopPropagation(); handleUpdateStatus(c.id, e.target.value as any); }}
                              className="text-[10px] font-bold bg-slate-50 border border-slate-200 rounded-md px-1.5 py-0.5 outline-none"
                            >
                              <option value="pending">PENDING</option>
                              <option value="in-progress">IN PROGRESS</option>
                              <option value="resolved">RESOLVED</option>
                              <option value="closed">CLOSED</option>
                            </select>
                          </div>
                        )}
                      </div>
                      <ChevronRight size={18} className="text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-1 transition-all" />
                    </div>
                  </motion.div>
                ))
              )}
            </div>

            {/* Detail Panel */}
            <div className="lg:col-span-1">
              <AnimatePresence mode="wait">
                {selectedComplaint ? (
                  <motion.div 
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 20 }}
                    className="bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden sticky top-8"
                  >
                    <div className="p-6 border-b border-slate-100">
                      <div className="flex items-center justify-between mb-4">
                        <button 
                          onClick={() => setSelectedComplaint(null)}
                          className="p-2 hover:bg-slate-100 rounded-lg text-slate-400"
                        >
                          <X size={20} />
                        </button>
                        <div className="flex items-center gap-2">
                          {userEmail === 'admin@system.com' && (
                            <select 
                              value={selectedComplaint.status}
                              onChange={(e) => handleStatusChange(selectedComplaint.id, e.target.value)}
                              className="text-xs font-bold bg-slate-100 border-none rounded-lg px-2 py-1 outline-none"
                            >
                              <option value="pending">PENDING</option>
                              <option value="in-progress">IN PROGRESS</option>
                              <option value="resolved">RESOLVED</option>
                              <option value="closed">CLOSED</option>
                            </select>
                          )}
                          <Badge variant={selectedComplaint.status}>{selectedComplaint.status.toUpperCase()}</Badge>
                        </div>
                      </div>
                      <h3 className="text-xl font-bold text-slate-900 mb-2">{selectedComplaint.title}</h3>
                      <div className="text-xs text-slate-400 mb-4">ID: #{selectedComplaint.id} • Filed on {new Date(selectedComplaint.created_at).toLocaleString()}</div>
                      <p className="text-slate-600 text-sm leading-relaxed bg-slate-50 p-4 rounded-xl">
                        {selectedComplaint.description}
                      </p>
                    </div>

                    <div className="p-6 bg-slate-50/50 max-h-[400px] overflow-y-auto space-y-4">
                      <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Timeline & Updates</div>
                      {selectedComplaint.updates?.map((u) => (
                        <div key={u.id} className="flex gap-3">
                          <div className="flex-shrink-0 w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-xs">
                            {(u.author[0] || '').toUpperCase()}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs font-bold text-slate-900">{u.author}</span>
                              <span className="text-[10px] text-slate-400">{new Date(u.created_at).toLocaleTimeString()}</span>
                            </div>
                            <div className="text-sm text-slate-600 bg-white p-3 rounded-xl border border-slate-100 shadow-sm">
                              {u.message}
                            </div>
                          </div>
                        </div>
                      ))}
                      {(!selectedComplaint.updates || selectedComplaint.updates.length === 0) && (
                        <div className="text-center py-8 text-slate-400 text-sm italic">
                          No updates yet.
                        </div>
                      )}
                    </div>

                    <div className="p-6 border-t border-slate-100 bg-white">
                      <div className="relative">
                        <input 
                          type="text" 
                          placeholder="Type an update..." 
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && e.currentTarget.value) {
                              handleAddUpdate(selectedComplaint.id, e.currentTarget.value);
                              e.currentTarget.value = '';
                            }
                          }}
                          className="w-full pl-4 pr-12 py-3 bg-slate-100 border-transparent focus:bg-white focus:border-indigo-600 rounded-xl text-sm transition-all outline-none"
                        />
                        <button className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all">
                          <Send size={18} />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 border-2 border-dashed border-slate-200 rounded-2xl text-slate-400">
                    <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4">
                      <ChevronRight size={32} />
                    </div>
                    <p className="font-medium">Select a complaint to view full details and resolution timeline.</p>
                  </div>
                )}
              </AnimatePresence>
            </div>
          </div>
        )}
      </main>
    </div>
  );

  const FileComplaint = () => (
    <div className="flex-1 flex flex-col bg-slate-50 overflow-hidden">
      <header className="bg-white border-b border-slate-200 px-8 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-500">
            <Menu size={20} />
          </button>
          <h2 className="text-xl font-bold text-slate-900">File a New Complaint</h2>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-8 flex justify-center">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white p-8 rounded-3xl border border-slate-200 shadow-xl w-full max-w-2xl"
        >
          <div className="mb-8">
            <h3 className="text-2xl font-bold text-slate-900 mb-2">Tell us what happened</h3>
            <p className="text-slate-500">Provide as much detail as possible. Our AI-powered system will route your complaint to the right department instantly.</p>
          </div>

          <form onSubmit={handleFileComplaint} className="space-y-6">
            <div className="space-y-2">
              <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Complaint Title</label>
              <input 
                required
                type="text" 
                placeholder="Brief summary of the issue"
                value={newComplaint.title}
                onChange={(e) => setNewComplaint({ ...newComplaint, title: e.target.value })}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 rounded-xl outline-none transition-all"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Detailed Description</label>
                <button 
                  type="button"
                  onClick={analyzeComplaint}
                  disabled={isAnalyzing || newComplaint.description.length < 20}
                  className="text-xs font-bold text-indigo-600 flex items-center gap-1 hover:text-indigo-700 disabled:opacity-50"
                >
                  {isAnalyzing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                  AI Analyze
                </button>
              </div>
              <textarea 
                required
                rows={5}
                placeholder="Describe the incident, including dates, locations, and any other relevant information..."
                value={newComplaint.description}
                onChange={(e) => setNewComplaint({ ...newComplaint, description: e.target.value })}
                onBlur={analyzeComplaint}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 rounded-xl outline-none transition-all resize-none"
              ></textarea>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Category</label>
                <select 
                  value={newComplaint.category}
                  onChange={(e) => setNewComplaint({ ...newComplaint, category: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 rounded-xl outline-none transition-all"
                >
                  <option>General</option>
                  <option>Technical</option>
                  <option>Billing</option>
                  <option>Service Quality</option>
                  <option>Safety</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Priority</label>
                <select 
                  value={newComplaint.priority}
                  onChange={(e) => setNewComplaint({ ...newComplaint, priority: e.target.value as any })}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 focus:bg-white focus:border-indigo-600 rounded-xl outline-none transition-all"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            <div className="pt-4">
              <button 
                type="submit"
                disabled={loading}
                className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold text-lg hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? <Loader2 className="animate-spin" /> : 'Submit Complaint'}
              </button>
            </div>
          </form>
        </motion.div>
      </main>
    </div>
  );

  const CommunityView = () => {

    const handlePost = async () => {
      if (!newPost.trim()) return;
      setIsPosting(true);
      try {
        await fetch('/api/community/posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ author: profile.name || userEmail.split('@')[0], content: newPost })
        });
        setNewPost('');
        fetchCommunityPosts();
        showToast('Post shared with community');
      } catch (err) {
        showToast('Failed to post', 'error');
      } finally {
        setIsPosting(false);
      }
    };

    const handleLike = async (id: number) => {
      try {
        await fetch(`/api/community/posts/${id}/like`, { method: 'POST' });
        setCommunityPosts(prev => prev.map(p => p.id === id ? { ...p, likes: p.likes + 1 } : p));
      } catch (err) {
        console.error("Failed to like post:", err);
      }
    };

    return (
      <div className="flex-1 flex flex-col bg-slate-50 overflow-hidden">
        <header className="bg-white border-b border-slate-200 px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-500">
              <Menu size={20} />
            </button>
            <h2 className="text-xl font-bold text-slate-900">Community Hub</h2>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-8">
          <div className="max-w-4xl mx-auto space-y-8">
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
              <textarea 
                value={newPost}
                onChange={(e) => setNewPost(e.target.value)}
                placeholder="Share your experience or ask for advice..."
                className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none focus:border-indigo-300 transition-all resize-none h-24 text-slate-700"
              />
              <div className="flex justify-end mt-4">
                <button 
                  onClick={handlePost}
                  disabled={isPosting || !newPost.trim()}
                  className="bg-indigo-600 text-white px-8 py-2.5 rounded-xl font-bold hover:bg-indigo-700 transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  {isPosting ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                  Post to Community
                </button>
              </div>
            </div>

            <div className="space-y-6">
              {communityPosts.map(post => (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  key={post.id} 
                  className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm hover:shadow-md transition-all"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 bg-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600 font-bold">
                      {(post.author[0] || '').toUpperCase()}
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900">{post.author}</h4>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                        {new Date(post.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <p className="text-slate-600 mb-6 leading-relaxed">{post.content}</p>
                  <div className="flex items-center gap-6 text-slate-400 text-sm border-t border-slate-50 pt-4">
                    <button 
                      onClick={() => handleLike(post.id)}
                      className="flex items-center gap-2 hover:text-indigo-600 transition-colors group"
                    >
                      <div className="p-2 bg-slate-50 rounded-lg group-hover:bg-indigo-50 transition-all">
                        <Sparkles size={16} />
                      </div>
                      <span className="font-bold">{post.likes} Helpful</span>
                    </button>
                    <button className="flex items-center gap-2 hover:text-indigo-600 transition-colors group">
                      <div className="p-2 bg-slate-50 rounded-lg group-hover:bg-indigo-50 transition-all">
                        <MessageSquare size={16} />
                      </div>
                      <span className="font-bold">Reply</span>
                    </button>
                  </div>
                </motion.div>
              ))}
              {communityPosts.length === 0 && (
                <div className="text-center py-20 bg-white rounded-3xl border border-dashed border-slate-200">
                  <Users size={48} className="text-slate-200 mx-auto mb-4" />
                  <p className="text-slate-400 font-medium">No community posts yet. Be the first to share!</p>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  };

  const SettingsView = () => {

    const handleSaveProfile = async () => {
      setIsSaving(true);
      try {
        await fetch(`/api/profile/${userEmail}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(profile)
        });
        showToast('Settings saved successfully');
      } catch (err) {
        showToast('Failed to save settings', 'error');
      } finally {
        setIsSaving(false);
      }
    };

    return (
      <div className="flex-1 flex flex-col bg-slate-50 overflow-hidden">
        <header className="bg-white border-b border-slate-200 px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-500">
              <Menu size={20} />
            </button>
            <h2 className="text-xl font-bold text-slate-900">Account Settings</h2>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-8">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm">
              <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
                <Users size={20} className="text-indigo-600" />
                Profile Information
              </h3>
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-widest">Display Name</label>
                    <input 
                      type="text" 
                      value={profile.name} 
                      onChange={(e) => setProfile({...profile, name: e.target.value})}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-indigo-600 transition-all" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-widest">Email Address</label>
                    <input type="email" readOnly value={userEmail} className="w-full px-4 py-3 bg-slate-100 border border-slate-200 rounded-xl outline-none text-slate-500 cursor-not-allowed" />
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm">
              <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
                <BarChart3 size={20} className="text-indigo-600" />
                Notifications
              </h3>
              <div className="space-y-4">
                {[
                  { label: 'Email updates on status changes', key: 'updates' },
                  { label: 'Community mentions & replies', key: 'mentions' },
                  { label: 'Weekly resolution summary', key: 'summary' }
                ].map((pref) => (
                  <div key={pref.key} className="flex items-center justify-between py-4 border-b border-slate-50 last:border-0">
                    <span className="text-slate-700 font-medium">{pref.label}</span>
                    <button 
                      onClick={() => setProfile({
                        ...profile, 
                        notifications: { ...profile.notifications, [pref.key]: !profile.notifications[pref.key as keyof typeof profile.notifications] }
                      })}
                      className={`w-12 h-6 rounded-full relative transition-all duration-300 ${profile.notifications[pref.key as keyof typeof profile.notifications] ? 'bg-indigo-600' : 'bg-slate-200'}`}
                    >
                      <div className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all duration-300 ${profile.notifications[pref.key as keyof typeof profile.notifications] ? 'right-1' : 'left-1'}`}></div>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button 
                onClick={handleSaveProfile}
                disabled={isSaving}
                className="bg-indigo-600 text-white px-10 py-4 rounded-2xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 flex items-center gap-2 disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={20} className="animate-spin" /> : <CheckCircle size={20} />}
                Save All Changes
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  };

  if (view === 'landing') return LandingPage();
  if (view === 'login') return LoginPage();

  const renderContent = () => {
    switch (view) {
      case 'dashboard':
      case 'admin':
        return Dashboard();
      case 'file':
        return FileComplaint();
      case 'community':
        return CommunityView();
      case 'settings':
        return SettingsView();
      default:
        return Dashboard();
    }
  };

  return (
    <ErrorBoundary>
      <div className="flex h-screen bg-white text-slate-900 font-sans overflow-hidden">
        {Sidebar()}
        {renderContent()}

        {/* Toast Notifications */}
        <div className="fixed bottom-8 right-8 z-50 flex flex-col gap-2">
          <AnimatePresence>
            {toasts.map(toast => (
              <motion.div 
                initial={{ opacity: 0, y: 20, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                key={toast.id}
                className={`px-6 py-3 rounded-2xl shadow-xl text-white font-bold flex items-center gap-3 ${toast.type === 'success' ? 'bg-indigo-600' : 'bg-red-500'}`}
              >
                {toast.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
                {toast.message}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </ErrorBoundary>
  );
}
