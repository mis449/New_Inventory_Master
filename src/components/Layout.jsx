import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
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
    </div>
  );
};

export default Layout;
