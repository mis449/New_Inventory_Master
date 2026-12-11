import React from 'react';

const Footer = () => {
  return (
    <footer className="w-full py-2 border-t border-slate-200/80 bg-white/90 backdrop-blur-sm flex-shrink-0">
      <div className="w-full px-4 sm:px-6 flex items-center justify-between text-xs text-slate-500">
        <span className="hidden sm:inline font-medium text-slate-400">Parekh Gallerium • Inventory Management System</span>
        <p className="mx-auto sm:mx-0 font-medium text-slate-500">
          Powered By{' '}
          <a
            href="https://www.botivate.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-sky-600 hover:text-sky-700 hover:underline transition-colors"
          >
            Botivate
          </a>
        </p>
      </div>
    </footer>
  );
};

export default Footer;
