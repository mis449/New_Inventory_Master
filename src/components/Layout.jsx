import React, { useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { X } from 'lucide-react';
import Sidebar from './Sidebar';
import Header from './Header';
import Footer from './Footer';
import RestockAlertWidget from './RestockAlertWidget';
import { useAuthStore } from '../store/authStore';

const Layout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('ims_sidebar_collapsed') === 'true';
    } catch (_) {
      return false;
    }
  });
  const { user } = useAuthStore();
  const [previewModal, setPreviewModal] = useState(null);

  useEffect(() => {
    const onPreview = (e) => {
      if (e.detail?.url) setPreviewModal(e.detail);
    };
    window.addEventListener('ims-preview-uploaded-image', onPreview);
    return () => window.removeEventListener('ims-preview-uploaded-image', onPreview);
  }, []);

  const toggleCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ims_sidebar_collapsed', String(next));
      } catch (_) {}
      return next;
    });
  };

  return (
    <div className="flex h-[100dvh] bg-slate-50/80 overflow-hidden">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        isCollapsed={sidebarCollapsed}
        onToggleCollapse={toggleCollapse}
      />

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 h-[100dvh] ${
          sidebarCollapsed ? 'lg:pl-[70px]' : 'lg:pl-52 2xl:pl-56'
        }`}
      >
        <Header onMenuClick={() => setSidebarOpen(true)} user={user} />
        <main className="flex-1 flex flex-col p-2 sm:p-3 lg:p-4 overflow-hidden relative z-0 min-h-0">
          <div className="w-full flex-1 flex flex-col animate-in fade-in duration-300 min-h-0">
            <Outlet />
          </div>
        </main>
        <Footer />
      </div>
      <RestockAlertWidget />
      {previewModal && (
        <div
          onClick={() => setPreviewModal(null)}
          className="fixed inset-0 z-[10060] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <h3 className="text-sm font-bold text-slate-800 truncate">{previewModal.title}</h3>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white border border-transparent hover:border-slate-200"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-6 flex items-center justify-center bg-slate-50/40 min-h-[260px]">
              <img src={previewModal.url} alt={previewModal.title} className="max-h-72 w-auto object-contain rounded-xl shadow-sm" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Layout;
