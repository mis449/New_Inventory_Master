import { create } from 'zustand';

const defaultLocalUser = {
  id: 'local-admin',
  name: 'Admin',
  email: 'admin@local',
  role: 'ADMIN',
};

const storedUser = localStorage.getItem('user');
let parsedUser = null;
try {
  parsedUser = storedUser ? JSON.parse(storedUser) : null;
} catch (e) {
  parsedUser = null;
}

const initialUser = parsedUser || defaultLocalUser;

const useAuthStore = create((set) => ({
  user: initialUser,
  isAuthenticated: true,

  login: (userData) => {
    set({
      user: userData,
      isAuthenticated: true,
    });
    localStorage.setItem('user', JSON.stringify(userData));
  },

  logout: () => {
    set({
      user: defaultLocalUser,
      isAuthenticated: true,
    });
    localStorage.removeItem('user');
  },

  initializeAuth: () => {
    const stored = localStorage.getItem('user');
    if (stored) {
      try {
        set({
          user: JSON.parse(stored),
          isAuthenticated: true,
        });
        return;
      } catch (e) {
        // Fallback to defaultLocalUser
      }
    }
    set({
      user: defaultLocalUser,
      isAuthenticated: true,
    });
  },
}));

export { useAuthStore };
