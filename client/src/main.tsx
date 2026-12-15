import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import { App } from './App.js';
import { AuthProvider } from './auth/AuthContext.js';
import { ToastProvider } from './components/Toast.js';
import { ConfirmProvider } from './components/ConfirmDialog.js';
import './index.css';

const root = document.getElementById('root');

if (!root) throw new Error('Root element not found');

// A data router, so a page with unsaved entries can hold navigation (useBlocker).
// App keeps its own <Routes>, served from one catch-all route.
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    ),
  },
]);

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
